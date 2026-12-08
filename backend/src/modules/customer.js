// SHOPOS Module 15: Customer Connect CRM Engine
// Customer profiles, digital receipts, loyalty points, repeat reminders, and Indian DPDP Act consent management.

const { get, query, run, generateId } = require('../database/db');

function getCustomers(storeId, search = '') {
    if (!search || search.trim() === '') {
        return query('SELECT * FROM customers WHERE store_id = ? ORDER BY total_spend DESC LIMIT 50', [storeId]);
    }
    const pat = `%${search.trim()}%`;
    return query(
        `SELECT * FROM customers WHERE store_id = ? AND (name LIKE ? OR phone LIKE ?) ORDER BY total_spend DESC LIMIT 20`,
        [storeId, pat, pat]
    );
}

function saveCustomer(storeId, customerData) {
    const isNew = !customerData.id;
    const custId = customerData.id || generateId();
    const consent = customerData.consent_marketing ? 1 : 0;

    if (isNew) {
        const existing = get('SELECT id FROM customers WHERE store_id = ? AND phone = ?', [storeId, customerData.phone]);
        if (existing) throw new Error('Customer with this mobile number already exists');

        run(
            `INSERT INTO customers (id, store_id, name, phone, email, state_code, loyalty_points, consent_marketing)
             VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
            [custId, storeId, customerData.name, customerData.phone, customerData.email || null, customerData.state_code || '07', consent]
        );
    } else {
        run(
            `UPDATE customers 
             SET name = ?, phone = ?, email = ?, state_code = ?, consent_marketing = ?
             WHERE id = ? AND store_id = ?`,
            [customerData.name, customerData.phone, customerData.email || null, customerData.state_code || '07', consent, custId, storeId]
        );
    }
    return get('SELECT * FROM customers WHERE id = ?', [custId]);
}

function getCustomerHistory(customerId) {
    const customer = get('SELECT * FROM customers WHERE id = ?', [customerId]);
    if (!customer) throw new Error('Customer not found');

    const sales = query(
        `SELECT id, invoice_number, grand_total, payment_status, completed_at
         FROM sales WHERE customer_id = ? ORDER BY completed_at DESC LIMIT 20`,
        [customerId]
    );

    const ledger = query(
        `SELECT * FROM credit_ledger WHERE party_id = ? AND party_type = 'CUSTOMER' ORDER BY created_at DESC LIMIT 20`,
        [customerId]
    );

    return {
        customer,
        sales,
        ledger
    };
}

module.exports = {
    getCustomers,
    saveCustomer,
    getCustomerHistory
};
