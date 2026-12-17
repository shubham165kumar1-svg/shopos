// SHOPOS Authentication & RBAC Middleware
// Enforces 7 Roles, Tenant Isolation, and Least-Privilege Access

const crypto = require('node:crypto');
const { get, query, generateId } = require('../database/db');

// In-memory active session tokens map + stateless HMAC tokens for serverless environments
const ACTIVE_SESSIONS = new Map();
const TOKEN_SECRET = process.env.SHOPOS_JWT_SECRET || crypto.createHash('sha256').update(process.env.VERCEL_PROJECT_ID || 'shopos-local-secret-v1').digest('hex');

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

function signPayload(payloadObj) {
    const encoded = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
    return `shopos_v1.${encoded}.${sig}`;
}

function createSession(user) {
    const expiresAt = Date.now() + (24 * 60 * 60 * 1000); // 24 hours
    const userObj = {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        role: user.role,
        store_id: user.store_id,
        organization_id: user.organization_id
    };
    const token = signPayload({ user: userObj, exp: expiresAt });
    const sessionData = {
        token,
        user: userObj,
        expiresAt
    };
    ACTIVE_SESSIONS.set(token, sessionData);
    return sessionData;
}

function verifyToken(token) {
    if (!token) return null;
    const session = ACTIVE_SESSIONS.get(token);
    if (session) {
        if (Date.now() > session.expiresAt) {
            ACTIVE_SESSIONS.delete(token);
            return null;
        }
        return session.user;
    }

    // Stateless HMAC verification (for Vercel serverless multi-instance requests)
    if (token.startsWith('shopos_v1.')) {
        const parts = token.split('.');
        if (parts.length !== 3) return null;
        const [, encoded, sig] = parts;
        const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
        const sigBuf = Buffer.from(sig);
        const expectedBuf = Buffer.from(expectedSig);
        if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
            return null;
        }
        try {
            const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
            if (!payload || Date.now() > payload.exp) return null;
            return payload.user;
        } catch {
            return null;
        }
    }
    return null;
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
