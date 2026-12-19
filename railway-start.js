'use strict';
/*
 * Entrypoint for Railway.
 * - Uses DATA_FILE from env (recommended: /data/db.json on a persistent volume).
 * - On first boot, if DATA_FILE does not exist yet, copies the bundled
 *   backend/data/db.json seed into it so existing keys/staff/invites are kept.
 * - If no bundled seed exists, server.js creates a fresh database from env.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = __dirname;
const DATA_FILE = process.env.DATA_FILE || '';

if (DATA_FILE) {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      const seed = path.join(ROOT, 'backend', 'data', 'db.json');
      fs.mkdirSync(path.dirname(path.resolve(DATA_FILE)), { recursive: true });
      if (fs.existsSync(seed)) {
        fs.copyFileSync(seed, DATA_FILE);
        console.log('[railway] first boot: copied seed database to', DATA_FILE);
      } else {
        console.log('[railway] first boot: no seed database, server will create a fresh one at', DATA_FILE);
      }
    } else {
      console.log('[railway] using existing database at', DATA_FILE);
    }
  } catch (err) {
    console.error('[railway] failed to prepare DATA_FILE:', err.message);
    process.exit(1);
  }
}

const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  stdio: 'inherit',
  env: process.env
});

child.on('exit', function (code, signal) {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code == null ? 1 : code);
  }
});

['SIGTERM', 'SIGINT'].forEach(function (sig) {
  process.on(sig, function () {
    try { child.kill(sig); } catch (e) { /* ignore */ }
  });
});
