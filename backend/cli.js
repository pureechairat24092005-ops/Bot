#!/usr/bin/env node
'use strict';

/* =========================================================
   RXMXVRAD key management CLI
   Usage:
     node backend/cli.js add [days] [--key RXMX-XXXX-XXXX-XXXX] [--note text]
     node backend/cli.js list
     node backend/cli.js revoke  <key>
     node backend/cli.js extend  <key> <days>
     node backend/cli.js remove  <key>
     node backend/cli.js staff list
     node backend/cli.js staff add <username> <password> <owner|admin|reseller> [--note text] [--credits N] [--email addr]
     node backend/cli.js staff passwd <username> <password>
     node backend/cli.js staff role <username> <owner|admin|reseller>
     node backend/cli.js staff credits <username> <delta> [--note text]
     node backend/cli.js staff disable <username>
     node backend/cli.js staff enable <username>
     node backend/cli.js staff remove <username>
     node backend/cli.js invite create <admin|reseller> [--credits N] [--uses N] [--days N] [--note text]
     node backend/cli.js invite list
     node backend/cli.js invite disable <masked|id|code>
     node backend/cli.js invite enable <masked|id|code>
     node backend/cli.js invite remove <masked|id|code>
     Credit plans: 6h=1, 12h=2, 1d=4, 3d=6, 7d=8, 15d=12, 30d=16, 9999d=25
   ========================================================= */
const core = require('./core');

const args = process.argv.slice(2);
const cmd = args[0];

function opt(name) {
  const i = args.indexOf('--' + name);
  if (i >= 0 && args[i + 1] !== undefined) return args[i + 1];
  const pref = args.find(function (a) { return a.indexOf('--' + name + '=') === 0; });
  return pref ? pref.slice(name.length + 3) : undefined;
}

function fmtDate(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  const p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' +
    p(d.getHours()) + ':' + p(d.getMinutes());
}

function statusOf(rec, now) {
  if (rec.revoked) return 'revoked';
  if (now >= rec.expiresAt) return 'expired';
  return 'active';
}

function lookup(db, key) {
  const found = core.findKeyByPlain(db, key);
  if (found) return found;
  const wanted = String(key || '').trim();
  for (const h of Object.keys(db.keys)) {
    if (db.keys[h].masked === wanted || db.keys[h].id === wanted) return { keyHash: h, record: db.keys[h] };
  }
  return null;
}

function usage() {
  console.log([
    'Usage:',
    '  node backend/cli.js add [days] [--key RXMX-XXXX-XXXX-XXXX] [--note text]',
    '  node backend/cli.js list',
    '  node backend/cli.js revoke <key>',
    '  node backend/cli.js extend <key> <days>',
    '  node backend/cli.js remove <key>',
    '  node backend/cli.js staff list',
    '  node backend/cli.js staff add <username> <password> <owner|admin|reseller> [--note text] [--credits N] [--email addr]',
    '  node backend/cli.js staff passwd <username> <password>',
    '  node backend/cli.js staff role <username> <owner|admin|reseller>',
    '  node backend/cli.js staff credits <username> <delta> [--note text]',
    '  node backend/cli.js staff disable <username>',
    '  node backend/cli.js staff enable <username>',
    '  node backend/cli.js staff remove <username>',
    '  node backend/cli.js invite create <admin|reseller> [--credits N] [--uses N] [--days N] [--note text]',
    '  node backend/cli.js invite list',
    '  node backend/cli.js invite disable <masked|id|code>',
    '  node backend/cli.js invite enable <masked|id|code>',
    '  node backend/cli.js invite remove <masked|id|code>'
  ].join('\n'));
}

const db = core.loadDb();

if (cmd === 'add') {
  const positional = args.slice(1).filter(function (a) { return a.indexOf('--') !== 0; });
  const days = Number(opt('days') || positional[0] || 30);
  if (!Number.isFinite(days) || days <= 0) {
    console.error('days must be a positive number');
    process.exit(1);
  }
  let key = opt('key');
  if (key) key = core.normalizeKey(key);
  else {
    do { key = core.generateKey(); } while (core.findKeyByPlain(db, key));
  }
  let created;
  try {
    created = core.createKeyRecord(db, key, days, opt('note') || '');
  } catch (e) {
    if (e.code === 'key_already_exists') {
      console.error('Key already exists');
      process.exit(1);
    }
    throw e;
  }
  core.saveDb(db);
  console.log('Created key:');
  console.log('  ' + created.key);
  console.log('  days: ' + days + '  expires: ' + fmtDate(created.record.expiresAt));
  if (created.record.note) console.log('  note: ' + created.record.note);
  console.log('Save this key now — only its hash is stored in the database.');
} else if (cmd === 'list') {
  const now = Date.now();
  const rows = Object.keys(db.keys).map(function (h) {
    const rec = db.keys[h];
    const enabled = Object.keys(rec.features || {}).filter(function (id) {
      const meta = core.FEATURE_CATALOG[id];
      return meta && rec.features[id] !== meta.default;
    }).length;
    return {
      masked: rec.masked,
      status: statusOf(rec, now),
      expires: fmtDate(rec.expiresAt),
      server: rec.server,
      happ: rec.happUsed ? 'yes' : 'no',
      features: enabled,
      note: rec.note || ''
    };
  });
  if (!rows.length) {
    console.log('No keys. Add one with: node backend/cli.js add 30');
  } else {
    console.log(['MASKED KEY'.padEnd(28), 'STATUS'.padEnd(8), 'EXPIRES'.padEnd(18), 'SERVER'.padEnd(7), 'HAPP'.padEnd(5), 'FEATURES', 'NOTE'].join(' | '));
    rows.forEach(function (r) {
      console.log([
        r.masked.padEnd(28),
        r.status.padEnd(8),
        r.expires.padEnd(18),
        String(r.server).padEnd(7),
        r.happ.padEnd(5),
        String(r.features).padEnd(8),
        r.note
      ].join(' | '));
    });
  }
} else if (cmd === 'revoke') {
  const found = lookup(db, args[1]);
  if (!found) { console.error('Key not found'); process.exit(1); }
  found.record.revoked = true;
  const removed = core.revokeSessionsForKey(db, found.keyHash);
  core.saveDb(db);
  console.log('Revoked ' + found.record.masked + ' (sessions removed: ' + removed + ')');
} else if (cmd === 'extend') {
  const found = lookup(db, args[1]);
  const days = Number(args[2]);
  if (!found) { console.error('Key not found'); process.exit(1); }
  if (!Number.isFinite(days) || days <= 0) { console.error('days must be a positive number'); process.exit(1); }
  const base = Math.max(Date.now(), found.record.expiresAt);
  found.record.expiresAt = base + days * core.DAY_MS;
  /* keep active sessions in sync with the new key expiry */
  Object.keys(db.sessions).forEach(function (th) {
    if (db.sessions[th].keyHash === found.keyHash) db.sessions[th].expiresAt = found.record.expiresAt;
  });
  core.saveDb(db);
  console.log('Extended ' + found.record.masked + ' to ' + fmtDate(found.record.expiresAt));
} else if (cmd === 'remove') {
  const found = lookup(db, args[1]);
  if (!found) { console.error('Key not found'); process.exit(1); }
  delete db.keys[found.keyHash];
  const removed = core.revokeSessionsForKey(db, found.keyHash);
  core.saveDb(db);
  console.log('Removed ' + found.record.masked + ' (sessions removed: ' + removed + ')');
} else if (cmd === 'staff') {
  const sub = args[1];
  const positional = args.slice(2).filter(function (a) { return a.indexOf('--') !== 0; });
  const findStaff = function (name) {
    return core.findStaffByUsername(db, name);
  };
  const fail = function (msg, code) { console.error(msg); process.exit(code || 1); };
  const role = function (v) { return String(v || '').trim().toLowerCase(); };
  const guardLastOwner = function (rec, nextRole, nextDisabled) {
    if (rec.role !== 'owner' || rec.disabled) return;
    if (nextRole === 'owner' && !nextDisabled) return;
    if (core.countActiveOwners(db, rec.username) < 1) fail('Cannot demote/disable/remove the last active owner');
  };

  if (sub === 'list') {
    const now = Date.now();
    const names = Object.keys(db.staff || {});
    if (!names.length) {
      console.log('No staff accounts.');
    } else {
      const rank = { owner: 3, admin: 2, reseller: 1 };
      const rows = names.map(function (n) {
        const r = db.staff[n];
        let total = 0, active = 0;
        Object.keys(db.keys).forEach(function (h) {
          const k = db.keys[h];
          if ((k.createdBy || core.OWNER_USERNAME) !== r.username) return;
          total++;
          if (!k.revoked && now < k.expiresAt) active++;
        });
        return { r: r, total: total, active: active };
      }).sort(function (a, b) { return (rank[b.r.role] || 0) - (rank[a.r.role] || 0); });
      console.log(['USERNAME'.padEnd(16), 'ROLE'.padEnd(9), 'STATUS'.padEnd(9), 'CREDITS'.padEnd(8), 'KEYS'.padEnd(9), 'LAST LOGIN'.padEnd(18), 'NOTE'].join(' | '));
      rows.forEach(function (x) {
        console.log([
          x.r.username.padEnd(16),
          x.r.role.padEnd(9),
          (x.r.disabled ? 'disabled' : 'active').padEnd(9),
          String(Math.max(0, Math.floor(Number(x.r.credits) || 0))).padEnd(8),
          (x.active + '/' + x.total).padEnd(9),
          fmtDate(x.r.lastLoginAt).padEnd(18),
          x.r.note || ''
        ].join(' | '));
      });
    }
  } else if (sub === 'add') {
    const username = positional[0];
    const password = positional[1];
    const r = role(positional[2]);
    try {
      const rec = core.createStaffRecord(db, {
        username: username,
        email: opt('email'),
        password: password,
        role: r,
        credits: opt('credits') === undefined ? 0 : opt('credits'),
        note: opt('note') || '',
        createdBy: 'cli'
      });
      if (rec.credits > 0) {
        core.addCreditEntry(db, {
          username: rec.username,
          delta: rec.credits,
          balanceAfter: rec.credits,
          reason: 'initial',
          note: 'เครดิตเริ่มต้น',
          by: 'cli'
        });
      }
      core.saveDb(db);
      console.log('Created staff ' + rec.username + ' (' + rec.role + ', credits=' + rec.credits + ')');
    } catch (e) {
      const msgs = {
        invalid_username: 'username must be 3-24 chars: a-z 0-9 _ . -',
        invalid_role: 'role must be owner, admin or reseller',
        weak_password: 'password must be 6-200 chars',
        invalid_credits: 'credits must be an integer between 0 and 1000000000',
        username_exists: 'username already exists',
        invalid_email: 'email is not valid',
        email_exists: 'email already exists'
      };
      fail(msgs[e.code] || e.message);
    }
  } else if (sub === 'passwd' || sub === 'password') {
    const rec = findStaff(positional[0]);
    if (!rec) fail('Staff not found');
    try {
      core.setStaffPassword(rec, String(positional[1] === undefined ? '' : positional[1]));
      core.saveDb(db);
      console.log('Password updated for ' + rec.username + ' (restart server to apply if running)');
    } catch (e) {
      fail(e.code === 'weak_password' ? 'password must be 6-200 chars' : e.message);
    }
  } else if (sub === 'role') {
    const rec = findStaff(positional[0]);
    if (!rec) fail('Staff not found');
    const next = role(positional[1]);
    if (core.ROLES.indexOf(next) < 0) fail('role must be owner, admin or reseller');
    guardLastOwner(rec, next, !!rec.disabled);
    rec.role = next;
    rec.updatedAt = Date.now();
    core.saveDb(db);
    console.log(rec.username + ' role -> ' + next);
  } else if (sub === 'credits') {
    const rec = findStaff(positional[0]);
    if (!rec) fail('Staff not found');
    const delta = Number(positional[1]);
    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > core.MAX_CREDITS) {
      fail('delta must be a non-zero integer (positive = top up, negative = deduct)');
    }
    const current = Math.max(0, Math.floor(Number(rec.credits) || 0));
    const next = current + delta;
    if (next < 0) fail('Insufficient credits (balance ' + current + ', deduct ' + (-delta) + ')');
    if (next > core.MAX_CREDITS) fail('Credits would exceed maximum');
    rec.credits = next;
    rec.updatedAt = Date.now();
    core.addCreditEntry(db, {
      username: rec.username,
      delta: delta,
      balanceAfter: next,
      reason: delta > 0 ? 'topup' : 'deduct',
      note: opt('note') || '',
      by: 'cli'
    });
    core.saveDb(db);
    console.log(rec.username + ' credits: ' + current + ' -> ' + next + ' (' + (delta > 0 ? '+' : '') + delta + ')');
  } else if (sub === 'disable' || sub === 'enable') {
    const rec = findStaff(positional[0]);
    if (!rec) fail('Staff not found');
    const disabled = sub === 'disable';
    guardLastOwner(rec, rec.role, disabled);
    rec.disabled = disabled;
    rec.updatedAt = Date.now();
    core.saveDb(db);
    console.log(rec.username + ' -> ' + (disabled ? 'disabled' : 'active'));
  } else if (sub === 'remove') {
    const rec = findStaff(positional[0]);
    if (!rec) fail('Staff not found');
    guardLastOwner(rec, null, true);
    delete db.staff[rec.username];
    core.saveDb(db);
    console.log('Removed staff ' + rec.username + ' (keys created by this account are kept)');
  } else {
    usage();
    process.exit(1);
  }
} else if (cmd === 'invite') {
  const sub = args[1];
  const positional = args.slice(2).filter(function (a) { return a.indexOf('--') !== 0; });
  const fail = function (msg) { console.error(msg); process.exit(1); };
  const lookupInvite = function (ref) {
    if (!ref) return null;
    const byCode = core.findInviteByCode(db, ref);
    if (byCode) return byCode;
    for (const h of Object.keys(db.invites || {})) {
      if (db.invites[h].masked === ref || db.invites[h].id === ref) return { codeHash: h, record: db.invites[h] };
    }
    return null;
  };

  if (sub === 'create') {
    const role = String(positional[0] || '').trim().toLowerCase();
    let created;
    try {
      created = core.createInviteRecord(db, {
        role: role,
        credits: opt('credits') === undefined ? 0 : opt('credits'),
        uses: opt('uses') === undefined ? 1 : opt('uses'),
        expiresInDays: opt('days') === undefined ? 0 : opt('days'),
        note: opt('note') || '',
        createdBy: 'cli'
      });
    } catch (e) {
      const msgs = {
        invalid_role: 'role must be admin or reseller (owner codes are not allowed)',
        invalid_credits: 'credits must be an integer between 0 and 1000000000',
        invalid_uses: 'uses must be an integer between 1 and 1000',
        invalid_expiry: 'days must be an integer between 0 and 3650'
      };
      fail(msgs[e.code] || e.message);
    }
    core.saveDb(db);
    const r = created.record;
    console.log('Created invite code:');
    console.log('  ' + created.code);
    console.log('  role: ' + r.role + '  credits: ' + r.credits + '  uses: ' + r.maxUses +
      '  expires: ' + (r.expiresAt ? fmtDate(r.expiresAt) : 'never'));
    if (r.note) console.log('  note: ' + r.note);
    console.log('Share this code once — only its hash is stored in the database.');
  } else if (sub === 'list') {
    const now = Date.now();
    const rows = Object.keys(db.invites || {}).map(function (h) {
      const r = db.invites[h];
      return { r: r, status: core.inviteStatus(r, now) };
    }).sort(function (a, b) { return (b.r.createdAt || 0) - (a.r.createdAt || 0); });
    if (!rows.length) {
      console.log('No invite codes. Create one with: node backend/cli.js invite create reseller --credits 20');
    } else {
      console.log(['MASKED'.padEnd(18), 'ROLE'.padEnd(9), 'STATUS'.padEnd(9), 'CREDITS'.padEnd(8), 'USES'.padEnd(7), 'EXPIRES'.padEnd(18), 'NOTE'].join(' | '));
      rows.forEach(function (x) {
        console.log([
          String(x.r.masked).padEnd(18),
          x.r.role.padEnd(9),
          x.status.padEnd(9),
          String(Math.max(0, Math.floor(Number(x.r.credits) || 0))).padEnd(8),
          ((Number(x.r.uses) || 0) + '/' + (Number(x.r.maxUses) || 0)).padEnd(7),
          (x.r.expiresAt ? fmtDate(x.r.expiresAt) : 'never').padEnd(18),
          x.r.note || ''
        ].join(' | '));
      });
    }
  } else if (sub === 'disable' || sub === 'enable') {
    const found = lookupInvite(positional[0]);
    if (!found) fail('Invite not found');
    found.record.disabled = sub === 'disable';
    core.saveDb(db);
    console.log(found.record.masked + ' -> ' + (found.record.disabled ? 'disabled' : 'active'));
  } else if (sub === 'remove') {
    const found = lookupInvite(positional[0]);
    if (!found) fail('Invite not found');
    delete db.invites[found.codeHash];
    core.saveDb(db);
    console.log('Removed invite ' + found.record.masked);
  } else {
    usage();
    process.exit(1);
  }
} else {
  usage();
  process.exit(cmd ? 1 : 0);
}
