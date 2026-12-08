# SHOPOS REST API Documentation (v1.0)
*Smart Retail Operating System for Indian SMB Retailers*

---

## 1. Authentication & Security
SHOPOS implements stateless token authentication with role-based access control (RBAC).

### Role Hierarchy
1. `OWNER`: Full unrestricted access to store finances, approvals, and configurations.
2. `STORE_MANAGER`: POS billing, stock adjustments, day-end cash closing, and supplier viewing.
3. `CASHIER`: Rapid POS checkout, drawer cash counts, and basic customer search.
4. `INVENTORY_MANAGER`: Product catalogue, stock receiving (GRN), and physical counts.
5. `PROCUREMENT_MANAGER`: SmartBuy supplier comparison, quotes, and PO creation.
6. `SUPPLIER`: Dedicated portal for order acceptance, status dispatch, and catalogue pricing.
7. `SYS_ADMIN`: Tenant provisioning, audit log extraction, and disaster recovery.

---

## 2. API Endpoints Reference

### Auth Module
- **`POST /api/v1/auth/login`**
  - **Body:** `{ "username": "owner", "password": "password123" }`
  - **Response:** `{ "success": true, "data": { "token": "shopos_sess_...", "user": { ... } } }`

### Module 01: Counter POS
- **`GET /api/v1/counter/search?query=8901030012345`**
  - Fast barcode scan or text search. Returns active products with stock.
- **`POST /api/v1/counter/calculate`**
  - Evaluates GST back-calculation, taxable amounts, and CGST/SGST/IGST breakdown.
- **`POST /api/v1/counter/checkout`**
  - Completes retail bill, auto-deducts stock via FIFO, increments cash drawer expected balance.
  - **Idempotent:** Requires `client_tx_id` (offline sync safety).
- **`POST /api/v1/counter/cancel-bill`**
  - **Authorization:** `OWNER` or `STORE_MANAGER`.
  - Reverses stock, restores batches, adjusts expected cash, and records immutable audit log.

### Module 02: Inventory
- **`GET /api/v1/inventory/products?lowStock=true`**
  - Lists products, stock valuations, and gross margin percentages.
- **`POST /api/v1/inventory/adjust`**
  - Records physical stock count variance with reason and audit trail.
- **`GET /api/v1/inventory/reorder-points`**
  - Computes `ROP = (Avg Daily Sales × Lead Time) + Safety Stock`.

### Module 03: CashVault
- **`GET /api/v1/cashvault/session`**
  - Active session details, opening cash, and expected balance.
- **`POST /api/v1/cashvault/open`**
  - Opens register with denomination matrix (`c500`, `c200`, `c100`, etc.).
- **`POST /api/v1/cashvault/movement`**
  - Non-destructive cash expenses, withdrawals, or float additions.
- **`POST /api/v1/cashvault/close`**
  - Reconciles physical count vs expected cash; flags variance.
- **`POST /api/v1/cashvault/change-assistant`**
  - Optimal note denomination breakdown for customer change.

### Module 04: SmartBuy Procurement
- **`GET /api/v1/smartbuy/compare?barcode=8901499009876`**
  - Landed cost comparison across all wholesalers (Freight + GST - Schemes).
- **`GET /api/v1/smartbuy/recommendations`**
  - Basket-optimized reorder suggestions.
- **`POST /api/v1/smartbuy/po/create`**
  - Generates Purchase Order (Draft / Submitted).
- **`POST /api/v1/smartbuy/grn/verify`**
  - **Rule 3 & 4:** Verifies goods received, supports partial shipments, and increments inventory.

### Module 07: Profit Protector
- **`GET /api/v1/profit/analysis?from=...&to=...`**
  - Distinct Revenue, COGS, Gross Profit, Operating Expenses, and Net Profit.
  - Highlights margin squeezes and dead stock capital lockup.

### Module 13: Voice Business Copilot
- **`POST /api/v1/copilot/query`**
  - **Body:** `{ "query": "Aaj kitni sale hui?" }`
  - Deterministic answers grounded in live SQL data (Hindi & English).

### Innovations
- **`POST /api/v1/innovations/simulator`**: What-if price and cost elasticity simulation.
- **`GET /api/v1/innovations/credit-ledger`**: Smart Khata customer receivables and supplier payables.
- **`GET /api/v1/innovations/expiry-rescue`**: Batches nearing expiration with clearance discount recommendations.
- **`GET /api/v1/innovations/multistore`**: Multi-branch sales and inventory comparison.
- **`POST /api/v1/innovations/multistore/transfer`**: Inter-store stock transfer execution.
