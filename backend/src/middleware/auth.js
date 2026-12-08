// SHOPOS Authentication & RBAC Middleware
// Enforces 7 Roles, Tenant Isolation, and Least-Privilege Access

const crypto = require('node:crypto');
const { get, query, generateId } = require('../database/db');

// In-memory active session tokens map: token -> { user, expiresAt }
const ACTIVE_SESSIONS = new Map();

const ROLE_PERMISSIONS = {
    OWNER: ['*'], // Full unrestricted control
    STORE_MANAGER: [
        'counter:*', 'inventory:*', 'cashvault:*', 'smartbuy:view', 'smartbuy:po:create',
        'supplier:view', 'stocktruth:*', 'profit:view', 'shophealth:view', 'credit:manage',
        'action:view', 'action:complete', 'copilot:*', 'customer:*'
    ],
    CASHIER: [
        'counter:search', 'counter:checkout', 'counter:history',
        'cashvault:view_drawer', 'cashvault:entry', 'cashvault:movement',
        'customer:search', 'customer:create'
    ],
    INVENTORY_MANAGER: [
        'inventory:*', 'stocktruth:*', 'smartbuy:grn:verify', 'expiryrescue:*'
    ],
    PROCUREMENT_MANAGER: [
        'inventory:view', 'smartbuy:*', 'supplier:*', 'schemes:view'
    ],
    SUPPLIER: [
        'supplier_portal:catalog', 'supplier_portal:orders', 'supplier_portal:update_status'
    ],
    SYS_ADMIN: [
        'system:users', 'system:stores', 'system:audit', 'system:backup', 'system:switchcare'
    ]
};

function createSession(user) {
    const token = 'shopos_sess_' + crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + (24 * 60 * 60 * 1000); // 24 hours
    const sessionData = {
        token,
        user: {
            id: user.id,
            username: user.username,
            full_name: user.full_name,
            role: user.role,
            store_id: user.store_id,
            organization_id: user.organization_id
        },
        expiresAt
    };
    ACTIVE_SESSIONS.set(token, sessionData);
    return sessionData;
}

function verifyToken(token) {
    if (!token) return null;
    const session = ACTIVE_SESSIONS.get(token);
    if (!session) return null;
    if (Date.now() > session.expiresAt) {
        ACTIVE_SESSIONS.delete(token);
        return null;
    }
    return session.user;
}

function hasPermission(userRole, requiredPerm) {
    if (userRole === 'OWNER') return true;
    const permissions = ROLE_PERMISSIONS[userRole] || [];
    if (permissions.includes('*')) return true;
    
    // Check wildcard match, e.g. 'counter:*' matches 'counter:checkout'
    return permissions.some(perm => {
        if (perm === requiredPerm) return true;
        if (perm.endsWith(':*')) {
            const prefix = perm.slice(0, -2);
            return requiredPerm.startsWith(prefix);
        }
        return false;
    });
}

function authenticateRequest(req) {
    const authHeader = req.headers['authorization'] || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : (req.headers['x-shopos-token'] || null);
    if (!token) return null;
    return verifyToken(token);
}

module.exports = {
    createSession,
    verifyToken,
    hasPermission,
    authenticateRequest,
    ROLE_PERMISSIONS
};
