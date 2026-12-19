/* =========================================================
   RXM X VRAD — Admin Console logic (roles: owner / admin / reseller)
   ใช้ร่วมกับ /api/admin/* ใน server.js
   ========================================================= */
(function () {
  'use strict';

  var C = window.RXM_CONFIG || {};
  var icon = window.icon;
  var API_BASE = (C.API_BASE || '').replace(/\/$/, '');
  var TOKEN_KEY = 'rxmx.admin.token';
  var USER_KEY = 'rxmx.admin.username';
  var DAY_MS = 24 * 60 * 60 * 1000;
  var HOUR_MS = 60 * 60 * 1000;
  var API_ORIGIN = (API_BASE || '').replace(/\/$/, '') || '';

  var ROLE_LABEL = { owner: 'เจ้าของ', admin: 'ผู้ดูแล', reseller: 'ตัวแทนขาย' };
  var ROLE_DESC = {
    owner: 'จัดการทุกอย่าง รวมถึงบัญชีทีมงาน',
    admin: 'จัดการคีย์ทั้งหมด ไม่เห็นหน้าทีมงาน',
    reseller: 'จัดการเฉพาะคีย์ที่ตัวเองสร้าง'
  };
  var ROLES = ['owner', 'admin', 'reseller'];

  var MSG = {
    invalid_credentials: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง',
    invalid_password: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง',
    too_many_attempts: 'ลองผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่',
    unauthorized: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่',
    forbidden: 'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้',
    invalid_days: 'จำนวนวันไม่ถูกต้อง (1–9999 วัน)',
    invalid_count: 'จำนวนคีย์ไม่ถูกต้อง (1–50 คีย์)',
    invalid_plan: 'ไม่พบแพ็กเกจอายุคีย์นี้',
    invalid_credits: 'จำนวนเครดิตไม่ถูกต้อง (ต้องเป็นจำนวนเต็มและไม่เกิน 1,000,000,000)',
    insufficient_credits: 'เครดิตไม่เพียงพอ',
    custom_key_single: 'คีย์กำหนดเองใช้ได้เมื่อสร้าง 1 คีย์เท่านั้น',
    invalid_key_format: 'รูปแบบคีย์ไม่ถูกต้อง ต้องเป็น RXMX-XXXX-XXXX-XXXX',
    key_already_exists: 'คีย์นี้มีอยู่ในระบบแล้ว',
    key_not_found: 'ไม่พบคีย์นี้ อาจถูกลบไปแล้ว',
    invalid_username: 'ชื่อผู้ใช้ต้องเป็น a-z 0-9 _ . - ยาว 3–24 ตัวอักษร',
    username_exists: 'ชื่อผู้ใช้นี้มีอยู่แล้ว',
    weak_password: 'รหัสผ่านต้องยาว 6–200 ตัวอักษร',
    invalid_current_password: 'รหัสผ่านปัจจุบันไม่ถูกต้อง',
    password_unchanged: 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านปัจจุบัน',
    password_mismatch: 'รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน',
    invalid_role: 'สิทธิ์ (role) ไม่ถูกต้อง',
    last_owner: 'ต้องมี owner ที่ใช้งานได้อย่างน้อย 1 บัญชี',
    cannot_modify_self: 'ไม่สามารถระงับหรือลบบัญชีของตัวเองได้',
    staff_not_found: 'ไม่พบบัญชีทีมงานนี้ อาจถูกลบไปแล้ว',
    invalid_email: 'รูปแบบอีเมลไม่ถูกต้อง',
    email_exists: 'อีเมลนี้ถูกใช้งานแล้ว',
    invalid_uses: 'จำนวนครั้งไม่ถูกต้อง (1–1000)',
    invalid_expiry: 'อายุโค้ดไม่ถูกต้อง (0–3650 วัน)',
    invite_not_found: 'ไม่พบโค้ดนี้ อาจถูกลบไปแล้ว',
    invite_already_exists: 'โค้ดนี้มีอยู่ในระบบแล้ว',
    not_found: 'ไม่พบคำสั่งที่เรียก',
    invalid_json: 'ข้อมูลที่ส่งไม่ถูกต้อง',
    invalid_bulk_action: 'การกระทำแบบกลุ่มไม่ถูกต้อง',
    no_keys_selected: 'กรุณาเลือกคีย์อย่างน้อย 1 รายการ',
    too_many_keys: 'เลือกได้สูงสุด 200 คีย์ต่อครั้ง',
    too_many_requests: 'มีคำขอที่รอดำเนินการมากเกินไป กรุณารอ owner ตรวจสอบก่อน',
    request_not_found: 'ไม่พบคำขอนี้ อาจถูกตรวจสอบไปแล้ว',
    request_already_reviewed: 'คำขอนี้ถูกตรวจสอบไปแล้ว'
  };

  var CREDIT_REASON = {
    initial: 'เครดิตเริ่มต้น',
    topup: 'เติมเครดิต',
    deduct: 'หักเครดิต',
    create: 'สร้างคีย์',
    extend: 'ต่ออายุคีย์'
  };
  var MAX_CREDITS = 1000000000;

  var state = {
    keys: [],
    overview: null,
    servers: [],
    defaultServer: '',
    staffAccounts: [],
    roles: ROLES.slice(),
    invites: [],
    inviteRoles: ['admin', 'reseller'],
    inviteLimits: { maxUses: 1000, maxDays: 3650 },
    plans: [],
    creditHistory: [],
    creditFilter: '',
    plan: '30d',
    profile: null,
    defaultPasswordActive: false,
    permissions: { role: '', manageStaff: false, viewAllKeys: true, createKeys: true, manageCredits: false, useCredits: false },
    filter: 'all',
    query: '',
    lastCreated: [],
    sort: 'newest',
    selected: {},
    announcement: null,
    announceDirty: false,
    overviewHistory: [],
    creditRequests: [],
    audit: [],
    auditAction: '',
    auditActor: '',
    auditQuery: ''
  };

  var token = loadToken();
  var toastTimer = null;
  var auditTimer = null;
  var confirmResolve = null;
  var pwTargetId = '';
  var creditTargetId = '';
  var extendTargetId = '';
  var detailTargetId = '';
  var detailFeatures = null;
  var copyAllDefault = '';
  var featureInfoCache = null;

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function roleLabel(role) { return ROLE_LABEL[role] || role || '-'; }
  function toLocalInput(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fmtClock(ts) {
    if (!ts) return '-';
    var d = new Date(ts);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function loadToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }
  function saveToken(t) {
    try { sessionStorage.setItem(TOKEN_KEY, t); } catch (e) { /* ignore */ }
  }
  function clearSession() {
    token = '';
    try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ }
  }
  function loadRememberedUser() {
    try { return localStorage.getItem(USER_KEY) || ''; } catch (e) { return ''; }
  }
  function saveRememberedUser(name) {
    try { localStorage.setItem(USER_KEY, name); } catch (e) { /* ignore */ }
  }

  function fmtDate(ts) {
    if (!ts) return '-';
    var d = new Date(ts);
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function brandText() {
    var b = C.BRAND || { left: 'RXM', mid: 'X', right: 'VRAD' };
    return [b.left, b.mid, b.right].join(' ');
  }
  function brandHTML() {
    var b = C.BRAND || { left: 'RXM', mid: 'X', right: 'VRAD' };
    return '<span>' + esc(b.left) + '</span><span class="b-x">' + esc(b.mid) + '</span><span>' + esc(b.right) + '</span>';
  }

  function errMsg(e) {
    if (!e) return 'เกิดข้อผิดพลาด';
    if (e.message === 'insufficient_credits') {
      var d = e.data || {};
      if (typeof d.required === 'number' && typeof d.balance === 'number') {
        return 'เครดิตไม่เพียงพอ: ต้องใช้ ' + d.required + ' เครดิต แต่คงเหลือ ' + d.balance + ' เครดิต';
      }
      return MSG.insufficient_credits;
    }
    if (e.message && MSG[e.message]) return MSG[e.message];
    if (e.name === 'TypeError' || e.status === 0) return 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้';
    if (e.status === 429 && e.message === 'too_many_attempts') return MSG.too_many_attempts;
    if (typeof e.status === 'number' && e.status >= 500) return 'เซิร์ฟเวอร์ผิดพลาด กรุณาลองใหม่';
    return 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้';
  }

  function creditNum(v) {
    return Math.max(0, Math.floor(Number(v) || 0));
  }
  function findPlan(id) {
    for (var i = 0; i < state.plans.length; i++) {
      if (state.plans[i].id === id) return state.plans[i];
    }
    return null;
  }
  function balanceOfProfile() {
    return creditNum(state.profile && state.profile.credits);
  }

  function toast(msg, kind) {
    var el = $('#toast');
    var ic = kind === 'bad' ? 'x' : kind === 'ok' ? 'check' : 'sparkles';
    el.className = 'toast ' + (kind || '');
    el.innerHTML = icon(ic, 15) + '<span>' + esc(msg) + '</span>';
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function applyStatic() {
    $$('[data-brand]').forEach(function (el) { el.innerHTML = brandHTML(); });
    $$('[data-icon]').forEach(function (el) {
      var size = 15;
      if (el.classList.contains('icon-btn')) size = 17;
      else if (el.classList.contains('stat-ico') || el.classList.contains('sec-ico')) size = 20;
      el.innerHTML = icon(el.getAttribute('data-icon'), size);
    });
    copyAllDefault = $('#btn-copy-all').innerHTML;
    document.title = 'Admin Console · ' + brandText();
  }

  function apiUrl(path) {
    if (API_ORIGIN) return API_ORIGIN + path;
    return path;
  }

  function api(path, method, body, opts) {
    opts = opts || {};
    var headers = { 'Content-Type': 'application/json' };
    if (!opts.noAuth && token) headers.Authorization = 'Bearer ' + token;
    return fetch(apiUrl(path), {
      method: method || 'GET',
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) {
          var err = new Error(data.message || ('http_' + r.status));
          err.status = r.status;
          err.data = data;
          if (r.status === 401 && !opts.noAuthRedirect) {
            clearSession();
            showLogin();
            toast(MSG.unauthorized, 'bad');
          }
          throw err;
        }
        return data;
      });
    });
  }

  /* ---------- view switching ---------- */
  function showLogin() {
    $('#admin-shell').classList.remove('dash-on');
    $('#admin-app').hidden = true;
    var l = $('#admin-login');
    l.hidden = false;
    l.style.animation = 'none'; void l.offsetWidth; l.style.animation = '';
    var box = $('#created-box');
    if (box) box.hidden = true;
    var invBox = $('#invite-created');
    if (invBox) {
      invBox.hidden = true;
      invBox.removeAttribute('data-code');
      invBox.removeAttribute('data-link');
      $('#invite-created-code').textContent = '';
      $('#invite-created-meta').textContent = '';
      var invLink = $('#invite-created-link');
      if (invLink) invLink.value = '';
      var invQr = $('#invite-qr');
      if (invQr) invQr.innerHTML = '';
      var invDl = $('#invite-qr-download');
      if (invDl) { invDl.hidden = true; invDl.removeAttribute('href'); }
    }
    state.lastCreated = [];
    state.selected = {};
    state.announceDirty = false;
    state.audit = [];
    state.keys = [];
    state.creditRequests = [];
    state.overviewHistory = [];
    state.announcement = null;
    state.auditAction = '';
    state.auditActor = '';
    state.auditQuery = '';
    ['#audit-action', '#audit-actor', '#audit-q'].forEach(function (sel) {
      var el = $(sel);
      if (el) el.value = '';
    });
    closeKeyModal();
    closeConfirm(false);
    closePwModal();
    closeMyPwModal();
    closeCreditModal();
    closeExtendModal();
    document.title = 'Admin Console · ' + brandText();
  }

  function showDash() {
    $('#admin-shell').classList.add('dash-on');
    $('#admin-login').hidden = true;
    var app = $('#admin-app');
    app.hidden = false;
    app.style.animation = 'none'; void app.offsetWidth; app.style.animation = '';
  }

  function showLoginErr(msg) {
    $('#admin-login-err').textContent = msg || '';
  }
  function showCreateErr(msg) {
    $('#create-err').textContent = msg || '';
  }
  function showStaffErr(msg) {
    $('#staff-err').textContent = msg || '';
  }
  function showInviteErr(msg) {
    $('#invite-err').textContent = msg || '';
  }
  function showPwErr(msg) {
    $('#pw-err').textContent = msg || '';
  }
  function showMyPwErr(msg) {
    $('#mypw-err').textContent = msg || '';
  }
  function renderDefaultPwWarn() {
    var el = $('#default-pw-warn');
    if (el) el.hidden = !state.defaultPasswordActive;
  }
  function showCreditErr(msg) {
    $('#credit-err').textContent = msg || '';
  }

  function applyProfile(profile, perms) {
    state.profile = profile || null;
    renderDefaultPwWarn();
    var role = (perms && perms.role) || (profile && profile.role) || '';
    state.permissions = Object.assign({
      role: role,
      manageStaff: false,
      viewAllKeys: true,
      createKeys: true,
      manageCredits: role === 'owner',
      useCredits: role === 'reseller'
    }, perms || {});
    if (!state.permissions.manageStaff) state.creditFilter = '';
    var label = roleLabel(role);
    $('#admin-who').textContent = (profile && profile.username) ? profile.username : '—';
    var rb = $('#admin-role');
    rb.textContent = label;
    rb.className = 'role-badge ' + (ROLE_LABEL[role] ? role : '');
    var app = $('#admin-app');
    app.setAttribute('data-view-all', state.permissions.viewAllKeys ? 'true' : 'false');
    app.setAttribute('data-role', role || '');
    $('#staff-section').hidden = !state.permissions.manageStaff;
    $('#invite-section').hidden = !state.permissions.manageStaff;
    $('#credit-section').hidden = !(state.permissions.manageCredits || state.permissions.useCredits);
    $('#announce-section').hidden = !role || role === 'reseller';
    $('#credit-requests-section').hidden = role !== 'owner';
    $('#audit-section').hidden = role !== 'owner';
    $('#btn-backup').hidden = role !== 'owner';
    $('#keys-title').textContent = state.permissions.viewAllKeys ? 'คีย์ทั้งหมด' : 'คีย์ของฉัน';
    document.title = (state.permissions.viewAllKeys ? 'Admin' : 'Reseller') + ' · ' + brandText();
  }

  /* ---------- data ---------- */
  function loadData(initial, silent) {
    var btn = $('#btn-admin-refresh');
    btn.disabled = true;
    btn.classList.add('spin');
    return api('/api/admin/keys').then(function (data) {
      state.defaultPasswordActive = !!data.defaultPasswordActive;
      applyProfile(data.staff, data.permissions);
      state.keys = Array.isArray(data.keys) ? data.keys : [];
      state.overview = data.overview || {};
      state.servers = Array.isArray(data.servers) ? data.servers : [];
      state.defaultServer = data.defaultServer || '';
      state.staffAccounts = Array.isArray(data.staffAccounts) ? data.staffAccounts : [];
      state.roles = Array.isArray(data.roles) && data.roles.length ? data.roles : ROLES.slice();
      state.invites = Array.isArray(data.invites) ? data.invites : [];
      state.inviteRoles = Array.isArray(data.inviteRoles) && data.inviteRoles.length ? data.inviteRoles : ['admin', 'reseller'];
      state.inviteLimits = data.inviteLimits || state.inviteLimits;
      state.plans = Array.isArray(data.plans) ? data.plans : [];
      state.creditHistory = Array.isArray(data.creditHistory) ? data.creditHistory : [];
      state.announcement = data.announcement || null;
      state.creditRequests = Array.isArray(data.creditRequests) ? data.creditRequests : [];
      state.overviewHistory = Array.isArray(data.overviewHistory) ? data.overviewHistory : [];
      if (!findPlan(state.plan)) state.plan = findPlan('30d') ? '30d' : (state.plans[0] ? state.plans[0].id : '');
      var validIds = {};
      state.keys.forEach(function (k) { validIds[k.id] = true; });
      Object.keys(state.selected).forEach(function (id) {
        if (!validIds[id]) delete state.selected[id];
      });
      renderSession(data.sessionExpiresAt);
      renderAll();
      if (state.permissions.role === 'owner') loadAudit();
      else state.audit = [];
      if (!initial && !silent) toast('อัปเดตข้อมูลแล้ว', 'ok');
    }).catch(function (e) {
      if (e && e.status === 401) return;
      if (initial) showLogin();
      toast(errMsg(e), 'bad');
    }).then(function () {
      btn.disabled = false;
      btn.classList.remove('spin');
    });
  }

  function enterDash() {
    showDash();
    loadData(true, true);
  }

  function renderSession(exp) {
    if (!exp) { $('#admin-session-exp').textContent = ''; return; }
    $('#admin-session-exp').textContent = 'เซสชันถึง ' + fmtDate(exp);
  }

  function serverName(id) {
    if (!id) return '-';
    for (var i = 0; i < state.servers.length; i++) {
      if (state.servers[i].id === id) return state.servers[i].name || id;
    }
    return String(id);
  }

  function renderAll() {
    renderOverview();
    renderServers();
    renderOverviewChart();
    renderAnnouncement();
    syncPlanChips();
    renderCreateCost();
    renderCredit();
    renderCreditRequests();
    renderKeys();
    renderInvites();
    renderStaff();
    renderAudit();
  }

  function renderOverview() {
    var o = state.overview || {};
    var k = o.keys || {};
    $('#st-total').textContent = k.total || 0;
    $('#st-active').textContent = k.active || 0;
    $('#st-expired').textContent = k.expired || 0;
    $('#st-revoked').textContent = k.revoked || 0;
    $('#st-sessions').textContent = o.sessions || 0;
  }

  function renderOverviewChart() {
    var sec = $('#overview-history-section');
    var wrap = $('#overview-chart');
    if (!sec || !wrap) return;
    var hist = (state.overviewHistory || []).slice(-120);
    if (!hist.length) {
      sec.hidden = true;
      wrap.innerHTML = '';
      return;
    }
    sec.hidden = false;
    var W = 720, H = 190, L = 38, R = 14, T = 14, B = 26;
    var plotW = W - L - R, plotH = H - T - B;
    var maxVal = 1;
    hist.forEach(function (p) {
      maxVal = Math.max(maxVal, Number(p.total) || 0, Number(p.active) || 0, Number(p.sessions) || 0);
    });
    maxVal = Math.ceil(maxVal / 4) * 4 || 4;
    function xAt(i) { return hist.length === 1 ? L + plotW / 2 : L + (plotW * i) / (hist.length - 1); }
    function yAt(v) { return T + plotH - (plotH * Math.max(0, Number(v) || 0)) / maxVal; }
    function line(key) {
      return hist.map(function (p, i) { return (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(p[key]).toFixed(1); }).join(' ');
    }
    var g = '';
    for (var gi = 0; gi <= 4; gi++) {
      var gy = T + (plotH * gi) / 4;
      var val = Math.round(maxVal * (4 - gi) / 4);
      g += '<line x1="' + L + '" y1="' + gy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + gy.toFixed(1) + '" class="chart-grid"/>' +
        '<text x="' + (L - 7) + '" y="' + (gy + 3).toFixed(1) + '" class="chart-axis" text-anchor="end">' + val + '</text>';
    }
    var area = line('total') + ' L' + xAt(hist.length - 1).toFixed(1) + ' ' + (T + plotH) + ' L' + xAt(0).toFixed(1) + ' ' + (T + plotH) + ' Z';
    var dots = '';
    if (hist.length === 1) {
      ['total', 'active', 'sessions'].forEach(function (key) {
        dots += '<circle cx="' + xAt(0).toFixed(1) + '" cy="' + yAt(hist[0][key]).toFixed(1) + '" r="3" class="chart-dot ' + key + '"/>';
      });
    }
    var first = hist[0], last = hist[hist.length - 1];
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="กราฟแนวโน้มภาพรวมคีย์และเซสชัน">' +
      g +
      '<path d="' + area + '" class="chart-area"/>' +
      '<path d="' + line('total') + '" class="chart-line total"/>' +
      '<path d="' + line('active') + '" class="chart-line active"/>' +
      '<path d="' + line('sessions') + '" class="chart-line sessions"/>' +
      dots +
      '<text x="' + L + '" y="' + (H - 7) + '" class="chart-axis" text-anchor="start">' + esc(fmtDate(first.at)) + '</text>' +
      (hist.length > 1 ? '<text x="' + (W - R) + '" y="' + (H - 7) + '" class="chart-axis" text-anchor="end">' + esc(fmtDate(last.at)) + '</text>' : '') +
    '</svg>';
    wrap.innerHTML = svg;
  }

  /* ---------- downloadable files ---------- */
  function filenameFromDisposition(cd, fallback) {
    var m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd || '');
    if (!m) return fallback || 'download.txt';
    try { return decodeURIComponent(m[1].trim()); } catch (e) { return m[1].trim(); }
  }

  function downloadFile(path, fallbackName) {
    var headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch(apiUrl(path), { headers: headers }).then(function (r) {
      if (!r.ok) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          var err = new Error(data.message || ('http_' + r.status));
          err.status = r.status;
          err.data = data;
          if (r.status === 401) {
            clearSession();
            showLogin();
            toast(MSG.unauthorized, 'bad');
          }
          throw err;
        });
      }
      var name = filenameFromDisposition(r.headers.get('Content-Disposition') || '', fallbackName);
      return r.blob().then(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 1500);
        return name;
      });
    }).catch(function (e) {
      if (!e || e.status !== 401) toast(errMsg(e), 'bad');
      return null;
    });
  }

  function renderServers() {
    var o = state.overview || {};
    var by = o.byServer || {};
    var servers = state.servers.slice();
    if (!servers.length) {
      servers = Object.keys(by).map(function (id) { return { id: id, name: (by[id] && by[id].name) || id }; });
    }
    var html = servers.map(function (s) {
      var b = by[s.id] || { total: 0, active: 0, online: 0 };
      var pct = b.total > 0 ? Math.round((b.active / b.total) * 100) : 0;
      var tags = '';
      if (s.id === state.defaultServer) tags += '<span class="srv-tag blue">ค่าเริ่มต้น</span>';
      if (b.online > 0) tags += '<span class="srv-tag">ออนไลน์ ' + b.online + '</span>';
      var others = b.total - b.active;
      return '<div class="srv-row">' +
        '<span class="srv-badge">' + esc(s.id) + '</span>' +
        '<div class="srv-info">' +
          '<div class="srv-name"><span>' + esc(s.name || s.id) + '</span>' + tags + '</div>' +
          '<div class="srv-bar"><i style="width:' + pct + '%"></i></div>' +
          '<div class="srv-meta">ใช้งานได้ ' + b.active + ' จาก ' + b.total + ' คีย์' + (others > 0 ? ' · ไม่พร้อมใช้ ' + others : '') + '</div>' +
        '</div>' +
        '<div class="srv-count"><b>' + b.total + '</b><span>คีย์</span></div>' +
      '</div>';
    }).join('');
    $('#server-stats').innerHTML = html;
  }

  /* ---------- plans / credit panel ---------- */
  function syncPlanChips() {
    $$('.plan-chip', $('#plan-chips')).forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-plan') === state.plan);
    });
  }

  function renderCreateCost() {
    var el = $('#create-cost');
    if (!el) return;
    var plan = findPlan(state.plan);
    var count = Number($('#in-count').value);
    if (!plan || !Number.isInteger(count) || count < 1) {
      el.className = 'cost-box';
      el.textContent = '—';
      return;
    }
    var cost = creditNum(plan.credits) * count;
    if (state.permissions.useCredits) {
      var bal = balanceOfProfile();
      var rem = bal - cost;
      el.className = 'cost-box' + (rem < 0 ? ' bad' : '');
      el.innerHTML = '<span class="cost-main">' + cost + ' เครดิต</span>' +
        '<span class="cost-sub">คงเหลือ ' + bal + (rem < 0 ? ' · เครดิตไม่พอ' : ' → ' + rem) + '</span>';
    } else {
      var who = state.permissions.role === 'admin' ? 'admin' : (state.permissions.role === 'owner' ? 'owner' : 'บัญชีนี้');
      el.className = 'cost-box free';
      el.innerHTML = '<span class="cost-main">ไม่หักเครดิต</span>' +
        '<span class="cost-sub">' + esc(who) + ' สร้างคีย์ได้ไม่จำกัด</span>';
    }
  }

  function creditReasonLabel(e) {
    var base = CREDIT_REASON[e.reason] || e.reason || 'ปรับเครดิต';
    if (e.reason === 'create' || e.reason === 'extend') {
      var plan = e.planId ? findPlan(e.planId) : null;
      if (plan) base += ' · ' + plan.label;
      else if (e.planId) base += ' · ' + e.planId;
    }
    return base;
  }

  var CREDIT_REQ_STATUS = {
    pending: { cls: 'amber', label: 'รอตรวจสอบ' },
    approved: { cls: 'green', label: 'อนุมัติแล้ว' },
    rejected: { cls: 'red', label: 'ปฏิเสธ' }
  };

  function renderCredit() {
    var isOwner = !!state.permissions.manageCredits;
    var isReseller = !!state.permissions.useCredits;
    renderCreditRequestBox();
    if (!isOwner && !isReseller) return;

    $('#credit-title').textContent = isReseller ? 'เครดิตของฉันและแพ็กเกจ' : 'เครดิตและแพ็กเกจ';
    $('#credit-desc').textContent = isReseller
      ? 'ใช้เครดิตสร้างหรือต่ออายุคีย์ตามแพ็กเกจ · เครดิตไม่พอจะไม่สามารถสร้างคีย์ได้'
      : 'อัตราแลกเปลี่ยนเครดิต · เติม/หักเครดิตให้ทีมงานได้จากตารางทีมงานด้านล่าง';

    var balLabel = $('#credit-wallet-lbl');
    var balEl = $('#credit-balance');
    var balNote = $('#credit-wallet-note');
    if (isReseller) {
      balLabel.textContent = 'เครดิตคงเหลือของคุณ';
      balEl.textContent = balanceOfProfile();
      balNote.textContent = 'เครดิตใช้สร้าง/ต่ออายุคีย์ · ตรวจสอบรายการได้จากประวัติด้านล่าง';
    } else {
      var total = 0;
      (state.staffAccounts || []).forEach(function (s) { total += creditNum(s.credits); });
      balLabel.textContent = 'เครดิตในระบบ (ทุกบัญชี)';
      balEl.textContent = total;
      balNote.textContent = 'owner/admin สร้างคีย์ได้ไม่จำกัด · reseller ใช้เครดิตตามแพ็กเกจ';
    }

    $('#credit-plans').innerHTML = state.plans.map(function (p) {
      return '<div class="cp-row">' +
        '<span class="cp-name">' + esc(p.label) + '</span>' +
        '<span class="cp-credit"><b>' + creditNum(p.credits) + '</b> เครดิต</span>' +
      '</div>';
    }).join('');

    var filterWrap = $('#credit-filter-wrap');
    var filterSel = $('#credit-filter');
    if (isOwner) {
      filterWrap.hidden = false;
      var opts = '<option value="">ทุกบัญชี</option>';
      (state.staffAccounts || []).forEach(function (s) {
        opts += '<option value="' + esc(s.username) + '">' + esc(s.username) + ' · ' + esc(roleLabel(s.role)) + '</option>';
      });
      filterSel.innerHTML = opts;
      if (state.creditFilter && !(state.staffAccounts || []).some(function (s) { return s.username === state.creditFilter; })) {
        state.creditFilter = '';
      }
      filterSel.value = state.creditFilter;
    } else {
      filterWrap.hidden = true;
    }

    $$('.cond-credit-user').forEach(function (th) { th.hidden = !isOwner; });

    var hist = (state.creditHistory || []).slice();
    if (isOwner && state.creditFilter) {
      hist = hist.filter(function (e) { return e.username === state.creditFilter; });
    } else if (!isOwner) {
      hist = hist.filter(function (e) { return e.username === (state.profile && state.profile.username); });
    }
    hist.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });

    $('#credit-history-sub').textContent = hist.length
      ? 'ล่าสุด ' + hist.length + ' รายการ' + (isOwner ? (state.creditFilter ? ' · ' + state.creditFilter : ' · ทุกบัญชี') : '')
      : 'ยังไม่มีรายการ';

    var wrap = $('#credit-history-wrap');
    var empty = $('#credit-empty');
    var body = $('#credit-history-body');
    if (!hist.length) {
      body.innerHTML = '';
      wrap.hidden = true;
      empty.hidden = false;
      empty.innerHTML = isOwner
        ? 'ยังไม่มีประวัติเครดิต<br>เติมเครดิตให้ทีมงานได้จากตารางทีมงานด้านล่าง'
        : 'ยังไม่มีประวัติเครดิต<br>สร้างคีย์เพื่อเริ่มใช้เครดิต';
      return;
    }
    wrap.hidden = false;
    empty.hidden = true;
    body.innerHTML = hist.map(function (e) {
      var d = Number(e.delta) || 0;
      var meta = [];
      if (e.count && e.count > 1) meta.push('×' + e.count + ' คีย์');
      if (e.note) meta.push(e.note);
      if (isOwner && e.by) meta.push('โดย ' + e.by);
      var reasonHtml = '<div class="cell-strong">' + esc(creditReasonLabel(e)) + '</div>' +
        (meta.length ? '<div class="cell-sub credit-sub">' + esc(meta.join(' · ')) + '</div>' : '');
      var userCell = isOwner
        ? '<td data-label="บัญชี"><div class="cell-val"><div class="cell-strong mono">' + esc(e.username) + '</div></div></td>'
        : '';
      return '<tr>' +
        '<td data-label="เวลา"><div class="cell-val"><div class="cell-strong mono">' + esc(fmtDate(e.at)) + '</div></div></td>' +
        userCell +
        '<td data-label="รายการ"><div class="cell-val">' + reasonHtml + '</div></td>' +
        '<td class="ta-r" data-label="เครดิต"><div class="cell-val"><span class="credit-delta ' + (d > 0 ? 'plus' : 'minus') + '">' + (d > 0 ? '+' : '') + d + '</span></div></td>' +
        '<td class="ta-r" data-label="คงเหลือ"><div class="cell-val"><span class="cell-strong mono">' + creditNum(e.balanceAfter) + '</span></div></td>' +
      '</tr>';
    }).join('');
  }

  function creditReqStatus(r) {
    return CREDIT_REQ_STATUS[r && r.status] || CREDIT_REQ_STATUS.pending;
  }

  function renderCreditRequestBox() {
    var box = $('#credit-request-box');
    if (!box) return;
    var isReseller = state.permissions.role === 'reseller' && !!state.permissions.useCredits;
    box.hidden = !isReseller;
    if (!isReseller) return;
    var mine = (state.creditRequests || []).slice(0, 20);
    var wrap = $('#credit-request-mine');
    if (!wrap) return;
    if (!mine.length) {
      wrap.innerHTML = '<p class="cr-empty">ยังไม่มีคำขอเติมเครดิต</p>';
      return;
    }
    wrap.innerHTML = mine.map(function (r) {
      var st = creditReqStatus(r);
      var meta = ['ส่งเมื่อ ' + fmtDate(r.createdAt)];
      if (r.note) meta.push(r.note);
      if (r.status !== 'pending' && r.reviewedAt) meta.push('ตรวจโดย ' + (r.reviewedBy || '-') + ' · ' + fmtDate(r.reviewedAt));
      return '<div class="cr-item">' +
        '<div class="cr-item-top">' +
          '<b class="mono">+' + creditNum(r.amount) + '</b>' +
          '<span class="pill ' + st.cls + '"><span class="pd"></span>' + st.label + '</span>' +
        '</div>' +
        '<div class="cell-sub cr-item-meta">' + esc(meta.join(' · ')) + '</div>' +
        (r.reviewNote ? '<div class="cell-sub cr-item-meta">หมายเหตุ: ' + esc(r.reviewNote) + '</div>' : '') +
      '</div>';
    }).join('');
  }

  function renderCreditRequests() {
    var sec = $('#credit-requests-section');
    if (!sec) return;
    var isOwner = state.permissions.role === 'owner';
    sec.hidden = !isOwner;
    if (!isOwner) return;
    var list = state.creditRequests || [];
    var body = $('#credit-requests-body');
    var wrap = $('#credit-requests-wrap');
    var empty = $('#credit-requests-empty');
    if (!list.length) {
      body.innerHTML = '';
      wrap.hidden = true;
      empty.hidden = false;
      empty.innerHTML = 'ยังไม่มีคำขอเติมเครดิตจากตัวแทนขาย';
      return;
    }
    wrap.hidden = false;
    empty.hidden = true;
    body.innerHTML = list.map(function (r) {
      var st = creditReqStatus(r);
      var actions = '';
      if (r.status === 'pending') {
        actions = '<button type="button" class="btn-mini ok" data-cr-act="approve" data-id="' + esc(r.id) + '" data-amount="' + esc(r.amount) + '" data-user="' + esc(r.username) + '">อนุมัติ</button>' +
          '<button type="button" class="btn-mini danger" data-cr-act="reject" data-id="' + esc(r.id) + '" data-user="' + esc(r.username) + '">ปฏิเสธ</button>';
      } else {
        actions = '<span class="cell-sub">ตรวจแล้ว' + (r.reviewedBy ? ' โดย ' + esc(r.reviewedBy) : '') + '</span>';
      }
      var reviewInfo = (r.status !== 'pending' && r.reviewedAt)
        ? '<div class="cell-sub">' + esc(fmtDate(r.reviewedAt)) + (r.reviewedBy ? ' · ' + esc(r.reviewedBy) : '') + '</div>'
        : '';
      return '<tr data-credit-req-id="' + esc(r.id) + '">' +
        '<td data-label="บัญชี"><div class="cell-val"><div class="cell-strong mono">' + esc(r.username) + '</div></div></td>' +
        '<td class="ta-r" data-label="จำนวน"><div class="cell-val"><span class="credit-delta plus">+' + creditNum(r.amount) + '</span></div></td>' +
        '<td data-label="โน้ต"><div class="cell-val"><div class="cell-sub cr-note">' + esc(r.note || '-') + '</div></div></td>' +
        '<td data-label="สถานะ"><div class="cell-val"><span class="pill ' + st.cls + '"><span class="pd"></span>' + st.label + '</span>' +
          (r.reviewNote ? '<div class="cell-sub">' + esc(r.reviewNote) + '</div>' : '') + '</div></td>' +
        '<td data-label="ส่งเมื่อ"><div class="cell-val"><div class="cell-strong mono">' + esc(fmtDate(r.createdAt)) + '</div>' + reviewInfo + '</div></td>' +
        '<td class="cell-actions ta-r" data-label="จัดการ"><div class="cell-val"><div class="row-actions">' + actions + '</div></div></td>' +
      '</tr>';
    }).join('');
  }

  /* ---------- announcement editor ---------- */
  function updateAnnouncePreview() {
    var el = $('#announce-preview');
    if (!el) return;
    var text = ($('#announce-text').value || '').trim();
    var level = $('#announce-level').value || 'info';
    var active = $('#announce-active').checked;
    if (!text) {
      el.className = 'announce-preview announce-preview-none';
      el.textContent = 'ยังไม่มีข้อความประกาศ';
      return;
    }
    el.className = 'announce-preview level-' + level + (active ? '' : ' off');
    el.innerHTML = '<span class="ap-ico">' + icon('megaphone', 15) + '</span><span>' + esc(text) +
      (active ? '' : ' <em>(ปิดใช้งานอยู่)</em>') + '</span>';
  }

  function renderAnnouncement() {
    if (!$('#announce-section')) return;
    if (!state.announceDirty) {
      var a = state.announcement || {};
      $('#announce-text').value = a.message || '';
      $('#announce-level').value = ['info', 'success', 'warn', 'danger'].indexOf(a.level) >= 0 ? a.level : 'info';
      $('#announce-active').checked = a.active !== false;
      $('#announce-expires').value = a.expiresAt ? toLocalInput(a.expiresAt) : '';
    }
    updateAnnouncePreview();
  }

  function saveAnnouncement(payload, btn, doneMsg) {
    var errEl = $('#announce-err');
    if (errEl) errEl.textContent = '';
    if (btn) btn.disabled = true;
    return api('/api/admin/announcement', 'POST', payload).then(function (res) {
      state.announcement = res.announcement || null;
      state.announceDirty = false;
      renderAnnouncement();
      toast(doneMsg || (state.announcement ? 'บันทึกประกาศแล้ว' : 'ลบประกาศแล้ว'), 'ok');
      return res;
    }).catch(function (e) {
      if (!e || e.status !== 401) {
        if (errEl) errEl.textContent = errMsg(e);
      }
    }).then(function () {
      if (btn) btn.disabled = false;
    });
  }

  /* ---------- keys ---------- */
  function filteredKeys() {
    var q = state.query.trim().toLowerCase();
    var list = state.keys.filter(function (k) {
      if (state.filter !== 'all' && k.status !== state.filter) return false;
      if (!q) return true;
      var hay = [k.masked, k.note, k.server, serverName(k.server), k.id, k.status, k.createdBy].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    var statusRank = { active: 0, expired: 1, revoked: 2 };
    var sort = state.sort || 'newest';
    list.sort(function (a, b) {
      if (sort === 'oldest') return (a.createdAt || 0) - (b.createdAt || 0);
      if (sort === 'expires-asc') return (a.expiresAt || 0) - (b.expiresAt || 0);
      if (sort === 'expires-desc') return (b.expiresAt || 0) - (a.expiresAt || 0);
      if (sort === 'status') {
        var sr = (statusRank[a.status] == null ? 9 : statusRank[a.status]) - (statusRank[b.status] == null ? 9 : statusRank[b.status]);
        if (sr) return sr;
        return (b.expiresAt || 0) - (a.expiresAt || 0);
      }
      if (sort === 'note') {
        return String(a.note || '').localeCompare(String(b.note || ''), 'th');
      }
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    return list;
  }

  function selectedKeyIds() {
    var existing = {};
    state.keys.forEach(function (k) { existing[k.id] = true; });
    return Object.keys(state.selected).filter(function (id) { return !!state.selected[id] && existing[id]; });
  }

  function syncKeySelectAll(list) {
    var el = $('#keys-select-all');
    if (!el) return;
    var items = list || filteredKeys();
    if (!items.length) {
      el.checked = false;
      el.indeterminate = false;
      el.disabled = true;
      return;
    }
    el.disabled = false;
    var picked = 0;
    items.forEach(function (k) { if (state.selected[k.id]) picked++; });
    el.checked = picked === items.length;
    el.indeterminate = picked > 0 && picked < items.length;
  }

  function renderBulkBar(list) {
    var bar = $('#keys-bulk-bar');
    if (!bar) return;
    var ids = selectedKeyIds();
    bar.hidden = !ids.length;
    var cnt = $('#keys-bulk-count');
    if (cnt) cnt.textContent = 'เลือก ' + ids.length + ' คีย์';
    var sel = $('#bulk-plan');
    if (sel && state.plans.length) {
      var cur = sel.value;
      var sig = state.plans.map(function (p) { return p.id; }).join(',');
      if (sel.getAttribute('data-sig') !== sig) {
        sel.innerHTML = state.plans.map(function (p) {
          return '<option value="' + esc(p.id) + '">' + esc(p.label) + ' · ' + creditNum(p.credits) + ' เครดิต</option>';
        }).join('');
        sel.setAttribute('data-sig', sig);
        var preferred = findPlan('30d') ? '30d' : (state.plans[0] ? state.plans[0].id : '');
        if (preferred) sel.value = preferred;
      } else if (cur && findPlan(cur)) {
        sel.value = cur;
      }
    }
    var pick = list || filteredKeys();
    syncKeySelectAll(pick);
  }

  function remainInfo(k) {
    if (k.status === 'revoked') return { text: 'ถูกเพิกถอน', cls: 'bad' };
    if (Date.now() >= k.expiresAt) return { text: 'หมดอายุแล้ว', cls: 'bad' };
    var ms = k.expiresAt - Date.now();
    if (ms < DAY_MS) {
      var hours = Math.max(1, Math.ceil(ms / HOUR_MS));
      return { text: 'เหลือ ' + hours + ' ชั่วโมง', cls: hours <= 6 ? 'warn' : 'good' };
    }
    var days = Math.ceil(ms / DAY_MS);
    return { text: 'เหลือ ' + days + ' วัน', cls: days <= 3 ? 'warn' : 'good' };
  }

  function rowHTML(k) {
    var statusMap = {
      active: { cls: 'green', text: 'ใช้งานได้' },
      expired: { cls: 'amber', text: 'หมดอายุ' },
      revoked: { cls: 'red', text: 'เพิกถอน' }
    };
    var st = statusMap[k.status] || statusMap.expired;
    var rem = remainInfo(k);
    var srv = serverName(k.server || '-');
    var feat = k.featuresCount
      ? '<span class="mini-pill accent">' + k.featuresCount + ' เปิดใช้</span>'
      : '<span class="mini-pill">ค่าเริ่มต้น</span>';
    var sess = k.sessions ? '<div class="cell-sub good">' + k.sessions + ' ออนไลน์</div>' : '';
    var kp = k.planId ? findPlan(k.planId) : null;
    var planLine = k.planId
      ? '<div class="cell-sub">แพ็กเกจ ' + esc(kp ? kp.short : k.planId) + '</div>'
      : '';
    var happ = k.happUsed
      ? '<span class="happ on"><i></i>' + (k.connected ? 'เชื่อมต่อ' : 'ใช้แล้ว') + '</span>'
      : '<span class="happ"><i></i>ยังไม่ใช้</span>';
    var actions = '<button type="button" class="btn-mini" data-act="detail" data-id="' + esc(k.id) + '" title="ดูรายละเอียดและเซสชัน">รายละเอียด</button>' +
      '<button type="button" class="btn-mini ok" data-act="extend" data-id="' + esc(k.id) + '" title="ต่ออายุคีย์">ต่ออายุ</button>';
    if (k.revoked) {
      actions += '<button type="button" class="btn-mini" data-act="unrevoke" data-id="' + esc(k.id) + '">คืนสิทธิ์</button>';
    } else {
      actions += '<button type="button" class="btn-mini warn" data-act="revoke" data-id="' + esc(k.id) + '">เพิกถอน</button>';
    }
    actions += '<button type="button" class="btn-mini danger" data-act="remove" data-id="' + esc(k.id) + '">ลบ</button>';

    var creator = state.permissions.viewAllKeys
      ? '<td class="cond-viewall" data-label="สร้างโดย"><div class="cell-val"><div class="cell-strong mono">' + esc(k.createdBy || '-') + '</div></div></td>'
      : '';
    var checked = !!state.selected[k.id];

    return '<tr data-id="' + esc(k.id) + '"' + (checked ? ' class="sel"' : '') + '>' +
      '<td class="cell-check" data-label="เลือก"><div class="cell-val">' +
        '<input type="checkbox" class="key-check" data-key-check="' + esc(k.id) + '"' + (checked ? ' checked' : '') +
        ' aria-label="เลือกคีย์ ' + esc(k.masked) + '"></div></td>' +
      '<td class="cell-key" data-label="คีย์"><div class="cell-val">' +
        '<div class="k-main mono">' + esc(k.masked) + '</div>' +
        (k.note ? '<div class="k-note">' + esc(k.note) + '</div>' : '') +
      '</div></td>' +
      creator +
      '<td data-label="สถานะ"><div class="cell-val"><span class="pill ' + st.cls + '"><span class="pd"></span>' + st.text + '</span></div></td>' +
      '<td data-label="หมดอายุ"><div class="cell-val">' +
        '<div class="cell-strong mono">' + fmtDate(k.expiresAt) + '</div>' +
        '<div class="cell-sub ' + rem.cls + '">' + rem.text + '</div>' +
        planLine +
      '</div></td>' +
      '<td data-label="เซิร์ฟเวอร์"><div class="cell-val">' +
        '<div class="cell-strong">' + esc(srv) + '</div>' +
        '<div class="cell-sub mono">' + esc(k.server || '-') + '</div>' +
      '</div></td>' +
      '<td data-label="เปิดใช้"><div class="cell-val">' + feat + sess + '</div></td>' +
      '<td data-label="Happ"><div class="cell-val">' + happ + '</div></td>' +
      '<td class="cell-actions ta-r" data-label="จัดการ"><div class="cell-val"><div class="row-actions">' + actions + '</div></div></td>' +
    '</tr>';
  }

  function updateKeysSummary(list) {
    var items = list || filteredKeys();
    var total = state.keys.length;
    var scopeText = state.permissions.viewAllKeys ? 'ทุกบัญชี' : 'เฉพาะคีย์ที่คุณสร้าง';
    var picked = selectedKeyIds().length;
    $('#keys-summary').textContent = 'แสดง ' + items.length + ' จาก ' + total + ' คีย์ · ' + scopeText +
      (picked ? ' · เลือกไว้ ' + picked + ' คีย์' : '') + ' · คลิกเลือกหลายคีย์เพื่อจัดการพร้อมกันได้';
  }

  function renderKeys() {
    var list = filteredKeys();
    var total = state.keys.length;
    updateKeysSummary(list);
    var body = $('#keys-body');
    var empty = $('#keys-empty');
    var wrap = $('#keys-table-wrap');
    if (!list.length) {
      body.innerHTML = '';
      wrap.hidden = true;
      empty.hidden = false;
      renderBulkBar(list);
      if (total === 0) {
        empty.innerHTML = state.permissions.viewAllKeys
          ? 'ยังไม่มีคีย์ในระบบ<br>สร้างคีย์แรกได้จากฟอร์มด้านบน'
          : 'คุณยังไม่มีคีย์<br>สร้างคีย์แรกได้จากฟอร์มด้านบน';
      } else {
        empty.innerHTML = 'ไม่พบคีย์ที่ตรงกับเงื่อนไขการค้นหา';
      }
      return;
    }
    wrap.hidden = false;
    empty.hidden = true;
    body.innerHTML = list.map(rowHTML).join('');
    renderBulkBar(list);
  }

  /* ---------- invite codes (owner only) ---------- */
  var INVITE_STATUS = {
    active: { label: 'ใช้งานได้', cls: 'green' },
    disabled: { label: 'ปิดใช้งาน', cls: 'red' },
    expired: { label: 'หมดอายุ', cls: 'amber' },
    used: { label: 'ใช้ครบแล้ว', cls: 'amber' },
    invalid: { label: 'ไม่ถูกต้อง', cls: 'red' }
  };

  function findInvite(id) {
    for (var i = 0; i < state.invites.length; i++) {
      if (state.invites[i].id === id) return state.invites[i];
    }
    return null;
  }

  function inviteRoleLabel(role) {
    return role === 'admin' ? 'admin · ทุกคีย์' : 'reseller · คีย์ตัวเอง';
  }

  function inviteRowHTML(inv) {
    var st = INVITE_STATUS[inv.status] || INVITE_STATUS.invalid;
    var expiry = inv.expiresAt ? fmtDate(inv.expiresAt) : 'ไม่หมดอายุ';
    var uses = (inv.uses || 0) + ' / ' + (inv.maxUses || 0);
    var actions = '';
    if (inv.status === 'disabled') {
      actions += '<button type="button" class="btn-mini ok" data-invite-act="enable" data-id="' + esc(inv.id) + '">เปิดใช้</button>';
    } else {
      actions += '<button type="button" class="btn-mini warn" data-invite-act="disable" data-id="' + esc(inv.id) + '">ปิดใช้</button>';
    }
    actions += '<button type="button" class="btn-mini danger" data-invite-act="remove" data-id="' + esc(inv.id) + '">ลบ</button>';
    return '<tr data-invite-id="' + esc(inv.id) + '">' +
      '<td class="cell-key" data-label="โค้ด"><div class="cell-val">' +
        '<div class="k-main mono">' + esc(inv.masked || '—') + '</div>' +
        (inv.note ? '<div class="k-note">' + esc(inv.note) + '</div>' : '') +
        '<div class="cell-sub">สร้างโดย ' + esc(inv.createdBy || '-') + '</div>' +
      '</div></td>' +
      '<td data-label="สิทธิ์"><div class="cell-val">' +
        '<div class="cell-strong">' + esc(roleLabel(inv.role)) + '</div>' +
        '<div class="cell-sub">' + esc(inviteRoleLabel(inv.role)) + '</div>' +
      '</div></td>' +
      '<td class="ta-r" data-label="เครดิต"><div class="cell-val"><div class="cell-strong mono credit-amount">' + creditNum(inv.credits) + '</div></div></td>' +
      '<td data-label="ใช้แล้ว"><div class="cell-val"><div class="cell-strong mono">' + esc(uses) + '</div>' +
        '<div class="cell-sub">เหลือ ' + Math.max(0, Number(inv.remaining) || 0) + ' ครั้ง</div></div></td>' +
      '<td data-label="หมดอายุ"><div class="cell-val"><div class="cell-strong mono">' + esc(expiry) + '</div></div></td>' +
      '<td data-label="สถานะ"><div class="cell-val"><span class="pill ' + st.cls + '"><span class="pd"></span>' + st.label + '</span></div></td>' +
      '<td class="cell-actions ta-r" data-label="จัดการ"><div class="cell-val"><div class="row-actions">' + actions + '</div></div></td>' +
    '</tr>';
  }

  function renderInvites() {
    if (!state.permissions.manageStaff) return;
    var list = state.invites || [];
    var body = $('#invite-body');
    var wrap = $('#invite-table-wrap');
    var empty = $('#invite-empty');
    if (!list.length) {
      body.innerHTML = '';
      wrap.hidden = true;
      empty.hidden = false;
      empty.innerHTML = 'ยังไม่มีโค้ดสมัคร<br>สร้างโค้ดแรกจากฟอร์มด้านบน แล้วส่งให้ผู้สมัคร';
      return;
    }
    wrap.hidden = false;
    empty.hidden = true;
    body.innerHTML = list.map(inviteRowHTML).join('');
  }

  /* ---------- staff (owner only) ---------- */
  function findStaff(id) {
    for (var i = 0; i < state.staffAccounts.length; i++) {
      if (state.staffAccounts[i].id === id) return state.staffAccounts[i];
    }
    return null;
  }

  function staffRowHTML(s) {
    var self = !!(state.profile && state.profile.id === s.id);
    var roles = state.roles.length ? state.roles : ROLES;
    var options = roles.map(function (r) {
      return '<option value="' + esc(r) + '"' + (r === s.role ? ' selected' : '') + '>' +
        esc(r) + ' · ' + esc(roleLabel(r)) + '</option>';
    }).join('');
    var roleSelect = '<select class="inp select-inp role-inline" data-role-select="' + esc(s.id) + '" aria-label="เปลี่ยนสิทธิ์ ' + esc(s.username) + '">' + options + '</select>';
    var last = s.lastLoginAt ? fmtDate(s.lastLoginAt) : 'ยังไม่เคยเข้า';
    var statusPill = s.disabled
      ? '<span class="pill red"><span class="pd"></span>ระงับแล้ว</span>'
      : '<span class="pill green"><span class="pd"></span>ใช้งานได้</span>';
    var actions = '<button type="button" class="btn-mini" data-staff-act="password" data-id="' + esc(s.id) + '">ตั้งรหัสใหม่</button>';
    if (self) {
      actions += '<button type="button" class="btn-mini" disabled title="ไม่สามารถระงับบัญชีตัวเองได้">ระงับ</button>';
      actions += '<button type="button" class="btn-mini" disabled title="ไม่สามารถลบบัญชีตัวเองได้">ลบ</button>';
    } else {
      actions += s.disabled
        ? '<button type="button" class="btn-mini ok" data-staff-act="enable" data-id="' + esc(s.id) + '">เปิดใช้</button>'
        : '<button type="button" class="btn-mini warn" data-staff-act="disable" data-id="' + esc(s.id) + '">ระงับ</button>';
      actions += '<button type="button" class="btn-mini danger" data-staff-act="remove" data-id="' + esc(s.id) + '">ลบ</button>';
    }
    return '<tr data-staff-id="' + esc(s.id) + '">' +
      '<td class="cell-key" data-label="บัญชี"><div class="cell-val">' +
        '<div class="k-main mono">' + esc(s.username) +
          (self ? ' <span class="self-tag">คุณ</span>' : '') +
          (s.source === 'invite' ? ' <span class="self-tag">invite</span>' : '') + '</div>' +
        (s.email ? '<div class="k-note mono">' + esc(s.email) + '</div>' : '') +
        (s.note ? '<div class="k-note">' + esc(s.note) + '</div>' : '') +
        '<div class="cell-sub">สร้างโดย ' + esc(s.createdBy || 'system') + '</div>' +
      '</div></td>' +
      '<td data-label="สิทธิ์"><div class="cell-val">' +
        '<div class="role-select-wrap">' + roleSelect + '</div>' +
        '<div class="cell-sub">' + esc(ROLE_DESC[s.role] || '') + '</div>' +
      '</div></td>' +
      '<td data-label="คีย์"><div class="cell-val">' +
        '<div class="cell-strong mono">' + (s.keysActive || 0) + ' / ' + (s.keysTotal || 0) + '</div>' +
        '<div class="cell-sub">ใช้งาน / ทั้งหมด</div>' +
      '</div></td>' +
      '<td data-label="เครดิต"><div class="cell-val">' +
        '<div class="cell-strong mono credit-amount">' + creditNum(s.credits) + '</div>' +
        '<button type="button" class="btn-mini credit-btn" data-staff-act="credit" data-id="' + esc(s.id) + '" title="เติม/หักเครดิต ' + esc(s.username) + '">จัดการเครดิต</button>' +
      '</div></td>' +
      '<td data-label="สถานะ"><div class="cell-val">' + statusPill + '</div></td>' +
      '<td data-label="เข้าใช้ล่าสุด"><div class="cell-val"><div class="cell-strong mono">' + esc(last) + '</div></div></td>' +
      '<td class="cell-actions ta-r" data-label="จัดการ"><div class="cell-val"><div class="row-actions">' + actions + '</div></div></td>' +
    '</tr>';
  }

  function renderStaff() {
    if (!state.permissions.manageStaff) return;
    var list = state.staffAccounts || [];
    var body = $('#staff-body');
    var wrap = $('#staff-table-wrap');
    var empty = $('#staff-empty');
    if (!list.length) {
      body.innerHTML = '';
      wrap.hidden = true;
      empty.hidden = false;
      empty.innerHTML = 'ยังไม่มีบัญชีทีมงาน';
      return;
    }
    wrap.hidden = false;
    empty.hidden = true;
    body.innerHTML = list.map(staffRowHTML).join('');
  }

  /* ---------- key detail modal ---------- */
  function featureInfo(id) {
    if (!featureInfoCache) {
      featureInfoCache = {};
      var fs = window.RXM_FEATURES || {};
      Object.keys(fs).forEach(function (tab) {
        (fs[tab] || []).forEach(function (b) {
          if (b.type === 'row') {
            featureInfoCache[b.id] = { label: b.label, tab: tab, kind: 'bool', def: false };
          } else if (b.type === 'grid') {
            (b.items || []).forEach(function (it) {
              featureInfoCache[it.id] = { label: it.label, tab: tab, kind: 'bool', def: false };
            });
          } else if (b.type === 'select') {
            featureInfoCache[b.id] = { label: b.label, tab: tab, kind: 'select', def: b.value };
          } else if (b.type === 'range') {
            featureInfoCache[b.id] = { label: b.label, tab: tab, kind: 'range', def: Number(b.value), unit: b.unit || '' };
          }
        });
      });
    }
    return featureInfoCache[id] || null;
  }

  function closeKeyModal() {
    var modal = $('#key-modal');
    if (!modal) return;
    modal.hidden = true;
    detailTargetId = '';
    detailFeatures = null;
    var err = $('#key-detail-err');
    if (err) err.textContent = '';
  }

  function renderKeyDetail(data) {
    data = data || {};
    var k = data.key || {};
    var sessions = Array.isArray(data.sessions) ? data.sessions : [];
    if (data.features) detailFeatures = data.features;
    var features = detailFeatures || {};
    var enabled = Array.isArray(k.featuresEnabled) ? k.featuresEnabled : [];
    var statusMap = {
      active: { cls: 'green', text: 'ใช้งานได้' },
      expired: { cls: 'amber', text: 'หมดอายุ' },
      revoked: { cls: 'red', text: 'เพิกถอน' }
    };
    var st = statusMap[k.status] || statusMap.expired;
    var kp = k.planId ? findPlan(k.planId) : null;
    var title = $('#key-modal-title');
    if (title) title.textContent = 'รายละเอียดคีย์ ' + (k.masked || '');

    function item(label, valueHTML, full) {
      return '<div class="kd-item' + (full ? ' kd-full' : '') + '">' +
        '<div class="kd-lbl">' + esc(label) + '</div>' +
        '<div class="kd-val">' + valueHTML + '</div></div>';
    }
    var bodyHTML =
      item('คีย์', '<span class="mono">' + esc(k.masked || '-') + '</span>') +
      item('สถานะ', '<span class="pill ' + st.cls + '"><span class="pd"></span>' + st.text + '</span>') +
      item('ID', '<span class="mono kd-break">' + esc(k.id || '-') + '</span>', true) +
      item('สร้างโดย', esc(k.createdBy || '-')) +
      item('แพ็กเกจ', esc(k.planId ? (kp ? kp.label : k.planId) : 'กำหนดเอง')) +
      item('เซิร์ฟเวอร์', esc(serverName(k.server || '-')) + ' <span class="cell-sub mono">(' + esc(k.server || '-') + ')</span>') +
      item('Happ', k.happUsed ? '<span class="happ ' + (k.connected ? 'on' : '') + '"><i></i>' + (k.connected ? 'เชื่อมต่อ' : 'ใช้แล้ว') + '</span>' : '<span class="happ"><i></i>ยังไม่ใช้</span>') +
      item('สร้างเมื่อ', esc(fmtDate(k.createdAt))) +
      item('หมดอายุ', esc(fmtDate(k.expiresAt))) +
      item('เข้าใช้ล่าสุด', esc(k.lastLoginAt ? fmtDate(k.lastLoginAt) : 'ยังไม่เคยเข้า')) +
      item('ซิงก์ล่าสุด', esc(k.lastConfigAt ? fmtDate(k.lastConfigAt) : 'ยังไม่เคยซิงก์')) +
      item('โน้ต', k.note ? esc(k.note) : '<span class="cell-sub">-</span>', true);
    $('#key-detail-body').innerHTML = bodyHTML;

    var featCount = $('#key-detail-feat-count');
    if (featCount) featCount.textContent = enabled.length ? enabled.length + ' ฟีเจอร์' : 'ค่าเริ่มต้นทั้งหมด';
    var featWrap = $('#key-detail-features');
    if (!enabled.length) {
      featWrap.innerHTML = '<span class="cell-sub kd-empty">คีย์นี้ใช้ค่าฟีเจอร์เริ่มต้นทั้งหมด</span>';
    } else {
      featWrap.innerHTML = enabled.map(function (id) {
        var info = featureInfo(id);
        var label = info ? info.label : id;
        var val = features[id];
        var suffix = '';
        if (info && info.kind === 'select') suffix = ': ' + String(val == null ? info.def : val);
        else if (info && info.kind === 'range') suffix = ': ' + String(val == null ? info.def : val) + (info.unit ? ' ' + info.unit : '');
        return '<span class="kd-feat" title="' + esc((info && info.tab ? info.tab.toUpperCase() + ' · ' : '') + id) + '">' +
          esc(label + suffix) + '</span>';
      }).join('');
    }

    var sessWrap = $('#key-detail-sessions');
    if (!sessions.length) {
      sessWrap.innerHTML = '<span class="cell-sub kd-empty">ไม่มีเซสชันออนไลน์</span>';
    } else {
      sessWrap.innerHTML = sessions.map(function (s) {
        var sid = String(s.id || '');
        return '<div class="kd-session">' +
          '<div class="kd-session-info">' +
            '<div class="cell-strong mono">' + esc(sid.slice(0, 16)) + (sid.length > 16 ? '…' : '') + '</div>' +
            '<div class="cell-sub">เข้าเมื่อ ' + esc(fmtDate(s.createdAt)) + ' · หมดอายุ ' + esc(fmtDate(s.expiresAt)) + '</div>' +
          '</div>' +
          '<button type="button" class="btn-mini danger" data-kill-session="' + esc(sid) + '">ตัดเซสชัน</button>' +
        '</div>';
      }).join('');
    }
    var killAll = $('#key-kill-all');
    if (killAll) killAll.disabled = !sessions.length;
  }

  function openKeyDetail(id) {
    detailTargetId = id;
    detailFeatures = null;
    var modal = $('#key-modal');
    if (!modal) return;
    $('#key-detail-err').textContent = '';
    $('#key-detail-body').innerHTML = '<span class="cell-sub kd-empty">กำลังโหลดรายละเอียด...</span>';
    $('#key-detail-features').innerHTML = '';
    $('#key-detail-sessions').innerHTML = '';
    $('#key-detail-feat-count').textContent = '';
    $('#key-kill-all').disabled = true;
    modal.hidden = false;
    api('/api/admin/keys/detail?id=' + encodeURIComponent(id)).then(function (res) {
      if (detailTargetId !== id) return;
      renderKeyDetail(res);
    }).catch(function (e) {
      if (!e || e.status === 401) return;
      $('#key-detail-body').innerHTML = '';
      $('#key-detail-err').textContent = errMsg(e);
    });
  }

  function killSessions(sessionId, btn) {
    if (!detailTargetId) return;
    confirmDialog(
      sessionId
        ? 'ตัดเซสชันที่เลือกออกจากคีย์นี้?\nผู้ใช้จะถูกบังคับให้เข้าสู่ระบบใหม่'
        : 'ตัดเซสชันออนไลน์ทั้งหมดของคีย์นี้?\nผู้ใช้ทุกคนที่ล็อกอินด้วยคีย์นี้จะถูกบังคับให้เข้าสู่ระบบใหม่',
      sessionId ? 'ตัดเซสชัน' : 'ตัดทุกเซสชัน',
      'danger'
    ).then(function (ok) {
      if (!ok) return;
      if (btn) btn.disabled = true;
      $('#key-detail-err').textContent = '';
      var payload = { id: detailTargetId };
      if (sessionId) payload.sessionId = sessionId;
      return api('/api/admin/keys/kill-sessions', 'POST', payload).then(function (res) {
        var removed = Number(res.removedSessions) || 0;
        toast(removed ? 'ตัด ' + removed + ' เซสชันแล้ว' : 'ไม่มีเซสชันให้ตัด', 'ok');
        renderKeyDetail({ key: res.key, sessions: res.sessions, features: detailFeatures });
        return loadData(false, true);
      }).catch(function (e) {
        if (!e || e.status === 401) return;
        $('#key-detail-err').textContent = errMsg(e);
        if (btn) btn.disabled = false;
      });
    });
  }

  /* ---------- audit log (owner only) ---------- */
  function auditQueryString(limit) {
    var parts = [];
    if (state.auditAction) parts.push('action=' + encodeURIComponent(state.auditAction));
    if (state.auditActor) parts.push('actor=' + encodeURIComponent(state.auditActor));
    if (state.auditQuery) parts.push('q=' + encodeURIComponent(state.auditQuery));
    if (limit) parts.push('limit=' + encodeURIComponent(limit));
    return parts.length ? '?' + parts.join('&') : '';
  }

  function loadAudit(manual) {
    if (state.permissions.role !== 'owner') {
      state.audit = [];
      renderAudit();
      return Promise.resolve();
    }
    return api('/api/admin/audit' + auditQueryString(300)).then(function (res) {
      state.audit = Array.isArray(res.audit) ? res.audit : [];
      renderAudit();
      if (manual) toast('อัปเดตบันทึกการใช้งานแล้ว', 'ok');
    }).catch(function (e) {
      if (e && e.status === 401) return;
      renderAudit();
      if (manual) toast(errMsg(e), 'bad');
    });
  }

  function renderAudit() {
    var sec = $('#audit-section');
    if (!sec) return;
    var isOwner = state.permissions.role === 'owner';
    sec.hidden = !isOwner;
    if (!isOwner) return;
    var rows = state.audit || [];
    var body = $('#audit-body');
    var wrap = $('#audit-table-wrap');
    var empty = $('#audit-empty');
    if (!rows.length) {
      body.innerHTML = '';
      wrap.hidden = true;
      empty.hidden = false;
      var filtered = !!(state.auditAction || state.auditActor || state.auditQuery);
      empty.textContent = filtered ? 'ไม่พบบันทึกที่ตรงกับตัวกรอง' : 'ยังไม่มีบันทึกการใช้งาน';
      return;
    }
    wrap.hidden = false;
    empty.hidden = true;
    body.innerHTML = rows.map(function (e) {
      var detail = String(e.detail || '');
      return '<tr>' +
        '<td data-label="เวลา"><div class="cell-val"><div class="cell-strong mono">' + esc(fmtDate(e.at)) + '</div></div></td>' +
        '<td data-label="ผู้กระทำ"><div class="cell-val">' +
          '<div class="cell-strong mono">' + esc(e.actor || '-') + '</div>' +
          (e.role ? '<div class="cell-sub">' + esc(roleLabel(e.role)) + '</div>' : '') +
        '</div></td>' +
        '<td data-label="การกระทำ"><div class="cell-val"><span class="audit-action">' + esc(e.action || '-') + '</span></div></td>' +
        '<td data-label="เป้าหมาย"><div class="cell-val"><span class="mono audit-target">' + esc(e.target || '-') + '</span></div></td>' +
        '<td data-label="รายละเอียด"><div class="cell-val"><span class="audit-detail"' + (detail ? ' title="' + esc(detail) + '"' : '') + '>' + esc(detail || '-') + '</span></div></td>' +
        '<td data-label="IP"><div class="cell-val"><span class="mono audit-ip">' + esc(e.ip || '-') + '</span></div></td>' +
      '</tr>';
    }).join('');
  }

  /* ---------- invite QR ---------- */
  function renderInviteQr(url) {
    var wrap = $('#invite-qr');
    var dl = $('#invite-qr-download');
    if (!wrap) return;
    wrap.innerHTML = '';
    if (dl) { dl.hidden = true; dl.removeAttribute('href'); }
    if (!url) return;
    if (typeof window.qrcode !== 'function') {
      wrap.innerHTML = '<span class="qr-fail">ไม่พบตัวสร้าง QR</span>';
      return;
    }
    try {
      var q = window.qrcode(0, 'M');
      q.addData(url);
      q.make();
      wrap.innerHTML = q.createSvgTag({ cellSize: 5, margin: 20, scalable: true, alt: 'QR โค้ดสมัครสมาชิก' });
      if (dl) {
        try {
          dl.href = q.createDataURL(5, 20);
          dl.hidden = false;
        } catch (e) { /* keep link only */ }
      }
    } catch (e) {
      wrap.innerHTML = '<span class="qr-fail">สร้าง QR ไม่สำเร็จ</span>';
    }
  }

  /* ---------- created keys ---------- */
  function renderCreated(keys, plan, note, res) {
    var box = $('#created-box');
    box.hidden = false;
    var meta = keys.length + ' คีย์';
    if (plan && plan.label) meta += ' · ' + plan.label;
    if (res && res.creditsSpent) meta += ' · ใช้ ' + res.creditsSpent + ' เครดิต';
    if (note) meta += ' · ' + note;
    $('#created-count').textContent = meta;
    $('#created-list').innerHTML = keys.map(function (k) {
      return '<div class="created-item">' +
        '<code>' + esc(k.key) + '</code>' +
        '<button type="button" class="btn-mini ok" data-copy="' + esc(k.key) + '" aria-label="คัดลอกคีย์">' +
          icon('copy', 13) + '<span>คัดลอก</span>' +
        '</button>' +
      '</div>';
    }).join('');
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function flashCopied(btn, originalHTML) {
    if (!btn) return;
    btn.classList.add('done');
    btn.innerHTML = icon('check', 13) + '<span>คัดลอกแล้ว</span>';
    setTimeout(function () {
      btn.classList.remove('done');
      btn.innerHTML = originalHTML;
    }, 1500);
  }

  /* ---------- confirm dialog ---------- */
  function confirmDialog(message, okLabel, kind) {
    return new Promise(function (resolve) {
      confirmResolve = resolve;
      $('#confirm-msg').textContent = message || '';
      var ok = $('#confirm-ok');
      ok.textContent = okLabel || 'ยืนยัน';
      ok.className = kind === 'danger' ? 'btn-danger' : 'btn-primary';
      $('#confirm').hidden = false;
      setTimeout(function () { try { ok.focus(); } catch (e) { /* ignore */ } }, 30);
    });
  }

  function closeConfirm(result) {
    var overlay = $('#confirm');
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    var r = confirmResolve;
    confirmResolve = null;
    if (r) r(!!result);
  }

  /* ---------- reset password modal ---------- */
  function openPwModal(staff) {
    pwTargetId = staff.id;
    $('#pw-desc').textContent = 'ตั้งรหัสผ่านใหม่ให้ ' + staff.username + ' (' + roleLabel(staff.role) + ')' +
      (state.profile && staff.id === state.profile.id ? ' · เซสชันอื่นของคุณจะถูกตัด' : ' · เซสชันเดิมของบัญชีนี้จะถูกตัดทันที');
    $('#pw-new').value = '';
    showPwErr('');
    $('#pw-modal').hidden = false;
    setTimeout(function () { try { $('#pw-new').focus(); } catch (e) { /* ignore */ } }, 30);
  }

  function closePwModal() {
    var overlay = $('#pw-modal');
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    pwTargetId = '';
    var inp = $('#pw-new');
    if (inp) inp.value = '';
    showPwErr('');
  }

  /* ---------- change my own password modal ---------- */
  function openMyPwModal() {
    ['#mypw-current', '#mypw-new', '#mypw-confirm'].forEach(function (s) {
      var el = $(s);
      if (el) el.value = '';
    });
    showMyPwErr('');
    $('#mypw-modal').hidden = false;
    setTimeout(function () { try { $('#mypw-current').focus(); } catch (e) { /* ignore */ } }, 30);
  }

  function closeMyPwModal() {
    var overlay = $('#mypw-modal');
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    ['#mypw-current', '#mypw-new', '#mypw-confirm'].forEach(function (s) {
      var el = $(s);
      if (el) el.value = '';
    });
    showMyPwErr('');
  }

  /* ---------- credit adjust modal ---------- */
  function openCreditModal(staff) {
    creditTargetId = staff.id;
    $('#credit-modal-title').textContent = 'จัดการเครดิต · ' + staff.username;
    $('#credit-modal-desc').textContent = 'ยอดคงเหลือปัจจุบัน ' + creditNum(staff.credits) + ' เครดิต (' +
      roleLabel(staff.role) + ')\nบวก = เติมเครดิต · ลบ = หักเครดิตออกจากบัญชี';
    $('#credit-delta').value = '';
    $('#credit-note').value = '';
    $$('#credit-quick .chip').forEach(function (c) { c.classList.remove('active'); });
    showCreditErr('');
    $('#credit-modal').hidden = false;
    setTimeout(function () { try { $('#credit-delta').focus(); } catch (e) { /* ignore */ } }, 30);
  }

  function closeCreditModal() {
    var overlay = $('#credit-modal');
    if (!overlay) return;
    overlay.hidden = true;
    creditTargetId = '';
    var inp = $('#credit-delta');
    if (inp) inp.value = '';
    var note = $('#credit-note');
    if (note) note.value = '';
    showCreditErr('');
  }

  /* ---------- extend key modal ---------- */
  function updateExtendCost() {
    var el = $('#extend-cost');
    var plan = findPlan($('#extend-plan').value);
    if (!plan) {
      el.textContent = '';
      el.className = 'extend-cost';
      return;
    }
    if (state.permissions.useCredits) {
      var bal = balanceOfProfile();
      el.textContent = 'ใช้ ' + creditNum(plan.credits) + ' เครดิต · คงเหลือ ' + bal + ' เครดิต' +
        (bal < plan.credits ? ' (ไม่พอ)' : '');
      el.className = 'extend-cost' + (bal < plan.credits ? ' bad' : '');
    } else {
      el.textContent = 'ไม่หักเครดิต · ' + roleLabel(state.permissions.role) + ' ต่ออายุได้ไม่จำกัด';
      el.className = 'extend-cost';
    }
  }

  function openExtendModal(key) {
    extendTargetId = key.id;
    var sel = $('#extend-plan');
    sel.innerHTML = state.plans.map(function (p) {
      return '<option value="' + esc(p.id) + '">' + esc(p.label) + ' · ' + creditNum(p.credits) + ' เครดิต</option>';
    }).join('');
    var preferred = findPlan('30d') ? '30d' : (state.plans[0] ? state.plans[0].id : '');
    if (preferred) sel.value = preferred;
    $('#extend-desc').textContent = 'ต่ออายุคีย์ ' + key.masked + '\nหมดอายุปัจจุบัน ' + fmtDate(key.expiresAt) +
      (key.note ? ' · ' + key.note : '');
    $('#extend-err').textContent = '';
    updateExtendCost();
    $('#extend-modal').hidden = false;
    setTimeout(function () { try { sel.focus(); } catch (e) { /* ignore */ } }, 30);
  }

  function closeExtendModal() {
    var overlay = $('#extend-modal');
    if (!overlay) return;
    overlay.hidden = true;
    extendTargetId = '';
    $('#extend-err').textContent = '';
  }

  /* ---------- actions ---------- */
  function findKey(id) {
    for (var i = 0; i < state.keys.length; i++) {
      if (state.keys[i].id === id) return state.keys[i];
    }
    return null;
  }

  function runAction(path, payload, successMsg, btn) {
    if (btn) btn.disabled = true;
    return api(path, 'POST', payload).then(function (res) {
      toast(successMsg, 'ok');
      return loadData(false, true).then(function () { return res; });
    }).catch(function (e) {
      if (!e || e.status !== 401) toast(errMsg(e), 'bad');
      if (btn) btn.disabled = false;
    });
  }

  function staffMutation(path, payload, successMsg, btn, onDone) {
    if (btn) btn.disabled = true;
    return api(path, 'POST', payload).then(function (res) {
      toast(typeof successMsg === 'function' ? successMsg(res) : successMsg, 'ok');
      return loadData(false, true).then(function () {
        if (onDone) onDone(res);
        return res;
      });
    }).catch(function (e) {
      if (!e || e.status !== 401) toast(errMsg(e), 'bad');
      if (btn) btn.disabled = false;
    });
  }

  /* ---------- events ---------- */
  function bindEvents() {
    /* login */
    $('#admin-login-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      showLoginErr('');
      var username = $('#admin-user').value.trim().toLowerCase();
      var pass = $('#admin-pass').value;
      if (!username) {
        $('#admin-user').focus();
        return showLoginErr('กรุณากรอกชื่อผู้ใช้');
      }
      if (!pass) {
        $('#admin-pass').focus();
        return showLoginErr('กรุณากรอกรหัสผ่าน');
      }
      if (!API_ORIGIN && location.protocol === 'file:') {
        return showLoginErr('ต้องเปิดผ่าน http://localhost:8090/admin.html');
      }
      var btn = $('#btn-admin-login');
      btn.classList.add('loading');
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      api('/api/admin/login', 'POST', { username: username, password: pass }, { noAuth: true, noAuthRedirect: true }).then(function (res) {
        token = res.token || '';
        saveToken(token);
        saveRememberedUser(username);
        state.profile = res.staff || null;
        state.permissions = res.permissions || state.permissions;
        $('#admin-pass').value = '';
        enterDash();
      }).catch(function (e) {
        showLoginErr(errMsg(e));
        var f = $('#admin-pass-field');
        f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
      }).then(function () {
        btn.classList.remove('loading');
        btn.disabled = false;
        btn.setAttribute('aria-busy', 'false');
      });
    });

    $('#btn-eye').addEventListener('click', function () {
      var input = $('#admin-pass');
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      this.classList.toggle('active', show);
      this.setAttribute('aria-pressed', show ? 'true' : 'false');
      input.focus();
    });

    $('#admin-user').addEventListener('input', function () {
      var cleaned = this.value.toLowerCase().replace(/[^a-z0-9_.@+-]/g, '').slice(0, 120);
      if (this.value !== cleaned) this.value = cleaned;
    });

    /* header */
    $('#btn-my-password').addEventListener('click', openMyPwModal);
    $('#btn-default-pw-change').addEventListener('click', openMyPwModal);
    $('#btn-admin-refresh').addEventListener('click', function () {
      loadData(false, false);
    });

    $('#btn-backup').addEventListener('click', function () {
      var btn = this;
      confirmDialog('ดาวน์โหลดสำเนาฐานข้อมูล db.json?\nไฟล์สำรองมีข้อมูลคีย์ ทีมงาน และเซสชันทั้งหมด ควรเก็บไว้อย่างปลอดภัย', 'ดาวน์โหลดสำรอง', 'danger')
        .then(function (ok) {
          if (!ok) return;
          btn.disabled = true;
          downloadFile('/api/admin/backup', 'rxmx-db-backup.json').then(function (name) {
            btn.disabled = false;
            if (name) toast('ดาวน์โหลดสำเนาฐานข้อมูลแล้ว', 'ok');
          });
        });
    });

    $('#btn-admin-logout').addEventListener('click', function () {
      var done = function () {
        clearSession();
        state.profile = null;
        state.defaultPasswordActive = false;
        renderDefaultPwWarn();
        state.permissions = { role: '', manageStaff: false, viewAllKeys: true, createKeys: true, manageCredits: false, useCredits: false };
        state.staffAccounts = [];
        state.invites = [];
        state.creditHistory = [];
        state.creditFilter = '';
        var invBox = $('#invite-created');
        if (invBox) {
          invBox.hidden = true;
          invBox.removeAttribute('data-code');
          $('#invite-created-code').textContent = '';
          $('#invite-created-meta').textContent = '';
        }
        state.keys = [];
        $('#in-custom').value = '';
        $('#in-note').value = '';
        showLogin();
        try { $('#admin-pass').focus(); } catch (e) { /* ignore */ }
        toast('ออกจากระบบแล้ว', 'ok');
      };
      if (!token) return done();
      api('/api/admin/logout', 'POST', {}).then(done).catch(done);
    });

    /* plan chips */
    $('#plan-chips').addEventListener('click', function (ev) {
      var chip = ev.target.closest ? ev.target.closest('.plan-chip[data-plan]') : null;
      if (!chip) return;
      state.plan = chip.getAttribute('data-plan');
      syncPlanChips();
      renderCreateCost();
    });

    $('#in-count').addEventListener('input', function () {
      renderCreateCost();
    });

    $('#in-custom').addEventListener('input', function () {
      var pos = this.selectionStart;
      this.value = this.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 19);
      try { this.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
    });

    /* create keys */
    $('#create-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      showCreateErr('');
      var plan = findPlan(state.plan);
      var count = Number($('#in-count').value);
      var note = $('#in-note').value.trim();
      var customKey = $('#in-custom').value.trim().toUpperCase();
      if (!plan) return showCreateErr(MSG.invalid_plan);
      if (!Number.isInteger(count) || count < 1 || count > 50) return showCreateErr(MSG.invalid_count);
      if (customKey) {
        if (count !== 1) return showCreateErr(MSG.custom_key_single);
        if (!/^RXMX(-[A-Z0-9]{4}){3}$/.test(customKey)) return showCreateErr(MSG.invalid_key_format);
      }
      if (state.permissions.useCredits) {
        var need = creditNum(plan.credits) * count;
        if (need > balanceOfProfile()) {
          return showCreateErr('เครดิตไม่เพียงพอ: ต้องใช้ ' + need + ' เครดิต แต่คงเหลือ ' + balanceOfProfile() + ' เครดิต');
        }
      }
      var btn = $('#btn-create');
      btn.disabled = true;
      var payload = { plan: plan.id, count: count, note: note };
      if (customKey) payload.customKey = customKey;
      api('/api/admin/keys', 'POST', payload).then(function (res) {
        var keys = Array.isArray(res.keys) ? res.keys : [];
        state.lastCreated = keys;
        renderCreated(keys, res.plan || plan, note, res);
        $('#in-custom').value = '';
        $('#in-note').value = '';
        var msg = 'สร้าง ' + keys.length + ' คีย์สำเร็จ';
        if (res.creditsSpent) msg += ' · ใช้ ' + res.creditsSpent + ' เครดิต';
        toast(msg, 'ok');
        return loadData(false, true);
      }).catch(function (e) {
        if (!e || e.status !== 401) showCreateErr(errMsg(e));
      }).then(function () {
        btn.disabled = false;
      });
    });

    /* copy generated */
    $('#created-list').addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('button[data-copy]') : null;
      if (!btn) return;
      var original = btn.innerHTML;
      copyText(btn.getAttribute('data-copy')).then(function (ok) {
        if (ok) {
          toast('คัดลอกคีย์แล้ว', 'ok');
          flashCopied(btn, original);
        } else {
          toast('คัดลอกไม่ได้ กรุณาคัดลอกด้วยตนเอง', 'bad');
        }
      });
    });

    $('#btn-copy-all').addEventListener('click', function () {
      if (!state.lastCreated.length) return;
      var text = state.lastCreated.map(function (k) { return k.key; }).join('\n');
      var btn = this;
      copyText(text).then(function (ok) {
        if (ok) {
          toast('คัดลอกทั้งหมด ' + state.lastCreated.length + ' คีย์แล้ว', 'ok');
          flashCopied(btn, copyAllDefault);
        } else {
          toast('คัดลอกไม่ได้ กรุณาคัดลอกด้วยตนเอง', 'bad');
        }
      });
    });

    /* keys table actions */
    $('#keys-body').addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('button[data-act]') : null;
      if (!btn) return;
      var id = btn.getAttribute('data-id');
      var act = btn.getAttribute('data-act');
      var key = findKey(id);
      if (!key) return;
      if (act === 'detail') {
        openKeyDetail(id);
      } else if (act === 'extend') {
        openExtendModal(key);
      } else if (act === 'revoke') {
        confirmDialog('เพิกถอนคีย์ ' + key.masked + '?\nผู้ใช้ที่ล็อกอินด้วยคีย์นี้จะถูกตัดเซสชันทันที และไม่สามารถเข้าสู่ระบบได้จนกว่าจะคืนสิทธิ์', 'เพิกถอน', 'danger')
          .then(function (ok) {
            if (!ok) return;
            if (btn) btn.disabled = true;
            api('/api/admin/keys/revoke', 'POST', { id: id }).then(function (res) {
              var msg = res.removedSessions ? 'เพิกถอนคีย์และตัด ' + res.removedSessions + ' เซสชันแล้ว' : 'เพิกถอนคีย์แล้ว';
              toast(msg, 'ok');
              return loadData(false, true);
            }).catch(function (e) {
              if (!e || e.status !== 401) toast(errMsg(e), 'bad');
              if (btn) btn.disabled = false;
            });
          });
      } else if (act === 'unrevoke') {
        runAction('/api/admin/keys/unrevoke', { id: id }, 'คืนสิทธิ์คีย์ ' + key.masked + ' แล้ว', btn);
      } else if (act === 'remove') {
        confirmDialog('ลบคีย์ ' + key.masked + ' ออกจากฐานข้อมูลถาวร?\nการลบไม่สามารถย้อนกลับได้ และเซสชันของผู้ใช้คีย์นี้จะถูกตัดทันที', 'ลบถาวร', 'danger')
          .then(function (ok) {
            if (!ok) return;
            if (btn) btn.disabled = true;
            api('/api/admin/keys/remove', 'POST', { id: id }).then(function () {
              toast('ลบคีย์ออกจากระบบแล้ว', 'ok');
              if (state.lastCreated.some(function (k) { return k.id === id; })) {
                state.lastCreated = state.lastCreated.filter(function (k) { return k.id !== id; });
              }
              return loadData(false, true);
            }).catch(function (e) {
              if (!e || e.status !== 401) toast(errMsg(e), 'bad');
              if (btn) btn.disabled = false;
            });
          });
      }
    });

    /* key selection + bulk actions */
    $('#keys-body').addEventListener('change', function (ev) {
      var cb = ev.target;
      if (!cb || !cb.classList || !cb.classList.contains('key-check')) return;
      var id = cb.getAttribute('data-key-check');
      if (!id) return;
      if (cb.checked) state.selected[id] = true;
      else delete state.selected[id];
      var row = cb.closest ? cb.closest('tr') : null;
      if (row) row.classList.toggle('sel', cb.checked);
      var list = filteredKeys();
      updateKeysSummary(list);
      renderBulkBar(list);
    });

    $('#keys-select-all').addEventListener('change', function () {
      var list = filteredKeys();
      var check = this.checked;
      list.forEach(function (k) {
        if (check) state.selected[k.id] = true;
        else delete state.selected[k.id];
      });
      renderKeys();
    });

    $('#keys-sort').addEventListener('change', function () {
      state.sort = this.value || 'newest';
      renderKeys();
    });

    $('#keys-bulk-bar').addEventListener('click', function (ev) {
      var clear = ev.target.closest ? ev.target.closest('#btn-bulk-clear') : null;
      if (clear) {
        state.selected = {};
        renderKeys();
        return;
      }
      var btn = ev.target.closest ? ev.target.closest('button[data-bulk-act]') : null;
      if (!btn || btn.disabled) return;
      var act = btn.getAttribute('data-bulk-act');
      var ids = selectedKeyIds();
      if (!ids.length) { toast(MSG.no_keys_selected, 'bad'); return; }
      var payload = { action: act, ids: ids };
      var msg = '';
      var okLabel = 'ยืนยัน';
      var kind = 'danger';
      if (act === 'extend') {
        var planId = $('#bulk-plan').value;
        var plan = findPlan(planId);
        if (!plan) { toast(MSG.invalid_plan, 'bad'); return; }
        payload.plan = plan.id;
        msg = 'ต่ออายุคีย์ที่เลือก ' + ids.length + ' รายการด้วยแพ็กเกจ ' + plan.label + '?';
        if (state.permissions.useCredits) {
          msg += '\nจะใช้ ' + (creditNum(plan.credits) * ids.length) + ' เครดิต (คงเหลือ ' + balanceOfProfile() + ')';
        }
        okLabel = 'ต่ออายุ';
        kind = 'ok';
      } else if (act === 'revoke') {
        msg = 'เพิกถอนคีย์ที่เลือก ' + ids.length + ' รายการ?\nผู้ใช้ที่ล็อกอินด้วยคีย์เหล่านี้จะถูกตัดเซสชันทันที';
        okLabel = 'เพิกถอน';
      } else if (act === 'unrevoke') {
        msg = 'คืนสิทธิ์ให้คีย์ที่เลือก ' + ids.length + ' รายการ?';
        okLabel = 'คืนสิทธิ์';
        kind = '';
      } else if (act === 'remove') {
        msg = 'ลบคีย์ที่เลือก ' + ids.length + ' รายการออกถาวร?\nการลบไม่สามารถย้อนกลับได้ และเซสชันทั้งหมดจะถูกตัดทันที';
        okLabel = 'ลบถาวร';
      } else {
        toast(MSG.invalid_bulk_action, 'bad');
        return;
      }
      confirmDialog(msg, okLabel, kind).then(function (ok) {
        if (!ok) return;
        btn.disabled = true;
        api('/api/admin/keys/bulk', 'POST', payload).then(function (res) {
          var out = 'ดำเนินการแล้ว ' + (res.processed || 0) + ' คีย์';
          if (res.removedSessions) out += ' · ตัด ' + res.removedSessions + ' เซสชัน';
          if (res.creditsSpent) out += ' · ใช้ ' + res.creditsSpent + ' เครดิต';
          if (res.failed && res.failed.length) out += ' · ล้มเหลว ' + res.failed.length;
          toast(out, 'ok');
          state.selected = {};
          return loadData(false, true);
        }).catch(function (e) {
          if (!e || e.status !== 401) toast(errMsg(e), 'bad');
          btn.disabled = false;
        });
      });
    });

    $('#btn-export-keys').addEventListener('click', function () {
      var btn = this;
      btn.disabled = true;
      downloadFile('/api/admin/keys.csv', 'rxmx-keys.csv').then(function (name) {
        btn.disabled = false;
        if (name) toast('ดาวน์โหลดรายการคีย์แล้ว', 'ok');
      });
    });

    /* search + filters */
    $('#keys-search').addEventListener('input', function () {
      state.query = this.value || '';
      renderKeys();
    });

    $('#filter-chips').addEventListener('click', function (ev) {
      var chip = ev.target.closest ? ev.target.closest('.chip[data-filter]') : null;
      if (!chip) return;
      state.filter = chip.getAttribute('data-filter') || 'all';
      $$('.chip', $('#filter-chips')).forEach(function (c) { c.classList.toggle('active', c === chip); });
      renderKeys();
    });

    /* invite create */
    $('#invite-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      showInviteErr('');
      var role = $('#invite-role').value;
      var credits = Number($('#invite-credits').value);
      var uses = Number($('#invite-uses').value);
      var days = Number($('#invite-expiry').value);
      var note = $('#invite-note').value.trim();
      if (state.inviteRoles.indexOf(role) < 0) return showInviteErr(MSG.invalid_role);
      if (!Number.isInteger(credits) || credits < 0 || credits > MAX_CREDITS) return showInviteErr(MSG.invalid_credits);
      if (!Number.isInteger(uses) || uses < 1 || uses > (state.inviteLimits.maxUses || 1000)) return showInviteErr(MSG.invalid_uses);
      if (!Number.isInteger(days) || days < 0 || days > (state.inviteLimits.maxDays || 3650)) return showInviteErr(MSG.invalid_expiry);
      var btn = $('#btn-invite-create');
      btn.disabled = true;
      api('/api/admin/invites', 'POST', {
        role: role, credits: credits, uses: uses, expiresInDays: days, note: note
      }).then(function (res) {
        var inv = res && res.invite ? res.invite : null;
        if (inv && inv.code) {
          var meta = roleLabel(inv.role) + ' · ' + creditNum(inv.credits) + ' เครดิต · ใช้ได้ ' +
            inv.maxUses + ' ครั้ง · ' + (inv.expiresAt ? 'หมดอายุ ' + fmtDate(inv.expiresAt) : 'ไม่หมดอายุ');
          var box = $('#invite-created');
          box.hidden = false;
          box.setAttribute('data-code', inv.code);
          $('#invite-created-code').textContent = inv.code;
          $('#invite-created-meta').textContent = meta;
          var link = res.registerUrl || res.shareUrl || (location.origin + '/register.html?invite=' + encodeURIComponent(inv.code));
          box.setAttribute('data-link', link);
          var linkInp = $('#invite-created-link');
          if (linkInp) linkInp.value = link;
          renderInviteQr(link);
          toast('สร้างโค้ดสมัครสำเร็จ', 'ok');
        }
        $('#invite-note').value = '';
        return loadData(false, true);
      }).catch(function (e) {
        if (!e || e.status !== 401) showInviteErr(errMsg(e));
      }).then(function () {
        btn.disabled = false;
      });
    });

    $('#btn-copy-invite').addEventListener('click', function () {
      var box = $('#invite-created');
      var code = (box && box.getAttribute('data-code')) || '';
      if (!code) return;
      var btn = this;
      var original = btn.innerHTML;
      copyText(code).then(function (ok) {
        if (ok) {
          toast('คัดลอกโค้ดแล้ว', 'ok');
          flashCopied(btn, original);
        } else {
          toast('คัดลอกไม่ได้ กรุณาคัดลอกด้วยตนเอง', 'bad');
        }
      });
    });

    $('#btn-copy-invite-link').addEventListener('click', function () {
      var box = $('#invite-created');
      var inp = $('#invite-created-link');
      var link = (box && box.getAttribute('data-link')) || (inp && inp.value) || '';
      if (!link) return;
      var btn = this;
      var original = btn.innerHTML;
      copyText(link).then(function (ok) {
        if (ok) {
          toast('คัดลอกลิงก์สมัครแล้ว', 'ok');
          flashCopied(btn, original);
        } else {
          toast('คัดลอกไม่ได้ กรุณาคัดลอกด้วยตนเอง', 'bad');
        }
      });
    });

    /* invite table actions */
    $('#invite-body').addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('button[data-invite-act]') : null;
      if (!btn || btn.disabled) return;
      var id = btn.getAttribute('data-id');
      var act = btn.getAttribute('data-invite-act');
      var inv = findInvite(id);
      if (!inv) return;
      if (act === 'disable') {
        btn.disabled = true;
        api('/api/admin/invites/disable', 'POST', { id: id }).then(function () {
          toast('ปิดใช้งานโค้ด ' + inv.masked + ' แล้ว', 'ok');
          return loadData(false, true);
        }).catch(function (e) {
          if (!e || e.status !== 401) toast(errMsg(e), 'bad');
          btn.disabled = false;
        });
      } else if (act === 'enable') {
        btn.disabled = true;
        api('/api/admin/invites/enable', 'POST', { id: id }).then(function () {
          toast('เปิดใช้งานโค้ด ' + inv.masked + ' แล้ว', 'ok');
          return loadData(false, true);
        }).catch(function (e) {
          if (!e || e.status !== 401) toast(errMsg(e), 'bad');
          btn.disabled = false;
        });
      } else if (act === 'remove') {
        confirmDialog('ลบโค้ด ' + inv.masked + ' ออกจากระบบถาวร?\nผู้ที่ยังไม่สมัครจะใช้โค้ดนี้ไม่ได้อีก และไม่สามารถกู้คืนได้', 'ลบโค้ด', 'danger')
          .then(function (ok) {
            if (!ok) return;
            btn.disabled = true;
            api('/api/admin/invites/remove', 'POST', { id: id }).then(function () {
              toast('ลบโค้ด ' + inv.masked + ' แล้ว', 'ok');
              return loadData(false, true);
            }).catch(function (e) {
              if (!e || e.status !== 401) toast(errMsg(e), 'bad');
              btn.disabled = false;
            });
          });
      }
    });

    /* staff create */
    $('#staff-username').addEventListener('input', function () {
      var cleaned = this.value.toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 24);
      if (this.value !== cleaned) this.value = cleaned;
    });

    $('#staff-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      showStaffErr('');
      var username = $('#staff-username').value.trim().toLowerCase();
      var email = $('#staff-email').value.trim().toLowerCase();
      var password = $('#staff-password').value;
      var role = $('#staff-role').value;
      var credits = Number($('#staff-credits').value);
      var note = $('#staff-note').value.trim();
      if (!/^[a-z0-9_.-]{3,24}$/.test(username)) return showStaffErr(MSG.invalid_username);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showStaffErr(MSG.invalid_email);
      if (password.length < 6 || password.length > 200) return showStaffErr(MSG.weak_password);
      if (ROLES.indexOf(role) < 0) return showStaffErr(MSG.invalid_role);
      if (!Number.isInteger(credits) || credits < 0 || credits > MAX_CREDITS) return showStaffErr(MSG.invalid_credits);
      var btn = $('#btn-staff-create');
      btn.disabled = true;
      api('/api/admin/staff', 'POST', {
        username: username, email: email, password: password, role: role, credits: credits, note: note
      }).then(function () {
        toast('เพิ่มบัญชี ' + username + ' (' + roleLabel(role) + ')' + (credits > 0 ? ' · เครดิตเริ่มต้น ' + credits : '') + ' แล้ว', 'ok');
        $('#staff-username').value = '';
        $('#staff-email').value = '';
        $('#staff-password').value = '';
        $('#staff-credits').value = '0';
        $('#staff-note').value = '';
        return loadData(false, true);
      }).catch(function (e) {
        if (!e || e.status !== 401) showStaffErr(errMsg(e));
      }).then(function () {
        btn.disabled = false;
      });
    });

    /* staff table: role change */
    $('#staff-body').addEventListener('change', function (ev) {
      var sel = ev.target.closest ? ev.target.closest('select[data-role-select]') : null;
      if (!sel) return;
      var id = sel.getAttribute('data-role-select');
      var s = findStaff(id);
      if (!s) return;
      var nextRole = sel.value;
      if (nextRole === s.role) return;
      sel.disabled = true;
      api('/api/admin/staff/update', 'POST', { id: id, role: nextRole }).then(function () {
        toast('เปลี่ยนสิทธิ์ ' + s.username + ' เป็น ' + roleLabel(nextRole) + ' แล้ว', 'ok');
        return loadData(false, true);
      }).catch(function (e) {
        if (!e || e.status !== 401) toast(errMsg(e), 'bad');
        sel.value = s.role;
        sel.disabled = false;
      });
    });

    /* staff table: actions */
    $('#staff-body').addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('button[data-staff-act]') : null;
      if (!btn || btn.disabled) return;
      var id = btn.getAttribute('data-id');
      var act = btn.getAttribute('data-staff-act');
      var s = findStaff(id);
      if (!s) return;

      if (act === 'password') {
        openPwModal(s);
      } else if (act === 'credit') {
        openCreditModal(s);
      } else if (act === 'disable') {
        confirmDialog('ระงับบัญชี ' + s.username + ' (' + roleLabel(s.role) + ')?\nผู้ใช้จะถูกตัดเซสชันทันทีและไม่สามารถเข้าสู่แผงได้จนกว่าจะเปิดใช้', 'ระงับบัญชี', 'danger')
          .then(function (ok) {
            if (!ok) return;
            staffMutation('/api/admin/staff/update', { id: id, disabled: true }, 'ระงับบัญชี ' + s.username + ' แล้ว', null);
          });
      } else if (act === 'enable') {
        staffMutation('/api/admin/staff/update', { id: id, disabled: false }, 'เปิดใช้งานบัญชี ' + s.username + ' แล้ว', btn);
      } else if (act === 'remove') {
        confirmDialog('ลบบัญชี ' + s.username + ' (' + roleLabel(s.role) + ') ออกจากทีมงานถาวร?\nคีย์ที่บัญชีนี้สร้างจะยังอยู่ในระบบ และ owner/admin ยังจัดการต่อได้', 'ลบบัญชี', 'danger')
          .then(function (ok) {
            if (!ok) return;
            staffMutation('/api/admin/staff/remove', { id: id }, function (res) {
              return 'ลบบัญชี ' + s.username + ' แล้ว' + (res && res.keysKept ? ' · คีย์ยังอยู่ในระบบ ' + res.keysKept + ' คีย์' : '');
            }, null);
          });
      }
    });

    /* password modal */
    $('#pw-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      showPwErr('');
      var pass = $('#pw-new').value;
      if (pass.length < 6 || pass.length > 200) return showPwErr(MSG.weak_password);
      var target = findStaff(pwTargetId);
      var btn = $('#pw-save');
      btn.disabled = true;
      api('/api/admin/staff/password', 'POST', { id: pwTargetId, password: pass }).then(function (res) {
        var name = target ? target.username : '';
        closePwModal();
        toast('ตั้งรหัสผ่านใหม่ให้ ' + name + ' แล้ว' + (res && res.removedSessions ? ' · ตัดเซสชันเดิม ' + res.removedSessions + ' รายการ' : ''), 'ok');
        return loadData(false, true);
      }).catch(function (e) {
        if (!e || e.status !== 401) showPwErr(errMsg(e));
      }).then(function () {
        btn.disabled = false;
      });
    });
    $('#pw-x').addEventListener('click', function () { closePwModal(); });
    $('#pw-cancel').addEventListener('click', function () { closePwModal(); });
    $('#pw-modal').addEventListener('click', function (ev) {
      if (ev.target === this) closePwModal();
    });

    /* change my own password modal */
    $('#mypw-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      showMyPwErr('');
      var current = $('#mypw-current').value;
      var next = $('#mypw-new').value;
      var confirm = $('#mypw-confirm').value;
      if (!current) { showMyPwErr('กรุณากรอกรหัสผ่านปัจจุบัน'); $('#mypw-current').focus(); return; }
      if (next.length < 6 || next.length > 200) { showMyPwErr(MSG.weak_password); $('#mypw-new').focus(); return; }
      if (next !== confirm) { showMyPwErr(MSG.password_mismatch); $('#mypw-confirm').focus(); return; }
      if (next === current) { showMyPwErr(MSG.password_unchanged); $('#mypw-new').focus(); return; }
      var btn = $('#mypw-save');
      btn.disabled = true;
      api('/api/admin/me/password', 'POST', { currentPassword: current, newPassword: next }).then(function (res) {
        var removed = res && res.removedSessions ? res.removedSessions : 0;
        state.defaultPasswordActive = false;
        renderDefaultPwWarn();
        closeMyPwModal();
        toast('เปลี่ยนรหัสผ่านแล้ว' + (removed ? ' · ตัดเซสชันอื่น ' + removed + ' รายการ' : ''), 'ok');
      }).catch(function (e) {
        if (!e || e.status !== 401) showMyPwErr(errMsg(e));
      }).then(function () {
        btn.disabled = false;
      });
    });
    $('#mypw-x').addEventListener('click', function () { closeMyPwModal(); });
    $('#mypw-cancel').addEventListener('click', function () { closeMyPwModal(); });
    $('#mypw-modal').addEventListener('click', function (ev) {
      if (ev.target === this) closeMyPwModal();
    });

    /* credit modal */
    $('#credit-quick').addEventListener('click', function (ev) {
      var chip = ev.target.closest ? ev.target.closest('.chip[data-credit-set]') : null;
      if (!chip) return;
      $$('#credit-quick .chip').forEach(function (c) { c.classList.toggle('active', c === chip); });
      var inp = $('#credit-delta');
      var current = Number(inp.value);
      var add = Number(chip.getAttribute('data-credit-set')) || 0;
      inp.value = String((Number.isFinite(current) ? current : 0) + add);
    });

    $('#credit-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      showCreditErr('');
      var target = findStaff(creditTargetId);
      if (!target) return showCreditErr(MSG.staff_not_found);
      var delta = Number($('#credit-delta').value);
      var note = $('#credit-note').value.trim();
      if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > MAX_CREDITS) {
        return showCreditErr(MSG.invalid_credits);
      }
      var btn = $('#credit-save');
      btn.disabled = true;
      api('/api/admin/staff/credits', 'POST', { id: creditTargetId, delta: delta, note: note }).then(function (res) {
        closeCreditModal();
        var bal = res && typeof res.balance === 'number' ? res.balance : creditNum(target.credits) + delta;
        toast((delta > 0 ? 'เติม' : 'หัก') + ' ' + Math.abs(delta) + ' เครดิต ' + target.username +
          ' แล้ว · คงเหลือ ' + bal + ' เครดิต', 'ok');
        return loadData(false, true);
      }).catch(function (e) {
        if (!e || e.status !== 401) showCreditErr(errMsg(e));
      }).then(function () {
        btn.disabled = false;
      });
    });
    $('#credit-x').addEventListener('click', function () { closeCreditModal(); });
    $('#credit-cancel').addEventListener('click', function () { closeCreditModal(); });
    $('#credit-modal').addEventListener('click', function (ev) {
      if (ev.target === this) closeCreditModal();
    });

    /* extend modal */
    $('#extend-plan').addEventListener('change', updateExtendCost);
    $('#extend-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var target = findKey(extendTargetId);
      if (!target) return;
      var plan = findPlan($('#extend-plan').value);
      if (!plan) {
        $('#extend-err').textContent = MSG.invalid_plan;
        return;
      }
      if (state.permissions.useCredits && creditNum(plan.credits) > balanceOfProfile()) {
        $('#extend-err').textContent = 'เครดิตไม่เพียงพอ: ต้องใช้ ' + creditNum(plan.credits) +
          ' เครดิต แต่คงเหลือ ' + balanceOfProfile() + ' เครดิต';
        return;
      }
      var btn = $('#extend-save');
      btn.disabled = true;
      api('/api/admin/keys/extend', 'POST', { id: extendTargetId, plan: plan.id }).then(function (res) {
        closeExtendModal();
        var msg = 'ต่ออายุ ' + target.masked + ' ด้วยแพ็กเกจ ' + plan.label + ' แล้ว';
        if (res && res.creditsSpent) msg += ' · ใช้ ' + res.creditsSpent + ' เครดิต';
        toast(msg, 'ok');
        return loadData(false, true);
      }).catch(function (e) {
        if (!e || e.status !== 401) $('#extend-err').textContent = errMsg(e);
      }).then(function () {
        btn.disabled = false;
      });
    });
    $('#extend-x').addEventListener('click', function () { closeExtendModal(); });
    $('#extend-cancel').addEventListener('click', function () { closeExtendModal(); });
    $('#extend-modal').addEventListener('click', function (ev) {
      if (ev.target === this) closeExtendModal();
    });

    /* announcement editor */
    ['#announce-text', '#announce-level', '#announce-active', '#announce-expires'].forEach(function (sel) {
      var el = $(sel);
      if (!el) return;
      var onEdit = function () {
        state.announceDirty = true;
        updateAnnouncePreview();
      };
      el.addEventListener('input', onEdit);
      el.addEventListener('change', onEdit);
    });

    $('#announce-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var message = ($('#announce-text').value || '').trim();
      var level = $('#announce-level').value || 'info';
      var active = $('#announce-active').checked;
      var expRaw = $('#announce-expires').value;
      var expiresAt = 0;
      if (expRaw) {
        var ts = new Date(expRaw).getTime();
        if (!isFinite(ts)) {
          $('#announce-err').textContent = 'วันเวลาหมดอายุไม่ถูกต้อง';
          return;
        }
        expiresAt = ts;
      }
      saveAnnouncement({ message: message, level: level, active: active, expiresAt: expiresAt }, $('#btn-announce-save'));
    });

    $('#btn-announce-clear').addEventListener('click', function () {
      var btn = this;
      confirmDialog('ลบประกาศออกจากหน้าแผงควบคุม?\nผู้ใช้จะไม่เห็นแบนเนอร์ประกาศอีก', 'ลบประกาศ', 'danger')
        .then(function (ok) {
          if (!ok) return;
          $('#announce-text').value = '';
          $('#announce-level').value = 'info';
          $('#announce-active').checked = true;
          $('#announce-expires').value = '';
          state.announceDirty = true;
          updateAnnouncePreview();
          saveAnnouncement({ message: '', level: 'info', active: true, expiresAt: 0 }, btn, 'ลบประกาศแล้ว');
        });
    });

    /* reseller credit request */
    $('#credit-request-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var errEl = $('#credit-request-err');
      errEl.textContent = '';
      var amount = Number($('#credit-request-amount').value);
      var note = ($('#credit-request-note').value || '').trim();
      if (!Number.isInteger(amount) || amount < 1 || amount > MAX_CREDITS) {
        errEl.textContent = MSG.invalid_credits;
        return;
      }
      var btn = $('#btn-credit-request');
      btn.disabled = true;
      api('/api/admin/credit-requests', 'POST', { amount: amount, note: note }).then(function () {
        $('#credit-request-amount').value = '';
        $('#credit-request-note').value = '';
        toast('ส่งคำขอเติมเครดิตแล้ว รอ owner ตรวจสอบ', 'ok');
        return loadData(false, true);
      }).catch(function (e) {
        if (!e || e.status !== 401) errEl.textContent = errMsg(e);
      }).then(function () {
        btn.disabled = false;
      });
    });

    /* owner review credit requests */
    $('#credit-requests-body').addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('button[data-cr-act]') : null;
      if (!btn || btn.disabled) return;
      var id = btn.getAttribute('data-id');
      var act = btn.getAttribute('data-cr-act');
      var user = btn.getAttribute('data-user') || '';
      var amount = btn.getAttribute('data-amount') || '0';
      var approve = act === 'approve';
      var msg = approve
        ? 'อนุมัติคำขอเติม ' + amount + ' เครดิตให้ ' + user + '?\nเครดิตจะเข้าบัญชีทันทีและบันทึกในประวัติ'
        : 'ปฏิเสธคำขอเติมเครดิตของ ' + user + '?';
      confirmDialog(msg, approve ? 'อนุมัติ' : 'ปฏิเสธ', approve ? 'ok' : 'danger').then(function (ok) {
        if (!ok) return;
        btn.disabled = true;
        api('/api/admin/credit-requests/' + (approve ? 'approve' : 'reject'), 'POST', { id: id }).then(function () {
          toast(approve ? 'อนุมัติคำขอและเติมเครดิตแล้ว' : 'ปฏิเสธคำขอแล้ว', 'ok');
          return loadData(false, true);
        }).catch(function (e) {
          if (!e || e.status !== 401) toast(errMsg(e), 'bad');
          btn.disabled = false;
        });
      });
    });

    /* exports */
    $('#btn-export-credits').addEventListener('click', function () {
      var btn = this;
      btn.disabled = true;
      downloadFile('/api/admin/credits.csv', 'rxmx-credits.csv').then(function (name) {
        btn.disabled = false;
        if (name) toast('ดาวน์โหลดประวัติเครดิตแล้ว', 'ok');
      });
    });

    $('#btn-export-audit').addEventListener('click', function () {
      var btn = this;
      btn.disabled = true;
      downloadFile('/api/admin/audit.csv' + auditQueryString(1000), 'rxmx-audit.csv').then(function (name) {
        btn.disabled = false;
        if (name) toast('ดาวน์โหลดบันทึกการใช้งานแล้ว', 'ok');
      });
    });

    /* audit filters */
    $('#audit-action').addEventListener('input', function () {
      state.auditAction = (this.value || '').trim();
      clearTimeout(auditTimer);
      auditTimer = setTimeout(function () { loadAudit(); }, 280);
    });
    $('#audit-actor').addEventListener('input', function () {
      state.auditActor = (this.value || '').trim();
      clearTimeout(auditTimer);
      auditTimer = setTimeout(function () { loadAudit(); }, 280);
    });
    $('#audit-q').addEventListener('input', function () {
      state.auditQuery = (this.value || '').trim();
      clearTimeout(auditTimer);
      auditTimer = setTimeout(function () { loadAudit(); }, 280);
    });
    $('#btn-audit-reload').addEventListener('click', function () {
      clearTimeout(auditTimer);
      var btn = this;
      btn.disabled = true;
      loadAudit(true).then(function () { btn.disabled = false; });
    });

    /* key detail modal */
    $('#key-modal-x').addEventListener('click', closeKeyModal);
    $('#key-modal').addEventListener('click', function (ev) {
      if (ev.target === this) closeKeyModal();
    });
    $('#key-detail-sessions').addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('button[data-kill-session]') : null;
      if (!btn || btn.disabled) return;
      killSessions(btn.getAttribute('data-kill-session'), btn);
    });
    $('#key-kill-all').addEventListener('click', function () {
      if (this.disabled) return;
      killSessions('', this);
    });

    /* credit history filter */
    $('#credit-filter').addEventListener('change', function () {
      state.creditFilter = this.value || '';
      renderCredit();
    });

    /* confirm modal */
    $('#confirm-ok').addEventListener('click', function () { closeConfirm(true); });
    $('#confirm-cancel').addEventListener('click', function () { closeConfirm(false); });
    $('#confirm-x').addEventListener('click', function () { closeConfirm(false); });
    $('#confirm').addEventListener('click', function (ev) {
      if (ev.target === this) closeConfirm(false);
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      if (!$('#key-modal').hidden) return closeKeyModal();
      if (!$('#credit-modal').hidden) return closeCreditModal();
      if (!$('#extend-modal').hidden) return closeExtendModal();
      if (!$('#mypw-modal').hidden) return closeMyPwModal();
      if (!$('#pw-modal').hidden) return closePwModal();
      if (!$('#confirm').hidden) return closeConfirm(false);
    });
  }

  /* ---------- init ---------- */
  function init() {
    applyStatic();
    bindEvents();
    var remembered = loadRememberedUser();
    if (remembered) $('#admin-user').value = remembered;
    if (token) {
      enterDash();
    } else {
      showLogin();
      setTimeout(function () {
        try { (remembered ? $('#admin-pass') : $('#admin-user')).focus(); } catch (e) { /* ignore */ }
      }, 60);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
