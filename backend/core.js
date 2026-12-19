'use strict';

/* =========================================================
   RXMXVRAD backend — shared core (config, storage, keys)
   ========================================================= */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = process.env.DATA_FILE || path.join(DATA_DIR, 'db.json');

const DAY_MS = 24 * 60 * 60 * 1000;
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SEED_KEY = process.env.SEED_KEY === undefined ? 'RXMX-TEST-0000-43US' : process.env.SEED_KEY;
const SEED_DAYS = Number(process.env.SEED_DAYS || 30);
const ROLES = ['owner', 'admin', 'reseller'];
const INVITE_ROLES = ['admin', 'reseller'];
const MAX_INVITE_USES = 1000;
const MAX_INVITE_DAYS = 3650;
const OWNER_USERNAME = String(process.env.ADMIN_USERNAME || 'owner').trim().toLowerCase();
const OWNER_PASSWORD = process.env.ADMIN_PASSWORD || 'rxmx-admin';

function loadBrowserGlobals(relFile) {
  const file = path.join(ROOT, relFile);
  const code = fs.readFileSync(file, 'utf8');
  const sandbox = { window: {}, console };
  vm.runInNewContext(code, sandbox, { filename: relFile });
  return sandbox.window;
}

const configWin = loadBrowserGlobals('js/config.js');
const CONFIG = configWin.RXM_CONFIG || {};
const featureWin = loadBrowserGlobals('js/features.js');
const TABS = featureWin.RXM_TABS || [];
const FEATURES = featureWin.RXM_FEATURES || {};

/* Build flat catalog of valid feature ids -> { kind, options, default, ... } */
const FEATURE_CATALOG = {};
function catalogMeta(f, tab) {
  return {
    desc: f.desc || '',
    requires: f.requires || '',
    requiresValue: f.requiresValue === undefined ? '' : String(f.requiresValue)
  };
}
Object.keys(FEATURES).forEach(function (tab) {
  (FEATURES[tab] || []).forEach(function (f) {
    if (f.type === 'row') {
      FEATURE_CATALOG[f.id] = Object.assign({ kind: 'bool', default: false, tab: tab, label: f.label }, catalogMeta(f, tab));
    } else if (f.type === 'select') {
      FEATURE_CATALOG[f.id] = Object.assign({
        kind: 'select',
        options: (f.options || []).slice(),
        default: f.value,
        tab: tab,
        label: f.label
      }, catalogMeta(f, tab));
    } else if (f.type === 'range') {
      FEATURE_CATALOG[f.id] = Object.assign({
        kind: 'range',
        min: Number(f.min),
        max: Number(f.max),
        step: Number(f.step) || 1,
        default: Number(f.value),
        unit: f.unit || '',
        tab: tab,
        label: f.label
      }, catalogMeta(f, tab));
    } else if (f.type === 'grid') {
      (f.items || []).forEach(function (it) {
        FEATURE_CATALOG[it.id] = Object.assign({ kind: 'bool', default: false, tab: tab, label: it.label }, catalogMeta(it, tab));
      });
    }
  });
});

const SERVERS = {};
(CONFIG.SERVERS || []).forEach(function (s) { SERVERS[s.id] = s; });
const DEFAULT_SERVER = CONFIG.DEFAULT_SERVER || (CONFIG.SERVERS && CONFIG.SERVERS[0] && CONFIG.SERVERS[0].id) || 'fra';

/* Credit plans: duration -> credit cost (configured per product spec). */
const PLANS = [
  { id: '6h', label: '6 ชั่วโมง', short: '6 ชม.', hours: 6, credits: 1 },
  { id: '12h', label: '12 ชั่วโมง', short: '12 ชม.', hours: 12, credits: 2 },
  { id: '1d', label: '1 วัน', short: '1 วัน', hours: 24, credits: 4 },
  { id: '3d', label: '3 วัน', short: '3 วัน', hours: 72, credits: 6 },
  { id: '7d', label: '7 วัน', short: '7 วัน', hours: 168, credits: 8 },
  { id: '15d', label: '15 วัน', short: '15 วัน', hours: 360, credits: 12 },
  { id: '30d', label: '30 วัน', short: '30 วัน', hours: 720, credits: 16 },
  { id: '9999d', label: '9999 วัน', short: '9999 วัน', hours: 9999 * 24, credits: 25 }
];
const PLAN_MAP = {};
PLANS.forEach(function (p) { PLAN_MAP[p.id] = p; });
const PLAN_BY_DAYS = {};
PLANS.forEach(function (p) { PLAN_BY_DAYS[p.hours / 24] = p; });
const MAX_CREDITS = 1000000000;
const HOUR_MS = 60 * 60 * 1000;

function planById(id) {
  const key = String(id || '').trim().toLowerCase();
  return PLAN_MAP[key] || null;
}

function planForDays(days) {
  const d = Number(days);
  if (!Number.isFinite(d)) return null;
  return PLAN_BY_DAYS[d] || null;
}

function planDurationMs(plan) {
  return Number(plan.hours) * HOUR_MS;
}

function defaultFeatures() {
  const out = {};
  Object.keys(FEATURE_CATALOG).forEach(function (id) {
    out[id] = FEATURE_CATALOG[id].default;
  });
  return out;
}

function normalizeFeatureValue(meta, value) {
  if (meta.kind === 'bool') return typeof value === 'boolean' ? value : meta.default;
  if (meta.kind === 'select') {
    return (typeof value === 'string' && meta.options.indexOf(value) >= 0) ? value : meta.default;
  }
  if (meta.kind === 'range') {
    let n = Number(value);
    if (!Number.isFinite(n)) n = meta.default;
    n = Math.round((n - meta.min) / meta.step) * meta.step + meta.min;
    n = Math.min(meta.max, Math.max(meta.min, n));
    return Number(n.toFixed(4));
  }
  return meta.default;
}

function effectiveFeatures(rec) {
  const out = {};
  const stored = (rec && rec.features && typeof rec.features === 'object') ? rec.features : {};
  Object.keys(FEATURE_CATALOG).forEach(function (id) {
    out[id] = normalizeFeatureValue(FEATURE_CATALOG[id], stored[id]);
  });
  return out;
}

function hash(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function maskKey(key) {
  if (!key) return '';
  const parts = key.split('-');
  const prefix = parts[0] || '';
  const last = key.replace(/-/g, '').slice(-4);
  return prefix + '-••••-••••-••••-' + last;
}

function normalizeKey(key) {
  return String(key || '').trim().toUpperCase();
}

/* ---------- staff accounts (owner / admin / reseller) ---------- */
function normalizeUsername(name) {
  return String(name || '').trim().toLowerCase();
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail(email) {
  const value = normalizeEmail(email);
  return value.length >= 5 && value.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validateEmail(email, required) {
  const value = normalizeEmail(email);
  if (!value && !required) return '';
  if (!isValidEmail(value)) {
    const err = new Error('invalid_email');
    err.code = 'invalid_email';
    throw err;
  }
  return value;
}

function isStaffIdChar(name) {
  return /^[a-z0-9_.-]{3,24}$/.test(name);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return 'scrypt$' + salt + '$' + derived;
}

function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const salt = parts[1];
    const expected = Buffer.from(parts[2], 'hex');
    if (!salt || !expected.length) return false;
    const actual = crypto.scryptSync(String(password), salt, expected.length);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch (e) {
    return false;
  }
}

function validateStaffPassword(password) {
  if (typeof password !== 'string' || password.length < 6 || password.length > 200) {
    const err = new Error('weak_password');
    err.code = 'weak_password';
    throw err;
  }
}

function createStaffRecord(db, opts) {
  opts = opts || {};
  const username = normalizeUsername(opts.username);
  if (!isStaffIdChar(username)) {
    const err = new Error('invalid_username');
    err.code = 'invalid_username';
    throw err;
  }
  const role = String(opts.role || '').trim().toLowerCase();
  if (ROLES.indexOf(role) < 0) {
    const err = new Error('invalid_role');
    err.code = 'invalid_role';
    throw err;
  }
  validateStaffPassword(String(opts.password === undefined ? '' : opts.password));
  const email = validateEmail(opts.email, !!opts.requireEmail);
  let credits = 0;
  if (opts.credits !== undefined && opts.credits !== null && opts.credits !== '') {
    credits = Number(opts.credits);
    if (!Number.isInteger(credits) || credits < 0 || credits > MAX_CREDITS) {
      const err = new Error('invalid_credits');
      err.code = 'invalid_credits';
      throw err;
    }
  }
  if (!db.staff || typeof db.staff !== 'object') db.staff = {};
  if (db.staff[username]) {
    const err = new Error('username_exists');
    err.code = 'username_exists';
    throw err;
  }
  if (email && findStaffByEmail(db, email)) {
    const err = new Error('email_exists');
    err.code = 'email_exists';
    throw err;
  }
  const now = Date.now();
  const rec = {
    id: crypto.randomUUID(),
    username: username,
    email: email,
    role: role,
    passwordHash: hashPassword(String(opts.password)),
    credits: credits,
    note: String(opts.note || '').trim().slice(0, 80),
    disabled: false,
    source: opts.source === 'invite' ? 'invite' : (opts.source === 'system' ? 'system' : 'manual'),
    inviteCode: String(opts.inviteCode || '').trim().slice(0, 32),
    createdAt: now,
    updatedAt: now,
    createdBy: opts.createdBy || 'system',
    lastLoginAt: 0
  };
  db.staff[username] = rec;
  return rec;
}

function setStaffPassword(rec, password) {
  validateStaffPassword(String(password === undefined ? '' : password));
  rec.passwordHash = hashPassword(String(password));
  rec.updatedAt = Date.now();
  return rec;
}

function findStaffByUsername(db, username) {
  const name = normalizeUsername(username);
  return db.staff && db.staff[name] ? db.staff[name] : null;
}

function findStaffByEmail(db, email) {
  const wanted = normalizeEmail(email);
  if (!wanted || !db.staff) return null;
  const names = Object.keys(db.staff);
  for (let i = 0; i < names.length; i++) {
    if (normalizeEmail(db.staff[names[i]].email) === wanted) return db.staff[names[i]];
  }
  return null;
}

function findStaffById(db, id) {
  const wanted = String(id || '');
  if (!wanted || !db.staff) return null;
  const names = Object.keys(db.staff);
  for (let i = 0; i < names.length; i++) {
    if (db.staff[names[i]].id === wanted) return db.staff[names[i]];
  }
  return null;
}

function countActiveOwners(db, excludeUsername) {
  const skip = excludeUsername ? normalizeUsername(excludeUsername) : '';
  let count = 0;
  const names = db.staff ? Object.keys(db.staff) : [];
  for (let i = 0; i < names.length; i++) {
    const rec = db.staff[names[i]];
    if (rec.role === 'owner' && !rec.disabled && rec.username !== skip) count++;
  }
  return count;
}

function publicStaff(rec) {
  if (!rec) return null;
  return {
    id: rec.id,
    username: rec.username,
    email: rec.email || '',
    role: rec.role,
    credits: Math.max(0, Math.floor(Number(rec.credits) || 0)),
    note: rec.note || '',
    disabled: !!rec.disabled,
    source: rec.source || 'manual',
    inviteCode: rec.inviteCode || '',
    createdAt: rec.createdAt || 0,
    updatedAt: rec.updatedAt || 0,
    createdBy: rec.createdBy || '',
    lastLoginAt: rec.lastLoginAt || 0
  };
}

/* ---------- invite codes (owner-generated self registration) ---------- */
function normalizeInvite(code) {
  return String(code || '').trim().toUpperCase().replace(/\s+/g, '');
}

function maskInvite(code) {
  const normalized = normalizeInvite(code);
  if (!normalized) return '';
  return 'JOIN-••••-' + normalized.slice(-4);
}

function generateInviteCode() {
  function block() {
    let s = '';
    for (let i = 0; i < 4; i++) {
      s += KEY_ALPHABET[crypto.randomInt(0, KEY_ALPHABET.length)];
    }
    return s;
  }
  return 'JOIN-' + block() + '-' + block();
}

function createInviteRecord(db, opts) {
  opts = opts || {};
  const role = String(opts.role || '').trim().toLowerCase();
  if (INVITE_ROLES.indexOf(role) < 0) {
    const err = new Error('invalid_role');
    err.code = 'invalid_role';
    throw err;
  }
  const credits = opts.credits === undefined || opts.credits === null || opts.credits === ''
    ? 0 : Number(opts.credits);
  if (!Number.isInteger(credits) || credits < 0 || credits > MAX_CREDITS) {
    const err = new Error('invalid_credits');
    err.code = 'invalid_credits';
    throw err;
  }
  const uses = opts.uses === undefined || opts.uses === null || opts.uses === ''
    ? 1 : Number(opts.uses);
  if (!Number.isInteger(uses) || uses < 1 || uses > MAX_INVITE_USES) {
    const err = new Error('invalid_uses');
    err.code = 'invalid_uses';
    throw err;
  }
  const days = opts.expiresInDays === undefined || opts.expiresInDays === null || opts.expiresInDays === ''
    ? 0 : Number(opts.expiresInDays);
  if (!Number.isInteger(days) || days < 0 || days > MAX_INVITE_DAYS) {
    const err = new Error('invalid_expiry');
    err.code = 'invalid_expiry';
    throw err;
  }
  if (!db.invites || typeof db.invites !== 'object') db.invites = {};
  let code = normalizeInvite(opts.code);
  let codeHash = code ? hash(code) : '';
  if (code) {
    if (db.invites[codeHash]) {
      const err = new Error('invite_already_exists');
      err.code = 'invite_already_exists';
      throw err;
    }
  } else {
    let guard = 0;
    do {
      code = generateInviteCode();
      codeHash = hash(code);
      guard++;
    } while (db.invites[codeHash] && guard < 200);
    if (guard >= 200) throw new Error('invite_generation_failed');
  }
  const now = Date.now();
  const rec = {
    id: crypto.randomUUID(),
    masked: maskInvite(code),
    role: role,
    credits: credits,
    maxUses: uses,
    uses: 0,
    expiresAt: days > 0 ? now + days * DAY_MS : 0,
    disabled: false,
    note: String(opts.note || '').trim().slice(0, 80),
    createdAt: now,
    createdBy: normalizeUsername(opts.createdBy) || OWNER_USERNAME,
    lastUsedAt: 0,
    usedBy: []
  };
  db.invites[codeHash] = rec;
  return { codeHash: codeHash, code: code, record: rec };
}

function findInviteByCode(db, code) {
  const normalized = normalizeInvite(code);
  if (!normalized || !db.invites) return null;
  const codeHash = hash(normalized);
  return db.invites[codeHash] ? { codeHash: codeHash, record: db.invites[codeHash] } : null;
}

function inviteStatus(rec, now) {
  if (!rec) return 'invalid';
  if (rec.disabled) return 'disabled';
  if (rec.expiresAt && now >= rec.expiresAt) return 'expired';
  if ((Number(rec.uses) || 0) >= (Number(rec.maxUses) || 0)) return 'used';
  return 'active';
}

function addCreditEntry(db, entry) {
  if (!Array.isArray(db.creditHistory)) db.creditHistory = [];
  const rec = {
    id: crypto.randomUUID(),
    at: entry.at || Date.now(),
    username: normalizeUsername(entry.username),
    delta: Number(entry.delta) || 0,
    balanceAfter: Math.max(0, Math.floor(Number(entry.balanceAfter) || 0)),
    reason: entry.reason || 'adjust',
    note: String(entry.note || '').trim().slice(0, 80),
    by: normalizeUsername(entry.by || 'system'),
    planId: entry.planId || '',
    count: Number(entry.count) || 0
  };
  db.creditHistory.push(rec);
  if (db.creditHistory.length > 5000) db.creditHistory = db.creditHistory.slice(-5000);
  return rec;
}

function listCreditHistory(db, username, limit) {
  const list = Array.isArray(db.creditHistory) ? db.creditHistory : [];
  const scope = username ? normalizeUsername(username) : '';
  let max = Number(limit);
  if (!Number.isFinite(max)) max = 100;
  max = Math.max(1, Math.min(300, Math.floor(max)));
  return list.filter(function (e) {
    return !scope || e.username === scope;
  }).slice(-max).reverse();
}

function generateKey() {
  function block() {
    let s = '';
    for (let i = 0; i < 4; i++) {
      s += KEY_ALPHABET[crypto.randomInt(0, KEY_ALPHABET.length)];
    }
    return s;
  }
  return (CONFIG.KEY_PREFIX || 'RXMX') + '-' + block() + '-' + block() + '-' + block();
}

/* ---------- audit log / dashboard history ---------- */
const MAX_AUDIT_ENTRIES = 5000;
const MAX_OVERVIEW_HISTORY = 720;
function addAudit(db, entry) {
  if (!Array.isArray(db.auditLog)) db.auditLog = [];
  const rec = {
    id: crypto.randomUUID(),
    at: entry.at || Date.now(),
    actor: normalizeUsername(entry.actor || 'system') || 'system',
    role: String(entry.role || ''),
    action: String(entry.action || 'unknown').slice(0, 80),
    target: String(entry.target || '').slice(0, 200),
    detail: String(entry.detail || '').slice(0, 500),
    ip: String(entry.ip || '').slice(0, 80)
  };
  db.auditLog.push(rec);
  if (db.auditLog.length > MAX_AUDIT_ENTRIES) db.auditLog = db.auditLog.slice(-MAX_AUDIT_ENTRIES);
  return rec;
}

function listAudit(db, opts) {
  opts = opts || {};
  const list = Array.isArray(db.auditLog) ? db.auditLog : [];
  const action = String(opts.action || '').trim().toLowerCase();
  const actor = normalizeUsername(opts.actor || '');
  const q = String(opts.query || '').trim().toLowerCase();
  let max = Number(opts.limit);
  if (!Number.isFinite(max)) max = 200;
  max = Math.max(1, Math.min(1000, Math.floor(max)));
  return list.filter(function (e) {
    if (action && e.action !== action) return false;
    if (actor && e.actor !== actor) return false;
    if (q) {
      const hay = [e.actor, e.role, e.action, e.target, e.detail, e.ip].join(' ').toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  }).slice(-max).reverse();
}

function recordOverviewSnapshot(db, overview, at) {
  if (!Array.isArray(db.overviewHistory)) db.overviewHistory = [];
  const now = at || Date.now();
  const k = (overview && overview.keys) || {};
  const snap = {
    at: now,
    total: Math.max(0, Number(k.total) || 0),
    active: Math.max(0, Number(k.active) || 0),
    expired: Math.max(0, Number(k.expired) || 0),
    revoked: Math.max(0, Number(k.revoked) || 0),
    sessions: Math.max(0, Number(overview && overview.sessions) || 0),
    connected: Math.max(0, Number(overview && overview.connected) || 0),
    happUsed: Math.max(0, Number(overview && overview.happUsed) || 0)
  };
  const last = db.overviewHistory[db.overviewHistory.length - 1];
  if (last && now - (last.at || 0) < 5 * 60 * 1000) {
    /* Keep the newest sample for the current 5-minute bucket. */
    db.overviewHistory[db.overviewHistory.length - 1] = snap;
  } else {
    db.overviewHistory.push(snap);
    if (db.overviewHistory.length > MAX_OVERVIEW_HISTORY) {
      db.overviewHistory = db.overviewHistory.slice(-MAX_OVERVIEW_HISTORY);
    }
  }
  return snap;
}

/* ---------- storage ---------- */
function emptyDb() {
  return {
    version: 1,
    createdAt: Date.now(),
    keys: {},
    sessions: {},
    staff: {},
    invites: {},
    creditHistory: [],
    creditRequests: [],
    auditLog: [],
    overviewHistory: [],
    announcement: null
  };
}

function loadDb() {
  let db;
  try {
    db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (e) {
    db = emptyDb();
  }
  if (!db || typeof db !== 'object') db = emptyDb();
  if (!db.keys || typeof db.keys !== 'object') db.keys = {};
  if (!db.sessions || typeof db.sessions !== 'object') db.sessions = {};
  if (!db.staff || typeof db.staff !== 'object') db.staff = {};
  let dirty = false;
  if (!db.invites || typeof db.invites !== 'object') { db.invites = {}; dirty = true; }
  if (!Array.isArray(db.creditHistory)) { db.creditHistory = []; dirty = true; }
  if (!Array.isArray(db.creditRequests)) { db.creditRequests = []; dirty = true; }
  if (!Array.isArray(db.auditLog)) { db.auditLog = []; dirty = true; }
  if (!Array.isArray(db.overviewHistory)) { db.overviewHistory = []; dirty = true; }
  if (db.announcement === undefined) { db.announcement = null; dirty = true; }
  if (db.announcement !== null && (typeof db.announcement !== 'object' || Array.isArray(db.announcement))) {
    db.announcement = null;
    dirty = true;
  }
  if (Object.keys(db.keys).length === 0 && SEED_KEY) {
    createKeyRecord(db, SEED_KEY, SEED_DAYS, 'seed', undefined, OWNER_USERNAME);
    dirty = true;
  }
  Object.keys(db.keys).forEach(function (keyHash) {
    const rec = db.keys[keyHash];
    if (!rec.createdBy) {
      rec.createdBy = OWNER_USERNAME;
      dirty = true;
    }
  });
  Object.keys(db.staff).forEach(function (name) {
    const st = db.staff[name];
    const c = Math.floor(Number(st.credits));
    if (!Number.isFinite(c) || c < 0) {
      st.credits = 0;
      dirty = true;
    } else if (st.credits !== c) {
      st.credits = c;
      dirty = true;
    }
    if (typeof st.email !== 'string') { st.email = ''; dirty = true; }
    if (st.source !== 'invite' && st.source !== 'manual' && st.source !== 'system') {
      st.source = (st.username === OWNER_USERNAME && st.createdBy === 'system') ? 'system' : 'manual';
      dirty = true;
    }
    if (typeof st.inviteCode !== 'string') { st.inviteCode = ''; dirty = true; }
  });
  if (Object.keys(db.staff).length === 0) {
    createStaffRecord(db, {
      username: OWNER_USERNAME,
      password: OWNER_PASSWORD,
      role: 'owner',
      note: 'owner (bootstrap)',
      source: 'system',
      createdBy: 'system'
    });
    dirty = true;
  }
  if (dirty) saveDb(db);
  return db;
}

function saveDb(db) {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function createKeyRecord(db, key, days, note, explicitId, createdBy, planId) {
  const normalized = normalizeKey(key);
  const keyHash = hash(normalized);
  if (db.keys[keyHash]) {
    const err = new Error('key_already_exists');
    err.code = 'key_already_exists';
    throw err;
  }
  const now = Date.now();
  const rec = {
    id: explicitId || crypto.randomUUID(),
    masked: maskKey(normalized),
    note: note || '',
    createdAt: now,
    expiresAt: now + Math.max(0, Number(days) || 0) * DAY_MS,
    revoked: false,
    happUsed: false,
    connected: false,
    server: DEFAULT_SERVER,
    features: defaultFeatures(),
    lastLoginAt: 0,
    lastConfigAt: 0,
    createdBy: normalizeUsername(createdBy) || OWNER_USERNAME,
    planId: String(planId || '')
  };
  db.keys[keyHash] = rec;
  return { keyHash: keyHash, key: normalized, record: rec };
}

function findKeyByPlain(db, plain) {
  const keyHash = hash(normalizeKey(plain));
  return db.keys[keyHash] ? { keyHash: keyHash, record: db.keys[keyHash] } : null;
}

function revokeSessionsForKey(db, keyHash) {
  let removed = 0;
  Object.keys(db.sessions).forEach(function (th) {
    if (db.sessions[th].keyHash === keyHash) {
      delete db.sessions[th];
      removed++;
    }
  });
  return removed;
}

module.exports = {
  ROOT: ROOT,
  DATA_DIR: DATA_DIR,
  DB_FILE: DB_FILE,
  DAY_MS: DAY_MS,
  CONFIG: CONFIG,
  TABS: TABS,
  FEATURES: FEATURES,
  FEATURE_CATALOG: FEATURE_CATALOG,
  SERVERS: SERVERS,
  DEFAULT_SERVER: DEFAULT_SERVER,
  SEED_KEY: SEED_KEY,
  SEED_DAYS: SEED_DAYS,
  ROLES: ROLES,
  INVITE_ROLES: INVITE_ROLES,
  MAX_INVITE_USES: MAX_INVITE_USES,
  MAX_INVITE_DAYS: MAX_INVITE_DAYS,
  OWNER_USERNAME: OWNER_USERNAME,
  OWNER_PASSWORD: OWNER_PASSWORD,
  PLANS: PLANS,
  PLAN_MAP: PLAN_MAP,
  MAX_CREDITS: MAX_CREDITS,
  planById: planById,
  planForDays: planForDays,
  planDurationMs: planDurationMs,
  addCreditEntry: addCreditEntry,
  listCreditHistory: listCreditHistory,
  hash: hash,
  maskKey: maskKey,
  normalizeKey: normalizeKey,
  normalizeUsername: normalizeUsername,
  normalizeEmail: normalizeEmail,
  isValidEmail: isValidEmail,
  validateEmail: validateEmail,
  hashPassword: hashPassword,
  verifyPassword: verifyPassword,
  createStaffRecord: createStaffRecord,
  setStaffPassword: setStaffPassword,
  findStaffByUsername: findStaffByUsername,
  findStaffByEmail: findStaffByEmail,
  findStaffById: findStaffById,
  countActiveOwners: countActiveOwners,
  publicStaff: publicStaff,
  normalizeInvite: normalizeInvite,
  maskInvite: maskInvite,
  generateInviteCode: generateInviteCode,
  createInviteRecord: createInviteRecord,
  findInviteByCode: findInviteByCode,
  inviteStatus: inviteStatus,
  generateKey: generateKey,
  MAX_AUDIT_ENTRIES: MAX_AUDIT_ENTRIES,
  MAX_OVERVIEW_HISTORY: MAX_OVERVIEW_HISTORY,
  addAudit: addAudit,
  listAudit: listAudit,
  recordOverviewSnapshot: recordOverviewSnapshot,
  defaultFeatures: defaultFeatures,
  normalizeFeatureValue: normalizeFeatureValue,
  effectiveFeatures: effectiveFeatures,
  loadDb: loadDb,
  saveDb: saveDb,
  createKeyRecord: createKeyRecord,
  findKeyByPlain: findKeyByPlain,
  revokeSessionsForKey: revokeSessionsForKey
};
