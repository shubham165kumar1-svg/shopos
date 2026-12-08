# SHOPOS — Smart Retail Operating System (v1.0)

**Your Shop. Your Profit. Your Control.**

SHOPOS is a unified, modular Smart Retail Operating System designed for Indian kirana stores, grocery shops, FMCG retailers, and multi-branch retail networks.

## Key Capabilities

- **Counter (POS):** Fast keyboard-friendly billing (`F2`, `F4`, `F8`, `Esc`), barcode lookup, GST Rule 46 CGST/SGST/IGST calculation, split payments, offline idempotency (`client_tx_id`), and auditable bill cancellations.
- **Inventory & StockTruth:** FIFO batch tracking, reorder point calculation, physical stock count reconciliation, and discrepancy audit trails.
- **CashVault:** ₹1–₹500 denomination matrix, opening/closing register verification, and separate non-destructive cash movement logging.
- **SmartBuy & Supplier Network:** Multi-supplier landed cost comparison, Buy X Get Y scheme evaluation, organic Supplier Trust Scores, PO authorization, and Goods Received Note (GRN) verification.
- **Profit Protector & Shop Health:** Strict separation of Revenue, COGS, Gross Profit, and Net Profit; composite 0–100 store health scorecard.
- **Voice Business Copilot & Action Centre:** Hindi, Hinglish, and English business Q&A grounded in live SQL queries, plus centralized approval workflows.
- **Innovations:** Shop Simulator (what-if pricing/cost engine), Smart Khata Credit Ledger, Expiry Rescue, Multi-Store Control, Customer Connect, Local Demand Network, and SwitchCare Migration.

## Quick Start

### Option 1: Standalone Interactive Prototype
Open [`prototype/SHOPOS_INTERACTIVE_PROTOTYPE.html`](prototype/SHOPOS_INTERACTIVE_PROTOTYPE.html) directly in any modern browser—no backend setup required.

### Option 2: Full-Stack Local Server (Node.js 24+)
```bash
npm run seed
npm test
npm start
```
Then open `http://localhost:3000` (default demo owner credentials: `owner` / `password123`).

### Option 3: Docker & PostgreSQL
```bash
cd docker
docker compose up -d --build
```

## Documentation
- [System Architecture & ER Diagram](docs/SHOPOS_SYSTEM_ARCHITECTURE.md)
- [REST API Reference](docs/API_DOCUMENTATION.md)
- [Retailer User Guide](docs/RETAILER_USER_GUIDE.md)
- [Supplier User Guide](docs/SUPPLIER_USER_GUIDE.md)
- [Admin Deployment Guide](docs/ADMIN_DEPLOYMENT_GUIDE.md)
- [Security & Compliance](docs/SECURITY_AND_COMPLIANCE.md)
