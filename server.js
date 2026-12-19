#!/usr/bin/env node
'use strict';

/* =========================================================
   RXMXVRAD — static frontend + JSON API server (no deps)
   Endpoints match README.md:
     POST /api/login
     GET  /api/status
     GET  /api/features
     POST /api/feature
     POST /api/features/reset        { tab? }
     POST /api/server
     GET  /api/config?server=<id>
     POST /api/logout
   Extra:
     GET  /api/subscription/<token>  (profile returned as config url)
     GET  /api/health
     Admin panel (staff accounts, Bearer token from /api/admin/login):
     POST /api/admin/login           { username, password }
     POST /api/admin/logout
     GET  /api/admin/me
     POST /api/admin/me/password       { currentPassword, newPassword }
     GET  /api/admin/overview
     GET  /api/admin/keys
     POST /api/admin/keys            { plan? | days?, count?, note?, customKey? }
     POST /api/admin/keys/extend     { id, plan? | days? }
     POST /api/admin/keys/revoke     { id }
     POST /api/admin/keys/unrevoke   { id }
     POST /api/admin/keys/remove     { id }
     GET  /api/admin/staff           (owner only)
     POST /api/admin/staff           { username, password, role, credits?, note? } (owner)
     POST /api/admin/staff/update    { id, role?, disabled?, note? } (owner)
     POST /api/admin/staff/password  { id, password } (owner)
     POST /api/admin/staff/credits   { id, delta, note? } (owner)
     POST /api/admin/staff/remove    { id } (owner)
     GET  /api/admin/invites         (owner)
     POST /api/admin/invites         { role, credits?, uses?, expiresInDays?, note? } (owner)
     POST /api/admin/invites/disable { id } (owner)
     POST /api/admin/invites/enable  { id } (owner)
     POST /api/admin/invites/remove  { id } (owner)
     POST /api/register              { username, email, password, code } (public, invite only)
     Credit plans (reseller spends credits; owner/admin create freely):
       6 hours=1, 12 hours=2, 1 day=4, 3 days=6, 7 days=8, 15 days=12, 30 days=16, 9999 days=25
   ========================================================= */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const core = require('./backend/core');

const PORT = Number(process.env.PORT || 8090);
const HOST = process.env.HOST || '0.0.0.0';
const TURNSTILE_SECRET = process.env.TURNSTILE_SECRET || '';
const REQUIRE_TURNSTILE = process.env.REQUIRE_TURNSTILE !== '0';
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
const HAPP_LINK_TEMPLATE = process.env.HAPP_LINK_TEMPLATE || 'happ://add/{encoded}';
const BODY_LIMIT = 64 * 1024;
const ADMIN_SESSION_TTL = Math.max(60000, Number(process.env.ADMIN_SESSION_TTL) || 12 * 60 * 60 * 1000);
const ADMIN_FAIL_MAX = 8;
const ADMIN_FAIL_WINDOW = 10 * 60 * 1000;
const REGISTER_FAIL_MAX = 10;
const REGISTER_FAIL_WINDOW = 15 * 60 * 1000;
const KEY_PATTERN = core.CONFIG.KEY_PATTERN || /^RXMX(-[A-Z0-9]{4}){3}$/;
const ROLE_RANK = { owner: 3, admin: 2, reseller: 1 };
const adminSessions = new Map();
const adminFails = new Map();
const registerFails = new Map();
const TRUST_PROXY = String(process.env.TRUST_PROXY || '').trim().toLowerCase();
const TRUST_PROXY_ALL = TRUST_PROXY === '1' || TRUST_PROXY === 'true' || TRUST_PROXY === 'all' || TRUST_PROXY === 'yes';
const TRUST_PROXY_LOOPBACK = TRUST_PROXY === 'loopback' || TRUST_PROXY === 'local';
const TRUSTED_PROXY_IPS = TRUST_PROXY && !TRUST_PROXY_ALL && !TRUST_PROXY_LOOPBACK
  ? TRUST_PROXY.split(',').map(function (s) { return s.trim(); }).filter(Boolean)
  : [];
const IPV4_RE = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6_RE = /^[0-9a-f:.]+$/i;
const HOST_HEADER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?(?::\d{1,5})?$|^\[[0-9a-f:.]+\](?::\d{1,5})?$/i;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.map': 'application/json; charset=utf-8'
};

let db = core.loadDb();

function log() {
  const args = Array.prototype.slice.call(arguments);
  console.log(new Date().toISOString(), ...args);
}

function normalizeIp(raw) {
  let ip = String(raw || '').trim();
  if (!ip) return '';
  if (ip.indexOf('::ffff:') === 0) ip = ip.slice(7);
  if (ip.indexOf('%') >= 0) ip = ip.split('%')[0];
  if (ip === '::1') return '127.0.0.1';
  return ip;
}

function isValidIp(ip) {
  return !!ip && ip.length <= 64 && (IPV4_RE.test(ip) || (ip.indexOf(':') >= 0 && IPV6_RE.test(ip)));
}

function isTrustedProxy(remote) {
  const ip = normalizeIp(remote);
  if (!ip) return false;
  if (TRUST_PROXY_ALL) return true;
  if (TRUST_PROXY_LOOPBACK) return ip === '127.0.0.1';
  if (TRUSTED_PROXY_IPS.length) {
    for (let i = 0; i < TRUSTED_PROXY_IPS.length; i++) {
      if (normalizeIp(TRUSTED_PROXY_IPS[i]) === ip) return true;
    }
  }
  return false;
}

/* Only honour X-Forwarded-For when the direct peer is explicitly trusted via TRUST_PROXY.
   Otherwise a client could spoof its IP and bypass rate limits / audit trails. */
function clientIp(req) {
  const remote = req && req.socket ? normalizeIp(req.socket.remoteAddress) : '';
  if (!req || !isTrustedProxy(remote)) return remote || 'unknown';
  const chain = String(req.headers['x-forwarded-for'] || '').split(',')
    .map(function (v) { return normalizeIp(v); })
    .filter(isValidIp);
  if (!chain.length) return remote || 'unknown';
  // Use the right-most hop (the address observed by the trusted proxy) so a
  // client cannot spoof its IP by prepending arbitrary X-Forwarded-For values.
  return chain[chain.length - 1];
}

function safeHostHeader(raw) {
  const value = String(raw || '').split(',')[0].trim();
  if (!value || value.length > 255 || !HOST_HEADER_RE.test(value)) return '';
  return value;
}

function audit(actor, role, action, target, detail, req) {
  const rec = core.addAudit(db, {
    actor: actor || 'system',
    role: role || '',
    action: action || 'unknown',
    target: target || '',
    detail: detail || '',
    ip: req ? clientIp(req) : ''
  });
  return rec;
}

function corsHeaders(req) {
  const origin = req.headers.origin || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function sendJson(req, res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  }, corsHeaders(req)));
  res.end(body);
}

function sendText(req, res, status, text, contentType) {
  const body = Buffer.from(String(text), 'utf8');
  res.writeHead(status, Object.assign({
    'Content-Type': contentType || 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store'
  }, corsHeaders(req)));
  res.end(body);
}

function readJson(req) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on('data', function (chunk) {
      size += chunk.length;
      if (size > BODY_LIMIT) {
        const err = new Error('payload_too_large');
        err.status = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', function () {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch (e) {
        const err = new Error('invalid_json');
        err.status = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

async function verifyCaptcha(token, remoteIp) {
  if (!REQUIRE_TURNSTILE) return true;
  /* No secret configured -> dev mode; accept (Turnstile test sitekey still works client-side). */
  if (!TURNSTILE_SECRET) return true;
  if (!token) return false;
  if (typeof fetch !== 'function') {
    log('[captcha] Node fetch unavailable; cannot verify token');
    return false;
  }
  try {
    const form = new URLSearchParams();
    form.set('secret', TURNSTILE_SECRET);
    form.set('response', String(token));
    if (remoteIp) form.set('remoteip', remoteIp);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form
    });
    const data = await r.json().catch(function () { return {}; });
    return !!data.success;
  } catch (e) {
    log('[captcha] verify error:', e.message);
    return false;
  }
}

function getBearer(req) {
  const h = req.headers.authorization || '';
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : null;
}

function authenticate(req) {
  const token = getBearer(req);
  if (!token) return { error: 'unauthorized', status: 401 };
  const tokenHash = core.hash(token);
  const session = db.sessions[tokenHash];
  if (!session) return { error: 'unauthorized', status: 401 };
  const rec = db.keys[session.keyHash];
  if (!rec || rec.revoked) {
    delete db.sessions[tokenHash];
    core.saveDb(db);
    return { error: 'unauthorized', status: 401 };
  }
  const now = Date.now();
  if (now >= rec.expiresAt || now >= session.expiresAt) {
    delete db.sessions[tokenHash];
    core.saveDb(db);
    return { error: 'expired', status: 401 };
  }
  return { token: token, tokenHash: tokenHash, session: session, keyHash: session.keyHash, rec: rec };
}

function requestBaseUrl(req) {
  if (PUBLIC_BASE_URL) return PUBLIC_BASE_URL;
  const remote = req && req.socket ? req.socket.remoteAddress : '';
  const trusted = !!(req && isTrustedProxy(remote));
  let proto = (req && req.socket && req.socket.encrypted) ? 'https' : 'http';
  if (trusted) {
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (forwardedProto === 'https' || forwardedProto === 'http') proto = forwardedProto;
  }
  let host = '';
  if (trusted) host = safeHostHeader(req.headers['x-forwarded-host']);
  if (!host) host = safeHostHeader(req.headers.host);
  if (!host) host = 'localhost:' + PORT;
  return proto + '://' + host;
}

function sendDownload(req, res, status, filename, contentType, text) {
  const body = Buffer.from(String(text == null ? '' : text), 'utf8');
  res.writeHead(status, Object.assign({
    'Content-Type': contentType || 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    'Content-Disposition': 'attachment; filename="' + String(filename || 'download.txt').replace(/[^A-Za-z0-9._-]/g, '_') + '"',
    'Cache-Control': 'no-store'
  }, corsHeaders(req)));
  res.end(body);
}

function csvCell(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function csvRow(cells) {
  return cells.map(csvCell).join(',') + '\r\n';
}

function isoTime(ms) {
  return ms ? new Date(Number(ms) || 0).toISOString() : '';
}

function announcementView(rec, now) {
  const t = now || Date.now();
  if (!rec || typeof rec !== 'object') return null;
  const message = String(rec.message || '').trim();
  if (!message || rec.active === false) return null;
  if (rec.expiresAt && Number(rec.expiresAt) <= t) return null;
  return {
    message: message.slice(0, 500),
    level: ['info', 'success', 'warn', 'danger'].indexOf(rec.level) >= 0 ? rec.level : 'info',
    active: true,
    updatedAt: rec.updatedAt || 0,
    updatedBy: rec.updatedBy || '',
    expiresAt: rec.expiresAt || 0
  };
}

function creditRequestView(r) {
  return {
    id: r.id,
    username: r.username,
    amount: Math.max(0, Math.floor(Number(r.amount) || 0)),
    note: r.note || '',
    status: r.status || 'pending',
    createdAt: r.createdAt || 0,
    reviewedAt: r.reviewedAt || 0,
    reviewedBy: r.reviewedBy || '',
    reviewNote: r.reviewNote || ''
  };
}

function creditRequestsFor(auth) {
  const list = Array.isArray(db.creditRequests) ? db.creditRequests : [];
  let rows = list;
  if (auth.role === 'reseller') rows = list.filter(function (r) { return r.username === auth.username; });
  else if (auth.role !== 'owner') rows = [];
  return rows.slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); })
    .slice(0, 300).map(creditRequestView);
}

function sessionsListForKey(keyHash, now) {
  const out = [];
  Object.keys(db.sessions).forEach(function (th) {
    const sess = db.sessions[th];
    if (!sess || sess.keyHash !== keyHash) return;
    if (sess.expiresAt > now) {
      out.push({ id: th, createdAt: sess.createdAt || 0, expiresAt: sess.expiresAt || 0 });
    }
  });
  out.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  return out.slice(0, 200);
}

function keysCsv(keys) {
  let out = '\ufeff' + csvRow(['id','masked','note','status','plan','createdAt','expiresAt','createdBy','server','happUsed','connected','lastLoginAt','lastConfigAt','sessions','featuresEnabled']);
  keys.forEach(function (k) {
    out += csvRow([
      k.id, k.masked, k.note || '', k.status, k.planId || '',
      isoTime(k.createdAt), isoTime(k.expiresAt), k.createdBy || '', k.server || '',
      k.happUsed ? 'yes' : 'no', k.connected ? 'yes' : 'no',
      isoTime(k.lastLoginAt), isoTime(k.lastConfigAt), k.sessions || 0,
      Array.isArray(k.featuresEnabled) ? k.featuresEnabled.join('|') : ''
    ]);
  });
  return out;
}

function auditCsv(rows) {
  let out = '\ufeff' + csvRow(['time','actor','role','action','target','detail','ip']);
  rows.forEach(function (e) {
    out += csvRow([isoTime(e.at), e.actor || '', e.role || '', e.action || '', e.target || '', e.detail || '', e.ip || '']);
  });
  return out;
}

function creditsCsv(rows) {
  let out = '\ufeff' + csvRow(['time','username','delta','balanceAfter','reason','planId','count','note','by']);
  rows.forEach(function (e) {
    out += csvRow([isoTime(e.at), e.username || '', e.delta || 0, e.balanceAfter || 0, e.reason || '', e.planId || '', e.count || 1, e.note || '', e.by || '']);
  });
  return out;
}

function serverCountry(serverId) {
  const s = core.SERVERS[serverId] || {};
  return String(s.country || s.flag || serverId || '').trim().toLowerCase();
}

function buildHappLink(url, serverId, token, country) {
  const cc = String(country || serverCountry(serverId) || '');
  return HAPP_LINK_TEMPLATE
    .replace(/\{encoded\}/g, encodeURIComponent(url))
    .replace(/\{url\}/g, url)
    .replace(/\{server\}/g, encodeURIComponent(serverId))
    .replace(/\{token\}/g, encodeURIComponent(token))
    .replace(/\{country\}/g, encodeURIComponent(cc))
    .replace(/\{countryUpper\}/g, encodeURIComponent(cc.toUpperCase()));
}

/* =========================================================
   Admin API helpers — staff accounts with roles:
   owner > admin > reseller
   - owner:    all keys + staff management (owner/admin/reseller)
   - admin:    all keys, cannot manage staff
   - reseller: only keys they created, no staff access
   ========================================================= */
function purgeAdminSessions(now) {
  adminSessions.forEach(function (s, th) {
    if (now >= s.expiresAt) adminSessions.delete(th);
  });
}

function purgeSessionsOfStaff(username, keepTokenHash) {
  const name = core.normalizeUsername(username);
  const keep = keepTokenHash || '';
  let removed = 0;
  adminSessions.forEach(function (s, th) {
    if (s.username === name && th !== keep) {
      adminSessions.delete(th);
      removed++;
    }
  });
  return removed;
}

function authenticateAdmin(req) {
  const token = getBearer(req);
  if (!token) return null;
  const tokenHash = core.hash(token);
  const session = adminSessions.get(tokenHash);
  if (!session) return null;
  const now = Date.now();
  if (now >= session.expiresAt) {
    adminSessions.delete(tokenHash);
    return null;
  }
  const staff = core.findStaffByUsername(db, session.username);
  if (!staff || staff.disabled) {
    adminSessions.delete(tokenHash);
    return null;
  }
  /* Always load the current role from the staff record so changes apply immediately. */
  return {
    token: token,
    tokenHash: tokenHash,
    session: session,
    staff: staff,
    username: staff.username,
    role: staff.role
  };
}

const defaultPwCache = new Map();
function isDefaultStaffPassword(staff) {
  const hash = staff && staff.passwordHash;
  if (!hash) return false;
  if (!defaultPwCache.has(hash)) {
    defaultPwCache.set(hash, core.verifyPassword('rxmx-admin', hash));
  }
  return defaultPwCache.get(hash);
}

function rolePermissions(role) {
  return {
    role: role,
    manageStaff: role === 'owner',
    viewAllKeys: role === 'owner' || role === 'admin',
    createKeys: true,
    manageCredits: role === 'owner',
    useCredits: role === 'reseller'
  };
}

/* Resolve key duration from a credit plan id or legacy days value.
   Resellers must use one of the fixed credit plans; owner/admin may also use custom days. */
function resolveKeyDuration(body, requirePlan) {
  const rawPlan = body.plan === undefined || body.plan === null ? '' : String(body.plan).trim().toLowerCase();
  if (rawPlan) {
    const plan = core.planById(rawPlan);
    if (!plan) return { error: 'invalid_plan' };
    return {
      plan: plan,
      planId: plan.id,
      durationMs: core.planDurationMs(plan),
      days: plan.hours / 24
    };
  }
  const days = Number(body.days);
  if (requirePlan) {
    const plan = core.planForDays(days);
    if (!plan) return { error: 'invalid_plan' };
    return {
      plan: plan,
      planId: plan.id,
      durationMs: core.planDurationMs(plan),
      days: plan.hours / 24
    };
  }
  if (!Number.isInteger(days) || days < 1 || days > 9999) return { error: 'invalid_days' };
  const mapped = core.planForDays(days);
  return {
    plan: mapped || null,
    planId: mapped ? mapped.id : '',
    durationMs: days * core.DAY_MS,
    days: days
  };
}

function creditBalanceOf(staff) {
  return Math.max(0, Math.floor(Number(staff && staff.credits) || 0));
}

function creditHistoryFor(auth) {
  if (auth.role === 'owner') return core.listCreditHistory(db, '', 200);
  if (auth.role === 'reseller') return core.listCreditHistory(db, auth.username, 200);
  return [];
}

function inviteView(rec, now, includeCode) {
  const maxUses = Math.max(0, Math.floor(Number(rec.maxUses) || 0));
  const uses = Math.max(0, Math.floor(Number(rec.uses) || 0));
  return {
    id: rec.id,
    code: includeCode && rec.code ? rec.code : '',
    masked: rec.masked || '',
    role: rec.role,
    credits: Math.max(0, Math.floor(Number(rec.credits) || 0)),
    maxUses: maxUses,
    uses: uses,
    remaining: Math.max(0, maxUses - uses),
    expiresAt: rec.expiresAt || 0,
    disabled: !!rec.disabled,
    status: core.inviteStatus(rec, now),
    note: rec.note || '',
    createdAt: rec.createdAt || 0,
    createdBy: rec.createdBy || '',
    lastUsedAt: rec.lastUsedAt || 0,
    usedBy: Array.isArray(rec.usedBy) ? rec.usedBy.slice(-20) : []
  };
}

function listInvites() {
  const now = Date.now();
  return Object.keys(db.invites || {}).map(function (codeHash) {
    return inviteView(db.invites[codeHash], now, false);
  }).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
}

function findInviteById(id) {
  const wanted = String(id || '');
  if (!wanted) return null;
  const hashes = Object.keys(db.invites || {});
  for (let i = 0; i < hashes.length; i++) {
    if (db.invites[hashes[i]].id === wanted) return { codeHash: hashes[i], record: db.invites[hashes[i]] };
  }
  return null;
}

function canViewAllKeys(auth) {
  return rolePermissions(auth.role).viewAllKeys;
}

function canViewKey(auth, rec) {
  return canViewAllKeys(auth) || (rec.createdBy || core.OWNER_USERNAME) === auth.username;
}

function keyStatus(rec, now) {
  if (rec.revoked) return 'revoked';
  if (now >= rec.expiresAt) return 'expired';
  return 'active';
}

function findKeyRecordById(id) {
  const wanted = String(id || '');
  if (!wanted) return null;
  const hashes = Object.keys(db.keys);
  for (let i = 0; i < hashes.length; i++) {
    if (db.keys[hashes[i]].id === wanted) return { keyHash: hashes[i], record: db.keys[hashes[i]] };
  }
  return null;
}

function findVisibleKey(auth, id) {
  const found = findKeyRecordById(id);
  if (!found || !canViewKey(auth, found.record)) return null;
  return found;
}

function keyCountsFor(username) {
  const now = Date.now();
  let total = 0, active = 0;
  Object.keys(db.keys).forEach(function (keyHash) {
    const rec = db.keys[keyHash];
    if ((rec.createdBy || core.OWNER_USERNAME) !== username) return;
    total++;
    if (keyStatus(rec, now) === 'active') active++;
  });
  return { total: total, active: active };
}

function staffWithCounts(rec) {
  const counts = keyCountsFor(rec.username);
  return Object.assign({}, core.publicStaff(rec), { keysTotal: counts.total, keysActive: counts.active });
}

function listStaffWithCounts() {
  const names = db.staff ? Object.keys(db.staff) : [];
  const rank = { owner: 3, admin: 2, reseller: 1 };
  return names.map(function (name) { return staffWithCounts(db.staff[name]); })
    .sort(function (a, b) {
      const diff = (rank[b.role] || 0) - (rank[a.role] || 0);
      if (diff) return diff;
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
}

function adminPayload(auth, extra) {
  const perms = rolePermissions(auth.role);
  const payload = Object.assign({
    staff: core.publicStaff(auth.staff),
    permissions: perms,
    defaultPasswordActive: isDefaultStaffPassword(auth.staff),
    plans: core.PLANS,
    creditHistory: creditHistoryFor(auth),
    servers: core.CONFIG.SERVERS || [],
    defaultServer: core.DEFAULT_SERVER,
    sessionExpiresAt: auth.session.expiresAt,
    announcement: db.announcement || null,
    creditRequests: creditRequestsFor(auth)
  }, extra || {});
  if (perms.manageStaff) {
    payload.staffAccounts = listStaffWithCounts();
    payload.roles = core.ROLES.slice();
    payload.invites = listInvites();
    payload.inviteRoles = core.INVITE_ROLES.slice();
    payload.inviteLimits = {
      maxUses: core.MAX_INVITE_USES,
      maxDays: core.MAX_INVITE_DAYS
    };
  }
  return payload;
}

function adminKeyView(keyHash, rec, now) {
  const features = rec.features || {};
  const featuresEnabled = Object.keys(features).filter(function (id) {
    const meta = core.FEATURE_CATALOG[id];
    return meta ? features[id] !== meta.default : false;
  });
  let sessions = 0;
  Object.keys(db.sessions).forEach(function (th) {
    const s = db.sessions[th];
    if (s.keyHash === keyHash && s.expiresAt > now) sessions++;
  });
  return {
    id: rec.id,
    masked: rec.masked,
    note: rec.note || '',
    createdBy: rec.createdBy || core.OWNER_USERNAME,
    status: keyStatus(rec, now),
    createdAt: rec.createdAt || 0,
    expiresAt: rec.expiresAt || 0,
    revoked: !!rec.revoked,
    happUsed: !!rec.happUsed,
    connected: !!(rec.happUsed && rec.connected),
    server: rec.server || core.DEFAULT_SERVER,
    lastLoginAt: rec.lastLoginAt || 0,
    lastConfigAt: rec.lastConfigAt || 0,
    featuresEnabled: featuresEnabled,
    featuresCount: featuresEnabled.length,
    planId: rec.planId || '',
    sessions: sessions
  };
}

/* scopeUsername set -> overview limited to keys created by that staff account (reseller) */
function adminOverview(scopeUsername) {
  const now = Date.now();
  const scope = scopeUsername ? core.normalizeUsername(scopeUsername) : '';
  const byServer = {};
  Object.keys(core.SERVERS).forEach(function (id) {
    byServer[id] = { id: id, name: core.SERVERS[id].name, total: 0, active: 0, online: 0 };
  });
  let total = 0, active = 0, expired = 0, revoked = 0, happUsed = 0, connected = 0;
  Object.keys(db.keys).forEach(function (keyHash) {
    const rec = db.keys[keyHash];
    if (scope && (rec.createdBy || core.OWNER_USERNAME) !== scope) return;
    const st = keyStatus(rec, now);
    total++;
    if (st === 'active') active++;
    else if (st === 'expired') expired++;
    else revoked++;
    if (rec.happUsed) happUsed++;
    if (rec.happUsed && rec.connected) connected++;
    const sid = core.SERVERS[rec.server] ? rec.server : core.DEFAULT_SERVER;
    if (!byServer[sid]) byServer[sid] = { id: sid, name: sid, total: 0, active: 0, online: 0 };
    byServer[sid].total++;
    if (st === 'active') byServer[sid].active++;
    if (st === 'active' && rec.happUsed && rec.connected) byServer[sid].online++;
  });
  let sessions = 0;
  Object.keys(db.sessions).forEach(function (th) {
    const s = db.sessions[th];
    const rec = db.keys[s.keyHash];
    if (!rec) return;
    if (scope && (rec.createdBy || core.OWNER_USERNAME) !== scope) return;
    if (s.expiresAt > now && !rec.revoked && now < rec.expiresAt) sessions++;
  });
  return {
    keys: { total: total, active: active, expired: expired, revoked: revoked },
    sessions: sessions,
    happUsed: happUsed,
    connected: connected,
    byServer: byServer
  };
}

async function handleAdminApi(req, res, url, method, pathname) {
  const now = Date.now();

  /* ---------- login (username + password) ---------- */
  if (pathname === '/api/admin/login' && method === 'POST') {
    const ip = clientIp(req);
    let fail = adminFails.get(ip);
    if (fail && fail.resetAt <= now) { adminFails.delete(ip); fail = null; }
    if (fail && fail.count >= ADMIN_FAIL_MAX) {
      return sendJson(req, res, 429, {
        message: 'too_many_attempts',
        retryAfter: Math.ceil((fail.resetAt - now) / 1000)
      });
    }
    const body = await readJson(req);
    const username = core.normalizeUsername(body.username);
    const pass = String(body.password || '');
    const staff = username
      ? (core.findStaffByUsername(db, username) || core.findStaffByEmail(db, username))
      : null;
    const ok = !!(staff && !staff.disabled && pass && core.verifyPassword(pass, staff.passwordHash));
    if (!ok) {
      const next = fail || { count: 0, resetAt: now + ADMIN_FAIL_WINDOW };
      next.count++;
      adminFails.set(ip, next);
      audit(username || 'unknown', '', 'admin.login.failed', username || '', 'invalid credentials', req);
      core.saveDb(db);
      log('admin login failed from', ip, username ? ('username=' + username) : '(no username)', '(' + next.count + '/' + ADMIN_FAIL_MAX + ')');
      return sendJson(req, res, 401, { message: 'invalid_credentials' });
    }
    adminFails.delete(ip);
    purgeAdminSessions(now);
    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = now + ADMIN_SESSION_TTL;
    adminSessions.set(core.hash(token), { username: staff.username, createdAt: now, expiresAt: expiresAt });
    staff.lastLoginAt = now;
    audit(staff.username, staff.role, 'admin.login', staff.username, 'ok', req);
    core.saveDb(db);
    log('admin login ok:', staff.username, '(' + staff.role + ') from', ip);
    return sendJson(req, res, 200, {
      token: token,
      expiresAt: expiresAt,
      staff: core.publicStaff(staff),
      permissions: rolePermissions(staff.role)
    });
  }

  if (pathname === '/api/admin/logout' && method === 'POST') {
    const token = getBearer(req);
    if (token) {
      const th = core.hash(token);
      const sess = adminSessions.get(th);
      adminSessions.delete(th);
      if (sess) {
        audit(sess.username, '', 'admin.logout', sess.username, '', req);
        core.saveDb(db);
      }
    }
    return sendJson(req, res, 200, { ok: true });
  }

  const auth = authenticateAdmin(req);
  if (!auth) return sendJson(req, res, 401, { message: 'unauthorized' });

  if (pathname === '/api/admin/me' && method === 'GET') {
    return sendJson(req, res, 200, adminPayload(auth));
  }

  if (pathname === '/api/admin/me/password' && method === 'POST') {
    const body = await readJson(req);
    const current = String(body.currentPassword === undefined ? '' : body.currentPassword);
    const next = String(body.newPassword === undefined ? '' : body.newPassword);
    if (!current || !core.verifyPassword(current, auth.staff.passwordHash)) {
      return sendJson(req, res, 400, { message: 'invalid_current_password' });
    }
    if (next === current) {
      return sendJson(req, res, 400, { message: 'password_unchanged' });
    }
    try {
      core.setStaffPassword(auth.staff, next);
    } catch (e) {
      if (e.code === 'weak_password') return sendJson(req, res, 400, { message: 'weak_password' });
      throw e;
    }
    const removedSessions = purgeSessionsOfStaff(auth.username, auth.tokenHash);
    audit(auth.username, auth.role, 'staff.password.self', auth.username, 'removedSessions=' + removedSessions, req);
    core.saveDb(db);
    log('admin', auth.username, 'changed own password');
    return sendJson(req, res, 200, { ok: true, removedSessions: removedSessions });
  }

  if (pathname === '/api/admin/overview' && method === 'GET') {
    const viewAll = canViewAllKeys(auth);
    const scopeName = viewAll ? null : auth.username;
    const ov = adminOverview(scopeName);
    const extra = { overview: ov };
    if (!scopeName) {
      core.recordOverviewSnapshot(db, ov);
      core.saveDb(db);
      extra.overviewHistory = (db.overviewHistory || []).slice(-160);
    }
    return sendJson(req, res, 200, adminPayload(auth, extra));
  }

  /* ---------- keys ---------- */
  if (pathname === '/api/admin/keys' && method === 'GET') {
    const now2 = Date.now();
    const viewAll = canViewAllKeys(auth);
    const keys = Object.keys(db.keys).map(function (keyHash) {
      return adminKeyView(keyHash, db.keys[keyHash], now2);
    }).filter(function (k) {
      return viewAll || k.createdBy === auth.username;
    }).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    const scopeName = viewAll ? null : auth.username;
    const ov = adminOverview(scopeName);
    const extra = { keys: keys, overview: ov };
    if (!scopeName) {
      core.recordOverviewSnapshot(db, ov);
      core.saveDb(db);
      extra.overviewHistory = (db.overviewHistory || []).slice(-160);
    }
    return sendJson(req, res, 200, adminPayload(auth, extra));
  }

  /* ---------- keys detail / sessions / bulk / exports ---------- */
  if (pathname === '/api/admin/keys/detail' && method === 'GET') {
    const id = url.searchParams.get('id') || '';
    const found = findVisibleKey(auth, id);
    if (!found) return sendJson(req, res, 404, { message: 'key_not_found' });
    const now2 = Date.now();
    const detail = adminKeyView(found.keyHash, found.record, now2);
    return sendJson(req, res, 200, {
      key: detail,
      sessions: sessionsListForKey(found.keyHash, now2),
      features: core.effectiveFeatures(found.record)
    });
  }

  if (pathname === '/api/admin/keys/kill-sessions' && method === 'POST') {
    const body = await readJson(req);
    const found = findVisibleKey(auth, body.id);
    if (!found) return sendJson(req, res, 404, { message: 'key_not_found' });
    const wanted = String(body.sessionId || '');
    let removed = 0;
    if (wanted) {
      const sess = db.sessions[wanted];
      if (sess && sess.keyHash === found.keyHash) {
        delete db.sessions[wanted];
        removed = 1;
      }
    } else {
      removed = core.revokeSessionsForKey(db, found.keyHash);
    }
    audit(auth.username, auth.role, 'keys.kill_sessions', found.record.masked,
      (wanted ? 'single' : 'all') + ' removed=' + removed, req);
    core.saveDb(db);
    log('admin', auth.username, 'killed', removed, 'session(s) for', found.record.masked);
    return sendJson(req, res, 200, {
      ok: true,
      removedSessions: removed,
      key: adminKeyView(found.keyHash, found.record, Date.now()),
      sessions: sessionsListForKey(found.keyHash, Date.now())
    });
  }

  if (pathname === '/api/admin/keys/bulk' && method === 'POST') {
    const body = await readJson(req);
    const action = String(body.action || '').trim().toLowerCase();
    if (['revoke', 'unrevoke', 'remove', 'extend'].indexOf(action) < 0) {
      return sendJson(req, res, 400, { message: 'invalid_bulk_action' });
    }
    const rawIds = Array.isArray(body.ids) ? body.ids : [];
    const ids = [];
    rawIds.forEach(function (v) {
      const id = String(v || '');
      if (id && ids.indexOf(id) < 0) ids.push(id);
    });
    if (!ids.length) return sendJson(req, res, 400, { message: 'no_keys_selected' });
    if (ids.length > 200) return sendJson(req, res, 400, { message: 'too_many_keys' });

    let dur = null;
    if (action === 'extend') {
      dur = resolveKeyDuration(body, auth.role === 'reseller');
      if (dur.error === 'invalid_plan') return sendJson(req, res, 400, { message: 'invalid_plan' });
      if (dur.error) return sendJson(req, res, 400, { message: 'invalid_days' });
    }

    const targets = [];
    const failed = [];
    ids.forEach(function (id) {
      const found = findVisibleKey(auth, id);
      if (!found) { failed.push({ id: id, message: 'key_not_found' }); return; }
      targets.push(found);
    });
    const reseller = auth.role === 'reseller';
    const perCost = reseller && dur && dur.plan ? dur.plan.credits : 0;
    const balance = creditBalanceOf(auth.staff);
    const totalCost = perCost * targets.length;
    if (totalCost > balance) {
      return sendJson(req, res, 402, {
        message: 'insufficient_credits',
        required: totalCost,
        balance: balance
      });
    }
    let processed = 0, removedSessions = 0;
    const now2 = Date.now();
    targets.forEach(function (found) {
      if (action === 'revoke') {
        found.record.revoked = true;
        removedSessions += core.revokeSessionsForKey(db, found.keyHash);
      } else if (action === 'unrevoke') {
        found.record.revoked = false;
      } else if (action === 'remove') {
        delete db.keys[found.keyHash];
        removedSessions += core.revokeSessionsForKey(db, found.keyHash);
      } else if (action === 'extend') {
        const base = Math.max(now2, found.record.expiresAt || 0);
        found.record.expiresAt = base + dur.durationMs;
        Object.keys(db.sessions).forEach(function (th) {
          if (db.sessions[th].keyHash === found.keyHash) db.sessions[th].expiresAt = found.record.expiresAt;
        });
      }
      processed++;
    });
    let creditBalance = balance;
    if (totalCost > 0) {
      auth.staff.credits = balance - totalCost;
      auth.staff.updatedAt = now2;
      creditBalance = auth.staff.credits;
      core.addCreditEntry(db, {
        username: auth.username,
        delta: -totalCost,
        balanceAfter: creditBalance,
        reason: 'extend',
        note: 'bulk extend',
        by: auth.username,
        planId: dur.planId,
        count: processed
      });
    }
    audit(auth.username, auth.role, 'keys.bulk.' + action,
      processed + ' key(s)',
      'ids=' + ids.length + ' failed=' + failed.length + (dur ? ' plan=' + (dur.planId || dur.days + 'd') : '') +
      (totalCost ? ' credits=' + totalCost : ''), req);
    core.saveDb(db);
    log('admin', auth.username, 'bulk', action, 'processed=' + processed, 'failed=' + failed.length);
    return sendJson(req, res, 200, {
      ok: true,
      action: action,
      processed: processed,
      failed: failed,
      removedSessions: removedSessions,
      creditsSpent: totalCost,
      creditBalance: creditBalance
    });
  }

  if (pathname === '/api/admin/keys.csv' && method === 'GET') {
    const now2 = Date.now();
    const viewAll = canViewAllKeys(auth);
    const keys = Object.keys(db.keys).map(function (keyHash) {
      return adminKeyView(keyHash, db.keys[keyHash], now2);
    }).filter(function (k) {
      return viewAll || k.createdBy === auth.username;
    }).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    return sendDownload(req, res, 200, 'rxmx-keys-' + new Date().toISOString().slice(0, 10) + '.csv',
      'text/csv; charset=utf-8', keysCsv(keys));
  }

  if (pathname === '/api/admin/audit' && method === 'GET') {
    if (auth.role !== 'owner') return sendJson(req, res, 403, { message: 'forbidden' });
    const rows = core.listAudit(db, {
      action: url.searchParams.get('action') || '',
      actor: url.searchParams.get('actor') || '',
      query: url.searchParams.get('q') || '',
      limit: url.searchParams.get('limit') || 300
    });
    return sendJson(req, res, 200, { audit: rows });
  }

  if (pathname === '/api/admin/audit.csv' && method === 'GET') {
    if (auth.role !== 'owner') return sendJson(req, res, 403, { message: 'forbidden' });
    const rows = core.listAudit(db, {
      action: url.searchParams.get('action') || '',
      actor: url.searchParams.get('actor') || '',
      query: url.searchParams.get('q') || '',
      limit: url.searchParams.get('limit') || 1000
    });
    return sendDownload(req, res, 200, 'rxmx-audit-' + new Date().toISOString().slice(0, 10) + '.csv',
      'text/csv; charset=utf-8', auditCsv(rows));
  }

  if (pathname === '/api/admin/credits.csv' && method === 'GET') {
    const rows = creditHistoryFor(auth);
    return sendDownload(req, res, 200, 'rxmx-credits-' + new Date().toISOString().slice(0, 10) + '.csv',
      'text/csv; charset=utf-8', creditsCsv(rows));
  }

  if (pathname === '/api/admin/backup' && method === 'GET') {
    if (auth.role !== 'owner') return sendJson(req, res, 403, { message: 'forbidden' });
    audit(auth.username, auth.role, 'backup.download', 'db.json', 'manual backup download', req);
    core.saveDb(db);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    return sendDownload(req, res, 200, 'rxmx-db-backup-' + stamp + '.json',
      'application/json; charset=utf-8', JSON.stringify(db, null, 2));
  }

  if (pathname === '/api/admin/keys' && method === 'POST') {
    const body = await readJson(req);
    const reseller = auth.role === 'reseller';
    const dur = resolveKeyDuration(body, reseller);
    if (dur.error === 'invalid_plan') return sendJson(req, res, 400, { message: 'invalid_plan' });
    if (dur.error) return sendJson(req, res, 400, { message: 'invalid_days' });
    const count = body.count === undefined ? 1 : Number(body.count);
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      return sendJson(req, res, 400, { message: 'invalid_count' });
    }
    const note = String(body.note || '').trim().slice(0, 80);
    const customKey = core.normalizeKey(body.customKey || '');
    if (customKey) {
      if (count !== 1) return sendJson(req, res, 400, { message: 'custom_key_single' });
      if (!KEY_PATTERN.test(customKey)) return sendJson(req, res, 400, { message: 'invalid_key_format' });
      if (core.findKeyByPlain(db, customKey)) return sendJson(req, res, 409, { message: 'key_already_exists' });
    }
    const balance = creditBalanceOf(auth.staff);
    const cost = reseller && dur.plan ? dur.plan.credits * count : 0;
    if (reseller && cost > balance) {
      return sendJson(req, res, 402, {
        message: 'insufficient_credits',
        required: cost,
        balance: balance
      });
    }
    const created = [];
    for (let i = 0; i < count; i++) {
      let key = customKey;
      if (!key) {
        let guard = 0;
        do { key = core.generateKey(); guard++; } while (core.findKeyByPlain(db, key) && guard < 200);
        if (guard >= 200) throw new Error('key_generation_failed');
      }
      const createdRec = core.createKeyRecord(db, key, dur.days, note, undefined, auth.username, dur.planId);
      created.push({
        id: createdRec.record.id,
        key: createdRec.key,
        masked: createdRec.record.masked,
        note: createdRec.record.note,
        days: dur.days,
        hours: dur.plan ? dur.plan.hours : dur.days * 24,
        planId: dur.planId,
        expiresAt: createdRec.record.expiresAt,
        createdBy: createdRec.record.createdBy
      });
    }
    let creditBalance = balance;
    if (cost > 0) {
      auth.staff.credits = balance - cost;
      auth.staff.updatedAt = Date.now();
      creditBalance = auth.staff.credits;
      core.addCreditEntry(db, {
        username: auth.username,
        delta: -cost,
        balanceAfter: creditBalance,
        reason: 'create',
        note: note || (dur.plan ? dur.plan.label : ''),
        by: auth.username,
        planId: dur.planId,
        count: count
      });
    }
    audit(auth.username, auth.role, 'keys.create', created.map(function (k) { return k.masked; }).join(' '),
      'count=' + created.length + ' plan=' + (dur.planId || 'custom') + ' credits=' + cost + (note ? ' note=' + note : ''), req);
    core.saveDb(db);
    log('admin', auth.username, '(' + auth.role + ') created', created.length, 'key(s),',
      'plan=' + (dur.planId || 'custom') + (dur.plan ? ' (' + dur.plan.credits * count + ' credits)' : ''),
      (note ? ' note=' + JSON.stringify(note) : ''));
    return sendJson(req, res, 200, {
      ok: true,
      keys: created,
      plan: dur.plan || null,
      creditsSpent: cost,
      creditBalance: creditBalance
    });
  }

  if (pathname === '/api/admin/keys/extend' && method === 'POST') {
    const body = await readJson(req);
    const found = findVisibleKey(auth, body.id);
    if (!found) return sendJson(req, res, 404, { message: 'key_not_found' });
    const reseller = auth.role === 'reseller';
    const dur = resolveKeyDuration(body, reseller);
    if (dur.error === 'invalid_plan') return sendJson(req, res, 400, { message: 'invalid_plan' });
    if (dur.error) return sendJson(req, res, 400, { message: 'invalid_days' });
    const balance = creditBalanceOf(auth.staff);
    const cost = reseller && dur.plan ? dur.plan.credits : 0;
    if (reseller && cost > balance) {
      return sendJson(req, res, 402, {
        message: 'insufficient_credits',
        required: cost,
        balance: balance
      });
    }
    const now2 = Date.now();
    const base = Math.max(now2, found.record.expiresAt || 0);
    found.record.expiresAt = base + dur.durationMs;
    Object.keys(db.sessions).forEach(function (th) {
      if (db.sessions[th].keyHash === found.keyHash) db.sessions[th].expiresAt = found.record.expiresAt;
    });
    let creditBalance = balance;
    if (cost > 0) {
      auth.staff.credits = balance - cost;
      auth.staff.updatedAt = Date.now();
      creditBalance = auth.staff.credits;
      core.addCreditEntry(db, {
        username: auth.username,
        delta: -cost,
        balanceAfter: creditBalance,
        reason: 'extend',
        note: found.record.masked,
        by: auth.username,
        planId: dur.planId,
        count: 1
      });
    }
    audit(auth.username, auth.role, 'keys.extend', found.record.masked,
      'plan=' + (dur.planId || dur.days + 'd') + ' credits=' + cost, req);
    core.saveDb(db);
    log('admin', auth.username, 'extended', found.record.masked, '+' + (dur.plan ? dur.plan.id : dur.days + 'd'),
      (cost ? '(' + cost + ' credits)' : ''));
    return sendJson(req, res, 200, {
      ok: true,
      days: dur.days,
      hours: dur.plan ? dur.plan.hours : dur.days * 24,
      plan: dur.plan || null,
      creditsSpent: cost,
      creditBalance: creditBalance,
      key: adminKeyView(found.keyHash, found.record, now2)
    });
  }

  if (pathname === '/api/admin/keys/revoke' && method === 'POST') {
    const body = await readJson(req);
    const found = findVisibleKey(auth, body.id);
    if (!found) return sendJson(req, res, 404, { message: 'key_not_found' });
    found.record.revoked = true;
    const removed = core.revokeSessionsForKey(db, found.keyHash);
    audit(auth.username, auth.role, 'keys.revoke', found.record.masked, 'sessions=' + removed, req);
    core.saveDb(db);
    log('admin', auth.username, 'revoked', found.record.masked, 'sessions=' + removed);
    return sendJson(req, res, 200, {
      ok: true,
      removedSessions: removed,
      key: adminKeyView(found.keyHash, found.record, Date.now())
    });
  }

  if (pathname === '/api/admin/keys/unrevoke' && method === 'POST') {
    const body = await readJson(req);
    const found = findVisibleKey(auth, body.id);
    if (!found) return sendJson(req, res, 404, { message: 'key_not_found' });
    found.record.revoked = false;
    audit(auth.username, auth.role, 'keys.unrevoke', found.record.masked, '', req);
    core.saveDb(db);
    log('admin', auth.username, 'unrevoked', found.record.masked);
    return sendJson(req, res, 200, {
      ok: true,
      key: adminKeyView(found.keyHash, found.record, Date.now())
    });
  }

  if (pathname === '/api/admin/keys/remove' && method === 'POST') {
    const body = await readJson(req);
    const found = findVisibleKey(auth, body.id);
    if (!found) return sendJson(req, res, 404, { message: 'key_not_found' });
    const masked = found.record.masked;
    delete db.keys[found.keyHash];
    const removed = core.revokeSessionsForKey(db, found.keyHash);
    audit(auth.username, auth.role, 'keys.remove', masked, 'sessions=' + removed, req);
    core.saveDb(db);
    log('admin', auth.username, 'removed', masked, 'sessions=' + removed);
    return sendJson(req, res, 200, { ok: true, removedSessions: removed });
  }

  /* ---------- invite codes for self-registration (owner only) ---------- */
  if (pathname === '/api/admin/invites' || pathname.indexOf('/api/admin/invites/') === 0) {
    if (auth.role !== 'owner') {
      return sendJson(req, res, 403, { message: 'forbidden' });
    }

    if (pathname === '/api/admin/invites' && method === 'GET') {
      return sendJson(req, res, 200, adminPayload(auth, { invites: listInvites() }));
    }

    if (pathname === '/api/admin/invites' && method === 'POST') {
      const body = await readJson(req);
      let created;
      try {
        created = core.createInviteRecord(db, {
          role: body.role,
          credits: body.credits,
          uses: body.uses,
          expiresInDays: body.expiresInDays,
          note: body.note,
          createdBy: auth.username
        });
      } catch (e) {
        if (e.code === 'invalid_role') return sendJson(req, res, 400, { message: 'invalid_role' });
        if (e.code === 'invalid_credits') return sendJson(req, res, 400, { message: 'invalid_credits' });
        if (e.code === 'invalid_uses') return sendJson(req, res, 400, { message: 'invalid_uses' });
        if (e.code === 'invalid_expiry') return sendJson(req, res, 400, { message: 'invalid_expiry' });
        if (e.code === 'invite_already_exists') return sendJson(req, res, 409, { message: 'invite_already_exists' });
        throw e;
      }
      audit(auth.username, auth.role, 'invites.create', created.record.masked,
        'role=' + created.record.role + ' credits=' + created.record.credits + ' uses=' + created.record.maxUses, req);
      core.saveDb(db);
      log('admin', auth.username, 'created invite', created.record.masked,
        '(' + created.record.role + ', credits=' + created.record.credits +
        ', uses=' + created.record.maxUses + ', days=' + (created.record.expiresAt ? 'set' : 'never') + ')');
      const registerUrl = requestBaseUrl(req) + '/register.html?invite=' + encodeURIComponent(created.code);
      return sendJson(req, res, 200, {
        ok: true,
        invite: inviteView(Object.assign({}, created.record, { code: created.code }), Date.now(), true),
        registerUrl: registerUrl,
        shareUrl: registerUrl
      });
    }

    if ((pathname === '/api/admin/invites/disable' || pathname === '/api/admin/invites/enable') && method === 'POST') {
      const body = await readJson(req);
      const found = findInviteById(body.id);
      if (!found) return sendJson(req, res, 404, { message: 'invite_not_found' });
      found.record.disabled = pathname.indexOf('/disable') >= 0;
      audit(auth.username, auth.role, found.record.disabled ? 'invites.disable' : 'invites.enable',
        found.record.masked, '', req);
      core.saveDb(db);
      log('admin', auth.username, (found.record.disabled ? 'disabled' : 'enabled'), 'invite', found.record.masked);
      return sendJson(req, res, 200, {
        ok: true,
        invite: inviteView(found.record, Date.now(), false)
      });
    }

    if (pathname === '/api/admin/invites/remove' && method === 'POST') {
      const body = await readJson(req);
      const found = findInviteById(body.id);
      if (!found) return sendJson(req, res, 404, { message: 'invite_not_found' });
      const masked = found.record.masked;
      delete db.invites[found.codeHash];
      audit(auth.username, auth.role, 'invites.remove', masked, '', req);
      core.saveDb(db);
      log('admin', auth.username, 'removed invite', masked);
      return sendJson(req, res, 200, { ok: true });
    }
  }

  /* ---------- announcement banner ---------- */
  if (pathname === '/api/admin/announcement' && method === 'GET') {
    return sendJson(req, res, 200, { announcement: db.announcement || null });
  }

  if (pathname === '/api/admin/announcement' && method === 'POST') {
    if (auth.role === 'reseller') return sendJson(req, res, 403, { message: 'forbidden' });
    const body = await readJson(req);
    const message = String(body.message === undefined ? '' : body.message).trim().slice(0, 500);
    if (!message) {
      db.announcement = null;
    } else {
      const rawLevel = String(body.level || 'info').trim().toLowerCase();
      const level = ['info', 'success', 'warn', 'danger'].indexOf(rawLevel) >= 0 ? rawLevel : 'info';
      const exp = Number(body.expiresAt);
      const expiresAt = Number.isFinite(exp) && exp > 0 ? Math.floor(exp) : 0;
      db.announcement = {
        message: message,
        level: level,
        active: body.active === undefined ? true : !!body.active,
        expiresAt: expiresAt,
        updatedAt: Date.now(),
        updatedBy: auth.username
      };
    }
    audit(auth.username, auth.role, 'announcement.update', 'announcement',
      db.announcement ? ('level=' + db.announcement.level + ' active=' + db.announcement.active) : 'cleared', req);
    core.saveDb(db);
    return sendJson(req, res, 200, { ok: true, announcement: db.announcement || null });
  }

  /* ---------- reseller credit requests ---------- */
  if (pathname === '/api/admin/credit-requests' && method === 'GET') {
    return sendJson(req, res, 200, { creditRequests: creditRequestsFor(auth) });
  }

  if (pathname === '/api/admin/credit-requests' && method === 'POST') {
    if (auth.role !== 'reseller') return sendJson(req, res, 403, { message: 'forbidden' });
    const body = await readJson(req);
    const amount = Number(body.amount);
    if (!Number.isInteger(amount) || amount < 1 || amount > core.MAX_CREDITS) {
      return sendJson(req, res, 400, { message: 'invalid_credits' });
    }
    const pending = (db.creditRequests || []).filter(function (r) {
      return r.username === auth.username && r.status === 'pending';
    });
    if (pending.length >= 5) return sendJson(req, res, 429, { message: 'too_many_requests' });
    const reqRec = {
      id: crypto.randomUUID(),
      username: auth.username,
      amount: amount,
      note: String(body.note || '').trim().slice(0, 120),
      status: 'pending',
      createdAt: Date.now(),
      reviewedAt: 0,
      reviewedBy: '',
      reviewNote: ''
    };
    db.creditRequests.push(reqRec);
    audit(auth.username, auth.role, 'credit_request.create', auth.username, 'amount=' + amount, req);
    core.saveDb(db);
    return sendJson(req, res, 200, { ok: true, request: creditRequestView(reqRec) });
  }

  if ((pathname === '/api/admin/credit-requests/approve' || pathname === '/api/admin/credit-requests/reject') && method === 'POST') {
    if (auth.role !== 'owner') return sendJson(req, res, 403, { message: 'forbidden' });
    const body = await readJson(req);
    const wanted = String(body.id || '');
    const reqRec = (db.creditRequests || []).filter(function (r) { return r.id === wanted; })[0];
    if (!reqRec) return sendJson(req, res, 404, { message: 'request_not_found' });
    if (reqRec.status !== 'pending') return sendJson(req, res, 409, { message: 'request_already_reviewed' });
    const approve = pathname.indexOf('/approve') >= 0;
    if (approve) {
      const target = core.findStaffByUsername(db, reqRec.username);
      if (!target) return sendJson(req, res, 404, { message: 'staff_not_found' });
      const current = creditBalanceOf(target);
      const next = current + reqRec.amount;
      if (next > core.MAX_CREDITS) return sendJson(req, res, 400, { message: 'invalid_credits' });
      target.credits = next;
      target.updatedAt = Date.now();
      core.addCreditEntry(db, {
        username: target.username,
        delta: reqRec.amount,
        balanceAfter: next,
        reason: 'topup',
        note: 'credit request approved' + (reqRec.note ? ': ' + reqRec.note : ''),
        by: auth.username
      });
      reqRec.status = 'approved';
    } else {
      reqRec.status = 'rejected';
    }
    reqRec.reviewedAt = Date.now();
    reqRec.reviewedBy = auth.username;
    reqRec.reviewNote = String(body.note || '').trim().slice(0, 120);
    audit(auth.username, auth.role, 'credit_request.' + reqRec.status, reqRec.username,
      'amount=' + reqRec.amount + (reqRec.reviewNote ? ' note=' + reqRec.reviewNote : ''), req);
    core.saveDb(db);
    return sendJson(req, res, 200, { ok: true, request: creditRequestView(reqRec) });
  }

  /* ---------- staff management (owner only) ---------- */
  if (pathname === '/api/admin/staff' || pathname.indexOf('/api/admin/staff/') === 0) {
    if (auth.role !== 'owner') {
      return sendJson(req, res, 403, { message: 'forbidden' });
    }

    if (pathname === '/api/admin/staff' && method === 'GET') {
      return sendJson(req, res, 200, adminPayload(auth, {
        staffAccounts: listStaffWithCounts(),
        roles: core.ROLES.slice()
      }));
    }

    if (pathname === '/api/admin/staff' && method === 'POST') {
      const body = await readJson(req);
      let rec;
      try {
        rec = core.createStaffRecord(db, {
          username: body.username,
          email: body.email,
          password: body.password === undefined ? '' : body.password,
          role: body.role,
          credits: body.credits,
          note: body.note,
          createdBy: auth.username
        });
      } catch (e) {
        if (e.code === 'invalid_username') return sendJson(req, res, 400, { message: 'invalid_username' });
        if (e.code === 'invalid_email') return sendJson(req, res, 400, { message: 'invalid_email' });
        if (e.code === 'email_exists') return sendJson(req, res, 409, { message: 'email_exists' });
        if (e.code === 'invalid_role') return sendJson(req, res, 400, { message: 'invalid_role' });
        if (e.code === 'weak_password') return sendJson(req, res, 400, { message: 'weak_password' });
        if (e.code === 'invalid_credits') return sendJson(req, res, 400, { message: 'invalid_credits' });
        if (e.code === 'username_exists') return sendJson(req, res, 409, { message: 'username_exists' });
        throw e;
      }
      if (rec.credits > 0) {
        core.addCreditEntry(db, {
          username: rec.username,
          delta: rec.credits,
          balanceAfter: rec.credits,
          reason: 'initial',
          note: 'เครดิตเริ่มต้น',
          by: auth.username
        });
      }
      audit(auth.username, auth.role, 'staff.create', rec.username, 'role=' + rec.role + ' credits=' + rec.credits, req);
      core.saveDb(db);
      log('admin', auth.username, 'created staff', rec.username, '(' + rec.role + ', credits=' + rec.credits + ')');
      return sendJson(req, res, 200, { ok: true, staff: staffWithCounts(rec) });
    }

    if (pathname === '/api/admin/staff/credits' && method === 'POST') {
      const body = await readJson(req);
      const target = core.findStaffById(db, body.id);
      if (!target) return sendJson(req, res, 404, { message: 'staff_not_found' });
      const delta = Number(body.delta);
      if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > core.MAX_CREDITS) {
        return sendJson(req, res, 400, { message: 'invalid_credits' });
      }
      const current = creditBalanceOf(target);
      const next = current + delta;
      if (next < 0) {
        return sendJson(req, res, 400, {
          message: 'insufficient_credits',
          required: -delta,
          balance: current
        });
      }
      if (next > core.MAX_CREDITS) return sendJson(req, res, 400, { message: 'invalid_credits' });
      target.credits = next;
      target.updatedAt = Date.now();
      const entry = core.addCreditEntry(db, {
        username: target.username,
        delta: delta,
        balanceAfter: next,
        reason: delta > 0 ? 'topup' : 'deduct',
        note: String(body.note || '').trim().slice(0, 80),
        by: auth.username
      });
      audit(auth.username, auth.role, 'staff.credits', target.username,
        'delta=' + delta + ' balance=' + next + (body.note ? ' note=' + String(body.note).slice(0, 80) : ''), req);
      core.saveDb(db);
      log('admin', auth.username, 'credits', (delta > 0 ? '+' : '') + delta, 'for', target.username, 'balance=' + next);
      return sendJson(req, res, 200, {
        ok: true,
        staff: staffWithCounts(target),
        entry: entry,
        balance: next
      });
    }

    if (pathname === '/api/admin/staff/update' && method === 'POST') {
      const body = await readJson(req);
      const target = core.findStaffById(db, body.id);
      if (!target) return sendJson(req, res, 404, { message: 'staff_not_found' });
      const nextRole = body.role === undefined ? target.role : String(body.role || '').trim().toLowerCase();
      const nextDisabled = body.disabled === undefined ? !!target.disabled : !!body.disabled;
      const nextNote = body.note === undefined ? (target.note || '') : String(body.note || '').trim().slice(0, 80);
      if (core.ROLES.indexOf(nextRole) < 0) return sendJson(req, res, 400, { message: 'invalid_role' });
      const isSelf = target.id === auth.staff.id;
      if (isSelf && nextDisabled) return sendJson(req, res, 400, { message: 'cannot_modify_self' });
      if (isSelf && nextRole !== 'owner' && core.countActiveOwners(db, target.username) < 1) {
        return sendJson(req, res, 409, { message: 'last_owner' });
      }
      const losesOwner = target.role === 'owner' && !target.disabled && (nextRole !== 'owner' || nextDisabled);
      if (losesOwner && core.countActiveOwners(db, target.username) < 1) {
        return sendJson(req, res, 409, { message: 'last_owner' });
      }
      const wasDisabled = !!target.disabled;
      target.role = nextRole;
      target.disabled = nextDisabled;
      target.note = nextNote;
      target.updatedAt = Date.now();
      let removedSessions = 0;
      if (nextDisabled && !wasDisabled) {
        removedSessions = purgeSessionsOfStaff(target.username, isSelf ? auth.tokenHash : null);
      }
      audit(auth.username, auth.role, 'staff.update', target.username,
        'role=' + target.role + ' disabled=' + target.disabled, req);
      core.saveDb(db);
      log('admin', auth.username, 'updated staff', target.username, 'role=' + target.role, 'disabled=' + target.disabled);
      return sendJson(req, res, 200, {
        ok: true,
        removedSessions: removedSessions,
        staff: staffWithCounts(target),
        self: isSelf
      });
    }

    if (pathname === '/api/admin/staff/password' && method === 'POST') {
      const body = await readJson(req);
      const target = core.findStaffById(db, body.id);
      if (!target) return sendJson(req, res, 404, { message: 'staff_not_found' });
      try {
        core.setStaffPassword(target, String(body.password === undefined ? '' : body.password));
      } catch (e) {
        if (e.code === 'weak_password') return sendJson(req, res, 400, { message: 'weak_password' });
        throw e;
      }
      const isSelf = target.id === auth.staff.id;
      const removedSessions = purgeSessionsOfStaff(target.username, isSelf ? auth.tokenHash : null);
      audit(auth.username, auth.role, 'staff.password.reset', target.username, 'removedSessions=' + removedSessions, req);
      core.saveDb(db);
      log('admin', auth.username, 'reset password for staff', target.username);
      return sendJson(req, res, 200, { ok: true, removedSessions: removedSessions, staff: staffWithCounts(target) });
    }

    if (pathname === '/api/admin/staff/remove' && method === 'POST') {
      const body = await readJson(req);
      const target = core.findStaffById(db, body.id);
      if (!target) return sendJson(req, res, 404, { message: 'staff_not_found' });
      if (target.id === auth.staff.id) return sendJson(req, res, 400, { message: 'cannot_modify_self' });
      if (target.role === 'owner' && !target.disabled && core.countActiveOwners(db, target.username) < 1) {
        return sendJson(req, res, 409, { message: 'last_owner' });
      }
      const keysKept = keyCountsFor(target.username).total;
      delete db.staff[target.username];
      const removedSessions = purgeSessionsOfStaff(target.username, null);
      audit(auth.username, auth.role, 'staff.remove', target.username, 'keysKept=' + keysKept, req);
      core.saveDb(db);
      log('admin', auth.username, 'removed staff', target.username, 'keysKept=' + keysKept);
      return sendJson(req, res, 200, { ok: true, removedSessions: removedSessions, keysKept: keysKept });
    }
  }

  return sendJson(req, res, 404, { message: 'not_found' });
}

function subscriptionText(rec, serverId, token, country) {
  const cc = String(country || serverCountry(serverId) || '');
  const features = rec.features || {};
  const enabled = {};
  Object.keys(features).forEach(function (id) {
    const meta = core.FEATURE_CATALOG[id];
    const def = meta ? meta.default : undefined;
    if (features[id] !== def) enabled[id] = features[id];
  });
  const lines = [
    '# RXMXVRAD profile',
    'server=' + serverId,
    'country=' + cc,
    'key=' + rec.masked,
    'expiresAt=' + new Date(rec.expiresAt).toISOString(),
    'features=' + Buffer.from(JSON.stringify(enabled), 'utf8').toString('base64'),
    'generatedAt=' + new Date().toISOString()
  ];
  return lines.join('\n') + '\n';
}

/* =========================================================
   API
   ========================================================= */
async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method.toUpperCase();

  if (method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(req));
    return res.end();
  }

  try {
    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(req, res, 200, { ok: true, time: Date.now() });
    }

    if (pathname === '/api/announcement' && method === 'GET') {
      return sendJson(req, res, 200, { announcement: announcementView(db.announcement, Date.now()) });
    }

    /* ---------- public self-registration with owner invite code ---------- */
    if (pathname === '/api/register' && method === 'POST') {
      const ip = clientIp(req);
      let fail = registerFails.get(ip);
      if (fail && fail.resetAt <= Date.now()) { registerFails.delete(ip); fail = null; }
      if (fail && fail.count >= REGISTER_FAIL_MAX) {
        return sendJson(req, res, 429, {
          message: 'too_many_attempts',
          retryAfter: Math.ceil((fail.resetAt - Date.now()) / 1000)
        });
      }
      const failRegistration = function (status, message) {
        const current = registerFails.get(ip) || { count: 0, resetAt: Date.now() + REGISTER_FAIL_WINDOW };
        current.count++;
        registerFails.set(ip, current);
        return sendJson(req, res, status, { message: message });
      };

      const body = await readJson(req);
      const username = core.normalizeUsername(body.username);
      const email = core.normalizeEmail(body.email);
      const password = String(body.password === undefined ? '' : body.password);
      const code = core.normalizeInvite(body.code);

      if (!/^[a-z0-9_.-]{3,24}$/.test(username)) {
        return failRegistration(400, 'invalid_username');
      }
      if (!core.isValidEmail(email)) {
        return failRegistration(400, 'invalid_email');
      }
      if (password.length < 6 || password.length > 200) {
        return failRegistration(400, 'weak_password');
      }
      if (!code) {
        return failRegistration(401, 'invalid_invite');
      }
      const found = core.findInviteByCode(db, code);
      if (!found) {
        return failRegistration(401, 'invalid_invite');
      }
      const invite = found.record;
      const status = core.inviteStatus(invite, Date.now());
      if (status === 'disabled') return failRegistration(403, 'invite_disabled');
      if (status === 'expired') return failRegistration(410, 'invite_expired');
      if (status === 'used') return failRegistration(409, 'invite_used');
      if (core.findStaffByUsername(db, username)) {
        return failRegistration(409, 'username_exists');
      }
      if (core.findStaffByEmail(db, email)) {
        return failRegistration(409, 'email_exists');
      }

      let rec;
      try {
        rec = core.createStaffRecord(db, {
          username: username,
          email: email,
          password: password,
          role: invite.role,
          credits: invite.credits,
          note: 'สมัครด้วยโค้ด ' + invite.masked,
          source: 'invite',
          inviteCode: invite.masked,
          requireEmail: true,
          createdBy: invite.createdBy
        });
      } catch (e) {
        if (e.code === 'invalid_email') return failRegistration(400, 'invalid_email');
        if (e.code === 'email_exists') return failRegistration(409, 'email_exists');
        if (e.code === 'username_exists') return failRegistration(409, 'username_exists');
        if (e.code === 'invalid_username') return failRegistration(400, 'invalid_username');
        if (e.code === 'weak_password') return failRegistration(400, 'weak_password');
        throw e;
      }

      const now = Date.now();
      invite.uses = Math.max(0, Math.floor(Number(invite.uses) || 0)) + 1;
      invite.lastUsedAt = now;
      if (!Array.isArray(invite.usedBy)) invite.usedBy = [];
      invite.usedBy.push({ username: rec.username, at: now });
      if (invite.usedBy.length > 200) invite.usedBy = invite.usedBy.slice(-200);

      if (rec.credits > 0) {
        core.addCreditEntry(db, {
          username: rec.username,
          delta: rec.credits,
          balanceAfter: rec.credits,
          reason: 'initial',
          note: 'เครดิตเริ่มต้นจากโค้ด ' + invite.masked,
          by: invite.createdBy
        });
      }

      purgeAdminSessions(now);
      const token = crypto.randomBytes(24).toString('hex');
      const expiresAt = now + ADMIN_SESSION_TTL;
      adminSessions.set(core.hash(token), { username: rec.username, createdAt: now, expiresAt: expiresAt });
      rec.lastLoginAt = now;
      audit(rec.username, rec.role, 'member.register', rec.username, 'invite=' + invite.masked, req);
      core.saveDb(db);
      registerFails.delete(ip);
      log('register', rec.username, '(' + rec.role + ') via', invite.masked, 'from', ip);
      return sendJson(req, res, 200, {
        ok: true,
        token: token,
        expiresAt: expiresAt,
        staff: core.publicStaff(rec),
        permissions: rolePermissions(rec.role)
      });
    }

    if (pathname.indexOf('/api/admin/') === 0) {
      return await handleAdminApi(req, res, url, method, pathname);
    }

    if (pathname === '/api/login' && method === 'POST') {
      const body = await readJson(req);
      const key = core.normalizeKey(body.key);
      const captchaOk = await verifyCaptcha(body.captcha, clientIp(req));
      if (!captchaOk) return sendJson(req, res, 401, { message: 'captcha_failed' });
      if (!key) return sendJson(req, res, 401, { message: 'invalid_key' });

      const found = core.findKeyByPlain(db, key);
      if (!found || found.record.revoked) return sendJson(req, res, 401, { message: 'invalid_key' });
      const rec = found.record;
      const now = Date.now();
      if (now >= rec.expiresAt) return sendJson(req, res, 401, { message: 'expired' });

      const token = crypto.randomBytes(24).toString('hex');
      const tokenHash = core.hash(token);
      db.sessions[tokenHash] = {
        keyHash: found.keyHash,
        createdAt: now,
        expiresAt: rec.expiresAt
      };
      rec.lastLoginAt = now;
      core.saveDb(db);
      log('login', rec.masked, 'server=' + rec.server);
      return sendJson(req, res, 200, {
        token: token,
        expiresAt: rec.expiresAt,
        happUsed: !!rec.happUsed
      });
    }

    if (pathname === '/api/status' && method === 'GET') {
      const auth = authenticate(req);
      if (auth.error) return sendJson(req, res, auth.status, { message: auth.error });
      return sendJson(req, res, 200, {
        connected: !!(auth.rec.happUsed && auth.rec.connected),
        happUsed: !!auth.rec.happUsed,
        expiresAt: auth.rec.expiresAt
      });
    }

    if (pathname === '/api/features' && method === 'GET') {
      const auth = authenticate(req);
      if (auth.error) return sendJson(req, res, auth.status, { message: auth.error });
      return sendJson(req, res, 200, { features: core.effectiveFeatures(auth.rec) });
    }

    if (pathname === '/api/features/reset' && method === 'POST') {
      const auth = authenticate(req);
      if (auth.error) return sendJson(req, res, auth.status, { message: auth.error });
      const body = await readJson(req);
      const tab = body && body.tab ? String(body.tab) : '';
      if (tab) {
        const okTab = core.TABS.some(function (t) { return t.id === tab; });
        if (!okTab) return sendJson(req, res, 400, { message: 'unknown_tab', tab: tab });
      }
      if (!auth.rec.features || typeof auth.rec.features !== 'object') auth.rec.features = {};
      Object.keys(core.FEATURE_CATALOG).forEach(function (id) {
        const meta = core.FEATURE_CATALOG[id];
        if (!tab || meta.tab === tab) auth.rec.features[id] = meta.default;
      });
      core.saveDb(db);
      return sendJson(req, res, 200, { ok: true, features: core.effectiveFeatures(auth.rec) });
    }

    if (pathname === '/api/feature' && method === 'POST') {
      const auth = authenticate(req);
      if (auth.error) return sendJson(req, res, auth.status, { message: auth.error });
      const body = await readJson(req);
      const id = String(body.id || '');
      const meta = core.FEATURE_CATALOG[id];
      if (!meta) return sendJson(req, res, 400, { message: 'unknown_feature', id: id });
      let value = body.value;
      if (meta.kind === 'bool') {
        if (typeof value !== 'boolean') return sendJson(req, res, 400, { message: 'invalid_value' });
      } else if (meta.kind === 'select') {
        if (typeof value !== 'string' || meta.options.indexOf(value) < 0) {
          return sendJson(req, res, 400, { message: 'invalid_value' });
        }
      } else if (meta.kind === 'range') {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < meta.min || value > meta.max) {
          return sendJson(req, res, 400, { message: 'invalid_value' });
        }
        value = Math.round((value - meta.min) / meta.step) * meta.step + meta.min;
        value = Math.min(meta.max, Math.max(meta.min, Number(value.toFixed(4))));
      }
      if (!auth.rec.features || typeof auth.rec.features !== 'object') auth.rec.features = {};
      auth.rec.features[id] = value;
      core.saveDb(db);
      return sendJson(req, res, 200, { ok: true, id: id, value: value });
    }

    if (pathname === '/api/server' && method === 'POST') {
      const auth = authenticate(req);
      if (auth.error) return sendJson(req, res, auth.status, { message: auth.error });
      const body = await readJson(req);
      const id = String(body.id || '');
      if (!core.SERVERS[id]) return sendJson(req, res, 400, { message: 'unknown_server', id: id });
      auth.rec.server = id;
      core.saveDb(db);
      return sendJson(req, res, 200, { ok: true, id: id });
    }

    if (pathname === '/api/config' && method === 'GET') {
      const auth = authenticate(req);
      if (auth.error) return sendJson(req, res, auth.status, { message: auth.error });
      const serverId = url.searchParams.get('server') || auth.rec.server || core.DEFAULT_SERVER;
      if (!core.SERVERS[serverId]) return sendJson(req, res, 400, { message: 'unknown_server', id: serverId });
      const base = requestBaseUrl(req);
      const country = serverCountry(serverId);
      const profileUrl = base + '/api/subscription/' + encodeURIComponent(auth.token) +
        '?server=' + encodeURIComponent(serverId) +
        '&country=' + encodeURIComponent(country);
      const happLink = buildHappLink(profileUrl, serverId, auth.token, country);
      auth.rec.server = serverId;
      auth.rec.happUsed = true;
      auth.rec.connected = true;
      auth.rec.lastConfigAt = Date.now();
      core.saveDb(db);
      log('config', auth.rec.masked, 'server=' + serverId, 'country=' + country);
      return sendJson(req, res, 200, { url: profileUrl, happLink: happLink, server: serverId, country: country });
    }

    if (pathname === '/api/logout' && method === 'POST') {
      const token = getBearer(req);
      if (token) {
        const tokenHash = core.hash(token);
        if (db.sessions[tokenHash]) {
          delete db.sessions[tokenHash];
          core.saveDb(db);
        }
      }
      return sendJson(req, res, 200, { ok: true });
    }

    const subMatch = /^\/api\/subscription\/([A-Za-z0-9_-]+)$/.exec(pathname);
    if (subMatch && method === 'GET') {
      const token = subMatch[1];
      const tokenHash = core.hash(token);
      const session = db.sessions[tokenHash];
      if (!session) return sendText(req, res, 401, 'unauthorized\n');
      const rec = db.keys[session.keyHash];
      if (!rec || rec.revoked) return sendText(req, res, 401, 'unauthorized\n');
      if (Date.now() >= rec.expiresAt || Date.now() >= session.expiresAt) return sendText(req, res, 401, 'expired\n');
      const serverId = url.searchParams.get('server') || rec.server || core.DEFAULT_SERVER;
      if (!core.SERVERS[serverId]) return sendText(req, res, 400, 'unknown_server\n');
      return sendText(req, res, 200, subscriptionText(rec, serverId, token, serverCountry(serverId)));
    }

    return sendJson(req, res, 404, { message: 'not_found' });
  } catch (e) {
    log('[api] error:', e && e.stack ? e.stack : e);
    if (!res.headersSent) {
      return sendJson(req, res, e.status || 500, { message: e.status ? e.message : 'internal_error' });
    }
    res.end();
  }
}

/* =========================================================
   Static files
   ========================================================= */
function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendText(req, res, 405, 'Method Not Allowed');
  }
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch (e) {
    return sendText(req, res, 400, 'Bad Request');
  }
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  if (pathname === '/admin' || pathname === '/admin/') pathname = '/admin.html';
  if (pathname === '/register' || pathname === '/register/') pathname = '/register.html';
  if (pathname.indexOf('\0') >= 0) return sendText(req, res, 400, 'Bad Request');

  const filePath = path.resolve(core.ROOT, '.' + path.normalize(pathname));
  const rootWithSep = core.ROOT + path.sep;
  if (filePath !== core.ROOT && filePath.indexOf(rootWithSep) !== 0) {
    return sendText(req, res, 403, 'Forbidden');
  }
  if (filePath === path.join(core.ROOT, 'server.js') ||
      filePath.indexOf(path.sep + 'backend' + path.sep) >= 0 ||
      filePath.indexOf(path.sep + '.git' + path.sep) >= 0) {
    return sendText(req, res, 403, 'Forbidden');
  }

  fs.stat(filePath, function (err, st) {
    if (err || !st.isFile()) return sendText(req, res, 404, 'Not Found');
    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': ext === '.html' || ext === '.js' || ext === '.css' ? 'no-cache' : 'public, max-age=3600'
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(filePath);
    stream.on('error', function () { res.destroy(); });
    stream.pipe(res);
  });
}

/* =========================================================
   Server
   ========================================================= */
const server = http.createServer(function (req, res) {
  let url;
  try {
    url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  } catch (e) {
    return sendText(req, res, 400, 'Bad Request');
  }

  if (url.pathname.indexOf('/api/') === 0) {
    handleApi(req, res, url);
  } else {
    serveStatic(req, res, url);
  }
});

server.on('error', function (e) {
  console.error('[server] error:', e.message);
  process.exit(1);
});

server.listen(PORT, HOST, function () {
  log('RXMXVRAD listening on http://' + HOST + ':' + PORT);
  log('mode:', 'api_base=' + (core.CONFIG.API_BASE || '(auto origin)') +
    ' captcha=' + (REQUIRE_TURNSTILE ? (TURNSTILE_SECRET ? 'verified' : 'dev-bypass') : 'off'));
  log('keys:', Object.keys(db.keys).length, 'sessions:', Object.keys(db.sessions).length);
  const ownerAccounts = Object.keys(db.staff || {}).map(function (n) { return db.staff[n]; })
    .filter(function (s) { return s.role === 'owner'; });
  const defaultPwActive = ownerAccounts.some(function (s) {
    return isDefaultStaffPassword(s);
  });
  log('admin panel: http://localhost:' + PORT + '/admin.html',
    '(' + ownerAccounts.length + ' owner account(s)' +
    (defaultPwActive ? ' · WARNING: default password rxmx-admin is active — change it or set ADMIN_PASSWORD env' : ' · custom password set') + ')');
  log('admin roles: owner (all + staff) > admin (all keys) > reseller (own keys)');
  log('member registration: /register.html (invite codes: ' + Object.keys(db.invites || {}).length + ')');
  if (Object.keys(db.keys).length === 0) {
    log('WARNING: no keys in database. Create one with: node backend/cli.js add 30');
  }
});

function shutdown() {
  log('shutting down');
  server.close(function () { process.exit(0); });
  setTimeout(function () { process.exit(0); }, 2000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
