# SHOPOS — Complete Smart Retail Operating System
## Master System Architecture & Engineering Specification (v1.0)
*Your Shop. Your Profit. Your Control.*

---

## 1. Executive Summary & Architectural Overview

SHOPOS is a unified, high-reliability, multi-tenant retail operating system engineered for Indian kirana stores, grocery shops, FMCG retailers, and multi-branch retail networks. Unlike fragmented point-of-sale software, SHOPOS unifies billing, inventory, cash registers, intelligent wholesale procurement, supplier networks, profit analytics, credit ledgers, and deterministic AI assistance into a single cohesive platform.

### Core Architectural Principles
1. **Financial & Inventory Determinism:** Calculations for landed costs, gross margins, GST (CGST/SGST/IGST), cash reconciliations, and stock positions are purely deterministic, audited, and strictly separated from generative/probabilistic AI models.
2. **Two-Phase Offline-First Architecture:** POS terminals continue high-speed billing during network drops using local transactional storage (`node:sqlite`) with cryptographic idempotency tokens (`client_tx_id`), replicating safely to the central cloud repository without race conditions or duplicate entries.
3. **Multi-Tenant Strict Isolation:** Tenant isolation is enforced at the database query layer through mandatory `organization_id` and `store_id` predicates, reinforced by role-based access control (RBAC).
4. **Immutable Audit Trails:** Financial adjustments, bill cancellations, cash movements, and stock reconciliations never overwrite or mutate historical records; reversals and audit events are appended.

```
+----------------------------------------------------------------------------------------------------+
|                                      SHOPOS CLIENT APPS LAYER                                      |
|  +---------------------------+  +---------------------------+  +--------------------------------+  |
|  |     SHOPOS COUNTER POS    |  |     OWNER COMMAND HUB     |  |    SUPPLIER EXTENSIBLE PORTAL  |  |
|  |  (React/TS, Hotkeys, PWA) |  |   (Analytics, Approvals)  |  |   (Catalog, Orders, Fulfill)   |  |
|  +-------------+-------------+  +-------------+-------------+  +---------------+----------------+  |
+----------------|------------------------------|--------------------------------|-------------------+
                 |                              |                                |
                 v                              v                                v
+----------------------------------------------------------------------------------------------------+
|                                    SHOPOS APPLICATION SERVICES GATEWAY                             |
|  - JWT / Session Auth  - Tenant Guard  - Rate Limiter  - Role Enforcement (7 Roles) - Audit Dispatch|
+----------------------------------------------------------------------------------------------------+
                                                |
        +---------------------------------------+---------------------------------------+
        |                                       |                                       |
        v                                       v                                       v
+-------------------------------+  +-------------------------------+  +-------------------------------+
|     CORE COMMERCE ENGINE      |  |     SUPPLY CHAIN & BUYING     |  |    FINANCIAL INTELLIGENCE     |
| - M01 Counter (GST Billing)   |  | - M04 SmartBuy Procurement    |  | - M03 CashVault (Denominations|
| - M02 Inventory Management    |  | - M05 Supplier Network Portal |  | - M07 Profit Protector        |
| - M06 StockTruth Reconciliation| | - M08 Scheme Intelligence     |  | - M09 Supplier Trust Score    |
| - M15 Customer Connect (CRM)  |  | - M16 Local Demand Network    |  | - Innovation: Smart Ledger    |
+-------------------------------+  +-------------------------------+  +-------------------------------+
        |                                       |                                       |
        +---------------------------------------+---------------------------------------+
                                                |
                                                v
+----------------------------------------------------------------------------------------------------+
|                             INTELLIGENCE & AUTOMATION SUBSYSTEM                                    |
|  - M11 ShopOS Intelligence (Forecasting)       - M13 Voice Business Copilot (Hindi/Hinglish/Eng)   |
|  - M12 Missed Sales Lost-Demand Engine         - M14 Action Centre (Central Command Dispatch)      |
|  - Innovation: Shop Simulator (What-If Engine) - Innovation: Expiry Rescue (Markdown/Return Engine)|
|  - Innovation: Multi-Store Control Hub         - M18 SwitchCare Migration & Ingestion Engine       |
+----------------------------------------------------------------------------------------------------+
                                                |
                                                v
+----------------------------------------------------------------------------------------------------+
|                                      PERSISTENCE & TRUST LAYER                                     |
|  - M17 ShopOS Trust (RBAC, Audit Log Store, Idempotent Sync, Encrypted Backup)                    |
|  - Cloud Persistence: PostgreSQL 16+ / Local Offline Terminal: SQLite with WAL Mode                |
+----------------------------------------------------------------------------------------------------+
```

---

## 2. Database Entity-Relationship (ER) Architecture

The data model is normalized to 3NF with dedicated indexation on composite tenant keys `(organization_id, store_id)` and business lookup keys (`barcode`, `sku`, `phone`, `order_number`).

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ STORES : owns
    STORES ||--o{ USERS : employs
    STORES ||--o{ PRODUCTS : stocks
    PRODUCTS ||--o{ PRODUCT_VARIANTS : has
    PRODUCT_VARIANTS ||--o{ INVENTORY_BATCHES : tracks
    STORES ||--o{ CUSTOMERS : serves
    STORES ||--o{ SUPPLIERS : engages
    SUPPLIERS ||--o{ SUPPLIER_CATALOG_ITEMS : offers
    
    STORES ||--o{ SALES : records
    SALES ||--|{ SALE_ITEMS : contains
    SALES ||--|{ PAYMENTS : settles
    
    STORES ||--o{ CASH_SESSIONS : opens
    CASH_SESSIONS ||--o{ CASH_DENOMINATION_LOGS : audits
    CASH_SESSIONS ||--o{ CASH_MOVEMENTS : tracks
    
    STORES ||--o{ PURCHASE_ORDERS : places
    PURCHASE_ORDERS ||--|{ PURCHASE_ORDER_ITEMS : specifies
    PURCHASE_ORDERS ||--o{ GOODS_RECEIPTS : receives
    GOODS_RECEIPTS ||--|{ GOODS_RECEIPT_ITEMS : verifies
    
    STORES ||--o{ STOCK_MOVEMENTS : logs
    STORES ||--o{ CREDIT_LEDGER_ENTRIES : maintains
    STORES ||--o{ ACTION_ITEMS : assigns
    STORES ||--o{ AUDIT_LOGS : immutably_records

    ORGANIZATIONS {
        uuid id PK
        string legal_name
        string trade_name
        string gstin
        string pan
        string currency
        string status
        timestamp created_at
    }

    STORES {
        uuid id PK
        uuid organization_id FK
        string store_code
        string name
        string address
        string state_code
        string pin_code
        string phone
        boolean is_active
    }

    USERS {
        uuid id PK
        uuid store_id FK
        string username
        string password_hash
        string full_name
        string role
        string phone
        boolean is_active
    }

    PRODUCTS {
        uuid id PK
        uuid store_id FK
        string sku
        string barcode
        string name
        string hindi_name
        string category
        string brand
        string hsn_code
        decimal gst_rate
        decimal purchase_price
        decimal mrp
        decimal selling_price
        decimal min_stock_alert
        decimal safety_stock
        int lead_time_days
        decimal current_stock
        boolean is_active
    }

    INVENTORY_BATCHES {
        uuid id PK
        uuid product_id FK
        string batch_number
        date expiry_date
        decimal purchase_cost
        decimal quantity_available
        decimal quantity_sold
        string status
    }

    SALES {
        uuid id PK
        uuid store_id FK
        uuid cashier_id FK
        uuid customer_id FK
        string invoice_number
        string client_tx_id
        decimal subtotal
        decimal discount_total
        decimal cgst_total
        decimal sgst_total
        decimal igst_total
        decimal grand_total
        string payment_status
        string billing_status
        string return_reason
        timestamp completed_at
    }

    SALE_ITEMS {
        uuid id PK
        uuid sale_id FK
        uuid product_id FK
        uuid batch_id FK
        decimal quantity
        decimal unit_mrp
        decimal unit_selling_price
        decimal discount_amount
        decimal tax_rate
        decimal cgst_amount
        decimal sgst_amount
        decimal igst_amount
        decimal total_amount
    }

    PURCHASE_ORDERS {
        uuid id PK
        uuid store_id FK
        uuid supplier_id FK
        string po_number
        string status
        decimal estimated_subtotal
        decimal estimated_tax
        decimal estimated_delivery
        decimal estimated_total
        timestamp authorized_at
    }

    GOODS_RECEIPTS {
        uuid id PK
        uuid purchase_order_id FK
        uuid store_id FK
        string grn_number
        string invoice_ref_number
        decimal received_total_cost
        string verification_status
        timestamp verified_at
    }

    CASH_SESSIONS {
        uuid id PK
        uuid store_id FK
        uuid cashier_id FK
        timestamp session_date
        decimal opening_cash
        decimal expected_cash
        decimal closing_cash
        decimal cash_difference
        string status
        string notes
    }

    CASH_DENOMINATION_LOGS {
        uuid id PK
        uuid cash_session_id FK
        string entry_type
        int count_500
        int count_200
        int count_100
        int count_50
        int count_20
        int count_10
        int count_5
        int count_2
        int count_1
        decimal calculated_total
        timestamp recorded_at
    }

    CREDIT_LEDGER_ENTRIES {
        uuid id PK
        uuid store_id FK
        string party_type
        uuid party_id
        string transaction_type
        decimal debit_amount
        decimal credit_amount
        decimal balance_after
        date due_date
        string reference_invoice
        string notes
    }

    ACTION_ITEMS {
        uuid id PK
        uuid store_id FK
        string module_source
        string priority
        string title
        string description
        string recommended_action
        string status
        uuid assigned_to FK
        timestamp due_at
    }

    AUDIT_LOGS {
        uuid id PK
        uuid store_id FK
        uuid user_id FK
        string action_name
        string entity_name
        string entity_id
        json payload_before
        json payload_after
        string ip_address
        timestamp recorded_at
    }
```

---

## 3. Module Dependency & Interaction Matrix

```mermaid
graph TD
    M17[M17: Trust, Auth & Audit] --> M01[M01: Counter POS]
    M17 --> M02[M02: Inventory Engine]
    M17 --> M03[M03: CashVault]
    M17 --> M05[M05: Supplier Network]
    
    M01 -- "1. Auto-deducts stock (FIFO)" --> M02
    M01 -- "2. Updates Cash balance" --> M03
    M01 -- "3. Records customer loyalty & purchase" --> M15[M15: Customer Connect]
    M01 -- "4. Generates revenue & sales data" --> M07[M07: Profit Protector]
    M01 -- "5. Unsettled balance creates khata entry" --> SCL[Smart Credit Ledger]
    
    M02 -- "Stock depletion triggers reorder point" --> M04[M04: SmartBuy Engine]
    M02 -- "Near-expiry batches flag" --> EXP[Expiry Rescue]
    M02 -- "Discrepancy audit" --> M06[M06: StockTruth]
    
    M04 -- "Reads supplier pricing & landed costs" --> M05
    M04 -- "Evaluates bulk/free deals" --> M08[M08: Scheme Intelligence]
    M04 -- "Generates PO on owner approval" --> M05
    
    M05 -- "Tracks fulfillment & on-time metrics" --> M09[M09: Supplier Trust Score]
    M05 -- "GRN goods received verification" --> M02
    M05 -- "Supplier bill payable" --> SCL
    
    M01 & M02 & M03 & M07 --> M10[M10: Shop Health Reporter]
    M01 & M02 & M12[M12: Missed Sales] --> M11[M11: Forecasting Engine]
    
    M06 & M07 & M09 & EXP & M03 --> M14[M14: Action Centre]
    
    M10 & M11 & M07 & M02 --> M13[M13: Voice Business Copilot]
    M07 & M02 --> SIM[Shop Simulator]
    M02 & M04 --> LDN[M16: Local Demand Network]
    M01 & M02 --> MSC[Multi-Store Control]
    SWC[M18: SwitchCare] --> M02 & M05 & M15
```

---

## 4. API Specification Contracts

The SHOPOS backend exposes RESTful APIs structured with consistent JSON envelopes:
`{ "success": boolean, "data": T, "error": { "code": string, "message": string }, "timestamp": ISO8601 }`.

| Endpoint | Method | Role Req. | Purpose | Payload Summary / Response |
| :--- | :---: | :---: | :--- | :--- |
| `/api/v1/auth/login` | POST | Anonymous | Authenticate user & issue session token | `{ username, password }` -> `{ token, user: { id, role, store_id } }` |
| `/api/v1/counter/search` | GET | Cashier+ | Real-time barcode & text lookup | `?query=890123...` -> `[ProductWithBatches]` |
| `/api/v1/counter/checkout` | POST | Cashier+ | Complete sale, deduct stock, credit cash/UPI | `{ client_tx_id, customer_id, items: [...], payments: [...] }` -> `{ invoice }` |
| `/api/v1/counter/cancel-bill` | POST | Owner, Mgr | Reversible bill cancellation with audit | `{ invoice_id, reason, auth_pin }` -> `{ reversal_id, status: 'CANCELLED' }` |
| `/api/v1/inventory/products` | GET/POST | InvMgr+ | CRUD products & view real-time stock | `{ sku, barcode, name, gst_rate, purchase_price, selling_price, ... }` |
| `/api/v1/inventory/reconcile` | POST | InvMgr, Owner | StockTruth physical count reconciliation | `{ product_id, batch_id, physical_count, reason }` -> `{ delta, adjustment_id }` |
| `/api/v1/cashvault/sessions/current` | GET | Cashier+ | Retrieve active drawer status & expected cash | Response: `{ session_id, opening_cash, cash_sales, withdrawals, expected }` |
| `/api/v1/cashvault/entry` | POST | Cashier+ | Record denomination-wise physical cash | `{ session_id, type: 'OPEN'|'CLOSE', counts: { c500, c200, ... } }` |
| `/api/v1/cashvault/movement` | POST | Cashier+ | Non-destructive cash expense/deposit | `{ session_id, type: 'EXPENSE'|'DRAW', amount, reason, authorized_by }` |
| `/api/v1/smartbuy/compare` | GET | ProcMgr, Owner | Multi-supplier landed cost comparison | `?product_id=...` -> `[SupplierQuotesWithLandedCostAndTrustScore]` |
| `/api/v1/smartbuy/po/create` | POST | ProcMgr, Owner | Draft or authorize purchase order | `{ supplier_id, items: [{ product_id, qty, unit_price }] }` -> `{ po_number }` |
| `/api/v1/smartbuy/grn/verify` | POST | InvMgr, Owner | Verify received goods & increase stock | `{ po_id, invoice_ref, items_received: [{ product_id, qty_received }] }` |
| `/api/v1/profit/analysis` | GET | Owner | True profit breakdown (Rev, COGS, GP, Net) | `?from=...&to=...` -> `{ revenue, cogs, gross_profit, expenses, net_profit }` |
| `/api/v1/copilot/query` | POST | Owner, Mgr | Deterministic AI voice/text business Q&A | `{ query: "Aaj kitni sale hui?", language: "hi"|"en" }` -> `{ answer, data_metrics }` |
| `/api/v1/action-centre/tasks` | GET/PATCH | All | Central business dispatch & notifications | `{ task_id, status: 'DONE'|'DISMISSED', resolution_notes }` |
| `/api/v1/credit-ledger/entries`| GET/POST | Mgr, Owner | Khata management (Customer & Supplier) | `{ party_type: 'CUSTOMER', party_id, amount, type: 'PAYMENT' }` |
| `/api/v1/simulator/run` | POST | Owner | What-if financial impact projection | `{ price_changes: [...], cost_changes: [...] }` -> `{ projected_gp_change }` |

---

## 5. Security & Regulatory Compliance (Indian Retail Framework)

1. **GST Invoicing Rules (Rule 46 CGST Rules):**
   - Invoices require Consecutive Serial Number, Date, Customer Name/GSTIN (B2B), HSN 4/6-8 digits, Taxable Value, CGST/SGST/IGST breakdown, and Place of Supply.
   - SHOPOS auto-calculates intra-state vs. inter-state tax based on Store State Code vs. Customer State Code.
2. **Payment Reconciliation vs. Display:**
   - Displaying a dynamic UPI QR is strictly decoupled from payment confirmation. The checkout pipeline demands either verified webhook / payment gateway API receipt or explicit cashier reconciliation with audit flags.
3. **Data Protection & Privacy (DPDP Act 2023):**
   - Customer phone numbers and consent states are explicitly stored with opt-in status. Promotional SMS/WhatsApp triggers require verified consent flags.
4. **Tenant Data Boundary Enforcement:**
   - Aggregated features such as the *Local Demand Network* enforce differential privacy: minimum group k-anonymity (n >= 5 independent retailers) and volume binning so that no single shop's numbers can be reverse-engineered.

---

## 6. Phased Implementation Roadmap

- **Phase 1: Foundation & Data Architecture** — Database schema creation (PostgreSQL + SQLite), RBAC security engine, tenant context, multi-currency/INR formatters, and audit dispatcher.
- **Phase 2: Daily Operations Engine** — SHOPOS Counter (barcode scanning, cart, GST invoice generator, payment split, offline sync queue), SHOPOS Inventory (batches, stock movements), SHOPOS CashVault (denomination counting, separate movement logs).
- **Phase 3: Wholesale Procurement & Supply Chain** — SmartBuy landed-cost optimization, Supplier Network portal, Scheme Intelligence (BOGO/bulk), Supplier Trust Score, and Goods Received Notes (GRN) verification.
- **Phase 4: Financial Intelligence & Innovations** — Profit Protector (true gross vs net profit), Smart Credit Ledger (Khata), Shop Health reports, Expiry Rescue, and Shop Simulator.
- **Phase 5: Deterministic AI & Action Command** — Voice Business Copilot (Hindi/Hinglish NLP engine mapped to live SQL queries), Action Centre command hub, Missed Sales tracking, Customer Connect loyalty.
- **Phase 6: Multi-Store & Migration** — Local Demand Network, Multi-Store cross-branch transfers, SwitchCare CSV/Excel data migrator, and automated end-to-end integration test suite.
