// SHOPOS Module 10: Shop Health Engine
// Daily/Weekly business pulse, 0-100 store health scorecard, and actionable recommendations.

const { get, query } = require('../database/db');
const { getProfitAnalysis } = require('./profit');

function getShopHealthReport(storeId) {
    // 1. Sales & Profit metrics
    const profitData = getProfitAnalysis(storeId);
    
    // 2. Inventory Health
    const lowStockCountRow = get(
        `SELECT COUNT(*) AS count FROM products WHERE store_id = ? AND current_stock <= min_stock_alert AND is_active = 1`,
        [storeId]
    );
    const lowStockCount = lowStockCountRow ? lowStockCountRow.count : 0;

    // 3. Expiry Risks (Batches expiring within 30 days)
    const expiryRiskRow = get(
        `SELECT COUNT(*) AS count, COALESCE(SUM(quantity_available * purchase_cost), 0) AS value_at_risk
         FROM inventory_batches ib
         JOIN products p ON ib.product_id = p.id
         WHERE p.store_id = ? AND ib.quantity_available > 0
         AND ib.expiry_date <= date('now', '+30 days')`,
        [storeId]
    );
    const expiryRiskCount = expiryRiskRow ? expiryRiskRow.count : 0;
    const expiryValueAtRisk = expiryRiskRow ? +expiryRiskRow.value_at_risk.toFixed(2) : 0;

    // 4. Cash Vault Health
    const activeSession = get(
        `SELECT * FROM cash_sessions WHERE store_id = ? AND status = 'OPEN'`,
        [storeId]
    );
    const lastClosedSession = get(
        `SELECT * FROM cash_sessions WHERE store_id = ? AND status = 'CLOSED' ORDER BY closed_at DESC LIMIT 1`,
        [storeId]
    );
    const lastCashMismatch = lastClosedSession ? lastClosedSession.cash_difference || 0 : 0;

    // 5. Smart Credit Ledger: Pending Supplier Payables
    const supplierDuesRow = get(
        `SELECT COALESCE(SUM(balance_after), 0) AS total_supplier_dues
         FROM credit_ledger
         WHERE store_id = ? AND party_type = 'SUPPLIER'
         AND id IN (
             SELECT id FROM (
                 SELECT id, party_id, MAX(created_at) FROM credit_ledger 
                 WHERE store_id = ? AND party_type = 'SUPPLIER' 
                 GROUP BY party_id
             )
         )`,
        [storeId, storeId]
    );
    const totalSupplierDues = supplierDuesRow ? +supplierDuesRow.total_supplier_dues.toFixed(2) : 0;

    // 6. Calculate Composite Shop Health Score (0 to 100)
    let score = 100;
    if (lowStockCount > 0) score -= Math.min(25, lowStockCount * 5); // up to 25 pts off
    if (expiryRiskCount > 0) score -= Math.min(20, expiryRiskCount * 10); // up to 20 pts off
    if (Math.abs(lastCashMismatch) > 50) score -= 15; // cash mismatch penalty
    if (profitData.statement.grossMarginPercent < 10) score -= 15; // thin margin penalty
    if (score < 10) score = 10;

    // 7. Generate Concrete, Actionable Recommendations
    const recommendations = [];
    if (lowStockCount > 0) {
        recommendations.push({
            category: 'INVENTORY',
            urgency: 'HIGH',
            title: `${lowStockCount} Fast-Moving Items Under Reorder Threshold`,
            action: 'Generate SmartBuy Purchase Order to avoid weekend stockout in staples/oils.'
        });
    }
    if (expiryRiskCount > 0) {
        recommendations.push({
            category: 'EXPIRY_RESCUE',
            urgency: 'HIGH',
            title: `₹${expiryValueAtRisk} Inventory Expiring Within 30 Days`,
            action: 'Trigger Expiry Rescue 15% markdown campaign or dispatch supplier return.'
        });
    }
    if (Math.abs(lastCashMismatch) > 10) {
        recommendations.push({
            category: 'CASHVAULT',
            urgency: 'MEDIUM',
            title: `Previous Drawer Closed with ₹${lastCashMismatch} Variance`,
            action: 'Audit midday cash receipts and cashier change drawer.'
        });
    }
    if (totalSupplierDues > 0) {
        recommendations.push({
            category: 'CREDIT_LEDGER',
            urgency: 'MEDIUM',
            title: `Pending Wholesaler Payables: ₹${totalSupplierDues}`,
            action: 'Schedule supplier payment settlements before credit term cutoff.'
        });
    }

    return {
        scorecard: {
            healthScore: Math.round(score),
            healthRating: score >= 85 ? 'EXCELLENT' : score >= 70 ? 'GOOD' : 'ATTENTION_NEEDED',
            todayRevenue: profitData.statement.totalRevenue,
            grossProfit: profitData.statement.grossProfit,
            grossMarginPercent: profitData.statement.grossMarginPercent,
            lowStockCount,
            expiryRiskCount,
            expiryValueAtRisk,
            totalSupplierDues,
            cashDrawerStatus: activeSession ? 'OPEN' : 'CLOSED',
            lastCashMismatch
        },
        recommendations
    };
}

module.exports = {
    getShopHealthReport
};
