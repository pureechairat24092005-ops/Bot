/* =========================================================
   RXM X VRAD — app logic
   ========================================================= */
(function () {
  'use strict';

  var C = window.RXM_CONFIG;
  var TABS = window.RXM_TABS;
  var FEAT = window.RXM_FEATURES;
  var I18N = window.RXM_I18N;
  var LANGS = window.RXM_LANGS;
  var icon = window.icon;

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('rxm.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('rxm.' + k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } },
    del: function (k) { try { localStorage.removeItem('rxm.' + k); } catch (e) { /* storage blocked */ } }
  };

  /* ---------- state ---------- */
  var defaults = {};
  var RANGE_META = {};
  var FEATURE_META = {};
  var META_ORDER = [];
  Object.keys(FEAT).forEach(function (tab) {
    FEAT[tab].forEach(function (f) {
      if (f.type === 'select') { defaults[f.id] = f.value; registerMeta(f, tab, 'select', false); }
      if (f.type === 'range') { defaults[f.id] = f.value; RANGE_META[f.id] = f; registerMeta(f, tab, 'range', false); }
      if (f.type === 'row') { defaults[f.id] = false; registerMeta(f, tab, 'bool', false); }
      if (f.type === 'grid') f.items.forEach(function (it) {
        defaults[it.id] = false;
        registerMeta(it, tab, 'bool', true);
      });
    });
  });
  function registerMeta(f, tab, kind, isItem) {
    FEATURE_META[f.id] = {
      id: f.id,
      kind: kind,
      tab: tab,
      f: f,
      label: f.label || f.id,
      desc: f.desc || '',
      icon: f.icon || '',
      risk: !!f.risk,
      requires: f.requires || '',
      hasRequiresValue: f.requiresValue !== undefined,
      requiresValue: f.requiresValue,
      isItem: !!isItem
    };
    META_ORDER.push(f.id);
  }

  var DEFAULT_HOTKEYS = {
    toggle_aim_assist: 'Alt+A',
    toggle_aim_triggerbot: 'Alt+T',
    toggle_esp_skeleton: 'Alt+S',
    toggle_rxmx_line: 'Alt+L',
    undo: 'Alt+Z',
    redo: 'Alt+Y'
  };
  var HOTKEY_DEFS = [
    { id: 'toggle_aim_assist', label: 'AIM ASSIST', kind: 'feature', feature: 'aim_assist' },
    { id: 'toggle_aim_triggerbot', label: 'TRIGGER BOT', kind: 'feature', feature: 'aim_triggerbot' },
    { id: 'toggle_esp_skeleton', label: 'SKELETON ESP', kind: 'feature', feature: 'esp_skeleton' },
    { id: 'toggle_rxmx_line', label: 'RXMX LINE', kind: 'feature', feature: 'rxmx_line' },
    { id: 'undo', label: 'Undo', kind: 'undo' },
    { id: 'redo', label: 'Redo', kind: 'redo' }
  ];

  var storedHotkeys = store.get('hotkeys', null);
  if (!storedHotkeys || typeof storedHotkeys !== 'object') storedHotkeys = {};
  var hotkeys = Object.assign({}, DEFAULT_HOTKEYS, storedHotkeys);

  var pins = store.get('pins', []);
  if (!Array.isArray(pins)) pins = [];
  var undoStack = store.get('undo', []);
  if (!Array.isArray(undoStack)) undoStack = [];
  var redoStack = store.get('redo', []);
  if (!Array.isArray(redoStack)) redoStack = [];
  var searchQuery = '';
  var pinsOnly = !!store.get('pinsOnly', false);
  var hkCapture = null;
  var announcement = null;
  var announceDismissed = store.get('announceDismissed', '');
  var saveEpoch = 0;

  var PRESETS = {
    legit: {
      aim_assist: true, aim_mode: 'LEGIT', aim_smooth: 45, aim_smooth_x: 40, aim_smooth_y: 40,
      aim_humanize: true, aim_humanize_x: 25, aim_humanize_y: 25, aim_accuracy: 85,
      aim_miss_chance: 8, aim_visibility: true, aim_triggerbot: false, aim_fov: 60,
      aim_prediction: 0, aim_recoil: 10
    },
    balanced: {
      aim_assist: true, aim_mode: 'BALANCED', aim_smooth: 25, aim_smooth_x: 22, aim_smooth_y: 22,
      aim_humanize: false, aim_accuracy: 92, aim_miss_chance: 4, aim_visibility: true,
      aim_triggerbot: false, aim_fov: 90, aim_prediction: 15, aim_recoil: 25
    },
    rage: {
      aim_assist: true, aim_mode: 'RAGE', aim_smooth: 0, aim_smooth_x: 0, aim_smooth_y: 0,
      aim_humanize: false, aim_accuracy: 100, aim_miss_chance: 0, aim_visibility: false,
      aim_triggerbot: true, aim_trigger_key: 'LMB', aim_trigger_delay: 0, aim_fov: 180,
      aim_draw_fov: true, aim_prediction: 30, aim_recoil: 50, aim_adv_skeleton: true
    }
  };

  function normRange(f, raw) {
    var min = Number(f.min), max = Number(f.max), step = Number(f.step) || 1;
    var n = Number(raw);
    if (!isFinite(n)) n = Number(f.value);
    if (!isFinite(n)) n = min;
    n = Math.round((n - min) / step) * step + min;
    n = Math.min(max, Math.max(min, n));
    return Number(n.toFixed(4));
  }

  /* ตำแหน่งเป้าล็อก: 0% = บนสุดของหัว, 100% = ปลายซี่โครง (อกล่าง) */
  var AIM_ZONES = [
    { id: 'head', label: 'HEAD', min: 0, max: 30, mid: 15 },
    { id: 'neck', label: 'NECK', min: 31, max: 45, mid: 38 },
    { id: 'body', label: 'BODY', min: 46, max: 100, mid: 73 }
  ];
  function aimZone(v) {
    for (var i = 0; i < AIM_ZONES.length; i++) {
      if (v <= AIM_ZONES[i].max) return AIM_ZONES[i];
    }
    return AIM_ZONES[AIM_ZONES.length - 1];
  }
  /* แปลง % -> พิกัด y บน SVG แบบแบ่งช่วงตามโซน ให้เส้นเล็งตรงกับกระดูกแต่ละส่วน */
  function aimY(v) {
    var y;
    if (v <= 30) y = 10 + (v / 30) * 54;            /* หัว: 10 -> 64 */
    else if (v <= 45) y = 64 + ((v - 30) / 15) * 22; /* คอ: 64 -> 86 */
    else y = 86 + ((v - 45) / 55) * 68;             /* ตัว: 86 -> 154 */
    return Math.round(y * 10) / 10;
  }

  var state = {
    lang: store.get('lang', C.DEFAULT_LANG || 'en'),
    session: store.get('session', null),
    values: Object.assign({}, defaults, store.get('values', {})),
    server: store.get('server', C.DEFAULT_SERVER || (C.SERVERS[0] && C.SERVERS[0].id)),
    tab: store.get('tab', 'esp'),
    connected: false,
    happUsed: false,
    pings: {},
    captcha: { enabled: !!(C.TURNSTILE_SITEKEY && C.REQUIRE_TURNSTILE), ready: false, failed: false, token: null, widget: null }
  };
  Object.keys(RANGE_META).forEach(function (id) {
    state.values[id] = normRange(RANGE_META[id], state.values[id]);
  });
  if (!FEAT[state.tab]) state.tab = 'esp';
  C.SERVERS.forEach(function (s) { state.pings[s.id] = s.ping; });

  function t(k) { return (I18N[state.lang] && I18N[state.lang][k]) || I18N.en[k] || k; }

  /* ---------- save state indicator ---------- */
  var saveTimer;
  function setSaveState(mode) {
    var el = $('#save-state');
    if (!el) return;
    clearTimeout(saveTimer);
    el.className = 'save-state' + (mode ? ' ' + mode : '');
    el.textContent = mode === 'saving' ? 'SAVING…' : mode === 'saved' ? 'SAVED' : mode === 'error' ? 'SAVE FAILED' : '';
    if (mode === 'saved') {
      saveTimer = setTimeout(function () {
        if (el.classList.contains('saved')) el.classList.add('idle');
      }, 2200);
    }
  }

  function applyFeatureMap(features) {
    if (!features) return false;
    var changed = false;
    Object.keys(features).forEach(function (id) {
      if (!Object.prototype.hasOwnProperty.call(defaults, id)) return;
      var v = features[id];
      if (RANGE_META[id]) v = normRange(RANGE_META[id], v);
      if (state.values[id] !== v) changed = true;
      state.values[id] = v;
    });
    Object.keys(RANGE_META).forEach(function (id) {
      var nv = normRange(RANGE_META[id], state.values[id]);
      if (state.values[id] !== nv) changed = true;
      state.values[id] = nv;
    });
    if (changed) store.set('values', state.values);
    return changed;
  }

  function resetLocal(tab) {
    var tabs = tab ? [tab] : Object.keys(FEAT);
    tabs.forEach(function (tbid) {
      (FEAT[tbid] || []).forEach(function (f) {
        if (f.type === 'row') state.values[f.id] = false;
        else if (f.type === 'select') state.values[f.id] = f.value;
        else if (f.type === 'range') state.values[f.id] = normRange(f, f.value);
        else if (f.type === 'grid') f.items.forEach(function (it) { state.values[it.id] = false; });
      });
    });
    store.set('values', state.values);
  }

  /* ---------- serialized save queue (latest value wins per feature) ---------- */
  var saveBusy = false;
  var savePending = {};
  var saveOrder = [];
  var lastSaveState = '';

  function clearSaveQueue() {
    saveEpoch++;
    savePending = {};
    saveOrder = [];
    lastSaveState = '';
    setSaveState('');
  }

  function saveFeature(id, value, rollback) {
    if (Object.prototype.hasOwnProperty.call(savePending, id)) {
      savePending[id].value = value;
      savePending[id].rollback = rollback;
    } else {
      savePending[id] = { value: value, rollback: rollback };
      saveOrder.push(id);
    }
    if (lastSaveState !== 'saving') {
      lastSaveState = 'saving';
      setSaveState('saving');
    }
    drainSaves();
  }

  function drainSaves() {
    if (saveBusy) return;
    var id = saveOrder.shift();
    if (!id) {
      if (lastSaveState === 'saving') {
        lastSaveState = 'saved';
        setSaveState('saved');
      }
      return;
    }
    var job = savePending[id];
    delete savePending[id];
    if (!job) { drainSaves(); return; }
    saveBusy = true;
    var epoch = saveEpoch;
    API.setFeature(id, job.value).then(function () {
      if (epoch !== saveEpoch) return;
      if (!saveOrder.length) {
        lastSaveState = 'saved';
        setSaveState('saved');
      }
    }).catch(function () {
      if (epoch !== saveEpoch) return;
      lastSaveState = 'error';
      setSaveState('error');
      if (job.rollback) job.rollback();
      toast(t('t_error'), 'bad');
    }).then(function () {
      saveBusy = false;
      if (saveOrder.length) drainSaves();
      else if (epoch === saveEpoch && lastSaveState === 'saving') {
        lastSaveState = 'saved';
        setSaveState('saved');
      }
    });
  }

  /* ---------- history / undo / redo ---------- */
  function recordChange(entry) {
    if (!entry) return;
    undoStack.push({
      at: Date.now(),
      id: entry.id || '',
      label: entry.label || entry.id || '',
      action: entry.action || '',
      before: entry.before || {},
      after: entry.after || {}
    });
    if (undoStack.length > 60) undoStack = undoStack.slice(-60);
    redoStack = [];
    store.set('undo', undoStack);
    store.set('redo', redoStack);
    updateHistoryButtons();
  }
  function recordValueChange(id, before, after) {
    var m = FEATURE_META[id];
    var b = {}, a = {};
    b[id] = before; a[id] = after;
    recordChange({ id: id, label: m ? m.label : id, action: 'value', before: b, after: a });
  }
  function updateHistoryButtons() {
    var u = $('#btn-undo'), r = $('#btn-redo');
    if (u) u.disabled = !undoStack.length;
    if (r) r.disabled = !redoStack.length;
  }
  function applyValuesMap(map) {
    if (!map) return;
    var changed = {};
    Object.keys(map).forEach(function (id) {
      if (!Object.prototype.hasOwnProperty.call(defaults, id)) return;
      var v = map[id];
      if (RANGE_META[id]) v = normRange(RANGE_META[id], v);
      if (state.values[id] !== v) { state.values[id] = v; changed[id] = v; }
    });
    store.set('values', state.values);
    renderFeatures(false);
    Object.keys(changed).forEach(function (id) { saveFeature(id, changed[id]); });
  }
  function undo() {
    var entry = undoStack.pop();
    if (!entry) return toast(t('t_history_empty'));
    redoStack.push(entry);
    store.set('undo', undoStack);
    store.set('redo', redoStack);
    applyValuesMap(entry.before);
    updateHistoryButtons();
    toast(t('t_undo'), 'ok');
  }
  function redo() {
    var entry = redoStack.pop();
    if (!entry) return toast(t('t_history_empty'));
    undoStack.push(entry);
    store.set('undo', undoStack);
    store.set('redo', redoStack);
    applyValuesMap(entry.after);
    updateHistoryButtons();
    toast(t('t_redo'), 'ok');
  }
  function restoreHistory(index) {
    var entry = undoStack[index];
    if (!entry) return;
    applyValuesMap(entry.before);
    undoStack = undoStack.slice(0, index);
    redoStack = [];
    store.set('undo', undoStack);
    store.set('redo', redoStack);
    updateHistoryButtons();
    closeHistory();
    toast(t('t_restored'), 'ok');
  }
  function renderHistory() {
    var el = $('#history-list');
    if (!el) return;
    if (!undoStack.length) {
      el.innerHTML = '<div class="history-empty">' + icon('history', 20) + '<span>' + esc(t('t_history_empty')) + '</span></div>';
      return;
    }
    el.innerHTML = undoStack.slice().reverse().map(function (e, ri) {
      var idx = undoStack.length - 1 - ri;
      return '<button type="button" class="history-item" data-hist="' + idx + '">' +
        '<span class="hi-ico">' + icon(e.action === 'preset' ? 'sliders' : 'history', 14) + '</span>' +
        '<span class="hi-main"><b>' + esc(e.label || e.id || '') + '</b><em>' + esc(fmtDate(e.at)) + '</em></span>' +
        '<span class="hi-restore">' + icon('rotate-ccw', 13) + '</span></button>';
    }).join('');
  }
  function openHistory() {
    renderHistory();
    var m = $('#history-modal');
    if (m) m.hidden = false;
  }
  function closeHistory() {
    var m = $('#history-modal');
    if (m) m.hidden = true;
  }

  /* ---------- pins / search / requirements ---------- */
  function isPinned(id) { return pins.indexOf(id) >= 0; }
  function togglePin(id) {
    if (!FEATURE_META[id]) return;
    var i = pins.indexOf(id);
    if (i >= 0) pins.splice(i, 1);
    else pins.push(id);
    store.set('pins', pins);
    renderFeatures(false);
    toast(t(i >= 0 ? 't_unpin' : 't_pin'), 'ok');
  }
  function isLocked(f) {
    if (!f || !f.requires) return false;
    if (!Object.prototype.hasOwnProperty.call(defaults, f.requires)) return false;
    var v = state.values[f.requires];
    if (f.requiresValue !== undefined) return String(v) !== String(f.requiresValue);
    return !v;
  }
  function titleFor(f) {
    var s = f.desc || '';
    if (f.requires) {
      var rm = FEATURE_META[f.requires];
      s += (s ? ' · ' : '') + t('t_requires') + ' ' + (rm ? rm.label : f.requires);
    }
    return s;
  }
  function matchesSearch(f) {
    if (pinsOnly && !isPinned(f.id)) return false;
    var q = String(searchQuery || '').trim().toLowerCase();
    if (!q) return true;
    var hay = ((f.label || '') + ' ' + (f.id || '') + ' ' + (f.desc || '')).toLowerCase();
    return hay.indexOf(q) >= 0;
  }
  function refreshLocks() {
    $$('[data-fid]').forEach(function (el) {
      var id = el.getAttribute('data-fid');
      var m = FEATURE_META[id];
      if (!m) return;
      var lk = isLocked(m.f);
      el.classList.toggle('locked', lk);
      el.setAttribute('title', titleFor(m.f));
      if (el.hasAttribute('data-toggle')) {
        el.setAttribute('aria-disabled', lk ? 'true' : 'false');
        el.tabIndex = lk ? -1 : 0;
      }
      $$('.opt', el).forEach(function (b) { b.disabled = lk; });
      $$('input[type="range"]', el).forEach(function (inp) { inp.disabled = lk; });
      $$('[data-zone-pick]', el).forEach(function (b) { b.disabled = lk; });
    });
  }
  function applyPreset(name) {
    var preset = PRESETS[name];
    if (!preset) return;
    var before = {}, after = {}, changed = [];
    Object.keys(preset).forEach(function (id) {
      if (!Object.prototype.hasOwnProperty.call(defaults, id)) return;
      var v = preset[id];
      if (RANGE_META[id]) v = normRange(RANGE_META[id], v);
      if (state.values[id] !== v) {
        before[id] = state.values[id];
        after[id] = v;
        changed.push(id);
      }
    });
    if (!changed.length) { toast(t('t_preset_applied'), 'ok'); return; }
    Object.keys(after).forEach(function (id) { state.values[id] = after[id]; });
    store.set('values', state.values);
    recordChange({
      id: 'preset:' + name,
      label: name.charAt(0).toUpperCase() + name.slice(1) + ' preset',
      action: 'preset', before: before, after: after
    });
    renderFeatures(false);
    changed.forEach(function (id) { saveFeature(id, state.values[id]); });
    toast(t('t_preset_applied'), 'ok');
  }
  function toggleFeature(id) {
    if (!Object.prototype.hasOwnProperty.call(defaults, id)) return;
    var m = FEATURE_META[id];
    if (m && isLocked(m.f)) return;
    var prev = state.values[id];
    var val = !prev;
    state.values[id] = val;
    store.set('values', state.values);
    var tg = $('[data-toggle="' + id + '"]');
    if (tg) setToggleUI(tg, val);
    refreshLocks();
    recordValueChange(id, prev, val);
    saveFeature(id, val, function () {
      state.values[id] = prev;
      store.set('values', state.values);
      var el = $('[data-toggle="' + id + '"]');
      if (el) setToggleUI(el, prev);
      refreshLocks();
    });
  }

  /* ---------- hotkeys ---------- */
  function persistHotkeys() { store.set('hotkeys', hotkeys); }
  function comboFromEvent(e) {
    var k = e.key;
    if (!k || /^(Control|Alt|Shift|Meta|OS)$/.test(k)) return null;
    var mods = [];
    if (e.ctrlKey) mods.push('Ctrl');
    if (e.altKey) mods.push('Alt');
    if (e.shiftKey) mods.push('Shift');
    if (e.metaKey) mods.push('Meta');
    var key = k.length === 1 ? k.toUpperCase() : k;
    if (key === ' ') key = 'Space';
    return mods.concat([key]).join('+');
  }
  function renderHotkeys() {
    var el = $('#hotkey-list');
    if (!el) return;
    el.innerHTML = HOTKEY_DEFS.map(function (d) {
      var combo = hotkeys[d.id] || '';
      var cap = hkCapture === d.id;
      return '<button type="button" class="hotkey-item' + (cap ? ' capturing' : '') + '" data-hk="' + d.id + '">' +
        '<span class="hk-label">' + esc(d.label) + '</span>' +
        '<span class="hk-combo mono">' + esc(cap ? t('t_hotkey_press') : (combo || '—')) + '</span></button>';
    }).join('');
  }
  function openHotkeys() {
    hkCapture = null;
    renderHotkeys();
    var m = $('#hotkey-modal');
    if (m) m.hidden = false;
  }
  function closeHotkeys() {
    hkCapture = null;
    var m = $('#hotkey-modal');
    if (m) m.hidden = true;
  }

  /* ---------- announcement ---------- */
  function announceId(a) { return String(a && a.updatedAt || 0) + '|' + String(a && a.message || '').slice(0, 120); }
  function renderAnnouncement() {
    var box = $('#announce');
    if (!box) return;
    if (!announcement || announceDismissed === announceId(announcement)) { box.hidden = true; return; }
    box.hidden = false;
    box.className = 'announce level-' + (announcement.level || 'info');
    var msg = $('#announce-msg');
    if (msg) msg.textContent = announcement.message;
    var ico = box.querySelector('.announce-ico');
    if (ico) ico.innerHTML = icon('megaphone', 16);
    var x = $('#announce-close');
    if (x) { x.innerHTML = icon('x', 14); x.setAttribute('aria-label', t('close')); }
  }
  function loadAnnouncement() {
    API.getAnnouncement().then(function (res) {
      announcement = res && res.announcement ? res.announcement : null;
      renderAnnouncement();
    }).catch(function () { /* banner is optional */ });
  }

  function syncFeatures() {
    setSaveState('');
    lastSaveState = '';
    API.getFeatures().then(function (res) {
      if (res && res.features && applyFeatureMap(res.features)) {
        renderFeatures(false);
      }
    }).catch(function (e) {
      if (e && e.status === 401 && state.session) { toast(t('t_expired'), 'bad'); logout(); return; }
      lastSaveState = 'error';
      setSaveState('error');
    });
  }

  function resetFeatures(tab) {
    if (!tab && !window.confirm('Reset all features to default values?')) return;
    clearSaveQueue();
    var beforeAll = Object.assign({}, state.values);
    lastSaveState = 'saving';
    setSaveState('saving');
    API.resetFeatures(tab).then(function (res) {
      if (res && res.features) applyFeatureMap(res.features);
      else resetLocal(tab);
      renderFeatures(false);
      store.set('values', state.values);
      if (tab) {
        (FEAT[tab] || []).forEach(function (f) {
          var ids = f.type === 'grid' ? f.items.map(function (it) { return it.id; }) : [f.id];
          ids.forEach(function (id) {
            if (beforeAll[id] !== state.values[id]) {
              var b = {}, a = {};
              b[id] = beforeAll[id]; a[id] = state.values[id];
              recordChange({ id: id, label: (FEATURE_META[id] && FEATURE_META[id].label) || id, action: 'reset', before: b, after: a });
            }
          });
        });
      } else {
        var b = {}, a = {};
        Object.keys(defaults).forEach(function (id) {
          if (beforeAll[id] !== state.values[id]) { b[id] = beforeAll[id]; a[id] = state.values[id]; }
        });
        if (Object.keys(a).length) recordChange({ id: 'reset:all', label: 'Reset all', action: 'reset', before: b, after: a });
      }
      lastSaveState = 'saved';
      setSaveState('saved');
    }).catch(function () {
      lastSaveState = 'error';
      setSaveState('error');
      toast(t('t_error'), 'bad');
    });
  }

  /* ---------- toast ---------- */
  var toastTimer;
  function toast(msg, kind) {
    var el = $('#toast');
    var ic = kind === 'bad' ? 'x' : kind === 'ok' ? 'check' : 'sparkles';
    el.className = 'toast ' + (kind || '');
    el.innerHTML = icon(ic, 15) + '<span>' + esc(msg) + '</span>';
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  /* ---------- static text / icons / brand ---------- */
  function brandHTML() {
    var b = C.BRAND;
    return '<span>' + esc(b.left) + '</span><span class="b-x">' + esc(b.mid) + '</span><span>' + esc(b.right) + '</span>';
  }

  function applyStatic() {
    var langDef = LANGS.filter(function (l) { return l.id === state.lang; })[0] || LANGS[0];
    document.documentElement.lang = state.lang;
    document.documentElement.dir = langDef.rtl ? 'rtl' : 'ltr';
    document.documentElement.classList.toggle('cs', state.lang !== 'en' && state.lang !== 'id' && state.lang !== 'pt');

    $$('[data-brand]').forEach(function (el) { el.innerHTML = brandHTML(); });
    $$('[data-tagline]').forEach(function (el) { el.textContent = C.BRAND.tagline; });
    $$('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    $$('[data-i18n-ph]').forEach(function (el) { el.setAttribute('placeholder', t(el.getAttribute('data-i18n-ph'))); });
    $$('[data-i18n-title]').forEach(function (el) { el.setAttribute('title', t(el.getAttribute('data-i18n-title'))); });
    $$('[data-icon]').forEach(function (el) {
      var name = el.getAttribute('data-icon');
      var keep = el.querySelector('.dot');
      el.innerHTML = icon(name, el.classList.contains('icon-btn') ? 17 : 15);
      if (keep) el.appendChild(keep);
    });

    $('#key-input').placeholder = C.KEY_PLACEHOLDER;
    $('#btn-settings').setAttribute('aria-label', t('settings'));
    $('#btn-settings').title = t('settings');
    $('#btn-logout').setAttribute('aria-label', t('logout'));
    $('#btn-logout').title = t('logout');
    ['#m-close', '#history-x', '#hotkey-x'].forEach(function (sel) {
      var el = $(sel);
      if (el) el.setAttribute('aria-label', t('close'));
    });
    var hs = $('#feat-search');
    if (hs) hs.setAttribute('aria-label', t('search_features'));
    var hx = $('#feat-search-clear');
    if (hx) hx.setAttribute('aria-label', t('close'));
    var h1 = $('#history-title');
    if (h1) h1.textContent = t('history_title');
    var h2 = $('#hotkey-title');
    if (h2) h2.textContent = t('hotkeys_title');
    renderAnnouncement();
    $('#happ-link').href = C.HAPP_DOWNLOAD_URL || '#';
    document.title = C.BRAND.left + ' ' + C.BRAND.mid + ' ' + C.BRAND.right + ' · ' + C.BRAND.tagline.toLowerCase().replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  /* =========================================================
     LOGIN
     ========================================================= */
  function showErr(msg) {
    $('#login-err').textContent = msg || '';
    if (msg) {
      var f = $('#key-field');
      f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
    }
  }

  function setLoading(on) {
    $('#btn-unlock').classList.toggle('loading', on);
    $('#btn-unlock').setAttribute('aria-busy', on ? 'true' : 'false');
  }

  /* Cloudflare Turnstile */
  function initCaptcha() {
    var box = $('#captcha');
    if (!state.captcha.enabled) { box.classList.add('off'); return; }
    window.onRxmTurnstileLoad = function () {
      try {
        state.captcha.widget = window.turnstile.render('#captcha', {
          sitekey: C.TURNSTILE_SITEKEY,
          theme: 'dark',
          language: state.lang,
          callback: function (tok) { state.captcha.token = tok; state.captcha.ready = true; showErr(''); },
          'expired-callback': function () { state.captcha.token = null; },
          'error-callback': function () { state.captcha.failed = true; }
        });
        state.captcha.ready = true;
      } catch (e) { state.captcha.failed = true; }
    };
    var s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onRxmTurnstileLoad&render=explicit';
    s.async = true; s.defer = true;
    s.onerror = function () { state.captcha.failed = true; box.classList.add('off'); };
    document.head.appendChild(s);
  }
  function resetCaptcha() {
    state.captcha.token = null;
    if (window.turnstile && state.captcha.widget !== null) { try { window.turnstile.reset(state.captcha.widget); } catch (e) { /* ignore */ } }
  }

  function unlock(ev) {
    if (ev) ev.preventDefault();
    var key = $('#key-input').value.trim().toUpperCase();
    if (!key) return showErr(t('t_enter_key'));

    /* captcha ต้องผ่านถ้าโหลดได้ (ถ้าโหลดไม่ได้ในโหมดเดโมจะข้ามให้) — ของจริงต้องตรวจ token ที่ backend */
    var mustVerify = state.captcha.enabled && !state.captcha.failed && (state.captcha.ready || !API.demo);
    if (mustVerify && !state.captcha.token) return showErr(t('t_verify'));

    showErr('');
    setLoading(true);
    API.login(key, state.captcha.token).then(function (res) {
      state.session = { token: res.token, key: key, expiresAt: res.expiresAt };
      state.happUsed = !!res.happUsed;
      store.set('session', state.session);
      API.setToken(res.token);
      enterPanel(true);
    }).catch(function () {
      showErr(t('t_invalid'));
      resetCaptcha();
    }).then(function () { setLoading(false); });
  }

  function pasteKey() {
    if (!navigator.clipboard || !navigator.clipboard.readText) return toast(t('t_paste_fail'), 'bad');
    navigator.clipboard.readText().then(function (txt) {
      $('#key-input').value = (txt || '').trim().toUpperCase();
      $('#key-input').focus();
      toast(t('t_pasted'), 'ok');
    }).catch(function () { toast(t('t_paste_fail'), 'bad'); });
  }

  function showLogin() {
    $('#view-panel').hidden = true;
    var v = $('#view-login');
    v.hidden = false;
    v.style.animation = 'none'; void v.offsetWidth; v.style.animation = '';
    stopTimers();
  }

  /* =========================================================
     PANEL
     ========================================================= */
  function enterPanel(fresh) {
    $('#view-login').hidden = true;
    var p = $('#view-panel');
    p.hidden = false;
    p.style.animation = 'none'; void p.offsetWidth; p.style.animation = '';
    renderTabs();
    renderFeatures(false);
    renderConn();
    syncFeatures();
    startTimers();
    pollStatus();
    if (fresh) toast(t('t_welcome'), 'ok');
  }

  function renderConn() {
    var c = $('#conn');
    c.classList.toggle('ok', state.connected);
    $('#conn-txt').textContent = state.connected ? t('connected') : t('not_connected');
    $('#settings-dot').hidden = state.happUsed;
  }

  function renderTabs() {
    $('#tabs').innerHTML = TABS.map(function (tb) {
      var a = tb.id === state.tab;
      return '<button type="button" role="tab" class="tab' + (a ? ' active' : '') + '" data-tab="' + tb.id + '" aria-selected="' + a + '">' +
        icon(tb.icon, 14) + '<span>' + esc(tb.label) + '</span></button>';
    }).join('');
  }

  function swHTML(on) {
    return '<span class="st">' + esc(on ? t('on') : t('off')) + '</span>';
  }
  function riskHTML() { return '<span class="risk">' + esc(t('risk')) + '</span>'; }

  function pinButton(id) {
    var on = isPinned(id);
    var label = on ? t('t_unpin') : t('t_pin');
    return '<button type="button" class="pin-btn' + (on ? ' on' : '') + '" data-pin="' + esc(id) + '" title="' + esc(label) + '" aria-label="' + esc(label) + '" aria-pressed="' + on + '">' + icon('pin', 13) + '</button>';
  }

  function rowHTML(f) {
    var on = !!state.values[f.id];
    var lk = isLocked(f);
    return '<div class="row' + (on ? ' on' : '') + (lk ? ' locked' : '') + (isPinned(f.id) ? ' pinned' : '') + '" role="button" tabindex="' + (lk ? '-1' : '0') + '" data-toggle="' + f.id + '" data-fid="' + f.id + '" aria-pressed="' + on + '"' + (lk ? ' aria-disabled="true"' : '') + ' title="' + esc(titleFor(f)) + '">' +
      (f.icon ? '<span class="ri">' + icon(f.icon, 17) + '</span>' : '') +
      '<span class="rl">' + esc(f.label) + '</span>' +
      (f.risk ? riskHTML() : '') +
      pinButton(f.id) +
      '<span class="rr">' + swHTML(on) + '<span class="switch"></span></span></div>';
  }

  function cardHTML(f) {
    var on = !!state.values[f.id];
    var lk = isLocked(f);
    return '<div class="fcard' + (on ? ' on' : '') + (lk ? ' locked' : '') + (isPinned(f.id) ? ' pinned' : '') + '" role="button" tabindex="' + (lk ? '-1' : '0') + '" data-toggle="' + f.id + '" data-fid="' + f.id + '" aria-pressed="' + on + '"' + (lk ? ' aria-disabled="true"' : '') + ' title="' + esc(titleFor(f)) + '">' +
      '<span class="ft">' + icon(f.icon || 'sparkles', 17) +
        '<span class="ft-rt">' + (f.risk ? riskHTML() : '') + pinButton(f.id) + '</span></span>' +
      '<span class="fn">' + esc(f.label) + '</span>' +
      '<span class="fb"><span class="switch"></span>' + swHTML(on) + '</span></div>';
  }

  function groupHTML(f) {
    var cur = state.values[f.id];
    var lk = isLocked(f);
    return '<div class="group' + (lk ? ' locked' : '') + (isPinned(f.id) ? ' pinned' : '') + '" role="radiogroup" data-fid="' + f.id + '" aria-label="' + esc(f.label) + '" title="' + esc(titleFor(f)) + '">' +
      '<div class="gl">' + icon(f.icon || 'palette', 13) + '<span>' + esc(f.label) + '</span>' + pinButton(f.id) + '</div>' +
      '<div class="opts' + (f.even ? ' even' : '') + '">' +
      f.options.map(function (o) {
        var a = o === cur;
        return '<button type="button" role="radio" class="opt' + (a ? ' active' : '') + '" data-opt="' + f.id + '" data-val="' + esc(o) + '" aria-checked="' + a + '"' + (lk ? ' disabled' : '') + '>' + esc(o) + '</button>';
      }).join('') + '</div></div>';
  }

  function skeletonHTML(id, v) {
    var z = aimZone(v);
    return '<div class="aim-viz">' +
      '<svg class="aim-sk" viewBox="0 0 140 200" aria-hidden="true">' +
        '<g class="sk-g" data-part="head">' +
          '<path d="M70 8C55 8 45 19 45 34c0 11 4 19 11 24v7h28v-7c7-5 11-13 11-24 0-15-10-26-25-26z"/>' +
          '<ellipse cx="61" cy="35" rx="6.5" ry="5.5"/>' +
          '<ellipse cx="79" cy="35" rx="6.5" ry="5.5"/>' +
          '<path d="M70 39l-3.5 8h7z"/>' +
          '<path d="M62 54h16M64 54v6M68 54v6M72 54v6M76 54v6"/>' +
        '</g>' +
        '<g class="sk-g" data-part="neck">' +
          '<rect x="63" y="65" width="14" height="4" rx="1.5"/>' +
          '<rect x="62" y="71" width="16" height="4" rx="1.5"/>' +
          '<rect x="62" y="77" width="16" height="4" rx="1.5"/>' +
          '<rect x="63" y="83" width="14" height="4" rx="1.5"/>' +
        '</g>' +
        '<g class="sk-g" data-part="body">' +
          '<path d="M70 88C54 88 42 98 39 116c-3 18 9 32 31 38"/>' +
          '<path d="M70 88c16 0 28 10 31 28 3 18-9 32-31 38"/>' +
          '<path d="M70 98c-10-2-20 1-26 6M70 98c10-2 20 1 26 6"/>' +
          '<path d="M70 109c-12-2-22 1-29 7M70 109c12-2 22 1 29 7"/>' +
          '<path d="M70 120c-12-2-23 2-30 7M70 120c12-2 23 2 30 7"/>' +
          '<path d="M70 131c-11-1-21 3-26 8M70 131c11-1 21 3 26 8"/>' +
          '<path d="M70 141c-9 0-17 3-21 6M70 141c9 0 17 3 21 6"/>' +
          '<path d="M70 90v52" class="sk-sternum"/>' +
          '<path d="M70 86c-12-2-24 0-36 4M70 86c12-2 24 0 36 4"/>' +
          '<path d="M34 90l-8 52 4 44M106 90l8 52-4 44"/>' +
          '<circle cx="26" cy="144" r="3.5"/>' +
          '<circle cx="114" cy="144" r="3.5"/>' +
          '<path d="M70 154v34" class="sk-spine"/>' +
          '<path d="M62 180c-4 4-6 9-6 14M78 180c4 4 6 9 6 14M56 186c4 4 10 6 14 6s10-2 14-6"/>' +
        '</g>' +
        '<g class="aim-mark" transform="translate(0 ' + aimY(v) + ')">' +
          '<line x1="8" y1="0" x2="132" y2="0"/>' +
          '<circle cx="70" cy="0" r="13"/>' +
          '<path d="M70 -19v8M70 11v8M51 0h8M81 0h8"/>' +
          '<circle cx="70" cy="0" r="2.5" class="aim-dot"/>' +
        '</g>' +
      '</svg>' +
      '<div class="aim-side">' +
        '<div class="aim-read"><b data-range-val="' + esc(id) + '">' + esc(v) + '</b><span>%</span></div>' +
        '<div class="aim-zone-name" data-range-zone="' + esc(id) + '">' + esc(z.label) + '</div>' +
        '<div class="aim-zones">' +
          AIM_ZONES.map(function (zn) {
            var a = zn.id === z.id;
            return '<button type="button" class="aim-z' + (a ? ' active' : '') + '" data-zone-pick="' + esc(id) + '"' +
              ' data-zone-val="' + zn.mid + '" aria-pressed="' + a + '">' +
              '<span class="az-dot"></span><span class="az-l">' + esc(zn.label) + '</span>' +
              '<em>' + zn.min + '–' + zn.max + '%</em></button>';
          }).join('') +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function rangeHTML(f) {
    var v = normRange(f, state.values[f.id]);
    var min = Number(f.min), max = Number(f.max), step = Number(f.step) || 1;
    var pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
    var sk = f.visual === 'skeleton';
    var z = sk ? aimZone(v) : null;
    var lk = isLocked(f);
    return '<div class="group range-card' + (sk ? ' aim-card' : '') + (lk ? ' locked' : '') + (isPinned(f.id) ? ' pinned' : '') + '" data-range-card="' + esc(f.id) + '" data-fid="' + esc(f.id) + '"' +
      (sk ? ' data-zone="' + z.id + '"' : '') + ' title="' + esc(titleFor(f)) + '">' +
      '<div class="gl">' + icon(f.icon || 'crosshair', 13) + '<span>' + esc(f.label) + '</span>' +
        (sk ? '<span class="range-val"></span>' : '<span class="range-val"><b data-range-val="' + esc(f.id) + '">' + esc(v) + '</b>' + esc(f.unit || '') + '</span>') +
        pinButton(f.id) + '</div>' +
      (sk ? skeletonHTML(f.id, v) : '') +
      '<div class="range-row">' +
        '<input type="range" class="rng" data-range="' + esc(f.id) + '" min="' + min + '" max="' + max + '" step="' + step +
          '" value="' + v + '" style="--p:' + pct.toFixed(2) + '%" aria-label="' + esc(f.label) + '"' +
          (lk ? ' disabled' : '') +
          (sk ? ' aria-valuetext="' + v + '% ' + z.label + '"' : '') + '>' +
        '<div class="range-ends"><span>' + min + esc(f.unit || '') + '</span><span>' + max + esc(f.unit || '') + '</span></div>' +
      '</div>' +
    '</div>';
  }

  function updateRangeUI(card, f, v, skipInput) {
    if (!card) return;
    var id = f.id, min = Number(f.min), max = Number(f.max);
    var pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
    var inp = card.querySelector('[data-range]');
    if (inp) {
      if (!skipInput) inp.value = String(v);
      inp.style.setProperty('--p', pct.toFixed(2) + '%');
    }
    var out = card.querySelector('[data-range-val]');
    if (out) out.textContent = String(v);
    if (f.visual === 'skeleton') {
      var z = aimZone(v);
      if (inp) inp.setAttribute('aria-valuetext', v + '% ' + z.label);
      card.setAttribute('data-zone', z.id);
      var mark = card.querySelector('.aim-mark');
      if (mark) mark.setAttribute('transform', 'translate(0 ' + aimY(v) + ')');
      var zn = card.querySelector('[data-range-zone]');
      if (zn) zn.textContent = z.label;
      $$('[data-zone-pick="' + id + '"]', card).forEach(function (b) {
        var a = Number(b.getAttribute('data-zone-val')) === z.mid;
        b.classList.toggle('active', a);
        b.setAttribute('aria-pressed', a);
      });
    }
  }

  function renderFeatures(animate) {
    var list = FEAT[state.tab] || [];
    var el = $('#feat');
    var html = [];
    list.forEach(function (f) {
      if (f.type === 'grid') {
        var items = f.items.filter(matchesSearch);
        if (!items.length) return;
        html.push('<div class="grid2">' + items.map(cardHTML).join('') + '</div>');
        return;
      }
      if (!matchesSearch(f)) return;
      if (f.type === 'row') html.push(rowHTML(f));
      else if (f.type === 'select') html.push(groupHTML(f));
      else if (f.type === 'range') html.push(rangeHTML(f));
    });
    if (!html.length) {
      var emptyMsg = searchQuery ? t('t_no_results') : (pinsOnly ? t('t_pin_empty') : t('t_no_results'));
      html.push('<div class="feat-empty">' + icon(pinsOnly ? 'pin' : 'search', 22) + '<span>' + esc(emptyMsg) + '</span></div>');
    }
    el.innerHTML = html.join('');
    refreshLocks();
    if (animate) { el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap'); }
  }

  function setToggleUI(el, on) {
    el.classList.toggle('on', on);
    el.setAttribute('aria-pressed', on);
    var st = el.querySelector('.st');
    if (st) st.textContent = on ? t('on') : t('off');
  }

  function onFeatClick(e) {
    var pb = e.target.closest('[data-pin]');
    if (pb) {
      e.preventDefault();
      e.stopPropagation();
      togglePin(pb.getAttribute('data-pin'));
      return;
    }
    var tg = e.target.closest('[data-toggle]');
    if (tg) {
      toggleFeature(tg.getAttribute('data-toggle'));
      return;
    }
    var op = e.target.closest('[data-opt]');
    if (op) {
      var gid = op.getAttribute('data-opt');
      var gm = FEATURE_META[gid];
      if (gm && isLocked(gm.f)) return;
      var v = op.getAttribute('data-val');
      if (state.values[gid] === v) return;
      var prev = state.values[gid];
      state.values[gid] = v;
      store.set('values', state.values);
      $$('[data-opt="' + gid + '"]').forEach(function (b) {
        var a = b.getAttribute('data-val') === v;
        b.classList.toggle('active', a);
        b.setAttribute('aria-checked', a);
      });
      refreshLocks();
      recordValueChange(gid, prev, v);
      saveFeature(gid, v, function () {
        state.values[gid] = prev;
        store.set('values', state.values);
        renderFeatures(false);
      });
      return;
    }
    var zp = e.target.closest('[data-zone-pick]');
    if (zp) {
      var zid = zp.getAttribute('data-zone-pick');
      var zf = RANGE_META[zid];
      if (!zf) return;
      if (isLocked(zf)) return;
      var zv = normRange(zf, Number(zp.getAttribute('data-zone-val')));
      if (state.values[zid] === zv) return;
      var zprev = state.values[zid];
      state.values[zid] = zv;
      store.set('values', state.values);
      updateRangeUI($('[data-range-card="' + zid + '"]'), zf, zv, false);
      refreshLocks();
      recordValueChange(zid, zprev, zv);
      saveFeature(zid, zv, function () {
        state.values[zid] = zprev;
        store.set('values', state.values);
        updateRangeUI($('[data-range-card="' + zid + '"]'), zf, zprev, false);
      });
    }
  }

  function onRangeInput(e) {
    var inp = e.target.closest('[data-range]');
    if (!inp) return;
    var id = inp.getAttribute('data-range');
    var f = RANGE_META[id];
    if (!f || isLocked(f)) return;
    if (!inp.hasAttribute('data-prev')) inp.setAttribute('data-prev', String(state.values[id]));
    var v = normRange(f, inp.value);
    state.values[id] = v;
    store.set('values', state.values);
    updateRangeUI(inp.closest('[data-range-card]'), f, v, true);
  }

  function onRangeChange(e) {
    var inp = e.target.closest('[data-range]');
    if (!inp) return;
    var id = inp.getAttribute('data-range');
    var f = RANGE_META[id];
    if (!f) return;
    if (isLocked(f)) { inp.disabled = true; return; }
    var v = normRange(f, inp.value);
    state.values[id] = v;
    var prevRaw = inp.getAttribute('data-prev');
    inp.removeAttribute('data-prev');
    var prev = prevRaw === null ? v : normRange(f, prevRaw);
    store.set('values', state.values);
    updateRangeUI(inp.closest('[data-range-card]'), f, v, false);
    refreshLocks();
    if (prev !== v) recordValueChange(id, prev, v);
    saveFeature(id, v, function () {
      state.values[id] = prev;
      store.set('values', state.values);
      updateRangeUI($('[data-range-card="' + id + '"]'), f, prev, false);
    });
  }

  function onTabClick(e) {
    var b = e.target.closest('[data-tab]');
    if (!b || b.getAttribute('data-tab') === state.tab) return;
    state.tab = b.getAttribute('data-tab');
    store.set('tab', state.tab);
    renderTabs();
    renderFeatures(true);
  }

  /* ---------- Happ ---------- */
  function addToHapp() {
    API.getConfig(state.server).then(function (cfg) {
      if (cfg && cfg.happLink) { window.location.href = cfg.happLink; return; }
      if (API.demo) {
        toast(t('t_demo_added'), 'ok');
        API._demoConnect().then(function (s) {
          state.happUsed = s.happUsed;
          state.connected = s.connected;
          renderConn();
          renderModal();
        });
        state.happUsed = true;
        renderConn();
        return;
      }
      toast(t('t_no_config'), 'bad');
    }).catch(function () { toast(t('t_error'), 'bad'); });
  }

  function copyConfig() {
    API.getConfig(state.server).then(function (cfg) {
      var txt = cfg && (cfg.url || cfg.happLink);
      if (!txt && API.demo) {
        var ds = null;
        C.SERVERS.forEach(function (s) { if (s.id === state.server) ds = s; });
        var dc = ds ? (ds.country || ds.flag || '') : '';
        txt = 'rxmxvrad://demo-config?server=' + state.server + (dc ? '&country=' + encodeURIComponent(dc) : '');
      }
      if (!txt) return toast(t('t_no_config'), 'bad');
      return copyText(txt).then(function () { toast(t('t_copied'), 'ok'); });
    }).catch(function () { toast(t('t_error'), 'bad'); });
  }

  function copyText(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(txt);
    return new Promise(function (res, rej) {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); res(); } catch (e) { rej(e); }
      ta.remove();
    });
  }

  function logout() {
    clearSaveQueue();
    API.logout();
    state.session = null;
    state.connected = false;
    store.del('session');
    closeModal();
    closeHistory();
    closeHotkeys();
    $('#key-input').value = '';
    resetCaptcha();
    showLogin();
    toast(t('t_logout'));
  }

  /* =========================================================
     ACCOUNT MODAL
     ========================================================= */
  var FLAGS = {
    de: '<svg viewBox="0 0 5 3"><rect width="5" height="1" fill="#000"/><rect y="1" width="5" height="1" fill="#DD0000"/><rect y="2" width="5" height="1" fill="#FFCE00"/></svg>',
    in: '<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#fff"/><rect width="30" height="6.67" fill="#FF9933"/><rect y="13.33" width="30" height="6.67" fill="#138808"/><circle cx="15" cy="10" r="2.6" fill="none" stroke="#000080" stroke-width=".8"/><circle cx="15" cy="10" r=".6" fill="#000080"/></svg>',
    sg: '<svg viewBox="0 0 30 20"><rect width="30" height="10" fill="#EF3340"/><rect y="10" width="30" height="10" fill="#fff"/><circle cx="7" cy="5" r="3.3" fill="#fff"/><circle cx="8.4" cy="5" r="3.1" fill="#EF3340"/><g fill="#fff"><circle cx="9.6" cy="3.4" r=".55"/><circle cx="11.1" cy="4.5" r=".55"/><circle cx="10.5" cy="6.3" r=".55"/><circle cx="8.7" cy="6.3" r=".55"/><circle cx="8.1" cy="4.5" r=".55"/></g></svg>',
    th: '<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#A51931"/><rect y="3.33" width="30" height="13.33" fill="#F4F5F8"/><rect y="6.67" width="30" height="6.67" fill="#2D2A4A"/></svg>',
    jp: '<svg viewBox="0 0 30 20"><rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="6" fill="#BC002D"/></svg>'
  };

  function maskKey(k) {
    if (!k) return '';
    var parts = k.split('-');
    var prefix = parts[0] || '';
    var last = k.replace(/-/g, '').slice(-4);
    return prefix + '-••••-••••-••••-' + last;
  }

  function fmtLeft(ms) {
    if (ms <= 0) return '0m';
    var s = Math.floor(ms / 1000);
    var d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    if (d > 0) return d + 'd ' + h + 'h';
    if (h > 0) return h + 'h ' + m + 'm';
    if (m > 0) return m + 'm';
    return (s % 60) + 's';
  }
  function fmtDate(ts) {
    var d = new Date(ts);
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' · ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function bestServer() {
    var best = null;
    C.SERVERS.forEach(function (s) { if (best === null || state.pings[s.id] < state.pings[best]) best = s.id; });
    return best;
  }

  function renderExpiry() {
    if (!state.session) return;
    var left = state.session.expiresAt - Date.now();
    $('#m-exp-left').textContent = fmtLeft(left);
    $('#m-exp-date').textContent = fmtDate(state.session.expiresAt);
    $('#m-exp').classList.toggle('urgent', left < 60 * 60 * 1000 + 1000);
  }

  function renderServers() {
    var best = bestServer();
    $('#m-servers').innerHTML = C.SERVERS.map(function (s) {
      var p = Math.round(state.pings[s.id]);
      var sel = s.id === state.server;
      var cls = s.id === best ? 'green' : p >= 250 ? 'red' : p >= 100 ? 'amber' : 'green';
      var pingTxt = (s.id === best ? t('best').toUpperCase() + ' ' : '') + p + ' ms';
      var flag = FLAGS[s.flag] || esc((s.flag || '').toUpperCase());
      return '<button type="button" class="srv' + (sel ? ' sel' : '') + '" data-srv="' + s.id + '" aria-pressed="' + sel + '">' +
        '<span class="sd"></span><span class="sf">' + flag + '</span>' +
        '<span class="sn" dir="ltr">' + esc(s.name) + '</span>' +
        '<span class="sr"><span class="pill mono ' + cls + '" dir="ltr">' + esc(pingTxt) + '</span>' +
        (sel ? '<span class="pill accent">' + esc(t('selected')) + '</span>' : '') + '</span></button>';
    }).join('');
  }

  function renderLangs() {
    $('#m-langs').innerHTML = LANGS.map(function (l) {
      return '<button type="button" class="lang' + (l.id === state.lang ? ' active' : '') + '" data-lang="' + l.id + '" lang="' + l.id + '">' + esc(l.label) + '</button>';
    }).join('');
  }

  function renderHapp() {
    var pill = $('#m-happ-pill');
    pill.className = 'pill ' + (state.happUsed ? 'accent' : 'green');
    pill.innerHTML = '<span class="pd"></span>' + esc(state.happUsed ? t('in_use') : t('not_used'));
    $('#m-happ-desc').textContent = state.happUsed ? t('happ_used_desc') : t('happ_not_used_desc');
  }

  function renderModal() {
    if ($('#modal').hidden) return;
    $('#m-key-val').textContent = maskKey(state.session && state.session.key);
    renderExpiry();
    renderServers();
    renderLangs();
    renderHapp();
  }

  var lastFocus = null;
  function openModal() {
    lastFocus = document.activeElement;
    $('#modal').hidden = false;
    renderModal();
    $('#m-close').focus();
  }
  function closeModal() {
    if ($('#modal').hidden) return;
    $('#modal').hidden = true;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function onModalClick(e) {
    if (e.target === $('#modal')) return closeModal();
    var s = e.target.closest('[data-srv]');
    if (s) {
      var id = s.getAttribute('data-srv');
      if (id === state.server) return;
      state.server = id;
      store.set('server', id);
      renderServers();
      API.setServer(id).then(function () { toast(t('t_server'), 'ok'); }).catch(function () { toast(t('t_error'), 'bad'); });
      return;
    }
    var l = e.target.closest('[data-lang]');
    if (l) {
      state.lang = l.getAttribute('data-lang');
      store.set('lang', state.lang);
      applyStatic();
      renderConn();
      renderFeatures(false);
      renderModal();
    }
  }

  /* =========================================================
     TIMERS: expiry, ping, status
     ========================================================= */
  var timers = [];
  function stopTimers() { timers.forEach(clearInterval); timers = []; }
  function startTimers() {
    stopTimers();
    timers.push(setInterval(function () {
      if (!state.session) return;
      if (Date.now() >= state.session.expiresAt) { toast(t('t_expired'), 'bad'); logout(); return; }
      if (!$('#modal').hidden) renderExpiry();
    }, 1000));
    timers.push(setInterval(updatePings, 5000));
    timers.push(setInterval(loadAnnouncement, 60000));
    if (!API.demo) timers.push(setInterval(pollStatus, 6000));
  }

  function measure(url) {
    var t0 = performance.now();
    return fetch(url + (url.indexOf('?') < 0 ? '?' : '&') + '_=' + Date.now(), { mode: 'no-cors', cache: 'no-store' })
      .then(function () { return performance.now() - t0; });
  }

  function updatePings() {
    var jobs = C.SERVERS.map(function (s) {
      if (s.pingUrl) return measure(s.pingUrl).then(function (ms) { state.pings[s.id] = ms; }).catch(function () { /* keep last */ });
      var base = s.ping || 100;
      state.pings[s.id] = base * (0.93 + Math.random() * 0.14);
      return Promise.resolve();
    });
    Promise.all(jobs).then(function () { if (!$('#modal').hidden) renderServers(); });
  }

  function pollStatus() {
    API.status().then(function (s) {
      if (!s) return;
      state.connected = !!s.connected;
      state.happUsed = !!s.happUsed;
      if (s.expiresAt && state.session) { state.session.expiresAt = s.expiresAt; store.set('session', state.session); }
      renderConn();
      renderModal();
    }).catch(function (e) {
      if (e && e.status === 401 && state.session) { toast(t('t_expired'), 'bad'); logout(); }
    });
  }

  /* =========================================================
     PANEL TOOLS: search, pins, history, hotkeys
     ========================================================= */
  function isTypingTarget(el) {
    if (!el) return false;
    var tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function onSearchInput() {
    var inp = $('#feat-search');
    searchQuery = inp ? inp.value : '';
    var clr = $('#feat-search-clear');
    if (clr) clr.hidden = !searchQuery;
    renderFeatures(false);
  }

  function clearSearch() {
    var inp = $('#feat-search');
    if (inp) { inp.value = ''; inp.focus(); }
    searchQuery = '';
    var clr = $('#feat-search-clear');
    if (clr) clr.hidden = true;
    renderFeatures(false);
  }

  function togglePinsOnly() {
    pinsOnly = !pinsOnly;
    store.set('pinsOnly', pinsOnly);
    var b = $('#btn-pins-only');
    if (b) {
      b.classList.toggle('on', pinsOnly);
      b.setAttribute('aria-pressed', String(pinsOnly));
    }
    renderFeatures(false);
  }

  function onGlobalKeydown(e) {
    var inHotkeyModal = !$('#hotkey-modal').hidden;
    var inHistoryModal = !$('#history-modal').hidden;
    if (inHotkeyModal) {
      if (!hkCapture) {
        if (e.key === 'Escape') closeHotkeys();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') { hkCapture = null; renderHotkeys(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        hotkeys[hkCapture] = '';
        persistHotkeys();
        hkCapture = null;
        renderHotkeys();
        return;
      }
      var combo = comboFromEvent(e);
      if (!combo) return;
      var targetId = hkCapture;
      Object.keys(hotkeys).forEach(function (k) {
        if (k !== targetId && hotkeys[k] === combo) hotkeys[k] = '';
      });
      hotkeys[targetId] = combo;
      persistHotkeys();
      hkCapture = null;
      renderHotkeys();
      return;
    }
    if (e.key === 'Escape') {
      if (inHistoryModal) closeHistory();
      if (!$('#modal').hidden) closeModal();
      return;
    }
    if (isTypingTarget(e.target)) return;
    if (!$('#view-panel') || $('#view-panel').hidden) return;
    var combo = comboFromEvent(e);
    if (!combo) return;
    var matched = null;
    HOTKEY_DEFS.forEach(function (d) {
      if (hotkeys[d.id] && hotkeys[d.id] === combo) matched = d;
      });
    if (!matched) return;
    if (matched.kind === 'feature') {
      var meta = FEATURE_META[matched.feature];
      if (!meta) return;
      e.preventDefault();
      toggleFeature(matched.feature);
    } else if (matched.kind === 'undo') {
      e.preventDefault();
      undo();
    } else if (matched.kind === 'redo') {
      e.preventDefault();
      redo();
    }
  }

  /* =========================================================
     BOOT
     ========================================================= */
  function boot() {
    applyStatic();
    initCaptcha();
    updateHistoryButtons();
    loadAnnouncement();

    var po = $('#btn-pins-only');
    if (po && pinsOnly) { po.classList.add('on'); po.setAttribute('aria-pressed', 'true'); }

    $('#login-form').addEventListener('submit', unlock);
    $('#btn-paste').addEventListener('click', pasteKey);
    $('#key-input').addEventListener('input', function () {
      var el = this, pos = el.selectionStart;
      el.value = el.value.toUpperCase();
      try { el.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
      if ($('#login-err').textContent) showErr('');
    });

    $('#tabs').addEventListener('click', onTabClick);
    $('#feat').addEventListener('click', onFeatClick);
    $('#feat').addEventListener('input', onRangeInput);
    $('#feat').addEventListener('change', onRangeChange);
    $('#feat').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (isTypingTarget(e.target)) return;
      var tg = e.target.closest('[data-toggle]');
      if (!tg || e.target.closest('[data-pin]')) return;
      e.preventDefault();
      toggleFeature(tg.getAttribute('data-toggle'));
    });

    var fs = $('#feat-search');
    if (fs) fs.addEventListener('input', onSearchInput);
    var fsc = $('#feat-search-clear');
    if (fsc) fsc.addEventListener('click', clearSearch);
    var bpo = $('#btn-pins-only');
    if (bpo) bpo.addEventListener('click', togglePinsOnly);
    $$('.preset-btn').forEach(function (b) {
      b.addEventListener('click', function () { applyPreset(b.getAttribute('data-preset')); });
    });
    var bu = $('#btn-undo');
    if (bu) bu.addEventListener('click', undo);
    var br = $('#btn-redo');
    if (br) br.addEventListener('click', redo);
    var bh = $('#btn-history');
    if (bh) bh.addEventListener('click', openHistory);
    var hx = $('#history-x');
    if (hx) hx.addEventListener('click', closeHistory);
    var hm = $('#history-modal');
    if (hm) {
      hm.addEventListener('click', function (e) { if (e.target === hm) closeHistory(); });
      hm.addEventListener('click', function (e) {
        var item = e.target.closest('[data-hist]');
        if (item) restoreHistory(Number(item.getAttribute('data-hist')));
      });
    }
    var bk = $('#btn-hotkeys');
    if (bk) bk.addEventListener('click', openHotkeys);
    var kx = $('#hotkey-x');
    if (kx) kx.addEventListener('click', closeHotkeys);
    var km = $('#hotkey-modal');
    if (km) km.addEventListener('click', function (e) { if (e.target === km) closeHotkeys(); });
    var kl = $('#hotkey-list');
    if (kl) kl.addEventListener('click', function (e) {
      var it = e.target.closest('[data-hk]');
      if (!it) return;
      hkCapture = it.getAttribute('data-hk');
      renderHotkeys();
    });
    var kr = $('#hotkeys-reset');
    if (kr) kr.addEventListener('click', function () {
      hotkeys = Object.assign({}, DEFAULT_HOTKEYS);
      persistHotkeys();
      hkCapture = null;
      renderHotkeys();
      toast(t('t_hotkeys_reset'), 'ok');
    });
    var ac = $('#announce-close');
    if (ac) ac.addEventListener('click', function () {
      if (announcement) {
        announceDismissed = announceId(announcement);
        store.set('announceDismissed', announceDismissed);
      }
      renderAnnouncement();
    });

    $('#btn-reset-tab').addEventListener('click', function () { resetFeatures(state.tab); });
    $('#btn-reset-all').addEventListener('click', function () { resetFeatures(''); });
    $('#btn-add').addEventListener('click', addToHapp);
    $('#btn-copy').addEventListener('click', copyConfig);
    $('#btn-settings').addEventListener('click', openModal);
    $('#btn-logout').addEventListener('click', logout);
    $('#m-close').addEventListener('click', closeModal);
    $('#modal').addEventListener('click', onModalClick);
    $('#happ-link').addEventListener('click', function (e) {
      if (!C.HAPP_DOWNLOAD_URL || C.HAPP_DOWNLOAD_URL === '#') { e.preventDefault(); toast(t('t_no_config'), 'bad'); }
    });
    document.addEventListener('keydown', onGlobalKeydown);

    if (state.session && state.session.expiresAt > Date.now()) {
      API.setToken(state.session.token);
      enterPanel(false);
    } else {
      store.del('session');
      state.session = null;
      showLogin();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
