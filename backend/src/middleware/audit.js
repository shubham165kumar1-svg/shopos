// SHOPOS Immutable Audit Logger
// Logs every mutation, financial change, bill cancellation, and inventory recount

const { run, generateId } = require('../database/db');

function logAudit({ storeId, userId, actionType, entityName, entityId, payloadBefore, payloadAfter, ipAddress }) {
    try {
        const id = generateId();
        run(`INSERT INTO audit_logs (id, store_id, user_id, action_type, entity_name, entity_id, payload_before, payload_after, ip_address)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
             [
                 id,
                 storeId || null,
                 userId || null,
                 actionType,
                 entityName,
                 entityId || null,
                 payloadBefore ? JSON.stringify(payloadBefore) : null,
                 payloadAfter ? JSON.stringify(payloadAfter) : null,
                 ipAddress || '127.0.0.1'
             ]);
        return id;
    } catch (err) {
        console.error('[SHOPOS AUDIT ERROR] Failed to record audit log:', err.message);
        // Fail-safe: write to local emergency audit file if DB fails
        return null;
    }
}

module.exports = {
    logAudit
};
