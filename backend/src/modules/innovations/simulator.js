// SHOPOS Innovation 01: Shop Simulator Engine
// Evaluates hypothetical pricing, cost, discount, and volume changes
// and projects estimated revenue, gross profit, and margin deltas prior to live commit.

const { get, query } = require('../../database/db');
const { getProfitAnalysis } = require('../profit');

/**
 * Simulate financial impact of price / cost / discount adjustments
 * @param {string} storeId
 * @param {object} params - { priceChangePercent, costChangePercent, discountChangePercent, salesVolumeElasticity }
 */
function runSimulation(storeId, params = {}) {
    const baseline = getProfitAnalysis(storeId);
    const baseRevenue = baseline.statement.totalRevenue || 10000;
    const baseCogs = baseline.statement.costOfGoodsSold || 8000;
    const baseGrossProfit = baseline.statement.grossProfit || 2000;

    const priceDelta = parseFloat(params.priceChangePercent || 0) / 100;
    const costDelta = parseFloat(params.costChangePercent || 0) / 100;
    const discountDelta = parseFloat(params.discountChangePercent || 0) / 100;
    
    // Price elasticity of demand (standard grocery staple estimate: -0.60)
    // When prices rise 5%, volume drops ~3%
    const elasticity = parseFloat(params.salesVolumeElasticity || -0.60);
    const volumeImpact = 1 + (priceDelta * elasticity);

    // Projected calculations
    const simulatedRevenue = +((baseRevenue * (1 + priceDelta) * (1 - discountDelta) * volumeImpact)).toFixed(2);
    const simulatedCogs = +((baseCogs * (1 + costDelta) * volumeImpact)).toFixed(2);
    const simulatedGrossProfit = +(simulatedRevenue - simulatedCogs).toFixed(2);
    const simulatedMarginPercent = simulatedRevenue > 0 ? +((simulatedGrossProfit / simulatedRevenue) * 100).toFixed(2) : 0;

    const profitDifference = +(simulatedGrossProfit - baseGrossProfit).toFixed(2);
    const isBeneficial = profitDifference > 0;

    return {
        baseline: {
            revenue: baseRevenue,
            cogs: baseCogs,
            grossProfit: baseGrossProfit,
            grossMarginPercent: baseline.statement.grossMarginPercent
        },
        simulated: {
            revenue: simulatedRevenue,
            cogs: simulatedCogs,
            grossProfit: simulatedGrossProfit,
            grossMarginPercent: simulatedMarginPercent,
            estimatedVolumeMultiplier: +volumeImpact.toFixed(3)
        },
        impact: {
            profitDelta: profitDifference,
            marginDeltaPercent: +(simulatedMarginPercent - baseline.statement.grossMarginPercent).toFixed(2),
            isBeneficial,
            recommendation: isBeneficial 
                ? `Favorable scenario: Projected to increase gross profit by ₹${profitDifference.toLocaleString('en-IN')}.`
                : `Caution: Projected to reduce store gross profit by ₹${Math.abs(profitDifference).toLocaleString('en-IN')}.`
        }
    };
}

module.exports = {
    runSimulation
};
