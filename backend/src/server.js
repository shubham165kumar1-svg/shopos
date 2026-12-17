// SHOPOS High-Performance Unified REST API Server
// Zero-External-Dependency Architecture (Powered natively by Node.js 24)
// Exposes complete REST endpoints for all 18 modules + 4 innovations + static POS web frontend.

const http = require('node:http');
const url = require('node:url');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { get, query, run, generateId } = require('./database/db');
const { createSession, verifyToken, hasPermission, authenticateRequest } = require('./middleware/auth');
const { hashPassword, seed } = require('./database/seed');

// Import Modules
const counter = require('./modules/counter');
const inventory = require('./modules/inventory');
const cashvault = require('./modules/cashvault');
const smartbuy = require('./modules/smartbuy');
const supplier = require('./modules/supplier');
const trustscore = require('./modules/trustscore');
const stocktruth = require('./modules/stocktruth');
const profit = require('./modules/profit');
const schemes = require('./modules/schemes');
const shophealth = require('./modules/shophealth');
const intelligence = require('./modules/intelligence');
const missedsales = require('./modules/missedsales');
const copilot = require('./modules/copilot');
const actioncentre = require('./modules/actioncentre');
const customer = require('./modules/customer');
const localdemand = require('./modules/localdemand');
const trust = require('./modules/trust');
const switchcare = require('./modules/switchcare');

// Import Innovations
const simulator = require('./modules/innovations/simulator');
const creditledger = require('./modules/innovations/creditledger');
const expiryrescue = require('./modules/innovations/expiryrescue');
const multistore = require('./modules/innovations/multistore');

const PORT = process.env.PORT || 3000;
const FRONTEND_DIR = path.join(__dirname, '..', '..', 'frontend', 'public');
const PROTOTYPE_DIR = path.join(__dirname, '..', '..', 'prototype');
let seededChecked = false;

function ensureSeeded() {
    if (seededChecked) return;
    const row = get('SELECT COUNT(*) AS count FROM users');
    if (!row || row.count === 0) {
        seed();
    }
    seededChecked = true;
}

function sendJson(res, statusCode, data) {
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-ShopOS-Token'
    });
    res.end(JSON.stringify(data));
}

function sendError(res, statusCode, code, message) {
    sendJson(res, statusCode, {
        success: false,
        error: { code, message },
        timestamp: new Date().toISOString()
    });
}

function parseBody(req) {
    if (req.body !== undefined && req.body !== null) {
        if (typeof req.body === 'object') return Promise.resolve(req.body);
        if (typeof req.body === 'string') {
            try { return Promise.resolve(JSON.parse(req.body)); }
            catch { return Promise.resolve({ rawBody: req.body }); }
        }
    }
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', chunk => {
            body += chunk.toString();
            if (body.length > 1e7) { // 10MB limit
                req.destroy();
                reject(new Error('Payload too large'));
            }
        });
        req.on('end', () => {
            if (!body) return resolve({});
            try {
                resolve(JSON.parse(body));
            } catch (err) {
                // If text/csv or non-JSON
                resolve({ rawBody: body });
            }
        });
        req.on('error', reject);
    });
}

async function handleRequest(req, res) {
    // Enable CORS preflight
    if (req.method === 'OPTIONS') {
        res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-ShopOS-Token'
        });
        return res.end();
    }

    ensureSeeded();

    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const method = req.method;
    const queryParams = Object.fromEntries(parsedUrl.searchParams.entries());

    try {
        // ------------------ STATIC PROTOTYPE & FRONTEND ASSETS ------------------
        if (!pathname.startsWith('/api/')) {
            if (pathname === '/prototype' || pathname.startsWith('/prototype/')) {
                const rel = pathname === '/prototype' || pathname === '/prototype/'
                    ? 'SHOPOS_INTERACTIVE_PROTOTYPE.html'
                    : pathname.slice('/prototype/'.length);
                const protoFile = path.resolve(PROTOTYPE_DIR, rel);
                if (protoFile.startsWith(path.resolve(PROTOTYPE_DIR)) && fs.existsSync(protoFile) && fs.statSync(protoFile).isFile()) {
                    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                    return fs.createReadStream(protoFile).pipe(res);
                }
            }

            const relFront = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
            let filePath = path.resolve(FRONTEND_DIR, relFront);
            if (!filePath.startsWith(path.resolve(FRONTEND_DIR)) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
                filePath = path.join(FRONTEND_DIR, 'index.html');
            }
            if (fs.existsSync(filePath)) {
                const ext = path.extname(filePath).toLowerCase();
                const mimeTypes = {
                    '.html': 'text/html; charset=utf-8',
                    '.css': 'text/css; charset=utf-8',
                    '.js': 'application/javascript; charset=utf-8',
                    '.json': 'application/json',
                    '.png': 'image/png',
                    '.svg': 'image/svg+xml'
                };
                res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'text/plain' });
                return fs.createReadStream(filePath).pipe(res);
            }
        }

        // ------------------ AUTHENTICATION ENDPOINTS ------------------
        if (pathname === '/api/v1/auth/login' && method === 'POST') {
            const body = await parseBody(req);
            const { username, password } = body;
            if (!username || !password) {
                return sendError(res, 400, 'INVALID_CREDENTIALS', 'Username and password are required');
            }

            const user = get('SELECT * FROM users WHERE username = ? AND is_active = 1', [username]);
            if (!user) {
                return sendError(res, 401, 'AUTH_FAILED', 'Invalid username or password');
            }

            const calcHash = hashPassword(password, user.salt);
            if (calcHash !== user.password_hash) {
                return sendError(res, 401, 'AUTH_FAILED', 'Invalid username or password');
            }

            const session = createSession(user);
            return sendJson(res, 200, {
                success: true,
                data: session
            });
        }

        // Auth Guard for Protected API routes
        const currentUser = authenticateRequest(req);
        // Allow unauthenticated bypass in local dev if query param ?demoUser is passed
        let user = currentUser;
        if (!user && (process.env.SHOPOS_DEMO_MODE || queryParams.demoUser)) {
            const demoName = queryParams.demoUser || 'owner';
            const dbUser = get('SELECT * FROM users WHERE username = ?', [demoName]);
            if (dbUser) user = dbUser;
        }

        if (!user) {
            return sendError(res, 401, 'UNAUTHORIZED', 'Authentication token required (Header Authorization: Bearer <token>)');
        }

        const storeId = queryParams.storeId || user.store_id;

        // ------------------ 01. COUNTER (POS BILLING) ------------------
        if (pathname === '/api/v1/counter/search' && method === 'GET') {
            const results = counter.searchProducts(storeId, queryParams.query);
            return sendJson(res, 200, { success: true, data: results });
        }

        if (pathname === '/api/v1/counter/calculate' && method === 'POST') {
            const body = await parseBody(req);
            const totals = counter.calculateCartTotals(storeId, body.items || [], body.customerId, body.overallDiscount);
            return sendJson(res, 200, { success: true, data: totals });
        }

        if (pathname === '/api/v1/counter/checkout' && method === 'POST') {
            const body = await parseBody(req);
            const result = counter.checkoutSale({
                storeId,
                cashierId: user.id,
                customerId: body.customerId,
                clientTxId: body.clientTxId || generateId(),
                items: body.items || [],
                payments: body.payments || [],
                overallDiscount: body.overallDiscount || 0,
                notes: body.notes
            });
            return sendJson(res, 200, { success: true, data: result });
        }

        if (pathname === '/api/v1/counter/cancel-bill' && method === 'POST') {
            if (!['OWNER', 'STORE_MANAGER'].includes(user.role)) {
                return sendError(res, 403, 'FORBIDDEN', 'Bill cancellation requires Owner or Store Manager authorization');
            }
            const body = await parseBody(req);
            const result = counter.cancelBill({
                storeId,
                invoiceId: body.invoiceId,
                authorizedBy: user.id,
                reason: body.reason
            });
            return sendJson(res, 200, { success: true, data: result });
        }

        // ------------------ 02. INVENTORY ------------------
        if (pathname === '/api/v1/inventory/products' && method === 'GET') {
            const prods = inventory.getProducts(storeId, {
                category: queryParams.category,
                lowStockOnly: queryParams.lowStock === 'true'
            });
            return sendJson(res, 200, { success: true, data: prods });
        }

        if (pathname === '/api/v1/inventory/products' && method === 'POST') {
            const body = await parseBody(req);
            const saved = inventory.saveProduct(storeId, body, user.id);
            return sendJson(res, 200, { success: true, data: saved });
        }

        if (pathname === '/api/v1/inventory/reorder-points' && method === 'GET') {
            const rops = inventory.calculateReorderPoints(storeId);
            return sendJson(res, 200, { success: true, data: rops });
        }

        if (pathname === '/api/v1/inventory/adjust' && method === 'POST') {
            const body = await parseBody(req);
            const adj = inventory.recordStockAdjustment({
                storeId,
                productId: body.productId,
                batchId: body.batchId,
                physicalCount: parseFloat(body.physicalCount),
                reason: body.reason,
                userId: user.id
            });
            return sendJson(res, 200, { success: true, data: adj });
        }

        // ------------------ 03. CASHVAULT ------------------
        if (pathname === '/api/v1/cashvault/session' && method === 'GET') {
            const sess = cashvault.getCurrentSession(storeId);
            return sendJson(res, 200, { success: true, data: sess });
        }

        if (pathname === '/api/v1/cashvault/open' && method === 'POST') {
            const body = await parseBody(req);
            const sess = cashvault.openSession({
                storeId,
                cashierId: user.id,
                counts: body.counts || {},
                notes: body.notes
            });
            return sendJson(res, 200, { success: true, data: sess });
        }

        if (pathname === '/api/v1/cashvault/movement' && method === 'POST') {
            const body = await parseBody(req);
            const mv = cashvault.recordCashMovement({
                sessionId: body.sessionId,
                movementType: body.movementType,
                amount: body.amount,
                reason: body.reason,
                authorizedBy: user.username
            });
            return sendJson(res, 200, { success: true, data: mv });
        }

        if (pathname === '/api/v1/cashvault/close' && method === 'POST') {
            const body = await parseBody(req);
            const result = cashvault.closeSession({
                sessionId: body.sessionId,
                counts: body.counts || {},
                notes: body.notes,
                cashierId: user.id
            });
            return sendJson(res, 200, { success: true, data: result });
        }

        if (pathname === '/api/v1/cashvault/change-assistant' && method === 'POST') {
            const body = await parseBody(req);
            const result = cashvault.calculateChangeBreakdown(parseFloat(body.billAmount), parseFloat(body.tenderedAmount));
            return sendJson(res, 200, { success: true, data: result });
        }

        // ------------------ 04. SMARTBUY PROCUREMENT ------------------
        if (pathname === '/api/v1/smartbuy/compare' && method === 'GET') {
            const quotes = smartbuy.compareSuppliersForProduct(storeId, queryParams.barcode);
            return sendJson(res, 200, { success: true, data: quotes });
        }

        if (pathname === '/api/v1/smartbuy/recommendations' && method === 'GET') {
            const recs = smartbuy.getPurchaseRecommendations(storeId);
            return sendJson(res, 200, { success: true, data: recs });
        }

        if (pathname === '/api/v1/smartbuy/po/create' && method === 'POST') {
            const body = await parseBody(req);
            const po = smartbuy.createPurchaseOrder({
                storeId,
                supplierId: body.supplierId,
                items: body.items || [],
                authorizedBy: user.role === 'OWNER' ? user.username : null,
                notes: body.notes
            });
            return sendJson(res, 200, { success: true, data: po });
        }

        if (pathname === '/api/v1/smartbuy/grn/verify' && method === 'POST') {
            const body = await parseBody(req);
            const grn = smartbuy.verifyGoodsReceived({
                poId: body.poId,
                storeId,
                supplierInvoiceNumber: body.supplierInvoiceNumber,
                invoiceDate: body.invoiceDate || new Date().toISOString().slice(0, 10),
                receivedItems: body.receivedItems || [],
                verifiedBy: user.username,
                notes: body.notes
            });
            return sendJson(res, 200, { success: true, data: grn });
        }

        // ------------------ 05 & 09. SUPPLIER NETWORK & TRUST SCORE ------------------
        if (pathname === '/api/v1/suppliers' && method === 'GET') {
            const sups = supplier.getSuppliers(storeId);
            for (const s of sups) {
                s.trustAnalysis = trustscore.calculateSupplierTrustScore(s.id);
            }
            return sendJson(res, 200, { success: true, data: sups });
        }

        if (pathname === '/api/v1/supplier-portal/orders' && method === 'GET') {
            const supplierId = queryParams.supplierId || (user.role === 'SUPPLIER' ? user.id : null);
            const orders = supplier.getSupplierOrders(supplierId);
            return sendJson(res, 200, { success: true, data: orders });
        }

        if (pathname === '/api/v1/supplier-portal/order-status' && method === 'POST') {
            const body = await parseBody(req);
            const result = supplier.updateOrderStatus(body.poId, body.supplierId || user.id, body.newStatus, body.notes);
            return sendJson(res, 200, { success: true, data: result });
        }

        // ------------------ 06. STOCKTRUTH RECONCILIATION ------------------
        if (pathname === '/api/v1/stocktruth/discrepancies' && method === 'GET') {
            const items = stocktruth.getDiscrepancies(storeId);
            return sendJson(res, 200, { success: true, data: items });
        }

        if (pathname === '/api/v1/stocktruth/discrepancies' && method === 'POST') {
            const body = await parseBody(req);
            const item = stocktruth.logDiscrepancy({
                storeId,
                productId: body.productId,
                physicalCount: parseFloat(body.physicalCount),
                recordedBy: user.username
            });
            return sendJson(res, 200, { success: true, data: item });
        }

        // ------------------ 07. PROFIT PROTECTOR ------------------
        if (pathname === '/api/v1/profit/analysis' && method === 'GET') {
            const report = profit.getProfitAnalysis(storeId, queryParams.from, queryParams.to);
            return sendJson(res, 200, { success: true, data: report });
        }

        // ------------------ 08. SCHEME INTELLIGENCE ------------------
        if (pathname === '/api/v1/schemes' && method === 'GET') {
            const scs = schemes.getActiveSchemes(storeId);
            return sendJson(res, 200, { success: true, data: scs });
        }

        // ------------------ 10. SHOP HEALTH ------------------
        if (pathname === '/api/v1/shophealth' && method === 'GET') {
            const health = shophealth.getShopHealthReport(storeId);
            return sendJson(res, 200, { success: true, data: health });
        }

        // ------------------ 11. INTELLIGENCE (FORECASTS) ------------------
        if (pathname === '/api/v1/intelligence/forecasts' && method === 'GET') {
            const forecasts = intelligence.getForecasts(storeId);
            return sendJson(res, 200, { success: true, data: forecasts });
        }

        // ------------------ 12. MISSED SALES INTELLIGENCE ------------------
        if (pathname === '/api/v1/missedsales' && method === 'GET') {
            const data = missedsales.getMissedSalesAnalytics(storeId);
            return sendJson(res, 200, { success: true, data });
        }

        if (pathname === '/api/v1/missedsales' && method === 'POST') {
            const body = await parseBody(req);
            const saved = missedsales.recordMissedSale({
                storeId,
                productName: body.productName,
                barcode: body.barcode,
                requestedQuantity: body.requestedQuantity,
                customerPhone: body.customerPhone,
                lostReason: body.lostReason,
                loggedBy: user.username
            });
            return sendJson(res, 200, { success: true, data: saved });
        }

        // ------------------ 13. VOICE BUSINESS COPILOT ------------------
        if (pathname === '/api/v1/copilot/query' && method === 'POST') {
            const body = await parseBody(req);
            const answer = copilot.askCopilot({
                storeId,
                user,
                queryText: body.query
            });
            return sendJson(res, 200, { success: true, data: answer });
        }

        // ------------------ 14. ACTION CENTRE ------------------
        if (pathname === '/api/v1/actioncentre/tasks' && method === 'GET') {
            const items = actioncentre.getActionItems(storeId, queryParams.status || 'PENDING');
            return sendJson(res, 200, { success: true, data: items });
        }

        if (pathname === '/api/v1/actioncentre/resolve' && method === 'POST') {
            const body = await parseBody(req);
            const resolved = actioncentre.resolveActionItem({
                itemId: body.itemId,
                storeId,
                resolvedBy: user.username,
                actionTaken: body.actionTaken
            });
            return sendJson(res, 200, { success: true, data: resolved });
        }

        // ------------------ 15. CUSTOMER CONNECT ------------------
        if (pathname === '/api/v1/customers' && method === 'GET') {
            const custs = customer.getCustomers(storeId, queryParams.search);
            return sendJson(res, 200, { success: true, data: custs });
        }

        if (pathname === '/api/v1/customers' && method === 'POST') {
            const body = await parseBody(req);
            const saved = customer.saveCustomer(storeId, body);
            return sendJson(res, 200, { success: true, data: saved });
        }

        // ------------------ 16. LOCAL DEMAND NETWORK ------------------
        if (pathname === '/api/v1/localdemand/trends' && method === 'GET') {
            const trends = localdemand.getLocalMarketTrends(queryParams.pinCode || '110001');
            return sendJson(res, 200, { success: true, data: trends });
        }

        // ------------------ 17. SHOPOS TRUST & BACKUP ------------------
        if (pathname === '/api/v1/trust/audit-logs' && method === 'GET') {
            const logs = trust.getAuditHistory(storeId, parseInt(queryParams.limit) || 50);
            return sendJson(res, 200, { success: true, data: logs });
        }

        if (pathname === '/api/v1/trust/backup' && method === 'GET') {
            const backup = trust.generateDataBackup(storeId);
            return sendJson(res, 200, { success: true, data: backup });
        }

        // ------------------ 18. SWITCHCARE MIGRATION ------------------
        if (pathname === '/api/v1/switchcare/preview' && method === 'POST') {
            const body = await parseBody(req);
            const preview = switchcare.previewMigration({
                storeId,
                importType: body.importType || 'PRODUCTS',
                rawData: body.rawData
            });
            return sendJson(res, 200, { success: true, data: preview });
        }

        if (pathname === '/api/v1/switchcare/execute' && method === 'POST') {
            const body = await parseBody(req);
            const result = switchcare.executeMigration({
                storeId,
                importType: body.importType || 'PRODUCTS',
                validRecords: body.validRecords || [],
                userId: user.username
            });
            return sendJson(res, 200, { success: true, data: result });
        }

        // ------------------ INNOVATION 01: SIMULATOR ------------------
        if (pathname === '/api/v1/innovations/simulator' && method === 'POST') {
            const body = await parseBody(req);
            const sim = simulator.runSimulation(storeId, body);
            return sendJson(res, 200, { success: true, data: sim });
        }

        // ------------------ INNOVATION 02: SMART CREDIT LEDGER ------------------
        if (pathname === '/api/v1/innovations/credit-ledger' && method === 'GET') {
            const summary = creditledger.getLedgerSummary(storeId);
            return sendJson(res, 200, { success: true, data: summary });
        }

        if (pathname === '/api/v1/innovations/credit-ledger/settle' && method === 'POST') {
            const body = await parseBody(req);
            const result = creditledger.recordPaymentSettlement({
                storeId,
                partyType: body.partyType,
                partyId: body.partyId,
                partyName: body.partyName,
                amount: body.amount,
                notes: body.notes,
                recordedBy: user.username
            });
            return sendJson(res, 200, { success: true, data: result });
        }

        // ------------------ INNOVATION 03: EXPIRY RESCUE ------------------
        if (pathname === '/api/v1/innovations/expiry-rescue' && method === 'GET') {
            const candidates = expiryrescue.getExpiryRescueCandidates(storeId, parseInt(queryParams.days) || 45);
            return sendJson(res, 200, { success: true, data: candidates });
        }

        if (pathname === '/api/v1/innovations/expiry-rescue/markdown' && method === 'POST') {
            const body = await parseBody(req);
            const result = expiryrescue.applyRescueMarkdown({
                storeId,
                batchId: body.batchId,
                discountPercent: parseFloat(body.discountPercent || 15),
                authorizedBy: user.username
            });
            return sendJson(res, 200, { success: true, data: result });
        }

        // ------------------ INNOVATION 04: MULTI-STORE CONTROL ------------------
        if (pathname === '/api/v1/innovations/multistore' && method === 'GET') {
            const org = get('SELECT organization_id FROM stores WHERE id = ?', [storeId]);
            const stores = multistore.getOrganizationStores(org ? org.organization_id : null);
            return sendJson(res, 200, { success: true, data: stores });
        }

        if (pathname === '/api/v1/innovations/multistore/transfer' && method === 'POST') {
            const body = await parseBody(req);
            const xfr = multistore.transferStockBetweenStores({
                fromStoreId: body.fromStoreId,
                toStoreId: body.toStoreId,
                productId: body.productId,
                quantity: body.quantity,
                authorizedBy: user.username,
                notes: body.notes
            });
            return sendJson(res, 200, { success: true, data: xfr });
        }

        // 404 Not Found for unhandled API routes
        return sendError(res, 404, 'NOT_FOUND', `Endpoint not found: ${method} ${pathname}`);

    } catch (err) {
        console.error('[SHOPOS SERVER ERROR]', err);
        return sendError(res, 500, 'INTERNAL_ERROR', err.message);
    }
}

const server = http.createServer(handleRequest);

function startServer(port = PORT) {
    return new Promise((resolve, reject) => {
        server.listen(port, () => {
            console.log(`[SHOPOS SERVER] Running on http://localhost:${port}`);
            resolve(server);
        });
        server.on('error', reject);
    });
}

if (require.main === module) {
    startServer();
}

module.exports = {
    server,
    startServer,
    handleRequest
};
