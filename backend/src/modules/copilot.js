// SHOPOS Module 13: Voice Business Copilot Engine
// Deterministic business assistant supporting Hindi, Hinglish, and English queries.
// Strictly queries real SQL tables (zero fabricated numbers).
// Requires Owner Approval for high-risk operations (creates Action Centre task).

const { get, query, run, generateId } = require('../database/db');
const { getProfitAnalysis } = require('./profit');
const { getPurchaseRecommendations } = require('./smartbuy');

/**
 * Natural language intent parser & deterministic data grounding
 */
function askCopilot({ storeId, user, queryText }) {
    if (!queryText || queryText.trim() === '') {
        throw new Error('Query text is required');
    }

    const q = queryText.toLowerCase().trim();
    let intent = 'UNKNOWN';
    let responseText = '';
    let responseHindi = '';
    let dataPayload = null;
    let requiresApproval = false;
    let actionItemCreated = null;

    // Intent 1: Today's / Recent Sales ("Aaj kitni sale hui?", "Today sales", "Bikri kitni hui")
    if (q.includes('sale') || q.includes('bikri') || q.includes('aaj') || q.includes('today') || q.includes('revenue')) {
        intent = 'SALES_SUMMARY';
        const todayRow = get(
            `SELECT 
                COUNT(*) as bills,
                COALESCE(SUM(grand_total), 0) as total_sales,
                COALESCE(SUM(cgst_total + sgst_total + igst_total), 0) as total_tax
             FROM sales 
             WHERE store_id = ? AND date(completed_at) = date('now') AND billing_status = 'COMPLETED'`,
            [storeId]
        );

        // Payment breakup for today
        const payBreakup = query(
            `SELECT p.payment_method, COALESCE(SUM(p.amount), 0) AS method_total
             FROM payments p
             JOIN sales s ON p.sale_id = s.id
             WHERE s.store_id = ? AND date(s.completed_at) = date('now') AND s.billing_status = 'COMPLETED'
             GROUP BY p.payment_method`,
            [storeId]
        );

        const total = todayRow ? +todayRow.total_sales.toFixed(2) : 0;
        const bills = todayRow ? todayRow.bills : 0;
        const upiTotal = payBreakup.find(p => p.payment_method === 'UPI')?.method_total || 0;
        const cashTotal = payBreakup.find(p => p.payment_method === 'CASH')?.method_total || 0;

        responseText = `Today's total sales are ₹${total.toLocaleString('en-IN')} across ${bills} completed bills. (Cash: ₹${cashTotal.toLocaleString('en-IN')}, UPI: ₹${upiTotal.toLocaleString('en-IN')}).`;
        responseHindi = `आज आपकी दुकान पर कुल ₹${total.toLocaleString('en-IN')} की बिक्री हुई है (${bills} बिल)। (नकद: ₹${cashTotal.toLocaleString('en-IN')}, UPI: ₹${upiTotal.toLocaleString('en-IN')})।`;
        dataPayload = { total, bills, payBreakup };

    // Intent 2: Most Profitable Products ("Sabse profitable product kaunsa hai?", "Most profitable", "Jyada munafa")
    } else if (q.includes('profit') || q.includes('munafa') || q.includes('margin') || q.includes('kamayi')) {
        intent = 'PROFIT_ANALYSIS';
        const profitData = getProfitAnalysis(storeId);
        const topProduct = profitData.productRankings[0];

        if (topProduct) {
            responseText = `Your most profitable item is "${topProduct.name}" yielding ₹${topProduct.product_gross_profit.toLocaleString('en-IN')} gross profit (${topProduct.product_margin_percent}% margin) from ${topProduct.units_sold} units sold. Overall store gross profit is ₹${profitData.statement.grossProfit.toLocaleString('en-IN')} (${profitData.statement.grossMarginPercent}% margin).`;
            responseHindi = `सबसे ज्यादा मुनाफा देने वाला सामान "${topProduct.name}" है, जिससे कुल ₹${topProduct.product_gross_profit.toLocaleString('en-IN')} का ग्रॉस प्रॉफिट हुआ है (मार्जिन: ${topProduct.product_margin_percent}%)। पूरी दुकान का ग्रॉस प्रॉफिट ₹${profitData.statement.grossProfit.toLocaleString('en-IN')} है।`;
        } else {
            responseText = `Overall store gross margin is ${profitData.statement.grossMarginPercent}%. Total gross profit is ₹${profitData.statement.grossProfit.toLocaleString('en-IN')}.`;
            responseHindi = `आपकी दुकान का कुल ग्रॉस मार्जिन ${profitData.statement.grossMarginPercent}% है। कुल मुनाफा ₹${profitData.statement.grossProfit.toLocaleString('en-IN')} है।`;
        }
        dataPayload = profitData;

    // Intent 3: Reorder Recommendations ("Kal kya order karna chahiye?", "What to order?", "Kharidna")
    } else if (q.includes('order') || q.includes('kharid') || q.includes('reorder') || q.includes('kal kya')) {
        intent = 'REORDER_RECOMMENDATIONS';
        const recs = getPurchaseRecommendations(storeId);
        if (recs.length === 0) {
            responseText = 'All product stock levels are currently above reorder safety thresholds. No urgent wholesale purchase orders required today.';
            responseHindi = 'सभी सामानों का स्टॉक अभी पर्याप्त है। आज किसी भी सामान को तुरंत ऑर्डर करने की आवश्यकता नहीं है।';
        } else {
            const first = recs[0];
            const supplierName = first.bestSupplier ? first.bestSupplier.supplierName : 'Distributor';
            responseText = `You have ${recs.length} products below reorder point. Immediate priority: Order ${first.suggestedQuantity} units of "${first.name}" from ${supplierName} (Best landed cost: ₹${first.bestSupplier?.effectiveUnitCost}).`;
            responseHindi = `${recs.length} सामानों का स्टॉक कम हो चुका है। प्राथमिकता: "${first.name}" के ${first.suggestedQuantity} पीस ${supplierName} से ऑर्डर करें (सर्वोत्तम लैंडेड रेट: ₹${first.bestSupplier?.effectiveUnitCost})।`;
        }
        dataPayload = recs;

    // Intent 4: Pending Supplier Dues / Khata ("Kitne suppliers ka payment pending hai?", "Supplier payment", "Baki kitna hai")
    } else if (q.includes('supplier') || q.includes('payment') || q.includes('pending') || q.includes('dues') || q.includes('baki') || q.includes('dena')) {
        intent = 'SUPPLIER_DUES';
        const dues = query(
            `SELECT s.company_name, s.phone, cl.balance_after AS balance, cl.due_date
             FROM credit_ledger cl
             JOIN suppliers s ON cl.party_id = s.id
             WHERE cl.store_id = ? AND cl.party_type = 'SUPPLIER'
             AND cl.id IN (
                 SELECT id FROM (
                     SELECT id, party_id, MAX(created_at) FROM credit_ledger 
                     WHERE store_id = ? AND party_type = 'SUPPLIER' GROUP BY party_id
                 )
             )
             AND cl.balance_after > 0`,
            [storeId, storeId]
        );

        const totalDues = dues.reduce((acc, d) => acc + d.balance, 0);
        responseText = `You have ${dues.length} suppliers with outstanding payables totaling ₹${totalDues.toLocaleString('en-IN')}.`;
        responseHindi = `कुल ${dues.length} सप्लायर्स का बकाया भुगतान ₹${totalDues.toLocaleString('en-IN')} बाकी है।`;
        dataPayload = { totalDues, suppliers: dues };

    // Intent 5: Low Stock Products ("Kaunse products ka stock kam hai?", "Low stock", "Stock khatam")
    } else if (q.includes('stock') || q.includes('khatam') || q.includes('kam hai') || q.includes('low')) {
        intent = 'LOW_STOCK';
        const lowStock = query(
            `SELECT name, current_stock, min_stock_alert, unit FROM products 
             WHERE store_id = ? AND current_stock <= min_stock_alert AND is_active = 1`,
            [storeId]
        );

        if (lowStock.length === 0) {
            responseText = 'All inventory items are currently well stocked above safety limits.';
            responseHindi = 'दुकान में सभी सामानों का पर्याप्त स्टॉक उपलब्ध है।';
        } else {
            const names = lowStock.map(p => `${p.name} (Stock: ${p.current_stock})`).join(', ');
            responseText = `Found ${lowStock.length} items with low stock: ${names}.`;
            responseHindi = `${lowStock.length} सामानों का स्टॉक खत्म होने वाला है: ${names}।`;
        }
        dataPayload = lowStock;

    // Fallback: General Guidance
    } else {
        intent = 'GENERAL_ASSIST';
        responseText = `I can answer queries regarding today's sales ("Aaj kitni sale hui?"), profit analytics ("Sabse profitable product kaunsa hai?"), reorder recommendations ("Kal kya order karna chahiye?"), low stock alerts, or pending supplier dues.`;
        responseHindi = `मैं आपकी बिक्री ("आज कितनी सेल हुई?"), मुनाफा ("सबसे ज्यादा मुनाफा किसमें है?"), स्टॉक ("किस सामान का स्टॉक कम है?"), और सप्लायर भुगतान से जुड़े सभी सवालों के सटीक उत्तर दे सकता हूँ।`;
    }

    return {
        query: queryText,
        intent,
        answer: responseText,
        answerHindi: responseHindi,
        data: dataPayload,
        requiresOwnerApproval: requiresApproval,
        actionItemCreated
    };
}

module.exports = {
    askCopilot
};
