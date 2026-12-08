// SHOPOS Innovation 02: Smart Credit Ledger (Khata Engine)
// Comprehensive record-keeping for customer receivables and supplier payables.
// DISCLAIMER: Pure record-keeping ledger; not an automatic lending or credit guarantee facility.

const { get, query, run, transaction, generateId } = require('../../database/db');
const { logAudit } = require('../../middleware/audit');

function getLedgerSummary(storeId) {
    // Total Customer Receivables (Dues to shop)
    const custDues = query(
        `SELECT party_id, party_name, balance_after AS balance, due_date
         FROM credit_ledger
         WHERE store_id = ? AND party_type = 'CUSTOMER'
         AND id IN (
             SELECT id FROM (
                 SELECT id, party_id, MAX(created_at) FROM credit_ledger 
                 WHERE store_id = ? AND party_type = 'CUSTOMER' GROUP BY party_id
             )
         )
         AND balance_after > 0`,
        [storeId, storeId]
    );

    // Total Supplier Payables (Dues owed by shop to wholesalers)
    const supDues = query(
        `SELECT party_id, party_name, balance_after AS balance, due_date
         FROM credit_ledger
         WHERE store_id = ? AND party_type = 'SUPPLIER'
         AND id IN (
             SELECT id FROM (
                 SELECT id, party_id, MAX(created_at) FROM credit_ledger 
                 WHERE store_id = ? AND party_type = 'SUPPLIER' GROUP BY party_id
             )
         )
         AND balance_after > 0`,
        [storeId, storeId]
    );

    const totalReceivables = custDues.reduce((acc, c) => acc + c.balance, 0);
    const totalPayables = supDues.reduce((acc, s) => acc + s.balance, 0);

    return {
        customerReceivables: {
            totalAmount: +totalReceivables.toFixed(2),
            partiesCount: custDues.length,
            accounts: custDues
        },
        supplierPayables: {
            totalAmount: +totalPayables.toFixed(2),
            partiesCount: supDues.length,
            accounts: supDues
        },
        netWorkingCapitalCreditGap: +(totalReceivables - totalPayables).toFixed(2),
        legalNotice: 'SHOPOS Smart Credit Ledger is a digital bookkeeping and khata record-keeping system only. It does not provide credit scoring, loans, or debt guarantees.'
    };
}

function recordPaymentSettlement({ storeId, partyType, partyId, partyName, amount, notes, recordedBy }) {
    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
        throw new Error('Valid settlement amount is required');
    }

    return transaction(() => {
        const lastEntry = get(
            `SELECT balance_after FROM credit_ledger 
             WHERE store_id = ? AND party_type = ? AND party_id = ? 
             ORDER BY created_at DESC LIMIT 1`,
            [storeId, partyType, partyId]
        );
        const prevBal = lastEntry ? lastEntry.balance_after : 0;
        const newBal = +(prevBal - parsedAmount).toFixed(2);

        const entryId = generateId();
        run(
            `INSERT INTO credit_ledger (id, store_id, party_type, party_id, party_name, transaction_type, amount, balance_after, notes, recorded_by)
             VALUES (?, ?, ?, ?, ?, 'PAYMENT_SETTLEMENT', ?, ?, ?, ?)`,
            [entryId, storeId, partyType, partyId, partyName, parsedAmount, newBal, notes || 'Settlement payment recorded', recordedBy]
        );

        logAudit({
            storeId,
            userId: recordedBy,
            actionType: 'CREDIT_SETTLEMENT',
            entityName: 'credit_ledger',
            entityId: entryId,
            payloadBefore: { balance: prevBal },
            payloadAfter: { settled: parsedAmount, newBalance: newBal }
        });

        return {
            entryId,
            partyName,
            settledAmount: parsedAmount,
            previousBalance: prevBal,
            remainingBalance: newBal
        };
    });
}

function getPartyStatement(storeId, partyId) {
    return query(
        `SELECT * FROM credit_ledger 
         WHERE store_id = ? AND party_id = ? 
         ORDER BY created_at DESC LIMIT 50`,
        [storeId, partyId]
    );
}

module.exports = {
    getLedgerSummary,
    recordPaymentSettlement,
    getPartyStatement
};
