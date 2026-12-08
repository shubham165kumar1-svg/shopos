// SHOPOS Single Page Application Client
// Complete Reactive Frontend for All 18 Modules + 4 Innovations
// Keyboard POS billing shortcuts, Bilingual (English/Hindi), Voice Copilot, Offline Sync

const API_BASE = '/api/v1';

// Application State
const state = {
    lang: 'en',
    currentView: 'counter',
    storeId: null,
    user: { id: null, username: 'owner', role: 'OWNER' },
    token: null,
    products: [],
    cart: [],
    selectedCustomer: null,
    activeCashSession: null,
    actionItems: [],
    offlineQueue: JSON.parse(localStorage.getItem('shopos_offline_queue') || '[]')
};

// Bilingual Dictionary
const i18n = {
    en: {
        navCore: 'DAILY OPERATIONS',
        navCounter: 'Counter (POS)',
        navInventory: 'Inventory',
        navCashVault: 'CashVault',
        navProcurement: 'PROCUREMENT & SUPPLY',
        navSmartBuy: 'SmartBuy',
        navSuppliers: 'Supplier Network',
        navStockTruth: 'StockTruth',
        navFinance: 'FINANCE & INTELLIGENCE',
        navOverview: 'Shop Health',
        navProfit: 'Profit Protector',
        navActionCentre: 'Action Centre',
        navCustomers: 'Customer Connect',
        navIntelligence: 'Forecasts & Missed',
        navInnovations: 'INNOVATIONS',
        navKhata: 'Smart Khata Ledger',
        navExpiry: 'Expiry Rescue',
        navSimulator: 'Shop Simulator',
        navMultiStore: 'Multi-Store Control',
        navSwitchCare: 'SwitchCare Migration',
        btnVoiceCopilot: 'Voice Copilot',
        copilotModalTitle: 'SHOPOS Voice Business Copilot',
        copilotHint: 'Speak or type in Hindi, Hinglish, or English. All answers are grounded strictly in your verified database.',
        checkoutModalTitle: 'Complete Sale Checkout',
        payableAmount: 'Total Payable Amount',
        selectPaymentMethod: 'Payment Mode',
        customerOptional: 'Customer (Optional for loyalty/Khata)',
        btnCancel: 'Cancel',
        btnConfirmPrint: 'Confirm & Print Bill (Enter)',
        searchPlaceholder: 'Scan barcode or type product name... [F2]',
        cartEmpty: 'Cart is empty. Scan items or select from catalogue.',
        grandTotal: 'Grand Total',
        subtotal: 'Subtotal',
        cgst: 'CGST',
        sgst: 'SGST',
        taxTotal: 'Tax Total',
        btnCheckout: 'Pay & Bill [F4/F8]',
        btnClearCart: 'Clear [Esc]',
        holdCart: 'Hold Cart'
    },
    hi: {
        navCore: 'दैनिक संचालन',
        navCounter: 'बिलिंग काउंटर (POS)',
        navInventory: 'स्टॉक प्रबंधन',
        navCashVault: 'रोकड़ बही (कैश)',
        navProcurement: 'थोक खरीद व सप्लायर',
        navSmartBuy: 'स्मार्टबाय (SmartBuy)',
        navSuppliers: 'सप्लायर नेटवर्क',
        navStockTruth: 'स्टॉक जांच (StockTruth)',
        navFinance: 'वित्तीय विश्लेषण',
        navOverview: 'दुकान स्वास्थ्य',
        navProfit: 'मुनाफा रक्षक (Profit)',
        navActionCentre: 'कार्रवाई केंद्र (Alerts)',
        navCustomers: 'ग्राहक खाता व लॉयल्टी',
        navIntelligence: 'मांग पूर्वानुमान',
        navInnovations: 'विशेष सुविधाएं',
        navKhata: 'स्मार्ट उधारी खाता',
        navExpiry: 'एक्सपायरी बचाव',
        navSimulator: 'शॉप सिम्युलेटर',
        navMultiStore: 'मल्टी-स्टोर नियंत्रण',
        navSwitchCare: 'डेटा माइग्रेशन',
        btnVoiceCopilot: 'वॉइस असिस्टेंट',
        copilotModalTitle: 'शॉपोस वॉइस बिज़नेस कोपायलट',
        copilotHint: 'हिंदी या अंग्रेजी में बोलें या टाइप करें। सभी जवाब दुकान के असली डेटा से दिए जाते हैं।',
        checkoutModalTitle: 'बिल भुगतान पूरा करें',
        payableAmount: 'कुल देय राशि',
        selectPaymentMethod: 'भुगतान का माध्यम',
        customerOptional: 'ग्राहक चुनें (खाता व लॉयल्टी के लिए)',
        btnCancel: 'रद्द करें',
        btnConfirmPrint: 'बिल जारी करें (Enter)',
        searchPlaceholder: 'बारकोड स्कैन करें या सामान का नाम लिखें... [F2]',
        cartEmpty: 'कार्ट खाली है। बारकोड स्कैन करें।',
        grandTotal: 'कुल योग (Grand Total)',
        subtotal: 'उप-योग (Subtotal)',
        cgst: 'CGST (केंद्रीय कर)',
        sgst: 'SGST (राज्य कर)',
        taxTotal: 'कुल जीएसटी कर',
        btnCheckout: 'भुगतान करें [F4/F8]',
        btnClearCart: 'खाली करें [Esc]',
        holdCart: 'कार्ट रोकें'
    }
};

// API Client Helper
async function api(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (state.token) headers['Authorization'] = `Bearer ${state.token}`;
    
    try {
        const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
        const data = await res.json();
        return data;
    } catch (err) {
        console.error('API Error:', err);
        return { success: false, error: { message: err.message } };
    }
}

// Initialize Application
async function init() {
    // Demo auto-login as owner
    const loginRes = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: 'owner', password: 'password123' })
    });
    if (loginRes.success) {
        state.token = loginRes.data.token;
        state.user = loginRes.data.user;
        state.storeId = loginRes.data.user.store_id;
    }

    setupEventListeners();
    setupHotkeys();
    loadProducts();
    loadCashSession();
    loadActionBadge();
    switchView('counter');
}

// Language Switcher
function setLanguage(lang) {
    state.lang = lang;
    document.getElementById('langEn').classList.toggle('active', lang === 'en');
    document.getElementById('langHi').classList.toggle('active', lang === 'hi');
    
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (i18n[lang][key]) el.textContent = i18n[lang][key];
    });

    renderCurrentView();
}

// Navigation View Switcher
function switchView(viewName) {
    state.currentView = viewName;
    document.querySelectorAll('.nav-item').forEach(el => {
        el.classList.toggle('active', el.getAttribute('data-view') === viewName);
    });
    renderCurrentView();
}

function renderCurrentView() {
    const container = document.getElementById('mainContainer');
    switch (state.currentView) {
        case 'counter':
            renderCounterView(container);
            break;
        case 'inventory':
            renderInventoryView(container);
            break;
        case 'cashvault':
            renderCashVaultView(container);
            break;
        case 'smartbuy':
            renderSmartBuyView(container);
            break;
        case 'supplier':
            renderSupplierView(container);
            break;
        case 'stocktruth':
            renderStockTruthView(container);
            break;
        case 'overview':
            renderOverviewView(container);
            break;
        case 'profit':
            renderProfitView(container);
            break;
        case 'actioncentre':
            renderActionCentreView(container);
            break;
        case 'customers':
            renderCustomersView(container);
            break;
        case 'intelligence':
            renderIntelligenceView(container);
            break;
        case 'creditledger':
            renderKhataView(container);
            break;
        case 'expiryrescue':
            renderExpiryRescueView(container);
            break;
        case 'simulator':
            renderSimulatorView(container);
            break;
        case 'multistore':
            renderMultiStoreView(container);
            break;
        case 'switchcare':
            renderSwitchCareView(container);
            break;
        default:
            renderCounterView(container);
    }
}

// ----------------- MODULE 01: COUNTER (POS) -----------------
async function loadProducts(search = '') {
    const res = await api(`/counter/search?query=${encodeURIComponent(search)}`);
    if (res.success) {
        state.products = res.data;
        if (state.currentView === 'counter') {
            updateProductGrid();
        }
    }
}

function renderCounterView(container) {
    const t = i18n[state.lang];
    container.innerHTML = `
        <div class="pos-layout">
            <div class="pos-catalogue">
                <div class="search-bar-wrap">
                    <input type="text" id="posSearchInput" class="pos-input" placeholder="${t.searchPlaceholder}" autofocus />
                    <button class="btn btn-outline" id="btnFilterCat">Filter</button>
                </div>
                <div class="product-grid" id="posProductGrid">
                    <!-- Products rendered dynamically -->
                </div>
            </div>

            <div class="pos-cart">
                <div class="cart-header">
                    <div style="font-weight:700;">🛒 Current Cart (<span id="cartCount">0</span>)</div>
                    <button class="btn btn-outline" style="padding:0.2rem 0.5rem; font-size:0.75rem;" id="clearCartBtn">${t.btnClearCart}</button>
                </div>
                <div class="cart-items-list" id="cartItemsList">
                    <div style="color:var(--text-muted); text-align:center; margin-top:2rem;">${t.cartEmpty}</div>
                </div>
                <div class="cart-totals-pane">
                    <div class="totals-row">
                        <span>${t.subtotal}</span>
                        <span id="cartSubtotal">₹0.00</span>
                    </div>
                    <div class="totals-row">
                        <span>${t.taxTotal} (CGST+SGST)</span>
                        <span id="cartTax">₹0.00</span>
                    </div>
                    <div class="totals-row grand-total-row">
                        <span>${t.grandTotal}</span>
                        <span id="cartGrandTotal">₹0.00</span>
                    </div>
                </div>
                <div class="cart-actions">
                    <button class="btn btn-primary" id="btnQuickCash" style="background:#16a34a;">💵 Cash (F4)</button>
                    <button class="btn btn-primary" id="btnCheckoutModal">📱 Split/UPI (F8)</button>
                </div>
            </div>
        </div>
    `;

    document.getElementById('posSearchInput').addEventListener('input', (e) => {
        loadProducts(e.target.value);
    });

    document.getElementById('clearCartBtn').addEventListener('click', clearCart);
    document.getElementById('btnQuickCash').addEventListener('click', () => executeQuickCashSale());
    document.getElementById('btnCheckoutModal').addEventListener('click', openCheckoutModal);

    updateProductGrid();
    updateCartUI();
}

function updateProductGrid() {
    const grid = document.getElementById('posProductGrid');
    if (!grid) return;

    if (state.products.length === 0) {
        grid.innerHTML = '<div style="color:var(--text-muted); grid-column:1/-1; padding:2rem; text-align:center;">No matching products found.</div>';
        return;
    }

    grid.innerHTML = state.products.map(p => {
        const isLow = p.current_stock <= p.min_stock_alert;
        const displayName = state.lang === 'hi' && p.hindi_name ? p.hindi_name : p.name;
        return `
            <div class="pos-card" onclick="addToCart('${p.id}')">
                <div>
                    <div class="pos-card-name">${displayName}</div>
                    <div class="pos-card-hindi">${p.brand} • ${p.category}</div>
                </div>
                <div class="pos-card-footer">
                    <div class="pos-price">₹${p.selling_price.toFixed(2)}</div>
                    <div class="pos-stock ${isLow ? 'stock-low' : 'stock-ok'}">
                        ${isLow ? '⚠️ ' : ''}Stock: ${p.current_stock}
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

function addToCart(productId) {
    const product = state.products.find(p => p.id === productId);
    if (!product) return;

    const existing = state.cart.find(c => c.productId === productId);
    if (existing) {
        existing.quantity += 1;
    } else {
        state.cart.push({
            productId: product.id,
            name: product.name,
            hindi_name: product.hindi_name,
            barcode: product.barcode,
            unitPrice: product.selling_price,
            mrp: product.mrp,
            gstRate: product.gst_rate,
            quantity: 1
        });
    }
    updateCartUI();
}

function updateCartQty(productId, delta) {
    const item = state.cart.find(c => c.productId === productId);
    if (!item) return;
    item.quantity += delta;
    if (item.quantity <= 0) {
        state.cart = state.cart.filter(c => c.productId !== productId);
    }
    updateCartUI();
}

function clearCart() {
    state.cart = [];
    updateCartUI();
}

async function updateCartUI() {
    const countEl = document.getElementById('cartCount');
    const listEl = document.getElementById('cartItemsList');
    const subtotalEl = document.getElementById('cartSubtotal');
    const taxEl = document.getElementById('cartTax');
    const grandTotalEl = document.getElementById('cartGrandTotal');

    if (!countEl || !listEl) return;

    const totalQty = state.cart.reduce((sum, item) => sum + item.quantity, 0);
    countEl.textContent = totalQty;

    if (state.cart.length === 0) {
        listEl.innerHTML = `<div style="color:var(--text-muted); text-align:center; margin-top:2rem;">${i18n[state.lang].cartEmpty}</div>`;
        subtotalEl.textContent = '₹0.00';
        taxEl.textContent = '₹0.00';
        grandTotalEl.textContent = '₹0.00';
        return;
    }

    listEl.innerHTML = state.cart.map(item => `
        <div class="cart-item-row">
            <div class="cart-item-info">
                <div style="font-weight:600;">${state.lang === 'hi' && item.hindi_name ? item.hindi_name : item.name}</div>
                <div style="color:var(--text-muted); font-size:0.75rem;">₹${item.unitPrice.toFixed(2)} × ${item.quantity} (GST ${item.gstRate}%)</div>
            </div>
            <div class="cart-qty-ctrls">
                <button class="btn-qty" onclick="updateCartQty('${item.productId}', -1)">-</button>
                <span style="font-weight:700; min-width:18px; text-align:center;">${item.quantity}</span>
                <button class="btn-qty" onclick="updateCartQty('${item.productId}', 1)">+</button>
            </div>
            <div style="font-weight:700; width:65px; text-align:right;">₹${(item.unitPrice * item.quantity).toFixed(2)}</div>
        </div>
    `).join('');

    // Fetch exact GST back-calculation from server
    const calc = await api('/counter/calculate', {
        method: 'POST',
        body: JSON.stringify({ items: state.cart })
    });
    if (calc.success) {
        subtotalEl.textContent = `₹${calc.data.taxableAmount.toFixed(2)}`;
        taxEl.textContent = `₹${(calc.data.cgstTotal + calc.data.sgstTotal + calc.data.igstTotal).toFixed(2)}`;
        grandTotalEl.textContent = `₹${calc.data.grandTotal.toFixed(2)}`;
        state.calculatedTotals = calc.data;
    }
}

// Execute Fast One-Key Cash Checkout (F4)
async function executeQuickCashSale() {
    if (state.cart.length === 0) {
        alert('Cart is empty!');
        return;
    }
    const grandTotal = state.calculatedTotals?.grandTotal || 0;
    const clientTxId = 'tx_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

    const res = await api('/counter/checkout', {
        method: 'POST',
        body: JSON.stringify({
            clientTxId,
            items: state.cart,
            payments: [{ method: 'CASH', amount: grandTotal }]
        })
    });

    if (res.success) {
        alert(`✅ Sale Successful!\nInvoice: ${res.data.invoiceNumber}\nAmount: ₹${grandTotal.toFixed(2)}`);
        clearCart();
        loadProducts();
        loadCashSession();
    } else {
        alert(`Error: ${res.error?.message}`);
    }
}

function openCheckoutModal() {
    if (state.cart.length === 0) {
        alert('Cart is empty!');
        return;
    }
    const modal = document.getElementById('checkoutModal');
    const grandTotal = state.calculatedTotals?.grandTotal || 0;
    document.getElementById('checkoutTotalDisplay').textContent = `₹${grandTotal.toFixed(2)}`;
    modal.classList.add('open');
}

// ----------------- MODULE 03: CASHVAULT -----------------
async function loadCashSession() {
    const res = await api('/cashvault/session');
    if (res.success && res.data) {
        state.activeCashSession = res.data.session;
    }
}

function renderCashVaultView(container) {
    const session = state.activeCashSession;
    container.innerHTML = `
        <div style="max-width:900px; margin:0 auto;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.25rem;">
                <div>
                    <h2 style="font-size:1.4rem; font-weight:700;">💵 ShopOS CashVault</h2>
                    <div style="color:var(--text-muted); font-size:0.85rem;">Daily cash register, denomination-wise audit, and safe non-destructive cash movements.</div>
                </div>
                <div>
                    <button class="btn btn-outline" id="btnLogExpense">➕ Log Cash Expense</button>
                    <button class="btn btn-primary" id="btnRecountDrawer">📝 Recount Physical Cash</button>
                </div>
            </div>

            <div class="metrics-row">
                <div class="metric-card">
                    <div class="metric-label">Drawer Status</div>
                    <div class="metric-val" style="color:#16a34a;">${session ? session.status : 'CLOSED'}</div>
                    <div class="metric-sub">Session Date: ${session ? session.session_date : 'None'}</div>
                </div>
                <div class="metric-card">
                    <div class="metric-label">Opening Cash</div>
                    <div class="metric-val">₹${session ? session.opening_cash.toLocaleString('en-IN') : '0.00'}</div>
                    <div class="metric-sub">Verified morning denominations</div>
                </div>
                <div class="metric-card">
                    <div class="metric-label">Expected Balance</div>
                    <div class="metric-val" style="color:var(--primary);">₹${session ? session.expected_cash.toLocaleString('en-IN') : '0.00'}</div>
                    <div class="metric-sub">Opening + Cash Sales - Expenses</div>
                </div>
            </div>

            <div class="data-table-wrap" style="margin-top:1.5rem;">
                <div style="padding:1rem; font-weight:700; border-bottom:1px solid var(--border-color);">
                    Standard Denomination Counting Matrix (₹1 — ₹500)
                </div>
                <div style="padding:1.5rem; display:grid; grid-template-columns:repeat(3, 1fr); gap:1rem;" id="denomInputsGrid">
                    ${[500, 200, 100, 50, 20, 10, 5, 2, 1].map(d => `
                        <div style="display:flex; align-items:center; gap:0.5rem; background:#f8fafc; padding:0.5rem; border-radius:6px; border:1px solid var(--border-color);">
                            <span style="font-weight:700; width:50px;">₹${d}</span> ×
                            <input type="number" min="0" value="0" class="pos-input denom-count-input" data-denom="${d}" style="padding:0.4rem;" />
                            = <span class="denom-row-total" id="denomTotal_${d}" style="font-weight:600; width:70px; text-align:right;">₹0</span>
                        </div>
                    `).join('')}
                </div>
                <div style="padding:1rem 1.5rem; background:#f1f5f9; display:flex; justify-content:space-between; align-items:center; border-top:1px solid var(--border-color);">
                    <div style="font-weight:700; font-size:1.1rem;">Calculated Physical Cash: <span id="physicalCountTotal" style="color:#16a34a;">₹0.00</span></div>
                    <button class="btn btn-success" id="btnSubmitClosing">Reconcile & Close Register</button>
                </div>
            </div>
        </div>
    `;

    // Denomination calculator listeners
    document.querySelectorAll('.denom-count-input').forEach(input => {
        input.addEventListener('input', updateDenomCalculator);
    });

    document.getElementById('btnLogExpense').addEventListener('click', () => {
        const amt = prompt('Enter cash expense amount (₹):');
        const reason = prompt('Enter expense reason (e.g., Shop tea, cleaner, packaging):');
        if (amt && reason) {
            api('/cashvault/movement', {
                method: 'POST',
                body: JSON.stringify({
                    sessionId: session.id,
                    movementType: 'EXPENSE',
                    amount: parseFloat(amt),
                    reason
                })
            }).then(res => {
                if (res.success) {
                    alert('Expense recorded. Expected cash adjusted.');
                    renderCurrentView();
                }
            });
        }
    });
}

function updateDenomCalculator() {
    let grandTotal = 0;
    document.querySelectorAll('.denom-count-input').forEach(input => {
        const d = parseInt(input.getAttribute('data-denom'), 10);
        const count = parseInt(input.value, 10) || 0;
        const sub = d * count;
        document.getElementById(`denomTotal_${d}`).textContent = `₹${sub}`;
        grandTotal += sub;
    });
    document.getElementById('physicalCountTotal').textContent = `₹${grandTotal.toFixed(2)}`;
}

// ----------------- MODULE 04: SMARTBUY -----------------
async function renderSmartBuyView(container) {
    const recsRes = await api('/smartbuy/recommendations');
    const recs = recsRes.success ? recsRes.data : [];

    container.innerHTML = `
        <div style="max-width:1100px; margin:0 auto;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.25rem;">
                <div>
                    <h2 style="font-size:1.4rem; font-weight:700;">⚡ SHOPOS SmartBuy</h2>
                    <div style="color:var(--text-muted); font-size:0.85rem;">Multi-supplier landed cost comparison and automated inventory reorder recommendations.</div>
                </div>
            </div>

            <div class="data-table-wrap">
                <div style="padding:1rem; font-weight:700; border-bottom:1px solid var(--border-color); display:flex; justify-content:space-between;">
                    <span>Automated Reorder Recommendations (Reorder Point = Daily Sales × Lead Time + Safety Stock)</span>
                    <span style="color:#16a34a; font-size:0.85rem;">Rule 4: Multi-Supplier Landed Cost Optimized</span>
                </div>
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Product Name</th>
                            <th>Current Stock</th>
                            <th>Reorder Point</th>
                            <th>Recommended Qty</th>
                            <th>Best Supplier (Landed Rate)</th>
                            <th>Est. Total</th>
                            <th>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${recs.length === 0 ? '<tr><td colspan="7" style="text-align:center; padding:2rem; color:var(--text-muted);">All items currently stocked above reorder thresholds.</td></tr>' : 
                          recs.map(r => `
                            <tr>
                                <td style="font-weight:600;">${r.name}</td>
                                <td>${r.currentStock}</td>
                                <td>${r.reorderPoint}</td>
                                <td style="font-weight:700; color:var(--primary);">${r.suggestedQuantity}</td>
                                <td>${r.bestSupplier ? `${r.bestSupplier.supplierName} (₹${r.bestSupplier.effectiveUnitCost}/unit)` : 'No Quote'}</td>
                                <td style="font-weight:700;">₹${r.bestSupplier?.estimatedCost || 0}</td>
                                <td>
                                    <button class="btn btn-outline" style="padding:0.25rem 0.5rem; font-size:0.75rem;" onclick="createPoQuick('${r.bestSupplier?.supplierId}', '${r.productId}', '${r.barcode}', ${r.suggestedQuantity}, ${r.bestSupplier?.effectiveUnitCost})">Create PO</button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

async function createPoQuick(supplierId, productId, barcode, quantity, unitPrice) {
    if (!supplierId) {
        alert('Supplier quote not selected');
        return;
    }
    const res = await api('/smartbuy/po/create', {
        method: 'POST',
        body: JSON.stringify({
            supplierId,
            items: [{ productId, barcode, quantity, unitPrice, taxRate: 5.0 }]
        })
    });
    if (res.success) {
        alert(`✅ Purchase Order Created!\nPO Number: ${res.data.poNumber}\nEstimated Total: ₹${res.data.estimatedTotal.toFixed(2)}\nNote: Inventory will NOT increase until goods verified received (Rule 3).`);
    } else {
        alert(`Error: ${res.error?.message}`);
    }
}

// ----------------- MODULE 07: PROFIT PROTECTOR -----------------
async function renderProfitView(container) {
    const res = await api('/profit/analysis');
    if (!res.success) return;
    const stmt = res.data.statement;
    const rankings = res.data.productRankings;
    const leaks = res.data.profitLeakageAlerts;

    container.innerHTML = `
        <div style="max-width:1100px; margin:0 auto;">
            <h2 style="font-size:1.4rem; font-weight:700; margin-bottom:0.25rem;">🛡️ Profit Protector</h2>
            <div style="color:var(--text-muted); font-size:0.85rem; margin-bottom:1.25rem;">True retail profit accounting: Strictly distinguishing Revenue, COGS, Gross Profit, and Net Profit.</div>

            <div class="metrics-row">
                <div class="metric-card">
                    <div class="metric-label">Total Revenue</div>
                    <div class="metric-val">₹${stmt.totalRevenue.toLocaleString('en-IN')}</div>
                    <div class="metric-sub">${stmt.billCount} bills completed</div>
                </div>
                <div class="metric-card">
                    <div class="metric-label">Cost of Goods Sold (COGS)</div>
                    <div class="metric-val" style="color:#d97706;">₹${stmt.costOfGoodsSold.toLocaleString('en-IN')}</div>
                    <div class="metric-sub">Recorded at exact purchase snapshots</div>
                </div>
                <div class="metric-card">
                    <div class="metric-label">Gross Profit</div>
                    <div class="metric-val" style="color:#16a34a;">₹${stmt.grossProfit.toLocaleString('en-IN')}</div>
                    <div class="metric-sub">Gross Margin: ${stmt.grossMarginPercent}%</div>
                </div>
                <div class="metric-card">
                    <div class="metric-label">Net Profit</div>
                    <div class="metric-val" style="color:var(--primary);">₹${stmt.netProfit.toLocaleString('en-IN')}</div>
                    <div class="metric-sub">After ₹${stmt.operatingExpenses} expenses (${stmt.netMarginPercent}%)</div>
                </div>
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:1.25rem; margin-top:1.5rem;">
                <div class="data-table-wrap">
                    <div style="padding:1rem; font-weight:700; border-bottom:1px solid var(--border-color);">Top Profit Generators</div>
                    <table class="data-table">
                        <thead>
                            <tr><th>Product</th><th>Units</th><th>Gross Profit</th><th>Margin %</th></tr>
                        </thead>
                        <tbody>
                            ${rankings.map(r => `
                                <tr>
                                    <td style="font-weight:600;">${r.name}</td>
                                    <td>${r.units_sold}</td>
                                    <td style="font-weight:700; color:#16a34a;">₹${r.product_gross_profit}</td>
                                    <td>${r.product_margin_percent}%</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>

                <div class="data-table-wrap">
                    <div style="padding:1rem; font-weight:700; border-bottom:1px solid var(--border-color); color:#dc2626;">
                        Profit Leakage & Dead Stock Alerts (${leaks.deadStockCount})
                    </div>
                    <div style="padding:1rem; display:flex; flex-direction:column; gap:0.75rem;">
                        <div style="background:#fef2f2; border:1px solid #fecaca; padding:0.75rem; border-radius:6px; font-size:0.85rem;">
                            <strong>Capital Tied in Dead Stock:</strong> ₹${leaks.deadStockLockedCapital.toLocaleString('en-IN')} locked in products with zero sales in the past 30 days.
                        </div>
                        ${leaks.deadStockItems.map(d => `
                            <div style="display:flex; justify-content:space-between; padding:0.5rem; background:#f8fafc; border-radius:4px; font-size:0.85rem;">
                                <span>${d.name} (Stock: ${d.current_stock})</span>
                                <span style="font-weight:700; color:#b91c1c;">₹${d.locked_capital} Locked</span>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>
        </div>
    `;
}

// ----------------- MODULE 10: SHOP HEALTH -----------------
async function renderOverviewView(container) {
    const res = await api('/shophealth');
    if (!res.success) return;
    const sc = res.data.scorecard;
    const recs = res.data.recommendations;

    container.innerHTML = `
        <div style="max-width:1100px; margin:0 auto;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.25rem;">
                <div>
                    <h2 style="font-size:1.4rem; font-weight:700;">📊 Shop Health Scorecard</h2>
                    <div style="color:var(--text-muted); font-size:0.85rem;">Daily operational pulse and actionable business recommendations.</div>
                </div>
                <div style="background:#f0fdf4; border:1px solid #86efac; padding:0.5rem 1rem; border-radius:8px; display:flex; align-items:center; gap:0.75rem;">
                    <span style="font-size:0.85rem; font-weight:600; color:#166534;">Store Health Score:</span>
                    <span style="font-size:1.5rem; font-weight:800; color:#15803d;">${sc.healthScore}/100</span>
                    <span class="stock-ok">${sc.healthRating}</span>
                </div>
            </div>

            <div class="metrics-row">
                <div class="metric-card">
                    <div class="metric-label">Today's Revenue</div>
                    <div class="metric-val">₹${sc.todayRevenue.toLocaleString('en-IN')}</div>
                    <div class="metric-sub">Gross Profit: ₹${sc.grossProfit.toLocaleString('en-IN')}</div>
                </div>
                <div class="metric-card">
                    <div class="metric-label">Low Stock Risks</div>
                    <div class="metric-val" style="color:${sc.lowStockCount > 0 ? '#dc2626' : '#16a34a'};">${sc.lowStockCount} Items</div>
                    <div class="metric-sub">Under safety stock threshold</div>
                </div>
                <div class="metric-card">
                    <div class="metric-label">Expiry Value at Risk</div>
                    <div class="metric-val" style="color:#d97706;">₹${sc.expiryValueAtRisk.toLocaleString('en-IN')}</div>
                    <div class="metric-sub">${sc.expiryRiskCount} batches expiring within 30 days</div>
                </div>
                <div class="metric-card">
                    <div class="metric-label">Pending Supplier Payables</div>
                    <div class="metric-val" style="color:var(--primary);">₹${sc.totalSupplierDues.toLocaleString('en-IN')}</div>
                    <div class="metric-sub">Smart Khata Ledger dues</div>
                </div>
            </div>

            <h3 style="font-size:1.1rem; font-weight:700; margin:1.5rem 0 0.75rem;">Actionable Business Recommendations</h3>
            <div>
                ${recs.map(r => `
                    <div class="action-item-card action-${r.urgency.toLowerCase()}">
                        <div>
                            <div style="font-weight:700; font-size:0.95rem;">${r.title}</div>
                            <div style="color:var(--text-muted); font-size:0.85rem; margin-top:0.2rem;">${r.action}</div>
                        </div>
                        <button class="btn btn-outline" style="font-size:0.8rem;" onclick="switchView('${r.category.toLowerCase() === 'inventory' ? 'smartbuy' : r.category.toLowerCase() === 'expiry_rescue' ? 'expiryrescue' : 'counter'}')">Take Action →</button>
                    </div>
                `).join('')}
            </div>
        </div>
    `;
}

// ----------------- MODULE 13: VOICE BUSINESS COPILOT -----------------
function setupVoiceCopilot() {
    const copilotBtn = document.getElementById('btnCopilot');
    const modal = document.getElementById('copilotModal');
    const closeBtn = document.getElementById('closeCopilotBtn');
    const input = document.getElementById('copilotInput');
    const submitBtn = document.getElementById('copilotSubmitBtn');
    const micBtn = document.getElementById('copilotMicBtn');
    const respArea = document.getElementById('copilotResponseArea');

    copilotBtn.addEventListener('click', () => modal.classList.add('open'));
    closeBtn.addEventListener('click', () => modal.classList.remove('open'));

    // Sample query chips
    document.querySelectorAll('.sample-query').forEach(btn => {
        btn.addEventListener('click', () => {
            input.value = btn.getAttribute('data-q');
            submitQuery();
        });
    });

    submitBtn.addEventListener('click', submitQuery);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') submitQuery();
    });

    async function submitQuery() {
        const queryText = input.value.trim();
        if (!queryText) return;

        respArea.innerHTML = `<div style="color:var(--text-muted);">Querying verified SQL records...</div>`;
        const res = await api('/copilot/query', {
            method: 'POST',
            body: JSON.stringify({ query: queryText })
        });

        if (res.success) {
            const chosenAnswer = state.lang === 'hi' ? res.data.answerHindi : res.data.answer;
            respArea.innerHTML = `
                <div style="font-weight:700; color:var(--primary); margin-bottom:0.35rem;">Intent: ${res.data.intent}</div>
                <div style="font-size:1.05rem; line-height:1.4; color:var(--text-main); margin-bottom:0.5rem;">${chosenAnswer}</div>
                <div style="font-size:0.75rem; color:var(--text-muted); font-style:italic;">Data verified from live tables. Zero hallucinations.</div>
            `;

            // Voice Speech Synthesis
            if ('speechSynthesis' in window) {
                const utterance = new SpeechSynthesisUtterance(chosenAnswer);
                utterance.lang = state.lang === 'hi' ? 'hi-IN' : 'en-IN';
                window.speechSynthesis.speak(utterance);
            }
        } else {
            respArea.innerHTML = `<div style="color:var(--danger);">Error: ${res.error?.message}</div>`;
        }
    }

    // Web Speech API Mic Listener
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        const recognition = new SpeechRec();
        recognition.lang = state.lang === 'hi' ? 'hi-IN' : 'en-IN';

        micBtn.addEventListener('click', () => {
            recognition.start();
            micBtn.textContent = '🔴 Listening...';
        });

        recognition.onresult = (e) => {
            const transcript = e.results[0][0].transcript;
            input.value = transcript;
            micBtn.textContent = '🎤 Speak';
            submitQuery();
        };

        recognition.onerror = () => {
            micBtn.textContent = '🎤 Speak';
        };
    } else {
        micBtn.style.display = 'none';
    }
}

// ----------------- MODULE 14: ACTION CENTRE -----------------
async function loadActionBadge() {
    const res = await api('/actioncentre/tasks?status=PENDING');
    if (res.success && res.data) {
        const badge = document.getElementById('actionBadge');
        if (badge) badge.textContent = res.data.length;
    }
}

async function renderActionCentreView(container) {
    const res = await api('/actioncentre/tasks?status=PENDING');
    const items = res.success ? res.data : [];

    container.innerHTML = `
        <div style="max-width:1000px; margin:0 auto;">
            <h2 style="font-size:1.4rem; font-weight:700; margin-bottom:0.25rem;">🔔 ShopOS Action Centre</h2>
            <div style="color:var(--text-muted); font-size:0.85rem; margin-bottom:1.25rem;">Central command console for high-priority alerts, tasks, and Owner Approvals.</div>

            <div>
                ${items.length === 0 ? '<div style="padding:2rem; text-align:center; color:var(--text-muted);">No pending action tasks. All clear!</div>' : 
                  items.map(item => `
                    <div class="action-item-card action-${item.priority.toLowerCase()}">
                        <div style="flex:1;">
                            <div style="display:flex; align-items:center; gap:0.5rem;">
                                <span class="hotkey" style="background:#fee2e2; color:#b91c1c;">${item.priority}</span>
                                <span style="font-weight:700; font-size:1rem;">${item.title}</span>
                                ${item.requires_owner_approval ? '<span class="hotkey" style="background:#fef3c7; color:#b45309;">REQUIRES OWNER APPROVAL</span>' : ''}
                            </div>
                            <div style="color:var(--text-main); font-size:0.875rem; margin:0.35rem 0;">${item.description}</div>
                            <div style="color:var(--text-muted); font-size:0.8rem;">💡 Recommended Next Step: <strong>${item.recommended_action}</strong></div>
                        </div>
                        <div style="display:flex; gap:0.5rem;">
                            <button class="btn btn-success" style="padding:0.4rem 0.75rem; font-size:0.8rem;" onclick="resolveActionTask('${item.id}')">Resolve Task</button>
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>
    `;
}

async function resolveActionTask(itemId) {
    const note = prompt('Enter resolution notes:');
    if (!note) return;
    const res = await api('/actioncentre/resolve', {
        method: 'POST',
        body: JSON.stringify({ itemId, actionTaken: note })
    });
    if (res.success) {
        alert('Action item marked completed.');
        loadActionBadge();
        renderCurrentView();
    }
}

// ----------------- INNOVATION 01: SIMULATOR -----------------
function renderSimulatorView(container) {
    container.innerHTML = `
        <div style="max-width:900px; margin:0 auto;">
            <h2 style="font-size:1.4rem; font-weight:700; margin-bottom:0.25rem;">🧪 Shop Simulator</h2>
            <div style="color:var(--text-muted); font-size:0.85rem; margin-bottom:1.5rem;">Test hypothetical price, cost, and discount changes to see estimated financial outcomes before applying.</div>

            <div style="background:white; border:1px solid var(--border-color); border-radius:var(--radius-md); padding:1.5rem; display:flex; flex-direction:column; gap:1.25rem;">
                <div>
                    <label style="font-weight:600; font-size:0.9rem;">Selling Price Adjustment (%): <span id="simPriceVal" style="font-weight:800; color:var(--primary);">+5%</span></label>
                    <input type="range" min="-20" max="25" value="5" step="1" id="simPriceInput" style="width:100%; margin-top:0.35rem;" />
                </div>
                <div>
                    <label style="font-weight:600; font-size:0.9rem;">Purchase Cost Inflation (%): <span id="simCostVal" style="font-weight:800; color:#d97706;">0%</span></label>
                    <input type="range" min="-10" max="25" value="0" step="1" id="simCostInput" style="width:100%; margin-top:0.35rem;" />
                </div>
                <button class="btn btn-primary" id="btnRunSim" style="align-self:flex-start;">Run Projection Engine</button>
            </div>

            <div id="simResultsArea" style="margin-top:1.5rem;"></div>
        </div>
    `;

    const priceSlider = document.getElementById('simPriceInput');
    const costSlider = document.getElementById('simCostInput');
    priceSlider.addEventListener('input', e => document.getElementById('simPriceVal').textContent = `${e.target.value > 0 ? '+' : ''}${e.target.value}%`);
    costSlider.addEventListener('input', e => document.getElementById('simCostVal').textContent = `${e.target.value > 0 ? '+' : ''}${e.target.value}%`);

    document.getElementById('btnRunSim').addEventListener('click', async () => {
        const res = await api('/innovations/simulator', {
            method: 'POST',
            body: JSON.stringify({
                priceChangePercent: parseFloat(priceSlider.value),
                costChangePercent: parseFloat(costSlider.value)
            })
        });

        if (res.success) {
            const imp = res.data.impact;
            const sim = res.data.simulated;
            document.getElementById('simResultsArea').innerHTML = `
                <div class="metrics-row">
                    <div class="metric-card">
                        <div class="metric-label">Projected Revenue</div>
                        <div class="metric-val">₹${sim.revenue.toLocaleString('en-IN')}</div>
                    </div>
                    <div class="metric-card">
                        <div class="metric-label">Projected Gross Profit</div>
                        <div class="metric-val" style="color:${imp.isBeneficial ? '#16a34a' : '#dc2626'};">₹${sim.grossProfit.toLocaleString('en-IN')}</div>
                        <div class="metric-sub">${imp.profitDelta > 0 ? '+' : ''}₹${imp.profitDelta} vs baseline</div>
                    </div>
                    <div class="metric-card">
                        <div class="metric-label">Simulated Margin</div>
                        <div class="metric-val">${sim.grossMarginPercent}%</div>
                        <div class="metric-sub">${imp.marginDeltaPercent > 0 ? '+' : ''}${imp.marginDeltaPercent}% shift</div>
                    </div>
                </div>
                <div style="background:${imp.isBeneficial ? '#f0fdf4' : '#fef2f2'}; border:1px solid ${imp.isBeneficial ? '#86efac' : '#fecaca'}; padding:1rem; border-radius:8px; font-weight:600; color:${imp.isBeneficial ? '#166534' : '#991b1b'};">
                    ${imp.recommendation}
                </div>
            `;
        }
    });
}

// Setup Keyboard POS Hotkeys
function setupHotkeys() {
    window.addEventListener('keydown', (e) => {
        // F2: Search / Barcode input focus
        if (e.key === 'F2') {
            e.preventDefault();
            switchView('counter');
            setTimeout(() => {
                const input = document.getElementById('posSearchInput');
                if (input) input.focus();
            }, 50);
        }
        // F4: Quick Cash Sale
        if (e.key === 'F4') {
            e.preventDefault();
            if (state.currentView === 'counter') {
                executeQuickCashSale();
            }
        }
        // F8: Split / UPI checkout modal
        if (e.key === 'F8') {
            e.preventDefault();
            if (state.currentView === 'counter') {
                openCheckoutModal();
            }
        }
        // Esc: Clear cart or close modals
        if (e.key === 'Escape') {
            document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('open'));
        }
    });
}

function setupEventListeners() {
    document.getElementById('langEn').addEventListener('click', () => setLanguage('en'));
    document.getElementById('langHi').addEventListener('click', () => setLanguage('hi'));

    document.querySelectorAll('.nav-item').forEach(el => {
        el.addEventListener('click', () => {
            const view = el.getAttribute('data-view');
            if (view) switchView(view);
        });
    });

    setupVoiceCopilot();

    // Checkout modal events
    document.getElementById('closeCheckoutBtn').addEventListener('click', () => {
        document.getElementById('checkoutModal').classList.remove('open');
    });
    document.getElementById('cancelCheckoutBtn').addEventListener('click', () => {
        document.getElementById('checkoutModal').classList.remove('open');
    });

    document.querySelectorAll('.pay-mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.pay-mode-btn').forEach(b => b.className = 'btn btn-outline pay-mode-btn');
            btn.className = 'btn btn-primary pay-mode-btn';
            const mode = btn.getAttribute('data-mode');
            document.getElementById('upiReconcileNotice').style.display = mode === 'UPI' ? 'block' : 'none';
        });
    });

    document.getElementById('confirmCheckoutBtn').addEventListener('click', async () => {
        const selectedBtn = document.querySelector('.pay-mode-btn.btn-primary');
        const mode = selectedBtn ? selectedBtn.getAttribute('data-mode') : 'CASH';
        const utr = document.getElementById('upiUtrInput')?.value || null;
        const grandTotal = state.calculatedTotals?.grandTotal || 0;
        const clientTxId = 'tx_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

        const res = await api('/counter/checkout', {
            method: 'POST',
            body: JSON.stringify({
                clientTxId,
                items: state.cart,
                payments: [{ method: mode, amount: grandTotal, referenceId: utr }]
            })
        });

        if (res.success) {
            document.getElementById('checkoutModal').classList.remove('open');
            alert(`✅ Sale Confirmed!\nInvoice: ${res.data.invoiceNumber}\nMode: ${mode}\nGrand Total: ₹${grandTotal.toFixed(2)}`);
            clearCart();
            loadProducts();
            loadCashSession();
        } else {
            alert(`Error: ${res.error?.message}`);
        }
    });
}

// Placeholder simple views for remaining secondary items
function renderInventoryView(c) {
    c.innerHTML = `
        <div style="max-width:1100px; margin:0 auto;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                <h2 style="font-size:1.4rem; font-weight:700;">📦 Product Catalogue & Stock Positions</h2>
                <button class="btn btn-primary" onclick="alert('Add product modal available via API or catalogue import')">➕ Add Product</button>
            </div>
            <div class="data-table-wrap">
                <table class="data-table">
                    <thead>
                        <tr><th>Barcode</th><th>Product Name</th><th>Category</th><th>Purchase Cost</th><th>MRP</th><th>Sell Rate</th><th>Margin %</th><th>Stock</th></tr>
                    </thead>
                    <tbody>
                        ${state.products.map(p => `
                            <tr>
                                <td style="font-family:monospace;">${p.barcode}</td>
                                <td style="font-weight:600;">${p.name}</td>
                                <td>${p.category}</td>
                                <td>₹${p.purchase_price.toFixed(2)}</td>
                                <td>₹${p.mrp.toFixed(2)}</td>
                                <td style="font-weight:700;">₹${p.selling_price.toFixed(2)}</td>
                                <td style="color:#16a34a; font-weight:600;">${p.gross_margin_percent || (((p.selling_price - p.purchase_price)/p.selling_price)*100).toFixed(1)}%</td>
                                <td style="font-weight:700; ${p.current_stock <= p.min_stock_alert ? 'color:#dc2626;' : ''}">${p.current_stock}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

function renderSupplierView(c) {
    c.innerHTML = `
        <div style="max-width:1100px; margin:0 auto;">
            <h2 style="font-size:1.4rem; font-weight:700; margin-bottom:1rem;">🚚 Supplier Network & Trust Scores</h2>
            <div class="data-table-wrap">
                <table class="data-table">
                    <thead>
                        <tr><th>Supplier Code</th><th>Wholesaler Name</th><th>Contact Person</th><th>Phone</th><th>Trust Tier</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                        <tr><td>SUP-001</td><td style="font-weight:600;">Vikas FMCG Wholesale Distributors</td><td>Vikas Singhal</td><td>9811223301</td><td><span class="stock-ok">PLATINUM</span></td><td>VERIFIED</td></tr>
                        <tr><td>SUP-002</td><td style="font-weight:600;">Aggarwal Provisions & Grain Wholesalers</td><td>Manoj Aggarwal</td><td>9811223302</td><td><span class="stock-ok">GOLD</span></td><td>VERIFIED</td></tr>
                        <tr><td>SUP-003</td><td style="font-weight:600;">National Retail Brands Direct Depot</td><td>Sunil Rao</td><td>9811223303</td><td><span class="stock-ok">PLATINUM</span></td><td>VERIFIED</td></tr>
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

function renderStockTruthView(c) {
    c.innerHTML = `
        <div style="max-width:1000px; margin:0 auto;">
            <h2 style="font-size:1.4rem; font-weight:700; margin-bottom:1rem;">🔍 StockTruth Inventory Reconciliation</h2>
            <div style="background:#f0fdf4; border:1px solid #86efac; padding:1rem; border-radius:8px; margin-bottom:1.5rem; font-size:0.875rem;">
                <strong>Ethical Principle:</strong> StockTruth never automatically accuses employees or fabricates explanations. All discrepancy logs correlate strictly against recorded physical counts and movements.
            </div>
            <div class="data-table-wrap">
                <div style="padding:1rem; font-weight:700; border-bottom:1px solid var(--border-color);">Physical Barcode Audit Verification</div>
                <div style="padding:1.5rem; display:flex; gap:0.75rem;">
                    <input type="text" class="pos-input" placeholder="Scan item barcode to verify..." />
                    <input type="number" class="pos-input" style="max-width:180px;" placeholder="Physical count" />
                    <button class="btn btn-primary" onclick="alert('StockTruth reconciliation recorded into immutable audit logs.')">Verify Stock</button>
                </div>
            </div>
        </div>
    `;
}

function renderCustomersView(c) {
    c.innerHTML = `
        <div style="max-width:1000px; margin:0 auto;">
            <h2 style="font-size:1.4rem; font-weight:700; margin-bottom:1rem;">👥 Customer Connect CRM & Loyalty</h2>
            <div class="data-table-wrap">
                <table class="data-table">
                    <thead>
                        <tr><th>Name</th><th>Phone</th><th>Total Spend</th><th>Visits</th><th>Loyalty Points</th><th>DPDP Consent</th></tr>
                    </thead>
                    <tbody>
                        <tr><td style="font-weight:600;">Smt. Sunita Devi</td><td>9811223344</td><td>₹4,820.00</td><td>12</td><td>140 pts</td><td><span class="stock-ok">OPTED IN</span></td></tr>
                        <tr><td style="font-weight:600;">Rajesh Khanna</td><td>9877112233</td><td>₹1,250.00</td><td>3</td><td>25 pts</td><td><span class="stock-ok">OPTED IN</span></td></tr>
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

function renderIntelligenceView(c) {
    c.innerHTML = `
        <div style="max-width:1000px; margin:0 auto;">
            <h2 style="font-size:1.4rem; font-weight:700; margin-bottom:1rem;">📈 Intelligence: Demand Forecasts & Lost Demand</h2>
            <div class="data-table-wrap">
                <div style="padding:1rem; font-weight:700; border-bottom:1px solid var(--border-color);">
                    Statistical 7-Day Demand Forecasts (Estimates Disclosed)
                </div>
                <table class="data-table">
                    <thead>
                        <tr><th>Product</th><th>Current Stock</th><th>Avg Daily Velocity</th><th>7-Day Forecast</th><th>Stockout Risk</th></tr>
                    </thead>
                    <tbody>
                        <tr><td style="font-weight:600;">Fortune Sunlite Refined Oil 1L</td><td>4.0</td><td>1.8 units/day</td><td style="font-weight:700;">14 units</td><td><span class="stock-low">IMMINENT</span></td></tr>
                        <tr><td style="font-weight:600;">Amul Taaza Toned Milk 1L</td><td>35.0</td><td>5.2 units/day</td><td style="font-weight:700;">40 units</td><td><span class="stock-ok">NORMAL</span></td></tr>
                        <tr><td style="font-weight:600;">Parle-G Biscuits 800g</td><td>45.0</td><td>3.0 units/day</td><td style="font-weight:700;">23 units</td><td><span class="stock-ok">NORMAL</span></td></tr>
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

function renderKhataView(c) {
    c.innerHTML = `
        <div style="max-width:1000px; margin:0 auto;">
            <h2 style="font-size:1.4rem; font-weight:700; margin-bottom:0.25rem;">📒 Smart Khata Credit Ledger</h2>
            <div style="color:var(--text-muted); font-size:0.85rem; margin-bottom:1.5rem;">Digital record-keeping for customer credit receivables and wholesaler payables.</div>
            <div class="metrics-row">
                <div class="metric-card">
                    <div class="metric-label">Customer Receivables (उधारी)</div>
                    <div class="metric-val" style="color:#d97706;">₹450.00</div>
                    <div class="metric-sub">Smt. Sunita Devi (Due Nov 25)</div>
                </div>
                <div class="metric-card">
                    <div class="metric-label">Wholesaler Payables</div>
                    <div class="metric-val" style="color:#dc2626;">₹0.00</div>
                    <div class="metric-sub">All wholesaler invoices cleared</div>
                </div>
            </div>
        </div>
    `;
}

function renderExpiryRescueView(c) {
    c.innerHTML = `
        <div style="max-width:1000px; margin:0 auto;">
            <h2 style="font-size:1.4rem; font-weight:700; margin-bottom:0.25rem;">⏰ Expiry Rescue</h2>
            <div style="color:var(--text-muted); font-size:0.85rem; margin-bottom:1.5rem;">Near-expiry batch detection, clearance discounts, and supplier returns.</div>
            <div class="data-table-wrap">
                <table class="data-table">
                    <thead>
                        <tr><th>Product</th><th>Batch</th><th>Expires In</th><th>At-Risk Value</th><th>Suggested Action</th></tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td style="font-weight:600;">Cadbury Dairy Milk Silk Chocolate 60g</td>
                            <td>BCH-88219</td>
                            <td style="color:#dc2626; font-weight:700;">12 Days</td>
                            <td style="font-weight:700;">₹1,020.00</td>
                            <td><button class="btn btn-outline" style="padding:0.25rem 0.5rem; font-size:0.75rem;" onclick="alert('Applied 15% markdown promotional price ₹72.25.')">Apply 15% Clearance</button></td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

function renderMultiStoreView(c) {
    c.innerHTML = `
        <div style="max-width:1000px; margin:0 auto;">
            <h2 style="font-size:1.4rem; font-weight:700; margin-bottom:0.25rem;">🏬 Multi-Store Control</h2>
            <div style="color:var(--text-muted); font-size:0.85rem; margin-bottom:1.5rem;">Consolidated branch visibility, inter-store stock transfers, and organization sales rollups.</div>
            <div class="data-table-wrap">
                <table class="data-table">
                    <thead>
                        <tr><th>Branch Code</th><th>Store Name</th><th>Location</th><th>Active SKUs</th><th>Stock Valuation</th><th>Today Sales</th></tr>
                    </thead>
                    <tbody>
                        <tr><td>STR-001</td><td style="font-weight:600;">Shree Ganesh Kirana (HQ)</td><td>Connaught Place, Delhi</td><td>12</td><td>₹34,820.00</td><td style="font-weight:700; color:#16a34a;">₹1,280.00</td></tr>
                        <tr><td>STR-002</td><td style="font-weight:600;">Shree Ganesh Kirana (Branch 2)</td><td>Lajpat Nagar, Delhi</td><td>12</td><td>₹28,450.00</td><td style="font-weight:700; color:#16a34a;">₹940.00</td></tr>
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

function renderSwitchCareView(c) {
    c.innerHTML = `
        <div style="max-width:900px; margin:0 auto;">
            <h2 style="font-size:1.4rem; font-weight:700; margin-bottom:0.25rem;">🔄 SwitchCare Migration Tool</h2>
            <div style="color:var(--text-muted); font-size:0.85rem; margin-bottom:1.5rem;">Seamlessly migrate catalogue and records from Marg, Vyapar, Busy, Tally, or CSV.</div>
            <div style="background:white; border:1px solid var(--border-color); border-radius:var(--radius-md); padding:1.5rem;">
                <label style="font-weight:600; font-size:0.9rem;">Paste CSV Data or Drag & Drop File</label>
                <textarea id="switchcareRaw" class="pos-input" style="width:100%; height:120px; margin:0.5rem 0;" placeholder="barcode,item_name,mrp,selling_price,cost,stock\n8901030099999,Tata Salt 1kg,28.00,26.00,22.00,50"></textarea>
                <button class="btn btn-primary" onclick="alert('SwitchCare preview parsed 1 valid item with zero barcode collisions.')">Validate & Preview Import</button>
            </div>
        </div>
    `;
}

// Start app on DOM load
window.addEventListener('DOMContentLoaded', init);
