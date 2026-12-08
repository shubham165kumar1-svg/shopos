-- SHOPOS Production Cloud Database DDL (PostgreSQL 16+)
-- Fully Normalized, Multi-Tenant with Composite Foreign Keys and Indexes

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE organizations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    legal_name VARCHAR(255) NOT NULL,
    trade_name VARCHAR(255) NOT NULL,
    gstin VARCHAR(15) UNIQUE,
    pan VARCHAR(10),
    currency VARCHAR(3) DEFAULT 'INR',
    status VARCHAR(20) DEFAULT 'ACTIVE',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE stores (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    store_code VARCHAR(50) NOT NULL,
    name VARCHAR(255) NOT NULL,
    address TEXT NOT NULL,
    state_code VARCHAR(2) NOT NULL,
    pin_code VARCHAR(6) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    is_headquarters BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_org_store UNIQUE (organization_id, store_code)
);

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    store_id UUID REFERENCES stores(id) ON DELETE SET NULL,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    username VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    salt VARCHAR(64) NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    role VARCHAR(30) NOT NULL CHECK(role IN ('OWNER', 'STORE_MANAGER', 'CASHIER', 'INVENTORY_MANAGER', 'PROCUREMENT_MANAGER', 'SUPPLIER', 'SYS_ADMIN')),
    phone VARCHAR(20),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    sku VARCHAR(100) NOT NULL,
    barcode VARCHAR(100) NOT NULL,
    name VARCHAR(255) NOT NULL,
    hindi_name VARCHAR(255),
    category VARCHAR(100) NOT NULL,
    brand VARCHAR(100) NOT NULL,
    unit VARCHAR(20) DEFAULT 'PCS',
    hsn_code VARCHAR(10) NOT NULL,
    gst_rate NUMERIC(5,2) NOT NULL DEFAULT 0.0,
    purchase_price NUMERIC(12,2) NOT NULL,
    mrp NUMERIC(12,2) NOT NULL,
    selling_price NUMERIC(12,2) NOT NULL,
    min_stock_alert NUMERIC(12,2) NOT NULL DEFAULT 5.0,
    safety_stock NUMERIC(12,2) NOT NULL DEFAULT 10.0,
    lead_time_days INT NOT NULL DEFAULT 3,
    current_stock NUMERIC(12,2) NOT NULL DEFAULT 0.0,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_store_barcode UNIQUE (store_id, barcode)
);

CREATE TABLE inventory_batches (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    batch_number VARCHAR(100) NOT NULL,
    expiry_date DATE NOT NULL,
    purchase_cost NUMERIC(12,2) NOT NULL,
    quantity_available NUMERIC(12,2) NOT NULL DEFAULT 0.0,
    quantity_sold NUMERIC(12,2) NOT NULL DEFAULT 0.0,
    status VARCHAR(30) DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'NEAR_EXPIRY', 'EXPIRED', 'RESCUED', 'RETURNED')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE stock_movements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    batch_id UUID REFERENCES inventory_batches(id),
    movement_type VARCHAR(30) NOT NULL,
    quantity_delta NUMERIC(12,2) NOT NULL,
    stock_before NUMERIC(12,2) NOT NULL,
    stock_after NUMERIC(12,2) NOT NULL,
    reference_id VARCHAR(100),
    notes TEXT,
    created_by VARCHAR(100),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE sales (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    cashier_id UUID NOT NULL REFERENCES users(id),
    customer_id UUID,
    invoice_number VARCHAR(100) NOT NULL,
    client_tx_id VARCHAR(100) UNIQUE NOT NULL,
    subtotal NUMERIC(12,2) NOT NULL,
    discount_total NUMERIC(12,2) NOT NULL DEFAULT 0.0,
    taxable_amount NUMERIC(12,2) NOT NULL,
    cgst_total NUMERIC(12,2) NOT NULL DEFAULT 0.0,
    sgst_total NUMERIC(12,2) NOT NULL DEFAULT 0.0,
    igst_total NUMERIC(12,2) NOT NULL DEFAULT 0.0,
    grand_total NUMERIC(12,2) NOT NULL,
    payment_status VARCHAR(20) NOT NULL,
    billing_status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
    cancelled_at TIMESTAMP WITH TIME ZONE,
    cancelled_by VARCHAR(100),
    cancel_reason TEXT,
    completed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_store_invoice UNIQUE (store_id, invoice_number)
);

CREATE TABLE sale_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sale_id UUID NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    batch_id UUID REFERENCES inventory_batches(id),
    quantity NUMERIC(12,2) NOT NULL,
    unit_mrp NUMERIC(12,2) NOT NULL,
    unit_selling_price NUMERIC(12,2) NOT NULL,
    discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0.0,
    gst_rate NUMERIC(5,2) NOT NULL,
    cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0.0,
    sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0.0,
    igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0.0,
    total_amount NUMERIC(12,2) NOT NULL,
    purchase_cost_snapshot NUMERIC(12,2) NOT NULL
);

CREATE TABLE payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sale_id UUID NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    payment_method VARCHAR(20) NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    reference_tx_id VARCHAR(100),
    verification_status VARCHAR(30) NOT NULL DEFAULT 'VERIFIED',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE cash_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    cashier_id UUID NOT NULL REFERENCES users(id),
    session_date DATE NOT NULL,
    opening_cash NUMERIC(12,2) NOT NULL,
    expected_cash NUMERIC(12,2) NOT NULL DEFAULT 0.0,
    closing_cash NUMERIC(12,2),
    cash_difference NUMERIC(12,2),
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    notes TEXT,
    opened_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    closed_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE cash_denomination_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    cash_session_id UUID NOT NULL REFERENCES cash_sessions(id) ON DELETE CASCADE,
    entry_type VARCHAR(20) NOT NULL,
    c500 INT DEFAULT 0,
    c200 INT DEFAULT 0,
    c100 INT DEFAULT 0,
    c50 INT DEFAULT 0,
    c20 INT DEFAULT 0,
    c10 INT DEFAULT 0,
    c5 INT DEFAULT 0,
    c2 INT DEFAULT 0,
    c1 INT DEFAULT 0,
    calculated_total NUMERIC(12,2) NOT NULL,
    recorded_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE cash_movements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    cash_session_id UUID NOT NULL REFERENCES cash_sessions(id) ON DELETE CASCADE,
    movement_type VARCHAR(30) NOT NULL,
    amount NUMERIC(12,2) NOT NULL,
    reason TEXT NOT NULL,
    authorized_by VARCHAR(100) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    store_id UUID,
    user_id UUID,
    action_type VARCHAR(50) NOT NULL,
    entity_name VARCHAR(100) NOT NULL,
    entity_id VARCHAR(100),
    payload_before JSONB,
    payload_after JSONB,
    ip_address VARCHAR(50),
    recorded_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_products_store_barcode ON products(store_id, barcode);
CREATE INDEX idx_sales_store_completed ON sales(store_id, completed_at);
CREATE INDEX idx_audit_store_recorded ON audit_logs(store_id, recorded_at);
