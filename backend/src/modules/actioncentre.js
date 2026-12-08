// SHOPOS Module 14: Action Centre Hub
// Centralized command center consolidating priorities, assignments, and Owner Approvals.

const { get, query, run, transaction, generateId } = require('../database/db');
const { logAudit } = require('../middleware/audit');

function getActionItems(storeId, status = 'PENDING') {
    let sql = `SELECT * FROM action_items WHERE store_id = ?`;
    const params = [storeId];
    if (status !== 'ALL') {
        sql += ` AND status = ?`;
        params.push(status);
    }
    sql += ` ORDER BY 
             CASE priority 
                 WHEN 'CRITICAL' THEN 1 
                 WHEN 'HIGH' THEN 2 
                 WHEN 'MEDIUM' THEN 3 
                 ELSE 4 
             END, created_at DESC`;
    return query(sql, params);
}

function createActionItem({ storeId, moduleSource, priority, title, description, recommendedAction, requiresOwnerApproval = 0, assignedTo, dueAt }) {
    const id = generateId();
    run(
        `INSERT INTO action_items (id, store_id, module_source, priority, title, description, recommended_action, requires_owner_approval, status, assigned_to, due_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
        [id, storeId, moduleSource, priority, title, description, recommendedAction, requiresOwnerApproval ? 1 : 0, assignedTo || null, dueAt || null]
    );
    return get('SELECT * FROM action_items WHERE id = ?', [id]);
}

function resolveActionItem({ itemId, storeId, resolvedBy, actionTaken }) {
    const item = get('SELECT * FROM action_items WHERE id = ? AND store_id = ?', [itemId, storeId]);
    if (!item) throw new Error('Action item not found');

    run(
        `UPDATE action_items 
         SET status = 'COMPLETED', resolved_at = CURRENT_TIMESTAMP, description = description || ' [RESOLVED: ' || ? || ']'
         WHERE id = ?`,
        [actionTaken || 'Marked as completed by user', itemId]
    );

    logAudit({
        storeId,
        userId: resolvedBy,
        actionType: 'ACTION_ITEM_RESOLVED',
        entityName: 'action_items',
        entityId: itemId,
        payloadBefore: { status: item.status },
        payloadAfter: { status: 'COMPLETED', actionTaken }
    });

    return { itemId, status: 'COMPLETED' };
}

module.exports = {
    getActionItems,
    createActionItem,
    resolveActionItem
};
