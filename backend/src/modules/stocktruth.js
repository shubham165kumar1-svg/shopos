// SHOPOS Module 06: StockTruth Inventory Investigation Engine
// Discrepancy detection, barcode-driven physical stock counts, and objective audit trails.
// RULE: Never automatically accuse employees or fabricate explanations.

const { get, query, run, transaction, generateId } = require('../database/db');
const { logAudit } = require('../middleware/audit');

/**
 * Identify stock discrepancies between system records and physical counts
 */
function logDiscrepancy({ storeId, productId, physicalCount, recordedBy }) {
    const product = get('SELECT * FROM products WHERE id = ? AND store_id = ?', [productId, storeId]);
    if (!product) throw new Error('Product not found');

    const systemStock = product.current_stock;
    const variance = +(physicalCount - systemStock).toFixed(2);

    // Analyze objective historical data for plausible causes
    let plausibleCause = 'AUDIT_PENDING';
    if (variance < 0) {
        // Check recent returns or damaged goods recorded
        const recentMovements = query(
            `SELECT movement_type, quantity_delta, created_at FROM stock_movements 
             WHERE product_id = ? AND store_id = ? AND created_at >= datetime('now', '-7 days')`,
            [productId, storeId]
        );
        if (recentMovements.some(m => m.movement_type === 'DAMAGE')) {
            plausibleCause = 'RECORDED_DAMAGE_CORRELATION';
        } else {
            plausibleCause = 'UNRECORDED_SHRINKAGE_OR_DISPOSAL';
        }
    } else if (variance > 0) {
        plausibleCause = 'UNRECORDED_RECEIPT_OR_BARCODE_MISSCAN';
    }

    const discrepancyId = generateId();
    run(
        `INSERT INTO stock_discrepancies (id, store_id, product_id, system_stock, physical_count, variance, investigation_status, plausible_cause, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)`,
        [discrepancyId, storeId, productId, systemStock, physicalCount, variance, plausibleCause, recordedBy]
    );

    logAudit({
        storeId,
        userId: recordedBy,
        actionType: 'STOCK_DISCREPANCY_LOGGED',
        entityName: 'stock_discrepancies',
        entityId: discrepancyId,
        payloadBefore: { systemStock },
        payloadAfter: { physicalCount, variance, plausibleCause }
    });

    return {
        discrepancyId,
        productId,
        productName: product.name,
        systemStock,
        physicalCount,
        variance,
        plausibleCause,
        neutralAuditStatement: `Recorded variance of ${variance > 0 ? '+' : ''}${variance} units. System flagged for factual verification.`
    };
}

function getDiscrepancies(storeId) {
    return query(
        `SELECT sd.*, p.name AS product_name, p.barcode, p.sku
         FROM stock_discrepancies sd
         JOIN products p ON sd.product_id = p.id
         WHERE sd.store_id = ?
         ORDER BY sd.created_at DESC`,
        [storeId]
    );
}

module.exports = {
    logDiscrepancy,
    getDiscrepancies
};
