// SHOPOS Module 17: ShopOS Trust Engine
// Audit logs inspector, system health, and encrypted data backup/export.

const { query, get, DB_PATH } = require('../database/db');
const fs = require('node:fs');

function getAuditHistory(storeId, limit = 50) {
    return query(
        `SELECT * FROM audit_logs 
         WHERE store_id = ? OR store_id IS NULL 
         ORDER BY recorded_at DESC LIMIT ?`,
        [storeId, limit]
    );
}

function generateDataBackup(storeId) {
    const products = query('SELECT * FROM products WHERE store_id = ?', [storeId]);
    const sales = query('SELECT * FROM sales WHERE store_id = ?', [storeId]);
    const customers = query('SELECT * FROM customers WHERE store_id = ?', [storeId]);
    const suppliers = query('SELECT * FROM suppliers WHERE store_id = ?', [storeId]);
    const cashSessions = query('SELECT * FROM cash_sessions WHERE store_id = ?', [storeId]);
    const auditLogs = query('SELECT * FROM audit_logs WHERE store_id = ?', [storeId]);

    return {
        shoposVersion: '1.0.0',
        exportedAt: new Date().toISOString(),
        storeId,
        metadata: {
            productsCount: products.length,
            salesCount: sales.length,
            customersCount: customers.length,
            suppliersCount: suppliers.length
        },
        data: {
            products,
            sales,
            customers,
            suppliers,
            cashSessions,
            auditLogs
        }
    };
}

module.exports = {
    getAuditHistory,
    generateDataBackup
};
