// SHOPOS Module 05: Supplier Network & Portal Engine
// Supplier registration, catalogue management, incoming orders, and fulfillment updates.

const { get, query, run, transaction, generateId } = require('../database/db');
const { logAudit } = require('../middleware/audit');

function getSuppliers(storeId) {
    return query(`SELECT * FROM suppliers WHERE store_id = ? AND is_active = 1 ORDER BY company_name ASC`, [storeId]);
}

function getSupplierOrders(supplierId) {
    return query(
        `SELECT po.*, s.name AS store_name, s.phone AS store_phone
         FROM purchase_orders po
         JOIN stores s ON po.store_id = s.id
         WHERE po.supplier_id = ?
         ORDER BY po.created_at DESC`,
        [supplierId]
    );
}

function updateOrderStatus(poId, supplierId, newStatus, notes) {
    const validStatuses = ['ACCEPTED', 'REJECTED', 'DISPATCHED', 'DELIVERED'];
    if (!validStatuses.includes(newStatus)) {
        throw new Error(`Invalid status. Must be one of: ${validStatuses.join(', ')}`);
    }

    const po = get('SELECT * FROM purchase_orders WHERE id = ? AND supplier_id = ?', [poId, supplierId]);
    if (!po) throw new Error('Purchase order not found for this supplier');

    run(
        `UPDATE purchase_orders 
         SET status = ?, notes = COALESCE(?, notes)
         WHERE id = ?`,
        [newStatus, notes, poId]
    );

    logAudit({
        storeId: po.store_id,
        userId: supplierId,
        actionType: `SUPPLIER_PO_${newStatus}`,
        entityName: 'purchase_orders',
        entityId: poId,
        payloadBefore: { status: po.status },
        payloadAfter: { status: newStatus, notes }
    });

    return { poId, newStatus };
}

function getSupplierCatalog(supplierId) {
    return query(`SELECT * FROM supplier_catalog_items WHERE supplier_id = ? ORDER BY product_name ASC`, [supplierId]);
}

function updateCatalogPrice(supplierId, catalogItemId, newPrice, inStock) {
    run(
        `UPDATE supplier_catalog_items 
         SET base_wholesale_price = ?, in_stock = ?, price_updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND supplier_id = ?`,
        [newPrice, inStock !== undefined ? inStock : 1, catalogItemId, supplierId]
    );
    return get('SELECT * FROM supplier_catalog_items WHERE id = ?', [catalogItemId]);
}

module.exports = {
    getSuppliers,
    getSupplierOrders,
    updateOrderStatus,
    getSupplierCatalog,
    updateCatalogPrice
};
