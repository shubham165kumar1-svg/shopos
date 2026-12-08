# SHOPOS — Administrator Deployment & Operations Guide

---

## 1. Quick Start (Local POS Single-Terminal Mode)
Requires Node.js 24+ installed on Windows or Linux terminal:

```bash
# 1. Clone repository / navigate to project root
cd shopos

# 2. Seed database with realistic Indian FMCG data
npm run seed

# 3. Execute automated test suites (Rules + API)
npm run test

# 4. Start production server
npm start
```

Open browser at `http://localhost:3000`. Default owner login: `owner` / `password123`.

---

## 2. Cloud Multi-Tenant Deployment (Docker & PostgreSQL)

```bash
# 1. Navigate to docker directory
cd shopos/docker

# 2. Build and launch containers
docker compose up -d --build

# 3. Verify health
docker compose ps
docker logs -f shopos-core
```

---

## 3. Database Backup & Disaster Recovery

### Local SQLite Backup
```bash
# Generate safe hot backup using SQLite WAL checkpointing
sqlite3 backend/data/shopos.db ".backup 'backend/data/shopos_backup_$(date +%Y%m%d).db'"
```

### Cloud PostgreSQL Backup
```bash
pg_dump -U shopos_user -h localhost shopos_cloud > shopos_backup_$(date +%Y%m%d).sql
```

### JSON Data Export Endpoint
Call `GET /api/v1/trust/backup` with Owner Bearer Token to receive a complete portable JSON archive of all transactions, customers, suppliers, and audit logs.
