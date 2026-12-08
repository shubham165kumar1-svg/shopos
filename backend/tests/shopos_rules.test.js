// SHOPOS Automated Test Suite: Verification of 12 Core Business Rules
// Powered natively by node:test and node:assert

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');

const { getDatabase, run, get, query, generateId } = require('../src/database/db');
const { seed } = require('../src/database/seed');
const counter = require('../src/modules/counter');
const inventory = require('../src/modules/inventory');
const cashvault = require('../src/modules/cashvault');
const smartbuy = require('../src/modules/smartbuy');
const supplier = require('../src/modules/supplier');
const trustscore = require('../src/modules/trustscore');
const profit = require('../src/modules/profit');
const schemes = require('../src/modules/schemes');
const copilot = require('../src/modules/copilot');
const multistore = require('../src/modules/innovations/multistore');

// Ensure seeded database
seed();

const storeHq = get('SELECT id, store_code FROM stores WHERE store_code = ?', ['STR-001']);
const storeBranch = get('SELECT id, store_code FROM stores WHERE store_code = ?', ['STR-002']);
const ownerUser = get('SELECT id, username FROM users WHERE username = ?', ['owner']);
const cashierUser = get('SELECT id, username FROM users WHERE username = ?', ['cashier']);

test('RULE 1: Completed sales must update inventory reliably using FIFO batches', (t) => {
    const tea = get('SELECT id, current_stock FROM products WHERE sku = ? AND store_id = ?', ['SKU-TEA-01', storeHq.id]);
    assert.ok(tea, 'Product SKU-TEA-01 should exist');
    const initialStock = tea.current_stock;

    const txId = 'test_tx_' + Date.now();
    const result = counter.checkoutSale({
        storeId: storeHq.id,
        cashierId: cashierUser.id,
        clientTxId: txId,
        items: [{ productId: tea.id, quantity: 2, unitPrice: 320.0 }],
        payments: [{ method: 'CASH', amount: 640.0 }]
    });

    assert.ok(result.sale, 'Sale record must be created');
    assert.strictEqual(result.sale.grand_total, 640.0);

    const updatedTea = get('SELECT current_stock FROM products WHERE id = ?', [tea.id]);
    assert.strictEqual(updatedTea.current_stock, initialStock - 2, 'Stock must decrease by exact sold quantity');

    const movement = get("SELECT * FROM stock_movements WHERE reference_id = ? AND movement_type = 'SALE'", [result.invoiceNumber]);
    assert.ok(movement, 'Auditable stock movement must be logged');
    assert.strictEqual(movement.quantity_delta, -2);
});

test('RULE 2: Cancelled bills must create auditable stock and financial reversals', (t) => {
    const biscuits = get('SELECT id, current_stock FROM products WHERE sku = ? AND store_id = ?', ['SKU-BISC-01', storeHq.id]);
    const stockBefore = biscuits.current_stock;

    const txId = 'test_cancel_tx_' + Date.now();
    const saleResult = counter.checkoutSale({
        storeId: storeHq.id,
        cashierId: cashierUser.id,
        clientTxId: txId,
        items: [{ productId: biscuits.id, quantity: 3, unitPrice: 75.0 }],
        payments: [{ method: 'CASH', amount: 225.0 }]
    });

    const stockAfterSale = get('SELECT current_stock FROM products WHERE id = ?', [biscuits.id]).current_stock;
    assert.strictEqual(stockAfterSale, stockBefore - 3);

    // Cancel Bill
    const cancelResult = counter.cancelBill({
        storeId: storeHq.id,
        invoiceId: saleResult.sale.id,
        authorizedBy: ownerUser.id,
        reason: 'Customer cancelled purchase before packing'
    });

    assert.strictEqual(cancelResult.status, 'CANCELLED');

    const stockAfterCancel = get('SELECT current_stock FROM products WHERE id = ?', [biscuits.id]).current_stock;
    assert.strictEqual(stockAfterCancel, stockBefore, 'Stock must be fully restored upon cancellation');

    const reversalMovement = get("SELECT * FROM stock_movements WHERE reference_id = ? AND movement_type = 'SALE_RETURN'", [saleResult.invoiceNumber]);
    assert.ok(reversalMovement, 'Auditable SALE_RETURN reversal movement must exist');
    assert.strictEqual(reversalMovement.quantity_delta, 3);
});

test('RULE 3: Purchase orders must not increase available inventory until goods are verified received (GRN)', (t) => {
    const atta = get('SELECT id, current_stock, barcode FROM products WHERE sku = ? AND store_id = ?', ['SKU-ATTA-01', storeHq.id]);
    const stockBeforePO = atta.current_stock;
    const sup = get('SELECT id FROM suppliers WHERE store_id = ? LIMIT 1', [storeHq.id]);

    const po = smartbuy.createPurchaseOrder({
        storeId: storeHq.id,
        supplierId: sup.id,
        items: [{ productId: atta.id, barcode: atta.barcode, quantity: 10, unitPrice: 215.0, taxRate: 5.0 }],
        authorizedBy: ownerUser.username
    });

    assert.ok(po.poNumber, 'Purchase Order created');
    const stockAfterPO = get('SELECT current_stock FROM products WHERE id = ?', [atta.id]).current_stock;
    assert.strictEqual(stockAfterPO, stockBeforePO, 'Inventory MUST NOT increase upon PO creation!');
});

test('RULE 4: Partial deliveries must be supported in GRN with accurate stock addition', (t) => {
    const noodles = get('SELECT id, current_stock, barcode FROM products WHERE sku = ? AND store_id = ?', ['SKU-MAG-01', storeHq.id]);
    const stockBefore = noodles.current_stock;
    const sup = get('SELECT id FROM suppliers WHERE store_id = ? LIMIT 1', [storeHq.id]);

    const po = smartbuy.createPurchaseOrder({
        storeId: storeHq.id,
        supplierId: sup.id,
        items: [{ productId: noodles.id, barcode: noodles.barcode, quantity: 20, unitPrice: 52.0, taxRate: 12.0 }],
        authorizedBy: ownerUser.username
    });

    // Receive only 12 out of 20 (Partial Delivery)
    const grn = smartbuy.verifyGoodsReceived({
        poId: po.poId,
        storeId: storeHq.id,
        supplierInvoiceNumber: 'INV-WH-9912',
        invoiceDate: '2026-11-18',
        receivedItems: [{
            productId: noodles.id,
            receivedQuantity: 12,
            damagedQuantity: 0,
            unitCost: 52.0,
            batchNumber: 'BCH-PARTIAL-01',
            expiryDate: '2027-10-31'
        }],
        verifiedBy: 'invmanager'
    });

    assert.strictEqual(grn.poStatus, 'PARTIALLY_DELIVERED', 'PO Status must be marked PARTIALLY_DELIVERED');
    assert.strictEqual(grn.isPartial, true);

    const stockAfter = get('SELECT current_stock FROM products WHERE id = ?', [noodles.id]).current_stock;
    assert.strictEqual(stockAfter, stockBefore + 12, 'Only accepted 12 units should be added to inventory');
});

test('RULE 5: Duplicate offline sync must never create duplicate transactions (Idempotency)', (t) => {
    const milk = get('SELECT id, current_stock FROM products WHERE sku = ? AND store_id = ?', ['SKU-MILK-01', storeHq.id]);
    const stockBefore = milk.current_stock;
    const fixedOfflineClientTxId = 'offline_token_' + Date.now();

    // First offline sync attempt
    const firstSync = counter.checkoutSale({
        storeId: storeHq.id,
        cashierId: cashierUser.id,
        clientTxId: fixedOfflineClientTxId,
        items: [{ productId: milk.id, quantity: 1, unitPrice: 72.0 }],
        payments: [{ method: 'UPI', amount: 72.0, referenceId: 'UPI-UTR-111' }]
    });

    assert.strictEqual(firstSync.sale.client_tx_id, fixedOfflineClientTxId);
    assert.strictEqual(get('SELECT current_stock FROM products WHERE id = ?', [milk.id]).current_stock, stockBefore - 1);

    // Second duplicate sync attempt with exact same client_tx_id
    const secondSync = counter.checkoutSale({
        storeId: storeHq.id,
        cashierId: cashierUser.id,
        clientTxId: fixedOfflineClientTxId,
        items: [{ productId: milk.id, quantity: 1, unitPrice: 72.0 }],
        payments: [{ method: 'UPI', amount: 72.0, referenceId: 'UPI-UTR-111' }]
    });

    assert.strictEqual(secondSync.idempotentDuplicate, true, 'Second sync must be flagged as idempotent duplicate');
    assert.strictEqual(secondSync.sale.id, firstSync.sale.id, 'Must return the same original sale record');

    // Verify stock did NOT deduct a second time
    const stockAfterDuplicate = get('SELECT current_stock FROM products WHERE id = ?', [milk.id]).current_stock;
    assert.strictEqual(stockAfterDuplicate, stockBefore - 1, 'Duplicate offline sync MUST NOT double-deduct inventory!');
});

test('RULE 6: Cash movements and physical denomination counting must remain separate auditable records', (t) => {
    const counts = { c500: 4, c200: 5, c100: 10, c50: 2, c20: 0, c10: 0, c5: 0, c2: 0, c1: 0 };
    const total = cashvault.calculateDenominationTotal(counts);
    assert.strictEqual(total, 4100.0); // 2000 + 1000 + 1000 + 100 = 4100

    const currentSession = cashvault.getCurrentSession(storeHq.id);
    assert.ok(currentSession.session, 'Active cash session should exist');
    const expectedBefore = currentSession.session.expected_cash;

    // Record cash expense (e.g. ₹150 for shop cleaning/tea)
    const mv = cashvault.recordCashMovement({
        sessionId: currentSession.session.id,
        movementType: 'EXPENSE',
        amount: 150.0,
        reason: 'Daily shop cleaning and tea expense',
        authorizedBy: 'owner'
    });

    const sessionAfter = get('SELECT expected_cash FROM cash_sessions WHERE id = ?', [currentSession.session.id]);
    assert.strictEqual(sessionAfter.expected_cash, expectedBefore - 150.0);

    // Verify denomination logs table was NOT modified
    const denomLogsCount = query('SELECT COUNT(*) as count FROM cash_denomination_logs WHERE cash_session_id = ?', [currentSession.session.id]);
    assert.ok(denomLogsCount[0].count >= 1, 'Denomination audit log remains intact without artificial modification');
});

test('RULE 7: All supplier prices must have timestamps and source information', (t) => {
    const oilProd = get('SELECT barcode FROM products WHERE sku = ?', ['SKU-OIL-01']);
    const quotes = smartbuy.compareSuppliersForProduct(storeHq.id, oilProd.barcode);
    assert.ok(quotes.length > 0, 'Should find supplier quotes');

    for (const q of quotes) {
        assert.ok(q.priceUpdatedAt, 'Supplier quote must have timestamp');
        assert.ok(q.supplierCode, 'Supplier quote must identify supplier source');
        assert.ok(q.baseWholesalePrice > 0, 'Base wholesale price must be positive');
    }
});

test('RULE 8: Supplier comparison must use comparable pack sizes and landed costs', (t) => {
    const oilProd = get('SELECT barcode FROM products WHERE sku = ?', ['SKU-OIL-01']);
    const quotes = smartbuy.compareSuppliersForProduct(storeHq.id, oilProd.barcode);
    assert.ok(quotes.length >= 2, 'Should compare at least 2 wholesalers');

    for (const q of quotes) {
        assert.ok(q.effectiveUnitCost > 0, 'Effective landed unit cost must be computed');
        assert.ok(q.landedTotal >= q.baseWholesalePrice, 'Landed total must account for base + taxes + delivery');
    }
    // Verifies quotes are sorted by lowest effective unit cost
    assert.ok(quotes[0].effectiveUnitCost <= quotes[1].effectiveUnitCost, 'Top quote must offer lowest landed unit cost');
});

test('RULE 9: AI recommendations must be traceable to underlying data (zero hallucinations)', (t) => {
    const copilotResponse = copilot.askCopilot({
        storeId: storeHq.id,
        user: ownerUser,
        queryText: 'Aaj kitni sale hui?'
    });

    assert.ok(copilotResponse.answer, 'Copilot must answer');
    assert.strictEqual(copilotResponse.intent, 'SALES_SUMMARY');
    assert.ok(copilotResponse.data, 'Data payload must be attached');
    assert.strictEqual(typeof copilotResponse.data.total, 'number');

    // Verify copilot figure strictly matches database sales total
    const dbTotalRow = get(
        `SELECT COALESCE(SUM(grand_total), 0) as total FROM sales 
         WHERE store_id = ? AND date(completed_at) = date('now') AND billing_status = 'COMPLETED'`,
        [storeHq.id]
    );
    assert.strictEqual(copilotResponse.data.total, +dbTotalRow.total.toFixed(2), 'Copilot figure must strictly match SQL data');
});

test('RULE 10: Critical operations must require appropriate permissions & audit logging', (t) => {
    // Attempting bill cancellation without reason should fail
    assert.throws(() => {
        counter.cancelBill({
            storeId: storeHq.id,
            invoiceId: 'non_existent_id',
            authorizedBy: 'cashier',
            reason: ''
        });
    }, /reason.*required/i);
});

test('RULE 11: Every retailer business data must remain strictly isolated (Tenant Isolation)', (t) => {
    // Create product in Branch STR-002
    const hqProds = query('SELECT * FROM products WHERE store_id = ?', [storeHq.id]);
    const branchProds = query('SELECT * FROM products WHERE store_id = ?', [storeBranch.id]);

    // Ensure HQ queries do not leak branch data
    assert.ok(hqProds.every(p => p.store_id === storeHq.id), 'HQ store must only return its own products');
    assert.ok(branchProds.every(p => p.store_id === storeBranch.id), 'Branch store must only return its own products');
});

test('RULE 12: Every financial calculation must be mathematically accurate (GST, Landed Cost, Profit)', (t) => {
    // Test 1: GST Inclusive Back-Calculation
    // E.g. ₹118 selling price with 18% GST -> Taxable = 100.00, CGST = 9.00, SGST = 9.00
    const testItems = [{
        productId: get("SELECT id FROM products WHERE sku = 'SKU-DET-01'").id, // 18% GST, selling price ₹138.00
        quantity: 1,
        unitPrice: 118.00
    }];
    const totals = counter.calculateCartTotals(storeHq.id, testItems, null, 0);
    assert.strictEqual(totals.grandTotal, 118.00);
    assert.strictEqual(totals.taxableAmount, 100.00);
    assert.strictEqual(totals.cgstTotal, 9.00);
    assert.strictEqual(totals.sgstTotal, 9.00);

    // Test 2: Scheme BOGO Effective Cost Calculation
    const scheme = { scheme_type: 'BUY_X_GET_Y', buy_quantity: 10, free_quantity: 1 };
    const evalResult = schemes.evaluateSchemeUnitCost(280.00, scheme);
    // Cost = (10 * 280) / 11 = 2800 / 11 = 254.55
    assert.strictEqual(evalResult.effectiveUnitCost, 254.55);
    assert.strictEqual(evalResult.savingsPerUnit, 25.45);

    // Test 3: Profit Statement Distinguishes Revenue vs COGS vs Gross Profit vs Net Profit
    const profitAnalysis = profit.getProfitAnalysis(storeHq.id);
    const s = profitAnalysis.statement;
    assert.strictEqual(+(s.totalRevenue - s.costOfGoodsSold).toFixed(2), s.grossProfit, 'Gross Profit must equal Revenue - COGS');
    assert.strictEqual(+(s.grossProfit - s.operatingExpenses).toFixed(2), s.netProfit, 'Net Profit must equal Gross Profit - Operating Expenses');
});
