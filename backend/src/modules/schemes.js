// SHOPOS Module 08: Scheme Intelligence Engine
// Evaluates BOGO, tiered volume, and wholesale free-goods trade promotions.
// Calculates real effective unit cost and monitors promotional expiry dates.

const { get, query, run, generateId } = require('../database/db');

function getActiveSchemes(storeId) {
    return query(
        `SELECT sc.*, s.company_name AS supplier_name, s.supplier_code, p.name AS product_name, p.purchase_price
         FROM schemes sc
         JOIN suppliers s ON sc.supplier_id = s.id
         LEFT JOIN products p ON sc.product_barcode = p.barcode AND p.store_id = s.store_id
         WHERE s.store_id = ? AND sc.is_active = 1
         ORDER BY sc.valid_until ASC`,
        [storeId]
    );
}

/**
 * Calculate effective unit cost under a scheme
 */
function evaluateSchemeUnitCost(baseWholesalePrice, scheme) {
    if (!scheme) return baseWholesalePrice;

    if (scheme.scheme_type === 'BUY_X_GET_Y') {
        const totalUnits = scheme.buy_quantity + (scheme.free_quantity || 0);
        const totalCost = scheme.buy_quantity * baseWholesalePrice;
        const effectiveUnitCost = +(totalCost / totalUnits).toFixed(2);
        const savingsPerUnit = +(baseWholesalePrice - effectiveUnitCost).toFixed(2);
        const savingsPercent = +((savingsPerUnit / baseWholesalePrice) * 100).toFixed(1);

        return {
            effectiveUnitCost,
            savingsPerUnit,
            savingsPercent,
            explanation: `Pay for ${scheme.buy_quantity} units, receive ${totalUnits} units. Effective cost drops from ₹${baseWholesalePrice} to ₹${effectiveUnitCost}.`
        };
    } else if (scheme.scheme_type === 'PERCENT_DISCOUNT') {
        const discountAmount = +(baseWholesalePrice * (scheme.discount_percentage / 100)).toFixed(2);
        const effectiveUnitCost = +(baseWholesalePrice - discountAmount).toFixed(2);
        return {
            effectiveUnitCost,
            savingsPerUnit: discountAmount,
            savingsPercent: scheme.discount_percentage,
            explanation: `Flat trade discount of ${scheme.discount_percentage}%. Effective cost: ₹${effectiveUnitCost}.`
        };
    }

    return {
        effectiveUnitCost: baseWholesalePrice,
        savingsPerUnit: 0,
        savingsPercent: 0,
        explanation: 'Standard wholesale cost'
    };
}

module.exports = {
    getActiveSchemes,
    evaluateSchemeUnitCost
};
