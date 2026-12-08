// SHOPOS Module 04: SmartBuy Procurement Engine
// Multi-supplier landed cost comparison, automated reorder recommendations,
// purchase basket optimization, PO authorization workflow, and Goods Received Note (GRN) verification.

const { get, query, run, transaction, generateId } = require('../database/db');
const { logAudit } = require('../middleware/audit');

/**
 * Compare Multi-Supplier Landed Cost for a given Product or Barcode
 * Factors in Wholesale base price, GST, delivery charges, and active promotional schemes.
 */
function compareSuppliersForProduct(storeId, barcode) {
    const quotes = query(
        `SELECT sci.*, s.supplier_code, s.company_name, s.contact_person, s.phone,
                s.lead_time_days, s.min_order_value, s.delivery_charge, s.state_code AS supplier_state
         FROM supplier_catalog_items sci
         JOIN suppliers s ON sci.supplier_id = s.id
         WHERE sci.barcode = ? AND s.store_id = ? AND s.is_active = 1 AND sci.in_stock = 1`,
        [barcode, storeId]
    );

    const store = get('SELECT state_code FROM stores WHERE id = ?', [storeId]);
    const storeState = store ? store.state_code : '07';

    const evaluatedQuotes = [];

    for (const q of quotes) {
        const units = q.units_per_pack || 1;
        const basePrice = q.base_wholesale_price;
        const gstRate = q.gst_rate || 0;
        const gstAmount = +(basePrice * (gstRate / 100)).toFixed(2);
        
        // Delivery charge per unit amortized or flat
        const deliveryEst = q.delivery_charge > 0 ? +(q.delivery_charge / 10).toFixed(2) : 0; // estimate per pack

        // Check for active schemes
        const scheme = get(
            `SELECT * FROM schemes 
             WHERE supplier_id = ? AND product_barcode = ? AND is_active = 1
             AND date('now') BETWEEN valid_from AND valid_until LIMIT 1`,
            [q.supplier_id, barcode]
        );

        let effectiveUnits = units;
        let discount = 0;
        let schemeDescription = 'Standard Wholesale Pricing';

        if (scheme) {
            if (scheme.scheme_type === 'BUY_X_GET_Y' && scheme.buy_quantity > 0) {
                // E.g. Buy 10 get 1 free -> total 11 units for price of 10
                effectiveUnits = units + Math.floor(units / scheme.buy_quantity) * scheme.free_quantity;
                schemeDescription = scheme.description;
            } else if (scheme.scheme_type === 'PERCENT_DISCOUNT') {
                discount = +(basePrice * (scheme.discount_percentage / 100)).toFixed(2);
                schemeDescription = `${scheme.discount_percentage}% Trade Discount applied`;
            }
        }

        const landedTotal = +((basePrice - discount) + gstAmount + deliveryEst).toFixed(2);
        const effectiveUnitCost = +(landedTotal / effectiveUnits).toFixed(2);

        evaluatedQuotes.push({
            supplierId: q.supplier_id,
            supplierCode: q.supplier_code,
            companyName: q.company_name,
            leadTimeDays: q.lead_time_days,
            minOrderValue: q.min_order_value,
            baseWholesalePrice: basePrice,
            gstAmount,
            deliveryEstimate: deliveryEst,
            discountApplied: discount,
            landedTotal,
            effectiveUnits,
            effectiveUnitCost,
            schemeDescription,
            priceUpdatedAt: q.price_updated_at
        });
    }

    // Sort by lowest effective landed unit cost
    evaluatedQuotes.sort((a, b) => a.effectiveUnitCost - b.effectiveUnitCost);
    return evaluatedQuotes;
}

/**
 * Intelligent Purchase Basket Optimizer:
 * Evaluates all items below Reorder Point and groups them by supplier to satisfy MOV and get best cost.
 */
function getPurchaseRecommendations(storeId) {
    const products = query('SELECT * FROM products WHERE store_id = ? AND is_active = 1', [storeId]);
    const recommendations = [];

    for (const prod of products) {
        // Average Daily Sales over 30d
        const salesRow = get(
            `SELECT COALESCE(SUM(si.quantity), 0) AS sold_30d
             FROM sale_items si
             JOIN sales s ON si.sale_id = s.id
             WHERE si.product_id = ? AND s.billing_status = 'COMPLETED'
             AND s.completed_at >= datetime('now', '-30 days')`,
            [prod.id]
        );
        const sold30d = salesRow ? salesRow.sold_30d : 0;
        const ads = +(sold30d / 30).toFixed(2);
        const rop = +((ads * prod.lead_time_days) + prod.safety_stock).toFixed(2);

        if (prod.current_stock <= Math.max(rop, prod.min_stock_alert)) {
            const neededQty = Math.ceil(Math.max((rop * 2) - prod.current_stock, prod.safety_stock));
            const supplierQuotes = compareSuppliersForProduct(storeId, prod.barcode);
            const bestQuote = supplierQuotes.length > 0 ? supplierQuotes[0] : null;

            recommendations.push({
                productId: prod.id,
                name: prod.name,
                barcode: prod.barcode,
                currentStock: prod.current_stock,
                reorderPoint: rop,
                suggestedQuantity: neededQty,
                bestSupplier: bestQuote ? {
                    supplierId: bestQuote.supplierId,
                    supplierName: bestQuote.companyName,
                    effectiveUnitCost: bestQuote.effectiveUnitCost,
                    leadTimeDays: bestQuote.leadTimeDays,
                    estimatedCost: +(neededQty * bestQuote.effectiveUnitCost).toFixed(2)
                } : null
            });
        }
    }

    return recommendations;
}

/**
 * Create Purchase Order (Draft or Authorized)
 * Note: PO creation does NOT alter inventory.
 */
function createPurchaseOrder({ storeId, supplierId, items, authorizedBy, notes }) {
    if (!items || items.length === 0) {
        throw new Error('Purchase order must contain at least one line item');
    }

    const supplier = get('SELECT * FROM suppliers WHERE id = ? AND store_id = ?', [supplierId, storeId]);
    if (!supplier) throw new Error('Supplier not found');

    return transaction(() => {
        const poId = generateId();
        const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const countRow = get(`SELECT COUNT(*) as count FROM purchase_orders WHERE store_id = ?`, [storeId]);
        const seq = String((countRow ? countRow.count : 0) + 1).padStart(4, '0');
        const poNumber = `PO-${supplier.supplier_code}-${dateStr}-${seq}`;

        let subtotal = 0;
        let taxTotal = 0;

        for (const item of items) {
            const lineSubtotal = item.quantity * item.unitPrice;
            const lineTax = +(lineSubtotal * ((item.taxRate || 0) / 100)).toFixed(2);
            subtotal += lineSubtotal;
            taxTotal += lineTax;
        }

        const grandTotal = +(subtotal + taxTotal + (supplier.delivery_charge || 0)).toFixed(2);
        const status = authorizedBy ? 'SUBMITTED' : 'DRAFT';

        // Insert parent Purchase Order first
        run(
            `INSERT INTO purchase_orders (id, store_id, supplier_id, po_number, status, estimated_subtotal, estimated_tax, estimated_delivery, estimated_total, authorized_by, authorized_at, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                poId, storeId, supplierId, poNumber, status,
                subtotal, taxTotal, supplier.delivery_charge || 0, grandTotal,
                authorizedBy || null, authorizedBy ? new Date().toISOString() : null, notes || null
            ]
        );

        // Insert child line items
        for (const item of items) {
            const lineSubtotal = item.quantity * item.unitPrice;
            const lineTax = +(lineSubtotal * ((item.taxRate || 0) / 100)).toFixed(2);

            run(
                `INSERT INTO purchase_order_items (id, purchase_order_id, product_id, barcode, ordered_quantity, unit_price, tax_rate, landed_cost_estimate, line_total)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    generateId(), poId, item.productId, item.barcode, item.quantity,
                    item.unitPrice, item.taxRate || 0, item.unitPrice, lineSubtotal + lineTax
                ]
            );
        }

        logAudit({
            storeId,
            userId: authorizedBy || 'SYSTEM',
            actionType: 'PO_CREATED',
            entityName: 'purchase_orders',
            entityId: poId,
            payloadBefore: null,
            payloadAfter: { poNumber, supplier: supplier.company_name, grandTotal, status }
        });

        return {
            poId,
            poNumber,
            status,
            estimatedTotal: grandTotal
        };
    });
}

/**
 * Goods Received Note (GRN) Verification (Rules 3 & 4)
 * RULE 3: Purchase orders must not increase available inventory until goods are verified received.
 * RULE 4: Partial deliveries must be supported.
 */
function verifyGoodsReceived({ poId, storeId, supplierInvoiceNumber, invoiceDate, receivedItems, verifiedBy, notes }) {
    const po = get('SELECT * FROM purchase_orders WHERE id = ? AND store_id = ?', [poId, storeId]);
    if (!po) throw new Error('Purchase order not found');

    if (!receivedItems || receivedItems.length === 0) {
        throw new Error('Goods received verification requires verified items breakdown');
    }

    return transaction(() => {
        const grnId = generateId();
        const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const grnCountRow = get('SELECT COUNT(*) as count FROM goods_receipts WHERE store_id = ?', [storeId]);
        const seq = String((grnCountRow ? grnCountRow.count : 0) + 1).padStart(4, '0');
        const grnNumber = `GRN-${dateStr}-${seq}`;

        let receivedGrandTotal = 0;
        let hasPartial = false;

        // Pre-calculate grand total and check partial
        for (const item of receivedItems) {
            const poItem = get('SELECT * FROM purchase_order_items WHERE purchase_order_id = ? AND product_id = ?', [poId, item.productId]);
            const orderedQty = poItem ? poItem.ordered_quantity : item.receivedQuantity;
            const receivedQty = parseInt(item.receivedQuantity, 10);
            const damagedQty = parseInt(item.damagedQuantity, 10) || 0;
            const acceptedQty = Math.max(0, receivedQty - damagedQty);
            const unitCost = parseFloat(item.unitCost);
            receivedGrandTotal += +(acceptedQty * unitCost).toFixed(2);
            if (acceptedQty < orderedQty) {
                hasPartial = true;
            }
        }

        const poStatus = hasPartial ? 'PARTIALLY_DELIVERED' : 'COMPLETED';
        run('UPDATE purchase_orders SET status = ? WHERE id = ?', [poStatus, poId]);

        // Insert parent Goods Receipt first
        run(
            `INSERT INTO goods_receipts (id, purchase_order_id, store_id, grn_number, supplier_invoice_number, invoice_date, received_total_amount, verification_status, verified_by, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                grnId, poId, storeId, grnNumber, supplierInvoiceNumber,
                invoiceDate, receivedGrandTotal, hasPartial ? 'VERIFIED_PARTIAL' : 'VERIFIED_FULL',
                verifiedBy, notes || null
            ]
        );

        // Insert child line items and update inventory
        for (const item of receivedItems) {
            const poItem = get('SELECT * FROM purchase_order_items WHERE purchase_order_id = ? AND product_id = ?', [poId, item.productId]);
            const orderedQty = poItem ? poItem.ordered_quantity : item.receivedQuantity;
            const receivedQty = parseInt(item.receivedQuantity, 10);
            const damagedQty = parseInt(item.damagedQuantity, 10) || 0;
            const acceptedQty = Math.max(0, receivedQty - damagedQty);
            const unitCost = parseFloat(item.unitCost);
            const lineTotal = +(acceptedQty * unitCost).toFixed(2);

            const grnItemId = generateId();
            const batchNum = item.batchNumber || `BCH-${Date.now()}`;
            const expDate = item.expiryDate || '2028-12-31';

            run(
                `INSERT INTO goods_receipt_items (id, goods_receipt_id, product_id, ordered_quantity, received_quantity, damaged_quantity, accepted_quantity, unit_cost, batch_number, expiry_date, line_total)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    grnItemId, grnId, item.productId, orderedQty,
                    receivedQty, damagedQty, acceptedQty, unitCost,
                    batchNum, expDate, lineTotal
                ]
            );

            // Increment Product Stock (Rule 3)
            const prod = get('SELECT current_stock FROM products WHERE id = ?', [item.productId]);
            if (prod) {
                const stockBefore = prod.current_stock;
                const stockAfter = stockBefore + acceptedQty;

                run('UPDATE products SET current_stock = ?, purchase_price = ? WHERE id = ?', [stockAfter, unitCost, item.productId]);

                // Create or update inventory batch
                run(
                    `INSERT INTO inventory_batches (id, product_id, batch_number, expiry_date, purchase_cost, quantity_available, quantity_sold, status)
                     VALUES (?, ?, ?, ?, ?, ?, 0.0, 'ACTIVE')`,
                    [generateId(), item.productId, batchNum, expDate, unitCost, acceptedQty]
                );

                // Record Auditable Stock Movement
                run(
                    `INSERT INTO stock_movements (id, store_id, product_id, batch_id, movement_type, quantity_delta, stock_before, stock_after, reference_id, notes, created_by)
                     VALUES (?, ?, ?, NULL, 'PURCHASE_RECEIPT', ?, ?, ?, ?, ?, ?)`,
                    [
                        generateId(), storeId, item.productId, acceptedQty,
                        stockBefore, stockAfter, grnNumber, `GRN Receipt for PO ${po.po_number}`, verifiedBy
                    ]
                );
            }
        }

        // Add Payable entry in Smart Credit Ledger for this supplier
        const sup = get('SELECT company_name FROM suppliers WHERE id = ?', [po.supplier_id]);
        const lastSupKhata = get('SELECT balance_after FROM credit_ledger WHERE party_id = ? ORDER BY created_at DESC LIMIT 1', [po.supplier_id]);
        const prevBal = lastSupKhata ? lastSupKhata.balance_after : 0;
        const newBal = prevBal + receivedGrandTotal;
        run(
            `INSERT INTO credit_ledger (id, store_id, party_type, party_id, party_name, transaction_type, amount, balance_after, due_date, reference_id, notes, recorded_by)
             VALUES (?, ?, 'SUPPLIER', ?, ?, 'CREDIT', ?, ?, date('now', '+7 days'), ?, ?, ?)`,
            [generateId(), storeId, po.supplier_id, sup ? sup.company_name : 'Supplier', receivedGrandTotal, newBal, grnNumber, `Payable for GRN ${grnNumber} (Invoice ${supplierInvoiceNumber})`, verifiedBy]
        );

        logAudit({
            storeId,
            userId: verifiedBy,
            actionType: 'GRN_VERIFIED',
            entityName: 'goods_receipts',
            entityId: grnId,
            payloadBefore: { poStatus: po.status },
            payloadAfter: { grnNumber, receivedGrandTotal, poStatus }
        });

        return {
            grnNumber,
            poStatus,
            receivedTotal: receivedGrandTotal,
            isPartial: hasPartial
        };
    });
}

module.exports = {
    compareSuppliersForProduct,
    getPurchaseRecommendations,
    createPurchaseOrder,
    verifyGoodsReceived
};
