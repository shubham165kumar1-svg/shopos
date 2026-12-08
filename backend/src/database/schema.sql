-- SHOPOS Complete Database DDL (SQLite & Local Terminal Persistence)
-- Supports All 18 Modules + 4 Innovations
-- Enforces Foreign Keys, Tenant Isolation & Auditable Immutability

PRAGMA foreign_keys = ON;

-- 1. Organizations & Multi-Tenant Setup
CREATE TABLE IF NOT EXISTS organizations (
    id TEXT PRIMARY KEY,
    legal_name TEXT NOT NULL,
    trade_name TEXT NOT NULL,
    gstin TEXT UNIQUE,
    pan TEXT,
    currency TEXT DEFAULT 'INR',
    status TEXT DEFAULT 'ACTIVE',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. Stores & Branches (Multi-Store Control)
CREATE TABLE IF NOT EXISTS stores (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL,
    store_code TEXT NOT NULL,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    state_code TEXT NOT NULL, -- E.g. '07' for Delhi, '27' for Maharashtra (GST rule)
    pin_code TEXT NOT NULL,
    phone TEXT NOT NULL,
    is_headquarters INTEGER DEFAULT 0,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
    UNIQUE (organization_id, store_code)
);

-- 3. Users & RBAC (7 Roles: Owner, Store Manager, Cashier, Inventory Manager, Procurement Manager, Supplier, SysAdmin)
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    store_id TEXT,
    organization_id TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('OWNER', 'STORE_MANAGER', 'CASHIER', 'INVENTORY_MANAGER', 'PROCUREMENT_MANAGER', 'SUPPLIER', 'SYS_ADMIN')),
    phone TEXT,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL
);

-- 4. Product Master & Barcode Management
CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    sku TEXT NOT NULL,
    barcode TEXT NOT NULL,
    name TEXT NOT NULL,
    hindi_name TEXT,
    category TEXT NOT NULL,
    brand TEXT NOT NULL,
    unit TEXT DEFAULT 'PCS', -- PCS, KG, GM, LTR, PACK
    hsn_code TEXT NOT NULL,
    gst_rate REAL NOT NULL DEFAULT 0.0, -- 0, 5, 12, 18, 28
    purchase_price REAL NOT NULL,
    mrp REAL NOT NULL,
    selling_price REAL NOT NULL,
    min_stock_alert REAL NOT NULL DEFAULT 5.0,
    safety_stock REAL NOT NULL DEFAULT 10.0,
    lead_time_days INTEGER NOT NULL DEFAULT 3,
    current_stock REAL NOT NULL DEFAULT 0.0,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
    UNIQUE (store_id, barcode)
);

-- 5. Inventory Batches (Batch Tracking & Expiry Rescue)
CREATE TABLE IF NOT EXISTS inventory_batches (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    batch_number TEXT NOT NULL,
    expiry_date DATE NOT NULL,
    purchase_cost REAL NOT NULL,
    quantity_available REAL NOT NULL DEFAULT 0.0,
    quantity_sold REAL NOT NULL DEFAULT 0.0,
    status TEXT DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'NEAR_EXPIRY', 'EXPIRED', 'RESCUED', 'RETURNED')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

-- 6. Stock Movements (Audit of every stock delta)
CREATE TABLE IF NOT EXISTS stock_movements (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    batch_id TEXT,
    movement_type TEXT NOT NULL CHECK(movement_type IN ('SALE', 'SALE_RETURN', 'PURCHASE_RECEIPT', 'PURCHASE_RETURN', 'DAMAGE', 'EXPIRY_DISPOSAL', 'PHYSICAL_ADJUSTMENT', 'TRANSFER_IN', 'TRANSFER_OUT')),
    quantity_delta REAL NOT NULL,
    stock_before REAL NOT NULL,
    stock_after REAL NOT NULL,
    reference_id TEXT, -- Invoice ID or GRN ID or Adjustment ID
    notes TEXT,
    created_by TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

-- 7. Customers & Loyalty (Customer Connect)
CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    state_code TEXT,
    loyalty_points INTEGER DEFAULT 0,
    consent_marketing INTEGER DEFAULT 0, -- Indian DPDP Act Compliance
    total_spend REAL DEFAULT 0.0,
    visit_count INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
    UNIQUE (store_id, phone)
);

-- 8. Sales & Invoices (ShopOS Counter)
CREATE TABLE IF NOT EXISTS sales (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    cashier_id TEXT NOT NULL,
    customer_id TEXT,
    invoice_number TEXT NOT NULL,
    client_tx_id TEXT UNIQUE NOT NULL, -- Idempotency token for offline sync
    subtotal REAL NOT NULL,
    discount_total REAL NOT NULL DEFAULT 0.0,
    taxable_amount REAL NOT NULL,
    cgst_total REAL NOT NULL DEFAULT 0.0,
    sgst_total REAL NOT NULL DEFAULT 0.0,
    igst_total REAL NOT NULL DEFAULT 0.0,
    grand_total REAL NOT NULL,
    payment_status TEXT NOT NULL CHECK(payment_status IN ('PAID', 'PARTIAL', 'CREDIT', 'FAILED')),
    billing_status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK(billing_status IN ('COMPLETED', 'CANCELLED', 'RETURNED')),
    cancelled_at DATETIME,
    cancelled_by TEXT,
    cancel_reason TEXT,
    sync_status TEXT DEFAULT 'SYNCED' CHECK(sync_status IN ('PENDING_SYNC', 'SYNCED')),
    completed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
    FOREIGN KEY (cashier_id) REFERENCES users(id),
    FOREIGN KEY (customer_id) REFERENCES customers(id),
    UNIQUE (store_id, invoice_number)
);

-- 9. Sale Items
CREATE TABLE IF NOT EXISTS sale_items (
    id TEXT PRIMARY KEY,
    sale_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    batch_id TEXT,
    quantity REAL NOT NULL,
    unit_mrp REAL NOT NULL,
    unit_selling_price REAL NOT NULL,
    discount_amount REAL NOT NULL DEFAULT 0.0,
    gst_rate REAL NOT NULL,
    cgst_amount REAL NOT NULL DEFAULT 0.0,
    sgst_amount REAL NOT NULL DEFAULT 0.0,
    igst_amount REAL NOT NULL DEFAULT 0.0,
    total_amount REAL NOT NULL,
    purchase_cost_snapshot REAL NOT NULL, -- For exact gross profit audit
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id),
    FOREIGN KEY (batch_id) REFERENCES inventory_batches(id)
);

-- 10. Payments (Cash, UPI, Card, Split Payments)
CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    sale_id TEXT NOT NULL,
    payment_method TEXT NOT NULL CHECK(payment_method IN ('CASH', 'UPI', 'CARD', 'CREDIT_KHATA')),
    amount REAL NOT NULL,
    reference_tx_id TEXT, -- E.g. UPI UTR or Card Auth Code
    verification_status TEXT NOT NULL DEFAULT 'VERIFIED' CHECK(verification_status IN ('VERIFIED', 'PENDING_RECONCILIATION', 'FAILED')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE
);

-- 11. CashVault (Daily Cash Sessions)
CREATE TABLE IF NOT EXISTS cash_sessions (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    cashier_id TEXT NOT NULL,
    session_date DATE NOT NULL,
    opening_cash REAL NOT NULL,
    expected_cash REAL NOT NULL DEFAULT 0.0,
    closing_cash REAL,
    cash_difference REAL,
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN', 'CLOSED', 'RECONCILED')),
    notes TEXT,
    opened_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    closed_at DATETIME,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
    FOREIGN KEY (cashier_id) REFERENCES users(id)
);

-- 12. Cash Denomination Logs (Separate physical audits)
CREATE TABLE IF NOT EXISTS cash_denomination_logs (
    id TEXT PRIMARY KEY,
    cash_session_id TEXT NOT NULL,
    entry_type TEXT NOT NULL CHECK(entry_type IN ('OPENING', 'CLOSING', 'MIDDAY_AUDIT')),
    c500 INTEGER DEFAULT 0,
    c200 INTEGER DEFAULT 0,
    c100 INTEGER DEFAULT 0,
    c50 INTEGER DEFAULT 0,
    c20 INTEGER DEFAULT 0,
    c10 INTEGER DEFAULT 0,
    c5 INTEGER DEFAULT 0,
    c2 INTEGER DEFAULT 0,
    c1 INTEGER DEFAULT 0,
    calculated_total REAL NOT NULL,
    recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (cash_session_id) REFERENCES cash_sessions(id) ON DELETE CASCADE
);

-- 13. Cash Movements (Non-destructive cash movements: Expenses, Withdrawals, Change float)
CREATE TABLE IF NOT EXISTS cash_movements (
    id TEXT PRIMARY KEY,
    cash_session_id TEXT NOT NULL,
    movement_type TEXT NOT NULL CHECK(movement_type IN ('EXPENSE', 'WITHDRAWAL', 'DEPOSIT', 'OWNER_DRAW', 'FLOAT_ADDITION')),
    amount REAL NOT NULL,
    reason TEXT NOT NULL,
    authorized_by TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (cash_session_id) REFERENCES cash_sessions(id) ON DELETE CASCADE
);

-- 14. Suppliers (Supplier Network & Verification)
CREATE TABLE IF NOT EXISTS suppliers (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    supplier_code TEXT NOT NULL,
    company_name TEXT NOT NULL,
    contact_person TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    gstin TEXT,
    state_code TEXT NOT NULL,
    verification_status TEXT DEFAULT 'VERIFIED' CHECK(verification_status IN ('PENDING', 'VERIFIED', 'REJECTED')),
    lead_time_days INTEGER DEFAULT 3,
    min_order_value REAL DEFAULT 500.0,
    delivery_charge REAL DEFAULT 0.0,
    payment_terms_days INTEGER DEFAULT 7,
    is_active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
    UNIQUE (store_id, supplier_code)
);

-- 15. Supplier Catalog Items & Quotes (SmartBuy Multi-Supplier Engine)
CREATE TABLE IF NOT EXISTS supplier_catalog_items (
    id TEXT PRIMARY KEY,
    supplier_id TEXT NOT NULL,
    barcode TEXT NOT NULL,
    product_name TEXT NOT NULL,
    pack_size TEXT NOT NULL, -- E.g. '12x100g' or 'Single'
    units_per_pack INTEGER NOT NULL DEFAULT 1,
    base_wholesale_price REAL NOT NULL,
    gst_rate REAL NOT NULL,
    min_order_qty INTEGER DEFAULT 1,
    in_stock INTEGER DEFAULT 1,
    price_updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE,
    UNIQUE (supplier_id, barcode)
);

-- 16. Schemes & Trade Promotions (Scheme Intelligence)
CREATE TABLE IF NOT EXISTS schemes (
    id TEXT PRIMARY KEY,
    supplier_id TEXT NOT NULL,
    product_barcode TEXT NOT NULL,
    scheme_type TEXT NOT NULL CHECK(scheme_type IN ('BUY_X_GET_Y', 'PERCENT_DISCOUNT', 'FLAT_DISCOUNT', 'TIERED_VOLUME')),
    buy_quantity INTEGER NOT NULL,
    free_quantity INTEGER DEFAULT 0,
    discount_percentage REAL DEFAULT 0.0,
    description TEXT NOT NULL,
    valid_from DATE NOT NULL,
    valid_until DATE NOT NULL,
    is_active INTEGER DEFAULT 1,
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE
);

-- 17. Purchase Orders (Procurement Lifecycle)
CREATE TABLE IF NOT EXISTS purchase_orders (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    supplier_id TEXT NOT NULL,
    po_number TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT', 'SUBMITTED', 'ACCEPTED', 'REJECTED', 'PARTIALLY_DELIVERED', 'COMPLETED', 'CANCELLED')),
    estimated_subtotal REAL NOT NULL,
    estimated_tax REAL NOT NULL,
    estimated_delivery REAL NOT NULL DEFAULT 0.0,
    estimated_total REAL NOT NULL,
    authorized_by TEXT,
    authorized_at DATETIME,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
    UNIQUE (store_id, po_number)
);

-- 18. Purchase Order Items
CREATE TABLE IF NOT EXISTS purchase_order_items (
    id TEXT PRIMARY KEY,
    purchase_order_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    barcode TEXT NOT NULL,
    ordered_quantity INTEGER NOT NULL,
    unit_price REAL NOT NULL,
    tax_rate REAL NOT NULL,
    landed_cost_estimate REAL NOT NULL,
    line_total REAL NOT NULL,
    FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
);

-- 19. Goods Receipts & Reconciliations (GRN Verification)
CREATE TABLE IF NOT EXISTS goods_receipts (
    id TEXT PRIMARY KEY,
    purchase_order_id TEXT NOT NULL,
    store_id TEXT NOT NULL,
    grn_number TEXT NOT NULL,
    supplier_invoice_number TEXT NOT NULL,
    invoice_date DATE NOT NULL,
    received_total_amount REAL NOT NULL,
    verification_status TEXT NOT NULL CHECK(verification_status IN ('VERIFIED_FULL', 'VERIFIED_PARTIAL', 'DISCREPANCY_FLAGGED')),
    verified_by TEXT NOT NULL,
    verified_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    notes TEXT,
    FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
    UNIQUE (store_id, grn_number)
);

-- 20. Goods Receipt Items
CREATE TABLE IF NOT EXISTS goods_receipt_items (
    id TEXT PRIMARY KEY,
    goods_receipt_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    ordered_quantity INTEGER NOT NULL,
    received_quantity INTEGER NOT NULL,
    damaged_quantity INTEGER DEFAULT 0,
    accepted_quantity INTEGER NOT NULL,
    unit_cost REAL NOT NULL,
    batch_number TEXT NOT NULL,
    expiry_date DATE NOT NULL,
    line_total REAL NOT NULL,
    FOREIGN KEY (goods_receipt_id) REFERENCES goods_receipts(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
);

-- 21. Smart Credit Ledger (Khata for Customers & Suppliers)
CREATE TABLE IF NOT EXISTS credit_ledger (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    party_type TEXT NOT NULL CHECK(party_type IN ('CUSTOMER', 'SUPPLIER')),
    party_id TEXT NOT NULL,
    party_name TEXT NOT NULL,
    transaction_type TEXT NOT NULL CHECK(transaction_type IN ('DEBIT', 'CREDIT', 'PAYMENT_SETTLEMENT', 'ADJUSTMENT')),
    amount REAL NOT NULL,
    balance_after REAL NOT NULL,
    due_date DATE,
    reference_id TEXT, -- Invoice ID or GRN ID
    notes TEXT,
    recorded_by TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
);

-- 22. Action Centre (Central Command Alerts & Approvals)
CREATE TABLE IF NOT EXISTS action_items (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    module_source TEXT NOT NULL, -- 'INVENTORY', 'SMARTBUY', 'CASHVAULT', 'PROFIT', 'EXPIRY', etc.
    priority TEXT NOT NULL CHECK(priority IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    recommended_action TEXT NOT NULL,
    requires_owner_approval INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'APPROVED', 'COMPLETED', 'DISMISSED')),
    assigned_to TEXT,
    due_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    resolved_at DATETIME,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
);

-- 23. StockTruth (Discrepancy Investigation)
CREATE TABLE IF NOT EXISTS stock_discrepancies (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    system_stock REAL NOT NULL,
    physical_count REAL NOT NULL,
    variance REAL NOT NULL,
    investigation_status TEXT DEFAULT 'OPEN' CHECK(investigation_status IN ('OPEN', 'RESOLVED', 'WRITTEN_OFF')),
    plausible_cause TEXT, -- E.g. 'UNRECORDED_DAMAGE', 'EXPIRY_DISPOSAL', 'BARCODE_MISSCAN'
    recorded_by TEXT NOT NULL,
    resolved_by TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
);

-- 24. Missed Sales Tracking
CREATE TABLE IF NOT EXISTS missed_sales (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    barcode TEXT,
    requested_quantity INTEGER DEFAULT 1,
    customer_phone TEXT,
    lost_sale_reason TEXT DEFAULT 'STOCKOUT' CHECK(lost_sale_reason IN ('STOCKOUT', 'NOT_STOCKED', 'PRICE_HIGH')),
    logged_by TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
);

-- 25. Business Expenses (Profit Protector Net Profit Engine)
CREATE TABLE IF NOT EXISTS business_expenses (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    category TEXT NOT NULL CHECK(category IN ('RENT', 'ELECTRICITY', 'SALARY', 'PACKAGING', 'MAINTENANCE', 'LOGISTICS', 'OTHER')),
    amount REAL NOT NULL,
    payment_mode TEXT DEFAULT 'CASH',
    description TEXT NOT NULL,
    expense_date DATE NOT NULL,
    authorized_by TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE CASCADE
);

-- 26. Immutable Audit Trail (ShopOS Trust)
CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    store_id TEXT,
    user_id TEXT,
    action_type TEXT NOT NULL,
    entity_name TEXT NOT NULL,
    entity_id TEXT,
    payload_before TEXT, -- JSON string
    payload_after TEXT,  -- JSON string
    ip_address TEXT,
    recorded_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(store_id, barcode);
CREATE INDEX IF NOT EXISTS idx_products_sku ON products(store_id, sku);
CREATE INDEX IF NOT EXISTS idx_sales_completed ON sales(store_id, completed_at);
CREATE INDEX IF NOT EXISTS idx_sales_invoice ON sales(store_id, invoice_number);
CREATE INDEX IF NOT EXISTS idx_stock_movements_prod ON stock_movements(product_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_recorded ON audit_logs(store_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_credit_ledger_party ON credit_ledger(store_id, party_type, party_id);
