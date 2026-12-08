// SHOPOS Module 01: Counter POS Engine
// Handles high-speed retail checkout, GST invoicing, multiple payment methods,
// offline sync idempotency, and auditable bill cancellations.

const { get, query, run, transaction, generateId } = require('../database/db');
const { logAudit } = require('../middleware/audit');

/**
 * Fast search by Barcode, SKU, or Name (English or Hindi)
 */
function searchProducts(storeId, searchTerm) {
    if (!searchTerm || searchTerm.trim() === '') {
        return query('SELECT * FROM products WHERE store_id = ? AND is_active = 1 LIMIT 25', [storeId]);
    }
    const cleanTerm = searchTerm.trim();
    // Check exact barcode first
    const exactBarcode = get('SELECT * FROM products WHERE store_id = ? AND barcode = ? AND is_active = 1', [storeId, cleanTerm]);
    if (exactBarcode) {
        return [exactBarcode];
    }
    // Partial search on name, hindi name, brand, or SKU
    const pattern = `%${cleanTerm}%`;
    return query(
        `SELECT * FROM products 
         WHERE store_id = ? AND is_active = 1 AND (name LIKE ? OR hindi_name LIKE ? OR brand LIKE ? OR sku LIKE ?)
         LIMIT 20`,
        [storeId, pattern, pattern, pattern, pattern]
    );
}

/**
 * Calculates item and invoice GST breakup according to Indian GST Rule 46
 * Store state vs Customer state determines CGST+SGST vs IGST
 */
function calculateCartTotals(storeId, items, customerId, overallDiscount = 0) {
    const store = get('SELECT state_code FROM stores WHERE id = ?', [storeId]);
    const storeState = store ? store.state_code : '07';
    
    let customerState = storeState;
    if (customerId) {
        const cust = get('SELECT state_code FROM customers WHERE id = ?', [customerId]);
        if (cust && cust.state_code) {
            customerState = cust.state_code;
        }
    }
    const isInterState = storeState !== customerState;

    let subtotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;
    const computedItems = [];

    for (const item of items) {
        const product = get('SELECT * FROM products WHERE id = ?', [item.productId]);
        if (!product) {
            throw new Error(`Product not found: ${item.productId}`);
        }

        const qty = parseFloat(item.quantity) || 1;
        const unitSellingPrice = item.unitPrice !== undefined ? parseFloat(item.unitPrice) : product.selling_price;
        const unitMrp = product.mrp;
        const itemDiscount = parseFloat(item.discountAmount) || 0;
        
        const lineGross = (unitSellingPrice * qty) - itemDiscount;
        const gstRate = product.gst_rate || 0;
        
        // Back-calculate taxable value if selling price is GST inclusive (Kirana standard in India)
        // Taxable = lineGross / (1 + (gstRate / 100))
        const taxableAmount = +(lineGross / (1 + (gstRate / 100))).toFixed(2);
        const taxAmount = +(lineGross - taxableAmount).toFixed(2);

        let cgst = 0, sgst = 0, igst = 0;
        if (isInterState) {
            igst = taxAmount;
        } else {
            cgst = +(taxAmount / 2).toFixed(2);
            sgst = +(taxAmount - cgst).toFixed(2);
        }

        subtotal += lineGross;
        cgstTotal += cgst;
        sgstTotal += sgst;
        igstTotal += igst;

        computedItems.push({
            productId: product.id,
            name: product.name,
            barcode: product.barcode,
            hsnCode: product.hsn_code,
            quantity: qty,
            unitMrp: unitMrp,
            unitSellingPrice: unitSellingPrice,
            purchaseCostSnapshot: product.purchase_price,
            discountAmount: itemDiscount,
            gstRate: gstRate,
            taxableAmount: taxableAmount,
            cgstAmount: cgst,
            sgstAmount: sgst,
            igstAmount: igst,
            totalAmount: lineGross
        });
    }

    const discountTotal = parseFloat(overallDiscount) || 0;
    const grandTotal = Math.max(0, +(subtotal - discountTotal).toFixed(2));
    const finalTaxable = +(grandTotal - (cgstTotal + sgstTotal + igstTotal)).toFixed(2);

    return {
        subtotal: +subtotal.toFixed(2),
        discountTotal: +discountTotal.toFixed(2),
        taxableAmount: finalTaxable,
        cgstTotal: +cgstTotal.toFixed(2),
        sgstTotal: +sgstTotal.toFixed(2),
        igstTotal: +igstTotal.toFixed(2),
        grandTotal: grandTotal,
        isInterState,
        items: computedItems
    };
}

/**
 * Execute Sale Checkout (Idempotent for offline sync safe synchronization)
 * Automatically deducts stock using FIFO batch rules
 * Updates cash register if cash payment is used
 */
function checkoutSale({ storeId, cashierId, customerId, clientTxId, items, payments, overallDiscount = 0, notes }) {
    if (!clientTxId) {
        throw new Error('client_tx_id is required for idempotent billing');
    }

    // IDEMPOTENCY CHECK (Rule 5: Duplicate offline sync must never create duplicate transactions)
    const existingSale = get('SELECT * FROM sales WHERE client_tx_id = ?', [clientTxId]);
    if (existingSale) {
        console.log(`[SHOPOS COUNTER] Idempotent duplicate intercepted: ${clientTxId}`);
        const saleItems = query('SELECT * FROM sale_items WHERE sale_id = ?', [existingSale.id]);
        const salePayments = query('SELECT * FROM payments WHERE sale_id = ?', [existingSale.id]);
        return {
            sale: existingSale,
            items: saleItems,
            payments: salePayments,
            idempotentDuplicate: true
        };
    }

    const totals = calculateCartTotals(storeId, items, customerId, overallDiscount);

    // Validate payment total
    const totalPaid = payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    if (Math.abs(totalPaid - totals.grandTotal) > 0.5) { // Allow minor roundoff (50 paise)
        throw new Error(`Payment mismatch: Paid ₹${totalPaid.toFixed(2)} does not match Grand Total ₹${totals.grandTotal.toFixed(2)}`);
    }

    return transaction(() => {
        const saleId = generateId();
        
        // Generate Consecutive Invoice Number: INV-STORECODE-YYYYMMDD-SEQ
        const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const todayCountRow = get(
            `SELECT COUNT(*) as count FROM sales WHERE store_id = ? AND date(completed_at) = date('now')`,
            [storeId]
        );
        const seq = String((todayCountRow ? todayCountRow.count : 0) + 1).padStart(4, '0');
        const store = get('SELECT store_code FROM stores WHERE id = ?', [storeId]);
        const invoiceNumber = `INV-${store ? store.store_code : 'STR'}-${dateStr}-${seq}`;

        // Insert Sale Record
        run(
            `INSERT INTO sales (id, store_id, cashier_id, customer_id, invoice_number, client_tx_id, subtotal, discount_total, taxable_amount, cgst_total, sgst_total, igst_total, grand_total, payment_status, billing_status, completed_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PAID', 'COMPLETED', CURRENT_TIMESTAMP)`,
            [
                saleId, storeId, cashierId, customerId || null, invoiceNumber, clientTxId,
                totals.subtotal, totals.discountTotal, totals.taxableAmount,
                totals.cgstTotal, totals.sgstTotal, totals.igstTotal, totals.grandTotal
            ]
        );

        // Process Sale Items and FIFO Stock Deduction (Rule 1: Completed sales update inventory reliably)
        for (const item of totals.items) {
            // Check current stock
            const prod = get('SELECT current_stock, name FROM products WHERE id = ?', [item.productId]);
            if (!prod) throw new Error(`Product ${item.productId} not found`);

            const stockBefore = prod.current_stock;
            const stockAfter = stockBefore - item.quantity;

            // Update product stock
            run('UPDATE products SET current_stock = ? WHERE id = ?', [stockAfter, item.productId]);

            // Pick oldest active batch (FIFO)
            const batch = get(
                `SELECT id, quantity_available FROM inventory_batches 
                 WHERE product_id = ? AND quantity_available > 0 
                 ORDER BY expiry_date ASC, created_at ASC LIMIT 1`,
                [item.productId]
            );
            const batchId = batch ? batch.id : null;
            if (batch) {
                const batchAvail = Math.max(0, batch.quantity_available - item.quantity);
                run('UPDATE inventory_batches SET quantity_available = ?, quantity_sold = quantity_sold + ? WHERE id = ?', [batchAvail, item.quantity, batch.id]);
            }

            // Insert Sale Item
            run(
                `INSERT INTO sale_items (id, sale_id, product_id, batch_id, quantity, unit_mrp, unit_selling_price, discount_amount, gst_rate, cgst_amount, sgst_amount, igst_amount, total_amount, purchase_cost_snapshot)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    generateId(), saleId, item.productId, batchId, item.quantity,
                    item.unitMrp, item.unitSellingPrice, item.discountAmount, item.gstRate,
                    item.cgstAmount, item.sgstAmount, item.igstAmount, item.totalAmount,
                    item.purchaseCostSnapshot
                ]
            );

            // Record Auditable Stock Movement
            run(
                `INSERT INTO stock_movements (id, store_id, product_id, batch_id, movement_type, quantity_delta, stock_before, stock_after, reference_id, notes, created_by)
                 VALUES (?, ?, ?, ?, 'SALE', ?, ?, ?, ?, ?, ?)`,
                [
                    generateId(), storeId, item.productId, batchId, -item.quantity,
                    stockBefore, stockAfter, invoiceNumber, `POS Sale Invoice ${invoiceNumber}`, cashierId
                ]
            );
        }

        // Process Payments
        let cashAmount = 0;
        for (const payment of payments) {
            const payId = generateId();
            const pMethod = payment.method; // 'CASH', 'UPI', 'CARD', 'CREDIT_KHATA'
            const pAmt = parseFloat(payment.amount);
            
            // Critical rule: UPI QR display is not proof of payment. Must be verified.
            const verStatus = (pMethod === 'UPI' && !payment.referenceId) ? 'PENDING_RECONCILIATION' : 'VERIFIED';

            run(
                `INSERT INTO payments (id, sale_id, payment_method, amount, reference_tx_id, verification_status)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [payId, saleId, pMethod, pAmt, payment.referenceId || null, verStatus]
            );

            if (pMethod === 'CASH') {
                cashAmount += pAmt;
            }

            // If Credit Khata payment, add entry to credit_ledger
            if (pMethod === 'CREDIT_KHATA' && customerId) {
                const cust = get('SELECT name FROM customers WHERE id = ?', [customerId]);
                const lastKhata = get('SELECT balance_after FROM credit_ledger WHERE party_id = ? ORDER BY created_at DESC LIMIT 1', [customerId]);
                const prevBal = lastKhata ? lastKhata.balance_after : 0;
                const newBal = prevBal + pAmt;
                run(
                    `INSERT INTO credit_ledger (id, store_id, party_type, party_id, party_name, transaction_type, amount, balance_after, reference_id, notes, recorded_by)
                     VALUES (?, ?, 'CUSTOMER', ?, ?, 'DEBIT', ?, ?, ?, ?, ?)`,
                    [generateId(), storeId, customerId, cust ? cust.name : 'Customer', pAmt, newBal, invoiceNumber, `Store credit purchase for ${invoiceNumber}`, cashierId]
                );
            }
        }

        // Update active CashVault session expected cash balance if cash was tendered
        if (cashAmount > 0) {
            run(
                `UPDATE cash_sessions 
                 SET expected_cash = expected_cash + ? 
                 WHERE store_id = ? AND status = 'OPEN'`,
                [cashAmount, storeId]
            );
        }

        // Update customer spend and loyalty points if customer attached
        if (customerId) {
            const pointsEarned = Math.floor(totals.grandTotal / 100); // 1 point per ₹100 spent
            run(
                `UPDATE customers 
                 SET total_spend = total_spend + ?, visit_count = visit_count + 1, loyalty_points = loyalty_points + ? 
                 WHERE id = ?`,
                [totals.grandTotal, pointsEarned, customerId]
            );
        }

        logAudit({
            storeId,
            userId: cashierId,
            actionType: 'SALE_COMPLETED',
            entityName: 'sales',
            entityId: saleId,
            payloadBefore: null,
            payloadAfter: { invoiceNumber, grandTotal: totals.grandTotal, itemsCount: items.length }
        });

        const createdSale = get('SELECT * FROM sales WHERE id = ?', [saleId]);
        return {
            sale: createdSale,
            items: totals.items,
            invoiceNumber
        };
    });
}

/**
 * Bill Cancellation with Permissions and Audit Logs (Rule 2: Cancelled bills create auditable stock & financial reversals)
 * Requires Owner or Store Manager authorization
 */
function cancelBill({ storeId, invoiceId, authorizedBy, reason }) {
    if (!reason || reason.trim().length < 5) {
        throw new Error('A detailed cancellation reason (at least 5 characters) is required for audit logs');
    }

    const sale = get('SELECT * FROM sales WHERE id = ? AND store_id = ?', [invoiceId, storeId]);
    if (!sale) throw new Error('Sale invoice not found');
    if (sale.billing_status === 'CANCELLED') throw new Error('Bill has already been cancelled');

    return transaction(() => {
        // Mark sale as cancelled
        run(
            `UPDATE sales 
             SET billing_status = 'CANCELLED', cancelled_at = CURRENT_TIMESTAMP, cancelled_by = ?, cancel_reason = ? 
             WHERE id = ?`,
            [authorizedBy, reason, invoiceId]
        );

        // Reversal of inventory stock movements
        const saleItems = query('SELECT * FROM sale_items WHERE sale_id = ?', [invoiceId]);
        for (const item of saleItems) {
            const prod = get('SELECT current_stock FROM products WHERE id = ?', [item.product_id]);
            if (prod) {
                const stockBefore = prod.current_stock;
                const stockAfter = stockBefore + item.quantity;
                run('UPDATE products SET current_stock = ? WHERE id = ?', [stockAfter, item.product_id]);

                // Restore batch if applicable
                if (item.batch_id) {
                    run('UPDATE inventory_batches SET quantity_available = quantity_available + ?, quantity_sold = quantity_sold - ? WHERE id = ?', [item.quantity, item.quantity, item.batch_id]);
                }

                // Log reversal movement
                run(
                    `INSERT INTO stock_movements (id, store_id, product_id, batch_id, movement_type, quantity_delta, stock_before, stock_after, reference_id, notes, created_by)
                     VALUES (?, ?, ?, ?, 'SALE_RETURN', ?, ?, ?, ?, ?, ?)`,
                    [
                        generateId(), storeId, item.product_id, item.batch_id, item.quantity,
                        stockBefore, stockAfter, sale.invoice_number, `Bill Cancellation Reversal for ${sale.invoice_number}: ${reason}`, authorizedBy
                    ]
                );
            }
        }

        // Reversal of CashVault expected cash if cash was paid
        const cashPayments = query(`SELECT amount FROM payments WHERE sale_id = ? AND payment_method = 'CASH'`, [invoiceId]);
        const totalCash = cashPayments.reduce((acc, p) => acc + p.amount, 0);
        if (totalCash > 0) {
            run(
                `UPDATE cash_sessions 
                 SET expected_cash = expected_cash - ? 
                 WHERE store_id = ? AND status = 'OPEN'`,
                [totalCash, storeId]
            );
        }

        // Reversal of Credit Khata if credit was used
        const creditPayments = query(`SELECT amount FROM payments WHERE sale_id = ? AND payment_method = 'CREDIT_KHATA'`, [invoiceId]);
        for (const cp of creditPayments) {
            if (sale.customer_id) {
                const cust = get('SELECT name FROM customers WHERE id = ?', [sale.customer_id]);
                const lastKhata = get('SELECT balance_after FROM credit_ledger WHERE party_id = ? ORDER BY created_at DESC LIMIT 1', [sale.customer_id]);
                const prevBal = lastKhata ? lastKhata.balance_after : 0;
                const newBal = prevBal - cp.amount;
                run(
                    `INSERT INTO credit_ledger (id, store_id, party_type, party_id, party_name, transaction_type, amount, balance_after, reference_id, notes, recorded_by)
                     VALUES (?, ?, 'CUSTOMER', ?, ?, 'CREDIT', ?, ?, ?, ?, ?)`,
                    [generateId(), storeId, sale.customer_id, cust ? cust.name : 'Customer', cp.amount, newBal, sale.invoice_number, `Bill Cancellation Khata Reversal for ${sale.invoice_number}`, authorizedBy]
                );
            }
        }

        logAudit({
            storeId,
            userId: authorizedBy,
            actionType: 'BILL_CANCELLED',
            entityName: 'sales',
            entityId: invoiceId,
            payloadBefore: { grandTotal: sale.grand_total, status: 'COMPLETED' },
            payloadAfter: { status: 'CANCELLED', reason }
        });

        return {
            success: true,
            invoiceNumber: sale.invoice_number,
            status: 'CANCELLED',
            reversalRecorded: true
        };
    });
}

module.exports = {
    searchProducts,
    calculateCartTotals,
    checkoutSale,
    cancelBill
};
