/* =========================================================
   ตัวเชื่อมกับ backend
   API_BASE ว่าง  -> โหมดเดโม (ข้อมูลจำลองทั้งหมด)
   API_BASE มีค่า -> เรียก endpoint ตาม README.md
   ========================================================= */
window.API = (function () {
  'use strict';
  var C = window.RXM_CONFIG;
  var demo = !C.API_BASE;
  var token = null;
  var demoState = { happUsed: false, connected: false, expiresAt: 0 };

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function req(path, method, body) {
    var headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch(C.API_BASE.replace(/\/$/, '') + path, {
      method: method || 'GET',
      headers: headers,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) {
          var err = new Error(data.message || ('HTTP ' + r.status));
          err.status = r.status;
          throw err;
        }
        return data;
      });
    });
  }

  return {
    demo: demo,
    setToken: function (t) { token = t; },

    /* -> { token, expiresAt (ms), happUsed } */
    login: function (key, captchaToken) {
      if (demo) {
        return wait(700).then(function () {
          if (!C.KEY_PATTERN.test(key)) { var e = new Error('invalid_key'); e.status = 401; throw e; }
          demoState.expiresAt = Date.now() + 60 * 60 * 1000;
          return { token: 'demo-token', expiresAt: demoState.expiresAt, happUsed: demoState.happUsed };
        });
      }
      return req('/api/login', 'POST', { key: key, captcha: captchaToken || null });
    },

    /* -> { expiresAt, happUsed, connected } */
    status: function () {
      if (demo) return Promise.resolve({ happUsed: demoState.happUsed, connected: demoState.connected });
      return req('/api/status');
    },

    setFeature: function (id, value) {
      if (demo) return wait(120).then(function () { return { ok: true }; });
      return req('/api/feature', 'POST', { id: id, value: value });
    },

    /* -> { announcement: { message, level, expiresAt } | null } */
    getAnnouncement: function () {
      if (demo) return Promise.resolve({ announcement: null });
      return req('/api/announcement');
    },

    /* -> { features: { id: value, ... } } */
    getFeatures: function () {
      if (demo) return Promise.resolve({ features: null });
      return req('/api/features');
    },

    /* tab ไม่ส่ง = reset ทั้งแผง; -> { ok, features } */
    resetFeatures: function (tab) {
      if (demo) return wait(120).then(function () { return { ok: true, features: null }; });
      return req('/api/features/reset', 'POST', tab ? { tab: tab } : {});
    },

    setServer: function (id) {
      if (demo) return Promise.resolve({ ok: true });
      return req('/api/server', 'POST', { id: id });
    },

    /* -> { url: 'ข้อความคอนฟิกสำหรับคัดลอก', happLink: 'ลิงก์เปิดแอป Happ' } */
    getConfig: function (serverId) {
      if (demo) return Promise.resolve({ url: '', happLink: '' });
      return req('/api/config?server=' + encodeURIComponent(serverId));
    },

    logout: function () {
      if (demo) return Promise.resolve({ ok: true });
      return req('/api/logout', 'POST').catch(function () { return {}; });
    },

    /* ใช้ในโหมดเดโมเท่านั้น: จำลองว่ากด ADD TO HAPP แล้วเชื่อมต่อสำเร็จ */
    _demoConnect: function () {
      demoState.happUsed = true;
      return wait(1200).then(function () { demoState.connected = true; return demoState; });
    }
  };
})();
