// SHOPOS Innovation 03: Expiry Rescue Engine
// Proactive detection of near-expiry inventory batches, automated clearance markdown suggestions,
// and supplier return dispatch workflows.

const { get, query, run, transaction, generateId } = require('../../database/db');
const { logAudit } = require('../../middleware/audit');

function getExpiryRescueCandidates(storeId, daysThreshold = 45) {
    const batches = query(
        `SELECT ib.*, p.name AS product_name, p.barcode, p.mrp, p.selling_price, p.category,
                CAST((julianday(ib.expiry_date) - julianday('now')) AS INTEGER) AS days_until_expiry,
                ROUND(ib.quantity_available * ib.purchase_cost, 2) AS at_risk_value
         FROM inventory_batches ib
         JOIN products p ON ib.product_id = p.id
         WHERE p.store_id = ? AND ib.quantity_available > 0
         AND ib.expiry_date <= date('now', '+' || ? || ' days')
         ORDER BY days_until_expiry ASC`,
        [storeId, daysThreshold]
    );

    return batches.map(b => {
        let suggestedDiscountPercent = 10;
        let recommendedStrategy = 'EARLY_MARKDOWN';

        if (b.days_until_expiry <= 15) {
            suggestedDiscountPercent = 25;
            recommendedStrategy = 'URGENT_CLEARANCE_OR_SUPPLIER_RETURN';
        } else if (b.days_until_expiry <= 30) {
            suggestedDiscountPercent = 15;
            recommendedStrategy = 'PROMOTIONAL_BUNDLING';
        }

        const discountedSellingPrice = +(b.selling_price * (1 - (suggestedDiscountPercent / 100))).toFixed(2);
        const projectedRecovery = +(discountedSellingPrice * b.quantity_available).toFixed(2);

        return {
            batchId: b.id,
            productName: b.product_name,
            barcode: b.barcode,
            batchNumber: b.batch_number,
            expiryDate: b.expiry_date,
            daysUntilExpiry: b.days_until_expiry,
            quantityAvailable: b.quantity_available,
            purchaseCost: b.purchase_cost,
            atRiskValue: b.at_risk_value,
            suggestedDiscountPercent,
            discountedSellingPrice,
            projectedRecovery,
            recommendedStrategy
        };
    });
}

function applyRescueMarkdown({ storeId, batchId, discountPercent, authorizedBy }) {
    const batch = get(
        `SELECT ib.*, p.selling_price, p.name FROM inventory_batches ib 
         JOIN products p ON ib.product_id = p.id 
         WHERE ib.id = ? AND p.store_id = ?`,
        [batchId, storeId]
    );
    if (!batch) throw new Error('Inventory batch not found');

    return transaction(() => {
        run(`UPDATE inventory_batches SET status = 'RESCUED' WHERE id = ?`, [batchId]);

        logAudit({
            storeId,
            userId: authorizedBy,
            actionType: 'EXPIRY_MARKDOWN_APPLIED',
            entityName: 'inventory_batches',
            entityId: batchId,
            payloadBefore: { status: batch.status, originalPrice: batch.selling_price },
            payloadAfter: { status: 'RESCUED', discountPercent }
        });

        return {
            batchId,
            productName: batch.name,
            status: 'RESCUED',
            discountApplied: discountPercent
        };
    });
}

module.exports = {
    getExpiryRescueCandidates,
    applyRescueMarkdown
};
