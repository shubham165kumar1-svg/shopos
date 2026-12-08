// SHOPOS Module 02: Inventory Engine
// Real-time stock positions, FIFO batch tracking, reorder point calculations,
// valuation (FIFO / Weighted Avg), and gross margin analytics.

const { get, query, run, transaction, generateId } = require('../database/db');
const { logAudit } = require('../middleware/audit');

/**
 * List products with real-time stock, batch status, and calculated margins
 */
function getProducts(storeId, filters = {}) {
    let sql = `SELECT p.*, 
               ROUND(((p.selling_price - p.purchase_price) / p.selling_price) * 100, 2) AS gross_margin_percent,
               ROUND((p.current_stock * p.purchase_price), 2) AS stock_valuation
               FROM products p
               WHERE p.store_id = ? AND p.is_active = 1`;
    const params = [storeId];

    if (filters.category) {
        sql += ' AND p.category = ?';
        params.push(filters.category);
    }
    if (filters.lowStockOnly) {
        sql += ' AND p.current_stock <= p.min_stock_alert';
    }
    sql += ' ORDER BY p.name ASC';

    const products = query(sql, params);
    
    // Attach batch details if needed
    for (const p of products) {
        p.batches = query('SELECT * FROM inventory_batches WHERE product_id = ? ORDER BY expiry_date ASC', [p.id]);
    }
    return products;
}

/**
 * Add or Update a product in the catalogue
 */
function saveProduct(storeId, productData, userId) {
    const isNew = !productData.id;
    const productId = productData.id || generateId();

    const gstRate = parseFloat(productData.gst_rate) || 0;
    const purchasePrice = parseFloat(productData.purchase_price) || 0;
    const mrp = parseFloat(productData.mrp) || 0;
    const sellingPrice = parseFloat(productData.selling_price) || 0;
    const minAlert = parseFloat(productData.min_stock_alert) || 5;
    const safetyStock = parseFloat(productData.safety_stock) || 10;
    const leadTime = parseInt(productData.lead_time_days) || 3;
    const initialStock = parseFloat(productData.current_stock) || 0;

    return transaction(() => {
        if (isNew) {
            // Check barcode collision in this store
            const existing = get('SELECT id FROM products WHERE store_id = ? AND barcode = ?', [storeId, productData.barcode]);
            if (existing) {
                throw new Error(`Product with barcode ${productData.barcode} already exists in this store`);
            }

            run(
                `INSERT INTO products (id, store_id, sku, barcode, name, hindi_name, category, brand, unit, hsn_code, gst_rate, purchase_price, mrp, selling_price, min_stock_alert, safety_stock, lead_time_days, current_stock, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                [
                    productId, storeId, productData.sku, productData.barcode, productData.name,
                    productData.hindi_name || null, productData.category, productData.brand,
                    productData.unit || 'PCS', productData.hsn_code, gstRate, purchasePrice,
                    mrp, sellingPrice, minAlert, safetyStock, leadTime, initialStock
                ]
            );

            // Create initial batch if initial stock > 0
            if (initialStock > 0) {
                const batchId = generateId();
                const expDate = productData.expiry_date || '2028-12-31';
                run(
                    `INSERT INTO inventory_batches (id, product_id, batch_number, expiry_date, purchase_cost, quantity_available, quantity_sold, status)
                     VALUES (?, ?, ?, ?, ?, ?, 0.0, 'ACTIVE')`,
                    [batchId, productId, 'BCH-INIT-' + Math.floor(1000 + Math.random() * 9000), expDate, purchasePrice, initialStock]
                );
                // Record stock movement
                run(
                    `INSERT INTO stock_movements (id, store_id, product_id, batch_id, movement_type, quantity_delta, stock_before, stock_after, reference_id, notes, created_by)
                     VALUES (?, ?, ?, ?, 'PHYSICAL_ADJUSTMENT', ?, 0, ?, 'OPENING_STOCK', 'Initial catalogue opening stock', ?)`,
                    [generateId(), storeId, productId, batchId, initialStock, initialStock, userId]
                );
            }
        } else {
            run(
                `UPDATE products 
                 SET sku = ?, barcode = ?, name = ?, hindi_name = ?, category = ?, brand = ?, unit = ?, hsn_code = ?, gst_rate = ?, purchase_price = ?, mrp = ?, selling_price = ?, min_stock_alert = ?, safety_stock = ?, lead_time_days = ?
                 WHERE id = ? AND store_id = ?`,
                [
                    productData.sku, productData.barcode, productData.name, productData.hindi_name || null,
                    productData.category, productData.brand, productData.unit || 'PCS', productData.hsn_code,
                    gstRate, purchasePrice, mrp, sellingPrice, minAlert, safetyStock, leadTime,
                    productId, storeId
                ]
            );
        }

        logAudit({
            storeId,
            userId,
            actionType: isNew ? 'PRODUCT_CREATED' : 'PRODUCT_UPDATED',
            entityName: 'products',
            entityId: productId,
            payloadBefore: null,
            payloadAfter: { name: productData.name, barcode: productData.barcode, sellingPrice }
        });

        return get('SELECT * FROM products WHERE id = ?', [productId]);
    });
}

/**
 * Calculate Reorder Point Formula:
 * Reorder Point = Average Daily Sales * Supplier Lead Time + Safety Stock
 */
function calculateReorderPoints(storeId) {
    const products = query('SELECT * FROM products WHERE store_id = ? AND is_active = 1', [storeId]);
    const reorderSuggestions = [];

    for (const prod of products) {
        // Calculate average daily sales over the last 30 days
        const sales30dRow = get(
            `SELECT COALESCE(SUM(si.quantity), 0) AS total_sold_30d
             FROM sale_items si
             JOIN sales s ON si.sale_id = s.id
             WHERE si.product_id = ? AND s.billing_status = 'COMPLETED'
             AND s.completed_at >= datetime('now', '-30 days')`,
            [prod.id]
        );
        const totalSold = sales30dRow ? sales30dRow.total_sold_30d : 0;
        const averageDailySales = +(totalSold / 30).toFixed(2);
        
        // Reorder Point Formula
        const calculatedRop = +((averageDailySales * prod.lead_time_days) + prod.safety_stock).toFixed(2);
        const isBelowRop = prod.current_stock <= Math.max(calculatedRop, prod.min_stock_alert);
        const recommendedReorderQty = isBelowRop ? Math.ceil(Math.max((calculatedRop * 2) - prod.current_stock, prod.safety_stock)) : 0;

        reorderSuggestions.push({
            productId: prod.id,
            name: prod.name,
            barcode: prod.barcode,
            currentStock: prod.current_stock,
            averageDailySales,
            leadTimeDays: prod.lead_time_days,
            safetyStock: prod.safety_stock,
            reorderPoint: calculatedRop,
            isBelowRop,
            recommendedReorderQty
        });
    }
    return reorderSuggestions;
}

/**
 * Physical stock adjustment / counting (Audited)
 */
function recordStockAdjustment({ storeId, productId, batchId, physicalCount, reason, userId }) {
    const prod = get('SELECT * FROM products WHERE id = ? AND store_id = ?', [productId, storeId]);
    if (!prod) throw new Error('Product not found');

    const stockBefore = prod.current_stock;
    const delta = physicalCount - stockBefore;

    return transaction(() => {
        run('UPDATE products SET current_stock = ? WHERE id = ?', [physicalCount, productId]);

        const refId = 'ADJ-' + Date.now();
        run(
            `INSERT INTO stock_movements (id, store_id, product_id, batch_id, movement_type, quantity_delta, stock_before, stock_after, reference_id, notes, created_by)
             VALUES (?, ?, ?, ?, 'PHYSICAL_ADJUSTMENT', ?, ?, ?, ?, ?, ?)`,
            [generateId(), storeId, productId, batchId || null, delta, stockBefore, physicalCount, refId, reason, userId]
        );

        logAudit({
            storeId,
            userId,
            actionType: 'STOCK_ADJUSTMENT',
            entityName: 'products',
            entityId: productId,
            payloadBefore: { stock: stockBefore },
            payloadAfter: { stock: physicalCount, delta, reason }
        });

        return {
            productId,
            stockBefore,
            stockAfter: physicalCount,
            delta,
            referenceId: refId
        };
    });
}

module.exports = {
    getProducts,
    saveProduct,
    calculateReorderPoints,
    recordStockAdjustment
};
