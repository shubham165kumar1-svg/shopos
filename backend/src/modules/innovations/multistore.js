// SHOPOS Innovation 04: Multi-Store Control Engine
// Multi-branch visibility, consolidated organization sales rollups, and inter-store stock transfers.

const { get, query, run, transaction, generateId } = require('../../database/db');
const { logAudit } = require('../../middleware/audit');

function getOrganizationStores(organizationId) {
    const stores = query(
        `SELECT s.*, 
                COALESCE((SELECT COUNT(*) FROM products p WHERE p.store_id = s.id AND p.is_active = 1), 0) AS active_products_count,
                COALESCE((SELECT SUM(current_stock * purchase_price) FROM products p WHERE p.store_id = s.id AND p.is_active = 1), 0) AS total_inventory_value
         FROM stores s
         WHERE s.organization_id = ? AND s.is_active = 1`,
        [organizationId]
    );

    // Attach today sales per store
    for (const store of stores) {
        const salesRow = get(
            `SELECT COALESCE(SUM(grand_total), 0) AS today_sales, COUNT(*) AS today_bills
             FROM sales WHERE store_id = ? AND date(completed_at) = date('now') AND billing_status = 'COMPLETED'`,
            [store.id]
        );
        store.todaySales = salesRow ? +salesRow.today_sales.toFixed(2) : 0;
        store.todayBills = salesRow ? salesRow.today_bills : 0;
    }

    return stores;
}

function transferStockBetweenStores({ fromStoreId, toStoreId, productId, quantity, authorizedBy, notes }) {
    if (fromStoreId === toStoreId) {
        throw new Error('Source and destination stores cannot be identical');
    }
    const transferQty = parseFloat(quantity);
    if (isNaN(transferQty) || transferQty <= 0) {
        throw new Error('Valid transfer quantity is required');
    }

    const sourceProd = get('SELECT * FROM products WHERE id = ? AND store_id = ?', [productId, fromStoreId]);
    if (!sourceProd) throw new Error('Product not found in source store');
    if (sourceProd.current_stock < transferQty) {
        throw new Error(`Insufficient stock in source store. Available: ${sourceProd.current_stock}, Requested: ${transferQty}`);
    }

    return transaction(() => {
        // Find matching product by barcode in destination store
        let destProd = get('SELECT * FROM products WHERE store_id = ? AND barcode = ?', [toStoreId, sourceProd.barcode]);
        if (!destProd) {
            // Replicate product into destination branch
            const newProdId = generateId();
            run(
                `INSERT INTO products (id, store_id, sku, barcode, name, hindi_name, category, brand, unit, hsn_code, gst_rate, purchase_price, mrp, selling_price, min_stock_alert, safety_stock, lead_time_days, current_stock, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0.0, 1)`,
                [
                    newProdId, toStoreId, sourceProd.sku, sourceProd.barcode, sourceProd.name,
                    sourceProd.hindi_name, sourceProd.category, sourceProd.brand, sourceProd.unit,
                    sourceProd.hsn_code, sourceProd.gst_rate, sourceProd.purchase_price,
                    sourceProd.mrp, sourceProd.selling_price, sourceProd.min_stock_alert,
                    sourceProd.safety_stock, sourceProd.lead_time_days
                ]
            );
            destProd = get('SELECT * FROM products WHERE id = ?', [newProdId]);
        }

        // Deduct from source store
        const srcBefore = sourceProd.current_stock;
        const srcAfter = srcBefore - transferQty;
        run('UPDATE products SET current_stock = ? WHERE id = ?', [srcAfter, sourceProd.id]);

        const transferRef = `XFR-${Date.now()}`;
        run(
            `INSERT INTO stock_movements (id, store_id, product_id, batch_id, movement_type, quantity_delta, stock_before, stock_after, reference_id, notes, created_by)
             VALUES (?, ?, ?, NULL, 'TRANSFER_OUT', ?, ?, ?, ?, ?, ?)`,
            [generateId(), fromStoreId, sourceProd.id, -transferQty, srcBefore, srcAfter, transferRef, `Transfer to store ${toStoreId}: ${notes || ''}`, authorizedBy]
        );

        // Add to destination store
        const dstBefore = destProd.current_stock;
        const dstAfter = dstBefore + transferQty;
        run('UPDATE products SET current_stock = ? WHERE id = ?', [dstAfter, destProd.id]);

        run(
            `INSERT INTO stock_movements (id, store_id, product_id, batch_id, movement_type, quantity_delta, stock_before, stock_after, reference_id, notes, created_by)
             VALUES (?, ?, ?, NULL, 'TRANSFER_IN', ?, ?, ?, ?, ?, ?)`,
            [generateId(), toStoreId, destProd.id, transferQty, dstBefore, dstAfter, transferRef, `Transfer from store ${fromStoreId}: ${notes || ''}`, authorizedBy]
        );

        logAudit({
            storeId: fromStoreId,
            userId: authorizedBy,
            actionType: 'STOCK_TRANSFER_EXECUTED',
            entityName: 'products',
            entityId: sourceProd.id,
            payloadBefore: { sourceStock: srcBefore },
            payloadAfter: { destinationStoreId: toStoreId, transferredQty: transferQty, reference: transferRef }
        });

        return {
            transferRef,
            fromStoreId,
            toStoreId,
            productName: sourceProd.name,
            quantity: transferQty,
            sourceRemainingStock: srcAfter,
            destNewStock: dstAfter
        };
    });
}

module.exports = {
    getOrganizationStores,
    transferStockBetweenStores
};
