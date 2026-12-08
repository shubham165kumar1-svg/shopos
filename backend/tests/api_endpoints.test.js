// SHOPOS REST API Integration Test Suite
// Zero-Network In-Process Dispatcher for Sandbox Safety & Instant Execution

const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const { server } = require('../src/server');

function makeRequest(method, path, body = null, token = null) {
    return new Promise((resolve, reject) => {
        const req = new EventEmitter();
        req.method = method;
        req.url = path;
        req.headers = {
            'content-type': 'application/json',
            ...(token ? { authorization: `Bearer ${token}` } : {})
        };

        const res = new EventEmitter();
        let statusCode = 200;
        let responseHeaders = {};
        let responseBody = '';

        res.writeHead = function (code, headers = {}) {
            statusCode = code;
            responseHeaders = { ...responseHeaders, ...headers };
            return this;
        };

        res.setHeader = function (name, val) {
            responseHeaders[name.toLowerCase()] = val;
            return this;
        };

        res.write = function (chunk) {
            if (chunk) responseBody += chunk.toString();
            return true;
        };

        res.end = function (chunk) {
            if (chunk) responseBody += chunk.toString();
            try {
                const parsed = JSON.parse(responseBody);
                resolve({ status: statusCode, headers: responseHeaders, data: parsed });
            } catch {
                resolve({ status: statusCode, headers: responseHeaders, raw: responseBody });
            }
        };

        // Dispatch directly to server handler
        server.emit('request', req, res);

        // Deliver body
        if (body) {
            req.emit('data', Buffer.from(JSON.stringify(body)));
        }
        req.emit('end');
    });
}

test('API Integration: Full In-Process Life Cycle Test Suite', async (t) => {
    let authToken = '';

    await t.test('POST /api/v1/auth/login succeeds with valid credentials', async () => {
        const res = await makeRequest('POST', '/api/v1/auth/login', {
            username: 'owner',
            password: 'password123'
        });
        assert.strictEqual(res.status, 200);
        assert.ok(res.data.success);
        assert.ok(res.data.data.token);
        authToken = res.data.data.token;
    });

    await t.test('GET /api/v1/counter/search returns products by barcode or name', async () => {
        const res = await makeRequest('GET', '/api/v1/counter/search?query=Amul', null, authToken);
        assert.strictEqual(res.status, 200);
        assert.ok(res.data.data.length > 0);
        assert.ok(res.data.data[0].name.includes('Amul'));
    });

    await t.test('POST /api/v1/counter/calculate computes accurate Indian GST', async () => {
        const searchRes = await makeRequest('GET', '/api/v1/counter/search?query=Fortune', null, authToken);
        const prodId = searchRes.data.data[0].id;
        const res = await makeRequest('POST', '/api/v1/counter/calculate', {
            items: [{ productId: prodId, quantity: 2, unitPrice: 145.0 }]
        }, authToken);
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.data.data.grandTotal, 290.0);
        assert.ok(res.data.data.cgstTotal > 0);
        assert.ok(res.data.data.sgstTotal > 0);
    });

    await t.test('GET /api/v1/cashvault/session retrieves drawer status', async () => {
        const res = await makeRequest('GET', '/api/v1/cashvault/session', null, authToken);
        assert.strictEqual(res.status, 200);
        assert.ok(res.data.data.session);
        assert.strictEqual(res.data.data.session.status, 'OPEN');
    });

    await t.test('GET /api/v1/smartbuy/compare evaluates wholesale landed cost', async () => {
        const res = await makeRequest('GET', '/api/v1/smartbuy/compare?barcode=8901499009876', null, authToken);
        assert.strictEqual(res.status, 200);
        assert.ok(res.data.data.length >= 2);
        assert.ok(res.data.data[0].effectiveUnitCost <= res.data.data[1].effectiveUnitCost);
    });

    await t.test('POST /api/v1/copilot/query answers live Hindi voice query', async () => {
        const res = await makeRequest('POST', '/api/v1/copilot/query', {
            query: 'Aaj kitni sale hui?'
        }, authToken);
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.data.data.intent, 'SALES_SUMMARY');
        assert.ok(res.data.data.answerHindi.includes('आज'));
    });

    await t.test('POST /api/v1/innovations/simulator projects financial outcomes', async () => {
        const res = await makeRequest('POST', '/api/v1/innovations/simulator', {
            priceChangePercent: 5.0,
            costChangePercent: 0.0
        }, authToken);
        assert.strictEqual(res.status, 200);
        assert.ok(res.data.data.impact);
        assert.ok(typeof res.data.data.impact.profitDelta === 'number');
    });

    await t.test('GET /api/v1/innovations/credit-ledger returns Khata balances', async () => {
        const res = await makeRequest('GET', '/api/v1/innovations/credit-ledger', null, authToken);
        assert.strictEqual(res.status, 200);
        assert.ok(res.data.data.customerReceivables);
        assert.ok(res.data.data.supplierPayables);
    });

    await t.test('GET /api/v1/innovations/multistore returns branch comparison', async () => {
        const res = await makeRequest('GET', '/api/v1/innovations/multistore', null, authToken);
        assert.strictEqual(res.status, 200);
        assert.ok(res.data.data.length >= 2, 'Should list HQ and Branch 2');
    });
});
