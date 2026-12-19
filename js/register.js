/* =========================================================
   RXM X VRAD — Member self-registration (invite code only)
   ใช้ร่วมกับ POST /api/register ใน server.js
   ========================================================= */
(function () {
  'use strict';

  var C = window.RXM_CONFIG || {};
  var icon = window.icon;
  var API_BASE = (C.API_BASE || '').replace(/\/$/, '');
  var TOKEN_KEY = 'rxmx.admin.token';
  var USER_KEY = 'rxmx.admin.username';

  var MSG = {
    invalid_username: 'ชื่อผู้ใช้ต้องเป็น a-z 0-9 _ . - ยาว 3–24 ตัวอักษร',
    invalid_email: 'รูปแบบอีเมลไม่ถูกต้อง',
    email_exists: 'อีเมลนี้ถูกใช้สมัครแล้ว',
    username_exists: 'ชื่อผู้ใช้นี้มีอยู่แล้ว',
    weak_password: 'รหัสผ่านต้องยาว 6–200 ตัวอักษร',
    invalid_invite: 'โค้ดสมัครไม่ถูกต้องหรือไม่มีอยู่ในระบบ',
    invite_disabled: 'โค้ดนี้ถูก owner ปิดใช้งานแล้ว',
    invite_expired: 'โค้ดนี้หมดอายุแล้ว',
    invite_used: 'โค้ดนี้ถูกใช้ครบจำนวนแล้ว',
    too_many_attempts: 'ลองผิดหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่'
  };

  function $(s) { return document.querySelector(s); }

  function brandHTML() {
    var b = C.BRAND || { left: 'RXM', mid: 'X', right: 'VRAD' };
    return '<span>' + esc(b.left) + '</span><span class="b-x">' + esc(b.mid) + '</span><span>' + esc(b.right) + '</span>';
  }

  function brandText() {
    var b = C.BRAND || { left: 'RXM', mid: 'X', right: 'VRAD' };
    return [b.left, b.mid, b.right].join(' ');
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function apiUrl(path) {
    return (API_BASE || '') + path;
  }

  function errMsg(e) {
    if (!e) return 'เกิดข้อผิดพลาด';
    if (e.message && MSG[e.message]) return MSG[e.message];
    if (e.status === 429) return MSG.too_many_attempts;
    if (e.status === 0 || e.name === 'TypeError') return 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้';
    if (typeof e.status === 'number' && e.status >= 500) return 'เซิร์ฟเวอร์ผิดพลาด กรุณาลองใหม่';
    return 'สมัครไม่สำเร็จ กรุณาตรวจสอบข้อมูลแล้วลองใหม่';
  }

  function showErr(msg) {
    $('#reg-err').textContent = msg || '';
  }

  function toast(msg, kind) {
    var el = $('#toast');
    if (!el) return;
    el.className = 'toast ' + (kind || '');
    el.innerHTML = icon(kind === 'bad' ? 'x' : 'check', 15) + '<span>' + esc(msg) + '</span>';
    void el.offsetWidth;
    el.classList.add('show');
    setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function applyStatic() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-brand]'), function (el) {
      el.innerHTML = brandHTML();
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-icon]'), function (el) {
      var size = el.classList.contains('key-paste') ? 17 : 15;
      el.innerHTML = icon(el.getAttribute('data-icon'), size);
    });
    document.title = 'Member Registration · ' + brandText();
  }

  function bindEvents() {
    $('#btn-reg-eye').addEventListener('click', function () {
      var input = $('#reg-password');
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      this.classList.toggle('active', show);
      this.setAttribute('aria-pressed', show ? 'true' : 'false');
      input.focus();
    });

    $('#reg-username').addEventListener('input', function () {
      var cleaned = this.value.toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 24);
      if (this.value !== cleaned) this.value = cleaned;
    });

    $('#reg-email').addEventListener('input', function () {
      var cleaned = this.value.replace(/\s+/g, '').toLowerCase().slice(0, 120);
      if (this.value !== cleaned) this.value = cleaned;
    });

    $('#reg-code').addEventListener('input', function () {
      var cleaned = this.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
      if (this.value !== cleaned) this.value = cleaned;
    });

    $('#register-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      showErr('');
      var username = $('#reg-username').value.trim().toLowerCase();
      var email = $('#reg-email').value.trim().toLowerCase();
      var password = $('#reg-password').value;
      var confirm = $('#reg-confirm').value;
      var code = $('#reg-code').value.trim().toUpperCase();

      if (!/^[a-z0-9_.-]{3,24}$/.test(username)) {
        $('#reg-username').focus();
        return showErr(MSG.invalid_username);
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        $('#reg-email').focus();
        return showErr(MSG.invalid_email);
      }
      if (password.length < 6 || password.length > 200) {
        $('#reg-password').focus();
        return showErr(MSG.weak_password);
      }
      if (password !== confirm) {
        $('#reg-confirm').focus();
        return showErr('รหัสผ่านทั้งสองช่องไม่ตรงกัน');
      }
      if (!code) {
        $('#reg-code').focus();
        return showErr('กรุณากรอกโค้ดสมัครจาก owner');
      }
      if (!API_BASE && location.protocol === 'file:') {
        return showErr('ต้องเปิดผ่าน http://localhost:8090/register.html');
      }

      var btn = $('#btn-register');
      btn.classList.add('loading');
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');

      fetch(apiUrl('/api/register'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username, email: email, password: password, code: code })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          if (!r.ok) {
            var err = new Error(data.message || ('http_' + r.status));
            err.status = r.status;
            err.data = data;
            throw err;
          }
          return data;
        });
      }).then(function (res) {
        try {
          sessionStorage.setItem(TOKEN_KEY, res.token || '');
          localStorage.setItem(USER_KEY, username);
        } catch (e) { /* ignore */ }
        toast('สมัครสำเร็จ กำลังเข้าสู่แผงควบคุม...', 'ok');
        setTimeout(function () { location.replace('/admin.html'); }, 420);
      }).catch(function (e) {
        showErr(errMsg(e));
        var f = $('#reg-code');
        f.classList.add('shake');
        setTimeout(function () { f.classList.remove('shake'); }, 400);
        btn.classList.remove('loading');
        btn.disabled = false;
        btn.setAttribute('aria-busy', 'false');
      });
    });
  }

  function init() {
    applyStatic();
    bindEvents();
    setTimeout(function () {
      try { $('#reg-username').focus(); } catch (e) { /* ignore */ }
    }, 60);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
