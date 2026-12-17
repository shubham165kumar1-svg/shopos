// SHOPOS Database Access Layer
// Powered by Node.js 24 native node:sqlite DatabaseSync
// Zero external native compilation or binary dependencies required.

const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const isVercel = Boolean(process.env.VERCEL);
const DB_DIR = isVercel ? '/tmp/shopos-data' : path.join(__dirname, '..', '..', 'data');
if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
}

const DB_PATH = process.env.SHOPOS_DB_PATH || path.join(DB_DIR, 'shopos.db');
let dbInstance = null;

function getDatabase(customPath) {
    if (!dbInstance) {
        const targetPath = customPath || DB_PATH;
        dbInstance = new DatabaseSync(targetPath);
        
        // Performance & integrity pragmas
        dbInstance.exec('PRAGMA foreign_keys = ON;');
        dbInstance.exec('PRAGMA journal_mode = WAL;');
        dbInstance.exec('PRAGMA synchronous = NORMAL;');
        
        // Initialize schema
        const schemaPath = path.join(__dirname, 'schema.sql');
        const schemaSql = fs.readFileSync(schemaPath, 'utf8');
        dbInstance.exec(schemaSql);
    }
    return dbInstance;
}

function query(sql, params = []) {
    const db = getDatabase();
    const stmt = db.prepare(sql);
    return stmt.all(...params);
}

function get(sql, params = []) {
    const db = getDatabase();
    const stmt = db.prepare(sql);
    return stmt.get(...params);
}

function run(sql, params = []) {
    const db = getDatabase();
    const stmt = db.prepare(sql);
    return stmt.run(...params);
}

function transaction(fn) {
    const db = getDatabase();
    db.exec('BEGIN TRANSACTION;');
    try {
        const result = fn(db);
        db.exec('COMMIT;');
        return result;
    } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
    }
}

function generateId() {
    return crypto.randomUUID();
}

module.exports = {
    getDatabase,
    query,
    get,
    run,
    transaction,
    generateId,
    DB_PATH
};
