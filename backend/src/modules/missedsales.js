// SHOPOS Module 12: Missed Sales Intelligence Engine
// Captures unfulfilled customer demand (stockouts or unstocked products).
// RULE: Do not assume every unavailable product request would have resulted in a sale (uses conservative conversion modeling).

const { get, query, run, generateId } = require('../database/db');
const { logAudit } = require('../middleware/audit');

const ESTIMATED_CONVERSION_RATE = 0.65; // Conservative Kirana conversion model (65%)

function recordMissedSale({ storeId, productName, barcode, requestedQuantity = 1, customerPhone, lostReason, loggedBy }) {
    const id = generateId();
    run(
        `INSERT INTO missed_sales (id, store_id, product_name, barcode, requested_quantity, customer_phone, lost_sale_reason, logged_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, storeId, productName, barcode || null, requestedQuantity, customerPhone || null, lostReason || 'STOCKOUT', loggedBy]
    );

    logAudit({
        storeId,
        userId: loggedBy,
        actionType: 'MISSED_SALE_RECORDED',
        entityName: 'missed_sales',
        entityId: id,
        payloadBefore: null,
        payloadAfter: { productName, requestedQuantity, lostReason }
    });

    return { id, productName, requestedQuantity, lostReason };
}

function getMissedSalesAnalytics(storeId) {
    const rows = query(
        `SELECT product_name, barcode, lost_sale_reason,
                COUNT(*) AS request_count,
                SUM(requested_quantity) AS total_units_requested
         FROM missed_sales
         WHERE store_id = ?
         GROUP BY product_name, lost_sale_reason
         ORDER BY request_count DESC`,
        [storeId]
    );

    return rows.map(r => {
        const estimatedRealizedUnits = Math.round(r.total_units_requested * ESTIMATED_CONVERSION_RATE);
        return {
            productName: r.product_name,
            barcode: r.barcode,
            lostSaleReason: r.lost_sale_reason,
            requestCount: r.request_count,
            totalUnitsRequested: r.total_units_requested,
            estimatedRealizedUnits,
            conversionFactor: `${Math.round(ESTIMATED_CONVERSION_RATE * 100)}% (conservativeKirana model)`,
            recommendation: r.request_count >= 3 ? 'Consider adding to permanent store catalog or increasing safety stock.' : 'Monitor demand trend.'
        };
    });
}

module.exports = {
    recordMissedSale,
    getMissedSalesAnalytics
};
