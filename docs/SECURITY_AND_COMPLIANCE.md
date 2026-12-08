# SHOPOS — Security, Privacy & Regulatory Compliance Matrix

---

## 1. Indian Regulatory Compliance Architecture

### A. GST Invoicing Rules (Rule 46 CGST Rules, 2017)
- **Consecutive Serial Numbering:** Unique per store, consecutive within financial year (`INV-STR-YYYYMMDD-SEQ`).
- **HSN Code Mapping:** 4-digit or 6-to-8 digit codes stored per item.
- **Tax Breakdown:** Automatic back-calculation of Taxable Value, CGST (50%), and SGST (50%) for intra-state sales, or IGST (100%) for inter-state deliveries.

### B. Payment Settlement vs. QR Display
- Display of dynamic UPI QR does NOT constitute legal payment confirmation.
- The checkout pipeline requires either automated gateway webhook callback or manual cashier reconciliation with bank UTR.

### C. Digital Personal Data Protection Act (DPDP Act, 2023)
- Customer phone numbers and emails require affirmative opt-in consent (`consent_marketing = 1`).
- Digital receipt links are delivered without marketing spam unless explicitly consented.

---

## 2. Security Architecture & Threat Model

| Security Vector | Implementation Detail | Status |
| :--- | :--- | :---: |
| **Password Hashing** | PBKDF2 with SHA-512 and individual cryptographically random 16-byte salts | Enforced |
| **RBAC Authorization** | Least-privilege matrix across 7 distinct roles | Enforced |
| **Tenant Isolation** | Foreign key constraints and store-scoped SQL filtering | Enforced |
| **Audit Logging** | Append-only immutable `audit_logs` table for mutations & bill cancels | Enforced |
| **Offline Billing Safety**| Cryptographic `client_tx_id` idempotency preventing duplicate bills | Enforced |
| **Financial Integrity** | Reversals and adjustments recorded without historical data mutation | Enforced |

---

## 3. Known Limitations & Disclosure
1. **AI Output Traceability:** The Voice Business Copilot translates natural language directly into deterministic SQL queries. Generative models are never permitted to guess financial figures or approve transactions without Owner authorization.
2. **Local Demand Aggregation:** Area-level trends enforce k-anonymity (minimum 5 participating retail stores). If fewer than 5 stores exist in a PIN code cluster, aggregated data is withheld to protect private shop margins.
