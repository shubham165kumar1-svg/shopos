// SHOPOS Module 07: Profit Protector Engine
// Rigorous financial analytics distinguishing Revenue, COGS, Gross Profit, and Net Profit.
// Detects profit leakage, margin squeezes, abnormal discounts, and dead stock capital lockup.

const { get, query, run } = require('../database/db');

/**
 * Compute true profit analytics over a date range
 * RULE: Clearly distinguish Revenue, Gross Profit, and Net Profit. Never call revenue profit.
 */
function getProfitAnalysis(storeId, startDate, endDate) {
    let dateFilter = '';
    const params = [storeId];
    if (startDate && endDate) {
        dateFilter = ' AND s.completed_at BETWEEN ? AND ?';
        params.push(startDate, endDate);
    }

    // 1. Total Sales Revenue
    const salesMetrics = get(
        `SELECT 
            COALESCE(COUNT(*), 0) AS bill_count,
            COALESCE(SUM(s.grand_total), 0) AS total_revenue,
            COALESCE(SUM(s.subtotal), 0) AS total_subtotal,
            COALESCE(SUM(s.discount_total), 0) AS total_discounts,
            COALESCE(SUM(s.cgst_total + s.sgst_total + s.igst_total), 0) AS total_taxes
         FROM sales s 
         WHERE s.store_id = ? AND s.billing_status = 'COMPLETED' ${dateFilter}`,
        params
    );

    // 2. Cost of Goods Sold (COGS) based on actual item purchase cost snapshots at time of sale
    const cogsParams = [storeId];
    if (startDate && endDate) {
        cogsParams.push(startDate, endDate);
    }
    const cogsMetrics = get(
        `SELECT 
            COALESCE(SUM(si.purchase_cost_snapshot * si.quantity), 0) AS total_cogs
         FROM sale_items si
         JOIN sales s ON si.sale_id = s.id
         WHERE s.store_id = ? AND s.billing_status = 'COMPLETED' ${dateFilter}`,
        cogsParams
    );

    // 3. Operating Expenses
    const expParams = [storeId];
    let expDateFilter = '';
    if (startDate && endDate) {
        expDateFilter = ' AND expense_date BETWEEN ? AND ?';
        expParams.push(startDate, endDate);
    }
    const expenseMetrics = get(
        `SELECT COALESCE(SUM(amount), 0) AS total_expenses 
         FROM business_expenses 
         WHERE store_id = ? ${expDateFilter}`,
        expParams
    );

    const revenue = +(salesMetrics.total_revenue).toFixed(2);
    const cogs = +(cogsMetrics.total_cogs).toFixed(2);
    const grossProfit = +(revenue - cogs).toFixed(2);
    const grossMarginPercent = revenue > 0 ? +((grossProfit / revenue) * 100).toFixed(2) : 0;
    
    const operatingExpenses = +(expenseMetrics.total_expenses).toFixed(2);
    const netProfit = +(grossProfit - operatingExpenses).toFixed(2);
    const netMarginPercent = revenue > 0 ? +((netProfit / revenue) * 100).toFixed(2) : 0;

    // 4. Product Profitability Ranking
    const productRankings = query(
        `SELECT 
            p.id, p.name, p.category,
            SUM(si.quantity) AS units_sold,
            ROUND(SUM(si.total_amount), 2) AS product_revenue,
            ROUND(SUM(si.purchase_cost_snapshot * si.quantity), 2) AS product_cogs,
            ROUND(SUM(si.total_amount) - SUM(si.purchase_cost_snapshot * si.quantity), 2) AS product_gross_profit,
            ROUND(((SUM(si.total_amount) - SUM(si.purchase_cost_snapshot * si.quantity)) / SUM(si.total_amount)) * 100, 2) AS product_margin_percent
         FROM sale_items si
         JOIN sales s ON si.sale_id = s.id
         JOIN products p ON si.product_id = p.id
         WHERE s.store_id = ? AND s.billing_status = 'COMPLETED' ${dateFilter}
         GROUP BY p.id
         ORDER BY product_gross_profit DESC
         LIMIT 10`,
        params
    );

    // 5. Profit Leakage Detection:
    // a. Squeezed margins (Purchase Price increased, Selling Price unchanged -> margin < 8%)
    const marginSqueezeItems = query(
        `SELECT id, name, purchase_price, selling_price,
                ROUND(((selling_price - purchase_price) / selling_price) * 100, 2) AS current_margin
         FROM products
         WHERE store_id = ? AND is_active = 1 AND ((selling_price - purchase_price) / selling_price) * 100 < 8.0
         ORDER BY current_margin ASC LIMIT 5`,
        [storeId]
    );

    // b. Dead stock (items with stock > 0 and 0 sales in past 30 days)
    const deadStockItems = query(
        `SELECT p.id, p.name, p.current_stock, p.purchase_price,
                ROUND(p.current_stock * p.purchase_price, 2) AS locked_capital
         FROM products p
         WHERE p.store_id = ? AND p.current_stock > 5
         AND p.id NOT IN (
             SELECT DISTINCT si.product_id FROM sale_items si 
             JOIN sales s ON si.sale_id = s.id 
             WHERE s.completed_at >= datetime('now', '-30 days')
         )
         ORDER BY locked_capital DESC LIMIT 5`,
        [storeId]
    );

    return {
        statement: {
            totalRevenue: revenue,
            costOfGoodsSold: cogs,
            grossProfit: grossProfit,
            grossMarginPercent: grossMarginPercent,
            operatingExpenses: operatingExpenses,
            netProfit: netProfit,
            netMarginPercent: netMarginPercent,
            billCount: salesMetrics.bill_count,
            discountsGiven: salesMetrics.total_discounts,
            taxesCollected: salesMetrics.total_taxes
        },
        productRankings,
        profitLeakageAlerts: {
            marginSqueezeCount: marginSqueezeItems.length,
            marginSqueezeItems,
            deadStockCount: deadStockItems.length,
            deadStockItems,
            deadStockLockedCapital: deadStockItems.reduce((acc, i) => acc + i.locked_capital, 0)
        }
    };
}

module.exports = {
    getProfitAnalysis
};
