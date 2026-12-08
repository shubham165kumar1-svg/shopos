// SHOPOS Module 03: CashVault Cash Management Engine
// Full denomination audits (₹1 - ₹500), opening/closing register,
// expected vs physical reconciliation, cash change assistant,
// and strictly separated non-destructive cash movement logging.

const { get, query, run, transaction, generateId } = require('../database/db');
const { logAudit } = require('../middleware/audit');

const DENOMINATIONS = [500, 200, 100, 50, 20, 10, 5, 2, 1];

/**
 * Pure calculation of cash total from denomination counts
 */
function calculateDenominationTotal(counts) {
    let total = 0;
    for (const d of DENOMINATIONS) {
        const key = `c${d}`;
        const count = parseInt(counts[key], 10) || 0;
        total += d * count;
    }
    return +total.toFixed(2);
}

/**
 * Get current active session with expected cash and logged movements
 */
function getCurrentSession(storeId) {
    const session = get(
        `SELECT * FROM cash_sessions WHERE store_id = ? AND status = 'OPEN' ORDER BY opened_at DESC LIMIT 1`,
        [storeId]
    );
    if (!session) return null;

    const denominationLogs = query(
        `SELECT * FROM cash_denomination_logs WHERE cash_session_id = ? ORDER BY recorded_at DESC`,
        [session.id]
    );

    const movements = query(
        `SELECT * FROM cash_movements WHERE cash_session_id = ? ORDER BY created_at DESC`,
        [session.id]
    );

    return {
        session,
        denominationLogs,
        movements
    };
}

/**
 * Open a new cash drawer session
 */
function openSession({ storeId, cashierId, counts, notes }) {
    const existing = get('SELECT id FROM cash_sessions WHERE store_id = ? AND status = "OPEN"', [storeId]);
    if (existing) {
        throw new Error('A cash session is already open for this store. Close the active session first.');
    }

    const calculatedTotal = calculateDenominationTotal(counts);
    const sessionId = generateId();
    const today = new Date().toISOString().slice(0, 10);

    return transaction(() => {
        run(
            `INSERT INTO cash_sessions (id, store_id, cashier_id, session_date, opening_cash, expected_cash, status, notes, opened_at)
             VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, CURRENT_TIMESTAMP)`,
            [sessionId, storeId, cashierId, today, calculatedTotal, calculatedTotal, notes || 'Daily drawer opened']
        );

        // Record Opening Denomination Log
        run(
            `INSERT INTO cash_denomination_logs (id, cash_session_id, entry_type, c500, c200, c100, c50, c20, c10, c5, c2, c1, calculated_total)
             VALUES (?, ?, 'OPENING', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                generateId(), sessionId,
                counts.c500 || 0, counts.c200 || 0, counts.c100 || 0, counts.c50 || 0,
                counts.c20 || 0, counts.c10 || 0, counts.c5 || 0, counts.c2 || 0, counts.c1 || 0,
                calculatedTotal
            ]
        );

        logAudit({
            storeId,
            userId: cashierId,
            actionType: 'CASH_SESSION_OPENED',
            entityName: 'cash_sessions',
            entityId: sessionId,
            payloadBefore: null,
            payloadAfter: { openingCash: calculatedTotal }
        });

        return get('SELECT * FROM cash_sessions WHERE id = ?', [sessionId]);
    });
}

/**
 * Record Non-Destructive Cash Movement (Expenses, Float Additions, Withdrawals)
 * RULE 6: Never silently modify denomination counts. Record movements independently.
 */
function recordCashMovement({ sessionId, movementType, amount, reason, authorizedBy }) {
    const session = get('SELECT * FROM cash_sessions WHERE id = ?', [sessionId]);
    if (!session || session.status !== 'OPEN') {
        throw new Error('Active open cash session not found');
    }

    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
        throw new Error('Valid cash movement amount is required');
    }

    return transaction(() => {
        const movementId = generateId();
        run(
            `INSERT INTO cash_movements (id, cash_session_id, movement_type, amount, reason, authorized_by)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [movementId, sessionId, movementType, parsedAmount, reason, authorizedBy]
        );

        // Adjust expected cash balance
        // EXPENSE / WITHDRAWAL / OWNER_DRAW reduces expected cash
        // DEPOSIT / FLOAT_ADDITION increases expected cash
        let delta = 0;
        if (['EXPENSE', 'WITHDRAWAL', 'OWNER_DRAW'].includes(movementType)) {
            delta = -parsedAmount;
        } else if (['DEPOSIT', 'FLOAT_ADDITION'].includes(movementType)) {
            delta = parsedAmount;
        }

        run(
            `UPDATE cash_sessions 
             SET expected_cash = expected_cash + ? 
             WHERE id = ?`,
            [delta, sessionId]
        );

        logAudit({
            storeId: session.store_id,
            userId: authorizedBy,
            actionType: `CASH_${movementType}`,
            entityName: 'cash_movements',
            entityId: movementId,
            payloadBefore: { expectedCash: session.expected_cash },
            payloadAfter: { movementType, amount: parsedAmount, reason }
        });

        return get('SELECT * FROM cash_movements WHERE id = ?', [movementId]);
    });
}

/**
 * Close session & Reconcile Physical vs Expected Cash
 */
function closeSession({ sessionId, counts, notes, cashierId }) {
    const session = get('SELECT * FROM cash_sessions WHERE id = ?', [sessionId]);
    if (!session || session.status !== 'OPEN') {
        throw new Error('Active open cash session not found');
    }

    const physicalTotal = calculateDenominationTotal(counts);
    const expectedTotal = session.expected_cash;
    const difference = +(physicalTotal - expectedTotal).toFixed(2);

    return transaction(() => {
        // Record Closing Denomination Log
        run(
            `INSERT INTO cash_denomination_logs (id, cash_session_id, entry_type, c500, c200, c100, c50, c20, c10, c5, c2, c1, calculated_total)
             VALUES (?, ?, 'CLOSING', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                generateId(), sessionId,
                counts.c500 || 0, counts.c200 || 0, counts.c100 || 0, counts.c50 || 0,
                counts.c20 || 0, counts.c10 || 0, counts.c5 || 0, counts.c2 || 0, counts.c1 || 0,
                physicalTotal
            ]
        );

        // Update session
        run(
            `UPDATE cash_sessions 
             SET closing_cash = ?, cash_difference = ?, status = 'CLOSED', closed_at = CURRENT_TIMESTAMP, notes = ?
             WHERE id = ?`,
            [physicalTotal, difference, notes || null, sessionId]
        );

        logAudit({
            storeId: session.store_id,
            userId: cashierId,
            actionType: 'CASH_SESSION_CLOSED',
            entityName: 'cash_sessions',
            entityId: sessionId,
            payloadBefore: { expectedCash: expectedTotal },
            payloadAfter: { physicalTotal, difference }
        });

        return {
            sessionId,
            expectedCash: expectedTotal,
            physicalCash: physicalTotal,
            cashDifference: difference,
            isBalanced: Math.abs(difference) < 0.01
        };
    });
}

/**
 * Cash Change Assistant
 * Calculates optimal denomination breakdown for customer change
 */
function calculateChangeBreakdown(billAmount, tenderedAmount) {
    let changeDue = tenderedAmount - billAmount;
    if (changeDue < 0) {
        throw new Error('Tendered amount is less than bill amount');
    }
    changeDue = Math.round(changeDue);

    const breakdown = {};
    let remaining = changeDue;

    for (const d of DENOMINATIONS) {
        if (remaining >= d) {
            const count = Math.floor(remaining / d);
            breakdown[`₹${d}`] = count;
            remaining %= d;
        }
    }

    return {
        billAmount,
        tenderedAmount,
        changeDue,
        breakdown
    };
}

module.exports = {
    DENOMINATIONS,
    calculateDenominationTotal,
    getCurrentSession,
    openSession,
    recordCashMovement,
    closeSession,
    calculateChangeBreakdown
};
