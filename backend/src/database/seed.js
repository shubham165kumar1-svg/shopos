// SHOPOS Realistic Indian Kirana Seed Data Generator
// Seeds multi-tenant organization, stores, 7 RBAC roles, product catalog with GST/HSN,
// batches, suppliers, schemes, cash sessions, and action alerts.

const crypto = require('node:crypto');
const { getDatabase, run, get, query, generateId } = require('./db');

function hashPassword(password, salt) {
    return crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
}

function seed() {
    const db = getDatabase();
    console.log('[SHOPOS SEED] Initializing database seed...');

    // 1. Organization
    let org = get('SELECT id FROM organizations WHERE gstin = ?', ['07AAACG1234D1Z5']);
    let orgId = org ? org.id : generateId();
    if (!org) {
        run(`INSERT INTO organizations (id, legal_name, trade_name, gstin, pan, currency, status)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
             [orgId, 'Shree Ganesh Retail Enterprises Pvt Ltd', 'Shree Ganesh Superstore', '07AAACG1234D1Z5', 'AAACG1234D', 'INR', 'ACTIVE']);
        console.log('[SHOPOS SEED] Created Organization: Shree Ganesh Retail Enterprises');
    }

    // 2. Stores (HQ and Branch)
    let storeHq = get('SELECT id FROM stores WHERE organization_id = ? AND store_code = ?', [orgId, 'STR-001']);
    let storeHqId = storeHq ? storeHq.id : generateId();
    if (!storeHq) {
        run(`INSERT INTO stores (id, organization_id, store_code, name, address, state_code, pin_code, phone, is_headquarters, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`,
             [storeHqId, orgId, 'STR-001', 'Shree Ganesh Kirana & Superstore (HQ)', 'Shop No. 14, Main Market, Connaught Place, New Delhi', '07', '110001', '9810012345']);
        console.log('[SHOPOS SEED] Created HQ Store: STR-001 (New Delhi)');
    }

    let storeBranch = get('SELECT id FROM stores WHERE organization_id = ? AND store_code = ?', [orgId, 'STR-002']);
    let storeBranchId = storeBranch ? storeBranch.id : generateId();
    if (!storeBranch) {
        run(`INSERT INTO stores (id, organization_id, store_code, name, address, state_code, pin_code, phone, is_headquarters, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1)`,
             [storeBranchId, orgId, 'STR-002', 'Shree Ganesh Kirana (Branch 2)', 'Plot 45, Central Market, Lajpat Nagar, New Delhi', '07', '110024', '9810054321']);
        console.log('[SHOPOS SEED] Created Branch Store: STR-002 (Lajpat Nagar)');
    }

    // 3. Users for all 7 RBAC roles
    const usersData = [
        { username: 'owner', name: 'Ramesh Gupta (Owner)', role: 'OWNER', phone: '9810012345' },
        { username: 'manager', name: 'Sunil Sharma (Store Manager)', role: 'STORE_MANAGER', phone: '9810011111' },
        { username: 'cashier', name: 'Amit Kumar (Cashier)', role: 'CASHIER', phone: '9810022222' },
        { username: 'invmanager', name: 'Deepak Verma (Inventory Lead)', role: 'INVENTORY_MANAGER', phone: '9810033333' },
        { username: 'procmanager', name: 'Anil Mehta (Procurement Lead)', role: 'PROCUREMENT_MANAGER', phone: '9810044444' },
        { username: 'supplier_vikas', name: 'Vikas Trading Co (Wholesaler)', role: 'SUPPLIER', phone: '9810055555' },
        { username: 'admin', name: 'SysAdmin Root', role: 'SYS_ADMIN', phone: '9810099999' }
    ];

    for (const u of usersData) {
        const existing = get('SELECT id FROM users WHERE username = ?', [u.username]);
        if (!existing) {
            const salt = crypto.randomBytes(16).toString('hex');
            const hash = hashPassword('password123', salt);
            run(`INSERT INTO users (id, store_id, organization_id, username, password_hash, salt, full_name, role, phone, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                 [generateId(), storeHqId, orgId, u.username, hash, salt, u.name, u.role, u.phone]);
            console.log(`[SHOPOS SEED] Created User [${u.role}]: ${u.username}`);
        }
    }

    // 4. Products Master Catalogue
    const productsData = [
        { sku: 'SKU-MILK-01', barcode: '8901030012345', name: 'Amul Taaza Toned Milk 1L', hindi_name: 'अमूल ताज़ा दूध १ ली.', cat: 'Dairy', brand: 'Amul', unit: 'LTR', hsn: '0401', gst: 0, cost: 68.0, mrp: 74.0, sell: 72.0, stock: 35.0, min: 10, safety: 15, lead: 1 },
        { sku: 'SKU-OIL-01', barcode: '8901499009876', name: 'Fortune Sunlite Refined Oil 1L', hindi_name: 'फॉर्च्यून सनलाइट रिफाइंड तेल १ ली.', cat: 'Edible Oils', brand: 'Fortune', unit: 'LTR', hsn: '1512', gst: 5, cost: 125.0, mrp: 155.0, sell: 145.0, stock: 4.0, min: 8, safety: 12, lead: 3 }, // LOW STOCK!
        { sku: 'SKU-ATTA-01', barcode: '8901725181223', name: 'Aashirvaad Shudh Chakki Atta 5kg', hindi_name: 'आशीर्वाद चक्की आटा ५ कि.ग्रा.', cat: 'Staples & Grains', brand: 'ITC Aashirvaad', unit: 'PACK', hsn: '1101', gst: 5, cost: 215.0, mrp: 260.0, sell: 248.0, stock: 22.0, min: 10, safety: 15, lead: 2 },
        { sku: 'SKU-TEA-01', barcode: '8901058852331', name: 'Tata Tea Gold 500g', hindi_name: 'टाटा टी गोल्ड ५०० ग्रा.', cat: 'Beverages', brand: 'Tata Consumer', unit: 'PACK', hsn: '0902', gst: 5, cost: 280.0, mrp: 340.0, sell: 320.0, stock: 18.0, min: 6, safety: 10, lead: 3 },
        { sku: 'SKU-BISC-01', barcode: '8901030383848', name: 'Parle-G Original Glucose Biscuits 800g', hindi_name: 'पारले-जी ग्लूकोज बिस्कुट ८०० ग्रा.', cat: 'Snacks & Biscuits', brand: 'Parle', unit: 'PACK', hsn: '1905', gst: 18, cost: 64.0, mrp: 80.0, sell: 75.0, stock: 45.0, min: 15, safety: 20, lead: 2 },
        { sku: 'SKU-DET-01', barcode: '8901030654122', name: 'Surf Excel Easy Wash Detergent 1kg', hindi_name: 'सर्फ एक्सेल डिटर्जेंट पाउडर १ कि.ग्रा.', cat: 'Household & Cleaning', brand: 'Hindustan Unilever', unit: 'PACK', hsn: '3402', gst: 18, cost: 118.0, mrp: 145.0, sell: 138.0, stock: 28.0, min: 8, safety: 12, lead: 3 },
        { sku: 'SKU-ANT-01', barcode: '8901030789011', name: 'Dettol Antiseptic Liquid 250ml', hindi_name: 'डेटॉल एंटीसेप्टिक लिक्विड २५० मि.ली.', cat: 'Personal Care', brand: 'Reckitt', unit: 'BOTTLE', hsn: '3004', gst: 12, cost: 110.0, mrp: 136.0, sell: 128.0, stock: 16.0, min: 5, safety: 8, lead: 4 },
        { sku: 'SKU-MAG-01', barcode: '8901262010112', name: 'Maggi 2-Min Masala Noodles 4-Pack 280g', hindi_name: 'मैगी मसाला नूडल्स ४-पैक २८० ग्रा.', cat: 'Instant Food', brand: 'Nestle', unit: 'PACK', hsn: '1902', gst: 12, cost: 52.0, mrp: 65.0, sell: 60.0, stock: 50.0, min: 12, safety: 20, lead: 2 },
        { sku: 'SKU-BHU-01', barcode: '8901030114421', name: 'Haldiram Nagpur Bhujia Sev 400g', hindi_name: 'हल्दीराम नागपुर भुजिया सेव ४०० ग्रा.', cat: 'Snacks & Namkeen', brand: 'Haldirams', unit: 'PACK', hsn: '2106', gst: 12, cost: 88.0, mrp: 115.0, sell: 105.0, stock: 30.0, min: 10, safety: 15, lead: 2 },
        { sku: 'SKU-COL-01', barcode: '8901030998822', name: 'Colgate Strong Teeth Toothpaste 200g', hindi_name: 'कोलगेट स्ट्रॉन्ग टीथ टूथपेस्ट २०० ग्रा.', cat: 'Personal Care', brand: 'Colgate Palmolive', unit: 'TUBE', hsn: '3306', gst: 18, cost: 95.0, mrp: 122.0, sell: 115.0, stock: 25.0, min: 8, safety: 12, lead: 3 },
        { sku: 'SKU-CHOC-01', barcode: '8901030223344', name: 'Cadbury Dairy Milk Silk Chocolate 60g', hindi_name: 'कैडबरी डेरी मिल्क सिल्क ६० ग्रा.', cat: 'Confectionery', brand: 'Mondelez', unit: 'BAR', hsn: '1806', gst: 18, cost: 68.0, mrp: 90.0, sell: 85.0, stock: 15.0, min: 10, safety: 15, lead: 3 },
        { sku: 'SKU-MAS-01', barcode: '8901030445566', name: 'MDH Deggi Mirch Powder 100g', hindi_name: 'एमडीएच देगी मिर्च पाउडर १०० ग्रा.', cat: 'Spices & Masala', brand: 'MDH', unit: 'PACK', hsn: '0910', gst: 5, cost: 72.0, mrp: 92.0, sell: 86.0, stock: 20.0, min: 6, safety: 10, lead: 3 }
    ];

    for (const p of productsData) {
        let existing = get('SELECT id FROM products WHERE store_id = ? AND barcode = ?', [storeHqId, p.barcode]);
        let prodId = existing ? existing.id : generateId();
        if (!existing) {
            run(`INSERT INTO products (id, store_id, sku, barcode, name, hindi_name, category, brand, unit, hsn_code, gst_rate, purchase_price, mrp, selling_price, min_stock_alert, safety_stock, lead_time_days, current_stock, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                 [prodId, storeHqId, p.sku, p.barcode, p.name, p.hindi_name, p.cat, p.brand, p.unit, p.hsn, p.gst, p.cost, p.mrp, p.sell, p.min, p.safety, p.lead, p.stock]);
        }

        // Batches
        let batch = get('SELECT id FROM inventory_batches WHERE product_id = ?', [prodId]);
        if (!batch) {
            let expDate = '2027-12-31';
            let status = 'ACTIVE';
            // Make Cadbury Silk near expiry (15 days) to test Expiry Rescue!
            if (p.sku === 'SKU-CHOC-01') {
                const near = new Date();
                near.setDate(near.getDate() + 12);
                expDate = near.toISOString().split('T')[0];
                status = 'NEAR_EXPIRY';
            }
            run(`INSERT INTO inventory_batches (id, product_id, batch_number, expiry_date, purchase_cost, quantity_available, quantity_sold, status)
                 VALUES (?, ?, ?, ?, ?, ?, 0.0, ?)`,
                 [generateId(), prodId, 'BCH-' + Math.floor(100000 + Math.random() * 900000), expDate, p.cost, p.stock, status]);
        }
    }
    console.log('[SHOPOS SEED] Seeded 12 FMCG / Kirana Products with Indian barcodes & HSN codes');

    // 5. Suppliers
    const suppliersData = [
        { code: 'SUP-001', name: 'Vikas FMCG Wholesale Distributors', contact: 'Vikas Singhal', phone: '9811223301', gstin: '07AABCV5678K1ZQ', state: '07', lead: 2, min: 1000.0, del: 0.0 },
        { code: 'SUP-002', name: 'Aggarwal Provisions & Grain Wholesalers', contact: 'Manoj Aggarwal', phone: '9811223302', gstin: '07AAACA4321J1ZF', state: '07', lead: 3, min: 1500.0, del: 50.0 },
        { code: 'SUP-003', name: 'National Retail Brands Direct Depot', contact: 'Sunil Rao', phone: '9811223303', gstin: '07AAACN9999P1ZU', state: '07', lead: 4, min: 2500.0, del: 0.0 }
    ];

    for (const s of suppliersData) {
        let sup = get('SELECT id FROM suppliers WHERE store_id = ? AND supplier_code = ?', [storeHqId, s.code]);
        let supId = sup ? sup.id : generateId();
        if (!sup) {
            run(`INSERT INTO suppliers (id, store_id, supplier_code, company_name, contact_person, phone, email, gstin, state_code, verification_status, lead_time_days, min_order_value, delivery_charge, payment_terms_days, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'VERIFIED', ?, ?, ?, 7, 1)`,
                 [supId, storeHqId, s.code, s.name, s.contact, s.phone, s.code.toLowerCase() + '@supplier.shopos.in', s.gstin, s.state, s.lead, s.min, s.del]);
        }
    }
    console.log('[SHOPOS SEED] Seeded 3 Indian Wholesale Suppliers');

    // 6. Supplier Catalogs for Multi-Supplier Price Comparison (SmartBuy)
    const supVikas = get('SELECT id FROM suppliers WHERE supplier_code = ?', ['SUP-001']);
    const supAgg = get('SELECT id FROM suppliers WHERE supplier_code = ?', ['SUP-002']);
    const supNat = get('SELECT id FROM suppliers WHERE supplier_code = ?', ['SUP-003']);

    if (supVikas && supAgg) {
        // Fortune Oil price comparison
        const oilProd = get('SELECT barcode FROM products WHERE sku = ?', ['SKU-OIL-01']);
        if (oilProd) {
            // Vikas offers at ₹124.00
            run(`INSERT OR REPLACE INTO supplier_catalog_items (id, supplier_id, barcode, product_name, pack_size, units_per_pack, base_wholesale_price, gst_rate, min_order_qty, in_stock)
                 VALUES (?, ?, ?, ?, 'Box of 12', 12, 124.00, 5.0, 1, 1)`,
                 [generateId(), supVikas.id, oilProd.barcode, 'Fortune Sunlite Refined Oil 1L (Case of 12)']);
            // Aggarwal offers at ₹126.50
            run(`INSERT OR REPLACE INTO supplier_catalog_items (id, supplier_id, barcode, product_name, pack_size, units_per_pack, base_wholesale_price, gst_rate, min_order_qty, in_stock)
                 VALUES (?, ?, ?, ?, 'Box of 12', 12, 126.50, 5.0, 1, 1)`,
                 [generateId(), supAgg.id, oilProd.barcode, 'Fortune Sunlite Refined Oil 1L (Case of 12)']);
        }

        // Tata Tea Gold comparison
        const teaProd = get('SELECT barcode FROM products WHERE sku = ?', ['SKU-TEA-01']);
        if (teaProd) {
            // Vikas offers at ₹280.00
            run(`INSERT OR REPLACE INTO supplier_catalog_items (id, supplier_id, barcode, product_name, pack_size, units_per_pack, base_wholesale_price, gst_rate, min_order_qty, in_stock)
                 VALUES (?, ?, ?, ?, 'Pack of 10', 10, 280.00, 5.0, 1, 1)`,
                 [generateId(), supVikas.id, teaProd.barcode, 'Tata Tea Gold 500g']);
            // National Direct offers at ₹274.00
            run(`INSERT OR REPLACE INTO supplier_catalog_items (id, supplier_id, barcode, product_name, pack_size, units_per_pack, base_wholesale_price, gst_rate, min_order_qty, in_stock)
                 VALUES (?, ?, ?, ?, 'Master Carton (20)', 20, 274.00, 5.0, 1, 1)`,
                 [generateId(), supNat.id, teaProd.barcode, 'Tata Tea Gold 500g']);
        }
    }

    // 7. Schemes (Buy X Get Y & Volume Deals)
    if (supVikas) {
        const teaProd = get('SELECT barcode FROM products WHERE sku = ?', ['SKU-TEA-01']);
        if (teaProd) {
            run(`INSERT INTO schemes (id, supplier_id, product_barcode, scheme_type, buy_quantity, free_quantity, discount_percentage, description, valid_from, valid_until, is_active)
                 VALUES (?, ?, ?, 'BUY_X_GET_Y', 10, 1, 0.0, 'Buy 10 packs of Tata Tea Gold 500g, Get 1 Pack Free', '2026-01-01', '2027-12-31', 1)`,
                 [generateId(), supVikas.id, teaProd.barcode]);
        }
    }

    // 8. Customers & Smart Credit Ledger (Khata)
    const cust1 = get('SELECT id FROM customers WHERE phone = ?', ['9811223344']);
    let cust1Id = cust1 ? cust1.id : generateId();
    if (!cust1) {
        run(`INSERT INTO customers (id, store_id, name, phone, email, state_code, loyalty_points, consent_marketing, total_spend, visit_count)
             VALUES (?, ?, 'Smt. Sunita Devi', '9811223344', 'sunita.devi@example.in', '07', 140, 1, 4820.0, 12)`,
             [cust1Id, storeHqId]);
        // Seed Khata debit balance ₹450
        run(`INSERT INTO credit_ledger (id, store_id, party_type, party_id, party_name, transaction_type, amount, balance_after, due_date, notes, recorded_by)
             VALUES (?, ?, 'CUSTOMER', ?, 'Smt. Sunita Devi', 'DEBIT', 450.0, 450.0, '2026-11-25', 'Monthly groceries balance (Khata)', 'owner')`,
             [generateId(), storeHqId, cust1Id]);
    }

    // 9. Active Cash Session (CashVault)
    let session = get('SELECT id FROM cash_sessions WHERE store_id = ? AND status = ?', [storeHqId, 'OPEN']);
    if (!session) {
        const sessId = generateId();
        const today = new Date().toISOString().split('T')[0];
        const cashier = get('SELECT id FROM users WHERE username = ?', ['cashier']);
        const cashierId = cashier ? cashier.id : generateId();
        
        run(`INSERT INTO cash_sessions (id, store_id, cashier_id, session_date, opening_cash, expected_cash, status, notes)
             VALUES (?, ?, ?, ?, 2500.0, 2500.0, 'OPEN', 'Morning register opened with change float')`,
             [sessId, storeHqId, cashierId, today]);
             
        // Opening Denomination breakdown: 2x500 (1000), 5x200 (1000), 4x100 (400), 2x50 (100) = 2500
        run(`INSERT INTO cash_denomination_logs (id, cash_session_id, entry_type, c500, c200, c100, c50, c20, c10, c5, c2, c1, calculated_total)
             VALUES (?, ?, 'OPENING', 2, 5, 4, 2, 0, 0, 0, 0, 0, 2500.0)`,
             [generateId(), sessId]);
        console.log('[SHOPOS SEED] Opened Active CashVault Session: ₹2,500.00 Opening Denominations');
    }

    // 10. Action Centre Alerts
    const lowStockAlert = get('SELECT id FROM action_items WHERE title LIKE ?', ['%Fortune Oil%']);
    if (!lowStockAlert) {
        run(`INSERT INTO action_items (id, store_id, module_source, priority, title, description, recommended_action, requires_owner_approval, status, due_at)
             VALUES (?, ?, 'SMARTBUY', 'CRITICAL', 'Low Stock Alert: Fortune Sunlite Refined Oil 1L', 'Current stock (4) is below minimum safety threshold (8). Risk of stockout within 24 hours.', 'Reorder 24 packs via SmartBuy from Vikas FMCG Wholesalers (Best Landed Cost: ₹124.00)', 1, 'PENDING', datetime('now', '+1 day'))`,
             [generateId(), storeHqId]);
    }

    const expiryAlert = get('SELECT id FROM action_items WHERE title LIKE ?', ['%Cadbury Dairy Milk%']);
    if (!expiryAlert) {
        run(`INSERT INTO action_items (id, store_id, module_source, priority, title, description, recommended_action, requires_owner_approval, status, due_at)
             VALUES (?, ?, 'EXPIRY_RESCUE', 'HIGH', 'Expiry Risk: Cadbury Dairy Milk Silk Chocolate', 'Batch BCH-88219 (15 units) expires in 12 days. Estimated loss: ₹1,020.', 'Apply 15% quick-sale promotional discount or initiate supplier return', 1, 'PENDING', datetime('now', '+2 days'))`,
             [generateId(), storeHqId]);
    }

    console.log('[SHOPOS SEED] Database Seed Completed Successfully!');
}

if (require.main === module) {
    seed();
}

module.exports = { seed, hashPassword };
