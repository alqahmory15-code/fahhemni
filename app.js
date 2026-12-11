/* فهمنى (Fahhemni) - تطبيق صفحة واحدة، بدون build وبدون أي طلبات لسيرفر خاص بينا.
   الملف ده classic script (مش module) عشان يشتغل جوه WebView من file:// كمان. */
(function () {
  'use strict';

  var KEY_STORE = 'fahhemni.geminiKey';
  var MODEL_STORE = 'fahhemni.geminiModel';
  var DEFAULT_MODEL = 'gemini-3.8-flash';
  var API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
  var MAX_CHARS = 9000;
  var MAX_PAGES = 80;

  var state = {
    doc: null,
    pages: [],          // [{num, text, words}]
    pageIndex: null,
    lesson: null,
    stepIndex: 0,
    built: [],          // elements already on the board
    mode: 'demo',
    sourceText: '',
    fileName: ''
  };

  // ---------- helpers ----------
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined && text !== null) { n.textContent = text; }
    return n;
  }
  function storageGet(k) { try { return window.localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function storageSet(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function storageDel(k) { try { window.localStorage.removeItem(k); } catch (e) {} }

  // ---------- دروس محفوظة على الجهاز ----------
  var LESSONS_STORE = 'fahhemni.lessons';
  var MAX_SAVED = 20;

  function getSaved() {
    try {
      var raw = storageGet(LESSONS_STORE);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function writeSaved(list) {
    for (var guard = 0; guard < 6; guard++) {
      if (storageSet(LESSONS_STORE, JSON.stringify(list))) { return true; }
      if (!list.length) { return false; }
      list.pop(); // المساحة خلصت: نشيل الأقدم
    }
    return false;
  }

  function saveLessonRecord(lesson, meta) {
    var list = getSaved();
    var rec = {
      id: 'l' + Date.now() + Math.floor(Math.random() * 1000),
      title: lesson.title || 'درس',
      sub: meta || '',
      at: Date.now(),
      sourceText: state.sourceText || '',
      lesson: lesson
    };
    list.unshift(rec);
    if (list.length > MAX_SAVED) { list = list.slice(0, MAX_SAVED); }
    var ok = writeSaved(list);
    renderSaved();
    return ok;
  }

  function deleteSaved(id) {
    var list = getSaved().filter(function (r) { return r.id !== id; });
    writeSaved(list);
    renderSaved();
    toast('الدرس اتمسح من الجهاز.');
  }

  function dateLabel(ts) {
    try {
      return new Date(ts).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
    } catch (e) {
      var d = new Date(ts);
      return d.getDate() + '/' + (d.getMonth() + 1);
    }
  }

  function renderSaved() {
    var list = getSaved();
    var wrap = $('saved-wrap');
    var box = $('saved-list');
    box.textContent = '';
    if (!list.length) { wrap.hidden = true; return; }
    wrap.hidden = false;
    list.forEach(function (rec) {
      var item = el('div', 'saved-item');
      var open = el('button', 'saved-open');
      open.type = 'button';
      fillBidi(open.appendChild(el('span', 'saved-title')), rec.title);
      fillBidi(open.appendChild(el('span', 'saved-meta')), (rec.sub ? rec.sub + ' · ' : '') + dateLabel(rec.at));
      open.addEventListener('click', function () { openSaved(rec); });
      var del = el('button', 'saved-del', '✕');
      del.type = 'button';
      del.setAttribute('aria-label', 'امسح الدرس');
      del.addEventListener('click', function (ev) {
        ev.stopPropagation();
        deleteSaved(rec.id);
      });
      item.appendChild(open);
      item.appendChild(del);
      box.appendChild(item);
    });
  }

  function openSaved(rec) {
    state.mode = 'saved';
    state.sourceText = rec.sourceText || '';
    renderBoard(rec.lesson, { sub: (rec.sub ? rec.sub + ' · ' : '') + 'محفوظ على جهازك' });
    show('screen-board');
  }

  // بيلف الكلمات والرموز اللاتينية جوه الكلام العربى فى عزل اتجاهى،
  // عشان حاجات زى C++ أو 5 > 3 تطلع صح مش مقلوبة.
  function bidiFix(s) {
    var t = String(s === undefined || s === null ? '' : s);
    return t.replace(/[A-Za-z][A-Za-z0-9+#._-]*(?:\[[0-9A-Za-z_]*\])*(?:[ \t]*(?:[<>=!+*/-][ \t]*)?[0-9][A-Za-z0-9.]*)*/g, function (m) {
      return '\u2066' + m + '\u2069';
    });
  }

  // نفس الفكرة بس على مستوى الـ DOM: كل توكن إنجليزى يبقى <span class="lat"> معزول،
  // فمش بيلخبط اتجاه السطر ولا بياخد مقاسات خط مختلفة عن العربي.
  var LATIN_RE = /[A-Za-z][A-Za-z0-9+#._-]*(?:\[[0-9A-Za-z_]*\])*(?:[ \t]*(?:[<>=!+*/-][ \t]*)?[0-9][A-Za-z0-9.]*)*/g;
  function fillBidi(node, text) {
    var t = String(text === undefined || text === null ? '' : text);
    var last = 0;
    var m;
    LATIN_RE.lastIndex = 0;
    while ((m = LATIN_RE.exec(t)) !== null) {
      if (m.index > last) { node.appendChild(document.createTextNode(t.slice(last, m.index))); }
      var sp = document.createElement('span');
      sp.className = 'lat';
      sp.setAttribute('dir', 'ltr');
      sp.textContent = m[0];
      node.appendChild(sp);
      last = m.index + m[0].length;
      if (m[0].length === 0) { LATIN_RE.lastIndex++; }
    }
    if (last < t.length) { node.appendChild(document.createTextNode(t.slice(last))); }
    return node;
  }

  var toastTimer = null;
  function toast(msg, bad) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'toast' + (bad ? ' is-bad' : '');
    t.hidden = false;
    if (toastTimer) { clearTimeout(toastTimer); }
    toastTimer = setTimeout(function () { t.hidden = true; }, bad ? 6500 : 3800);
  }

  function show(screenId) {
    ['screen-home', 'screen-upload', 'screen-board', 'screen-unlock'].forEach(function (id) {
      var s = $(id);
      if (s) { s.hidden = (id !== screenId); }
    });
    window.scrollTo(0, 0);
  }

  function getKey() { return storageGet(KEY_STORE).trim(); }
  function getModel() { return (storageGet(MODEL_STORE).trim() || DEFAULT_MODEL); }

  // ---------- كود التفعيل (أوفلاين) ----------
  var UNLOCK_STORE = 'fahhemni.unlock';
  var USED_STORE = 'fahhemni.usedCodes';
  var REQUIRE_UNLOCK = (window.SABOORA_REQUIRE_UNLOCK !== false);

  function todayISO() {
    var d = new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  function getUnlock() {
    try {
      var raw = storageGet(UNLOCK_STORE);
      var u = raw ? JSON.parse(raw) : null;
      return (u && u.expiry) ? u : null;
    } catch (e) { return null; }
  }

  function usedCodes() {
    try {
      var raw = storageGet(USED_STORE);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function hasActiveUnlock() {
    if (!REQUIRE_UNLOCK) { return true; }
    var u = getUnlock();
    if (!u) { return false; }
    return u.expiry >= todayISO();
  }

  function renderUnlockUI() {
    var u = getUnlock();
    var badge = $('unlock-badge');
    var box = $('unlock-state');
    if (!REQUIRE_UNLOCK) {
      badge.textContent = 'الكود مش مطلوب دلوقتى';
      badge.className = 'unlock-badge is-on';
      box.className = 'unlock-state is-off';
      box.textContent = 'التفعيل بالكود متوقف فى النسخة دى (SABOORA_REQUIRE_UNLOCK = false).';
      return;
    }
    if (u && u.expiry >= todayISO()) {
      badge.textContent = 'مفعّل لحد ' + u.expiry;
      badge.className = 'unlock-badge is-on';
      box.className = 'unlock-state';
      box.textContent = 'مفعّل بكود شغال لحد ' + u.expiry + '. الكود محفوظ على الجهاز: ';
      var codeEl = document.createElement('code');
      codeEl.className = 'fp';
      codeEl.setAttribute('dir', 'ltr');
      codeEl.textContent = u.code;
      box.appendChild(codeEl);
    } else if (u) {
      badge.textContent = 'الكود انتهى';
      badge.className = 'unlock-badge';
      box.className = 'unlock-state is-off';
      box.textContent = 'آخر كود انتهى فى ' + u.expiry + ': ';
      var oldEl = document.createElement('code');
      oldEl.className = 'fp';
      oldEl.setAttribute('dir', 'ltr');
      oldEl.textContent = u.code;
      box.appendChild(oldEl);
      box.appendChild(document.createTextNode(' — محتاج كود جديد.'));
    } else {
      badge.textContent = 'مش مفعّل بكود';
      badge.className = 'unlock-badge';
      box.className = 'unlock-state is-off';
      box.textContent = 'لسه مفيش كود على الجهاز. الوضع الجاهز شغال من غير كود، والوضع الحى محتاج كود.';
    }
  }

  function openUnlock(message) {
    $('unlock-msg').textContent = message || '';
    renderUnlockUI();
    show('screen-unlock');
  }

  function formatCodeInput() {
    var L = window.FahhemniLicense;
    var inp = $('code-input');
    var pos = inp.selectionStart;
    var before = inp.value.length;
    if (!L) { return; }
    var formatted = L.format(inp.value);
    inp.value = formatted;
    var delta = formatted.length - before;
    try { inp.setSelectionRange(pos + delta, pos + delta); } catch (e) {}
  }

  function activateCode() {
    var L = window.FahhemniLicense;
    var msg = $('unlock-msg');
    if (!L) { msg.textContent = 'ملف الأكواد (license.js) مش محمّل.'; return; }
    var res = L.verifyCode($('code-input').value);
    if (!res.ok) { msg.textContent = res.message; return; }
    var used = usedCodes();
    if (used.indexOf(res.code) !== -1) {
      msg.textContent = 'الكود ده اتستخدم على الجهاز ده قبل كده، ومش بيتفعّل تانى.';
      return;
    }
    used.push(res.code);
    storageSet(USED_STORE, JSON.stringify(used));
    storageSet(UNLOCK_STORE, JSON.stringify({ code: res.code, expiry: res.expiry, at: Date.now() }));
    $('code-input').value = '';
    msg.textContent = '';
    renderUnlockUI();
    toast('اتفعّل لحد ' + res.expiry + '.');
    setTimeout(function () { show('screen-home'); }, 800);
  }

  function refreshKeyStatus() {
    var has = !!getKey();
    var st = $('key-status');
    st.textContent = has ? 'الوضع الحى: المفتاح متسجل ✓ (تقدر ترفع PDF وتشرحه)' : 'الوضع الحى: مش متسجل مفتاح، فالشرح من ملفاتك مش شغال';
    st.className = 'key-status' + (has ? ' is-on' : '');
    var pill = $('mode-pill');
    if (has) { pill.textContent = 'الوضع الحى شغال'; pill.className = 'pill is-live'; }
    else { pill.textContent = 'درس جاهز'; pill.className = 'pill'; }
    $('key-warn').hidden = has;
  }

  // ---------- settings ----------
  function openSettings() {
    $('key-input').value = getKey();
    $('model-input').value = getModel();
    $('test-result').hidden = true;
    $('model-select').hidden = true;
    $('settings-modal').hidden = false;
  }
  function closeSettings() { $('settings-modal').hidden = true; }

  function saveSettings() {
    var k = $('key-input').value.trim();
    var m = $('model-input').value.trim() || DEFAULT_MODEL;
    if (k) { storageSet(KEY_STORE, k); } else { storageDel(KEY_STORE); }
    storageSet(MODEL_STORE, m);
    refreshKeyStatus();
    updateGenerateButton();
    closeSettings();
    toast(k ? 'اتحفظ المفتاح فى المتصفح بتاعك بس.' : 'المفتاح اتمسح.');
  }

  function testResult(msg, bad) {
    var r = $('test-result');
    r.textContent = msg;
    r.className = 'test-result' + (bad ? ' is-bad' : '');
    r.hidden = false;
  }

  async function listModels(key) {
    var res = await fetch(API_BASE + '/models?pageSize=200', {
      method: 'GET',
      headers: { 'x-goog-api-key': key }
    });
    var data = await readJson(res);
    if (!res.ok) { throw apiError(res, data); }
    return (data.models || []).filter(function (m) {
      var methods = m.supportedGenerationMethods || [];
      return methods.indexOf('generateContent') !== -1;
    });
  }

  async function testKey() {
    var key = $('key-input').value.trim();
    if (!key) { testResult('اكتب المفتاح الأول.', true); return; }
    testResult('بجرب المفتاح...');
    try {
      var models = await listModels(key);
      var names = models.map(function (m) { return String(m.name || '').replace(/^models\//, ''); });
      var flash = names.filter(function (n) { return /flash/i.test(n); });
      testResult('المفتاح شغال ✓ وفيه ' + names.length + ' موديل بيشتغل مع الشرح.' +
        (flash.length ? ' أسرع اختيار: ' + flash.slice(0, 3).join(' / ') : ''));
      fillModelSelect(flash.length ? flash : names);
      // لو الموديل المكتوب مش من ضمن المتاح، نختار واحد شغال بدل ما يفشل أول طلب
      var current = $('model-input').value.trim();
      if (names.indexOf(current) === -1) {
        var pick = flash[0] || names[0];
        $('model-input').value = pick;
        storageSet(MODEL_STORE, pick);
        testResult('المفتاح شغال ✓ والموديل اتظبط على ' + pick + ' لأنه هو المتاح.');
      }
    } catch (e) {
      testResult('المفتاح مش شغال: ' + e.message, true);
    }
  }

  function fillModelSelect(names) {
    var sel = $('model-select');
    sel.textContent = '';
    var ph = el('option', null, 'اختار موديل (' + names.length + ')');
    ph.value = '';
    sel.appendChild(ph);
    names.forEach(function (n) {
      var o = el('option', null, n);
      o.value = n;
      sel.appendChild(o);
    });
    sel.hidden = false;
  }

  async function pickModelFromList(key, current) {
    var models = await listModels(key);
    var names = models.map(function (m) { return String(m.name || '').replace(/^models\//, ''); });
    if (!names.length) { throw new Error('مفيش موديل متاح للمفتاح ده.'); }
    var flashFast = names.filter(function (n) { return /flash/i.test(n) && !/thinking|image|tts|audio|live/i.test(n); });
    var flashAny = names.filter(function (n) { return /flash/i.test(n); });
    var order = [];
    [flashFast, flashAny, names].forEach(function (group) {
      group.forEach(function (n) { if (order.indexOf(n) === -1) { order.push(n); } });
    });
    fillModelSelect(order);
    var pick = order.filter(function (n) { return n !== current; })[0];
    if (!pick) {
      var e = new Error('الموديل ' + current + ' مش موجود، والمفتاح ماعندهوش موديل تانى. جرّب مفتاح تانى.');
      e.noModel = true;
      throw e;
    }
    storageSet(MODEL_STORE, pick);
    $('model-input').value = pick;
    toast('الموديل ' + current + ' مش موجود، فجربت ' + pick);
    return pick;
  }

  // ---------- api ----------
  function apiError(res, data) {
    var msg = (data && data.error && data.error.message) || ('HTTP ' + res.status);
    var reason = '';
    try { reason = data.error.details[0].reason || ''; } catch (e) {}
    var err = new Error(msg);
    err.status = res.status;
    err.reason = reason;
    err.raw = msg;
    return err;
  }

  async function readJson(res) {
    var txt = await res.text();
    try { return JSON.parse(txt); } catch (e) { return { __text: txt }; }
  }

  function arabicApiMessage(err) {
    var m = String(err.message || '');
    if (err.reason === 'API_KEY_INVALID' || /API key not valid/i.test(m)) {
      return 'المفتاح مش صالح. هاته من aistudio.google.com/apikey وحطه فى الإعدادات.';
    }
    if (err.status === 429 || /quota|RESOURCE_EXHAUSTED/i.test(m)) {
      return 'عديت الحد المسموح دلوقتى. استنى دقيقة وجرب تانى، أو جرّب موديل تانى من الإعدادات.';
    }
    if (err.status === 403 || /PERMISSION_DENIED/i.test(m)) {
      return 'المفتاح مش مسموح له بالموديل ده. جرّب "هات المتاح" فى الإعدادات واختار موديل تانى.';
    }
    if (err.status === 404 || /not found|NOT_FOUND/i.test(m)) {
      return 'الموديل مش موجود للمفتاح ده. اضغط "هات المتاح" فى الإعدادات واختار واحد.';
    }
    if (err.status === 400 && /safety|blocked|SAFETY/i.test(m)) {
      return 'جوجل رفضت الصفحة دى (فلتر محتوى). جرّب صفحة تانية.';
    }
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) {
      return 'مفيش اتصال بالنت. الوضع الحى محتاج نت، أما الدرس الجاهز فشغال من غير نت.';
    }
    return 'حصلت مشكلة: ' + m;
  }

  function buildPrompt(pageText, meta) {
    var head = 'دى صفحة من محاضرة جامعية' + (meta ? ' (' + meta + ')' : '') + '.\n' +
      'حوّلها لدرس على سبورة، خطوة خطوة، للطالب ده: مصرى فى أولى حاسبات، الإنجليزى بتاعه ضعيف، والامتحان بالإنجليزى.';
    var rules = [
      'المصطلح أو التعريف الإنجليزى لازم يتنقل حرفيًا زى ما هو مكتوب فى النص، من غير ترجمة ولا تصحيح ولا إضافة.',
      'الشرح كله بالعامية المصرية اللى بيتكلم بيها الطلبة، مفيش فصحى ولا كلام أكاديمى ولا مقدمات، جمل قصيرة زى مدرس واقف على السبورة.',
      'الإنجليزى يظهر بس فى المصطلح أو التعريف المنقول حرفيًا من المحاضرة. باقى الشرح عربى، والكود بس هو اللى إنجليزى.',
      'كل خطوة: مصطلح واحد بس. متجمعش اتنين فى خطوة.',
      'كل خطوة لازم يكون معاها مثال ملموس (كود لو الكود مناسب، أو رقم/حالة لو مش كود).',
      'من 5 لـ 8 خطوات. متخترعش معلومات مش فى الصفحة.',
      'رجّع JSON بس بالشكل ده: {"title": "...", "steps": [{"term": "...", "english": "...", "arabic": "...", "example": "...", "exampleAr": "..."}]}'
    ];
    return head + '\n\n' + rules.map(function (r, i) { return (i + 1) + ') ' + r; }).join('\n') +
      '\n\nنص الصفحة:\n<<<\n' + pageText + '\n>>>';
  }

  var SCHEMA = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            term: { type: 'string' },
            english: { type: 'string' },
            arabic: { type: 'string' },
            example: { type: 'string' },
            exampleAr: { type: 'string' }
          },
          required: ['term', 'english', 'arabic', 'example']
        }
      }
    },
    required: ['title', 'steps']
  };

  async function postGenerate(model, prompt, cfgMode, key) {
    var cfg = { temperature: 0.35, maxOutputTokens: 4096 };
    if (cfgMode === 'responseFormat') {
      cfg.responseFormat = { text: { mimeType: 'APPLICATION_JSON', schema: SCHEMA } };
    } else if (cfgMode === 'legacy') {
      cfg.responseMimeType = 'application/json';
      cfg.responseSchema = SCHEMA;
    }
    var body = {
      systemInstruction: { parts: [{ text: 'انت مدرس مصرى بيشرح لطالب فى أولى حاسبات. بتشرح بالعربى المصرى البسيط، وبتسيب المصطلح الإنجليزى زى ما هو. بترجع JSON بس.' }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: cfg
    };

    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 90000);
    try {
      var res = await fetch(API_BASE + '/models/' + encodeURIComponent(model) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      var data = await readJson(res);
      return { res: res, data: data };
    } catch (e) {
      if (e && e.name === 'AbortError') {
        var t = new Error('الطلب خد وقت أطول من 90 ثانية. جرب تانى.');
        t.timeout = true;
        throw t;
      }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  function extractText(data) {
    try {
      var parts = data.candidates[0].content.parts;
      return parts.map(function (p) { return p.text || ''; }).join('');
    } catch (e) { return ''; }
  }

  function parseLesson(raw) {
    var txt = String(raw || '').trim();
    txt = txt.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    var start = txt.indexOf('{');
    var end = txt.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) { return null; }
    var obj;
    try { obj = JSON.parse(txt.slice(start, end + 1)); } catch (e) { return null; }
    if (!obj || !obj.steps || !obj.steps.length) { return null; }
    var steps = obj.steps.filter(function (s) { return s && (s.term || s.english || s.arabic); })
      .map(function (s) {
        return {
          term: String(s.term || '').trim(),
          english: String(s.english || '').trim(),
          arabic: String(s.arabic || '').trim(),
          example: String(s.example || '').trim(),
          exampleAr: String(s.exampleAr || '').trim()
        };
      });
    if (!steps.length) { return null; }
    return {
      title: String(obj.title || '').trim() || 'درس من الصفحة',
      steps: steps.slice(0, 12),
      closing: String(obj.closing || '').trim()
    };
  }

  async function generateLesson(pageText, meta) {
    var key = getKey();
    if (!key) { throw new Error('NO_KEY'); }
    if (navigator.onLine === false) {
      var off = new Error('مفيش نت. الوضع الحى محتاج نت.');
      off.offline = true;
      throw off;
    }

    var prompt = buildPrompt(pageText, meta);
    var model = getModel();
    var modes = ['responseFormat', 'legacy', 'plain'];
    var modelFixed = false;
    var lastErr = null;

    for (var i = 0; i < modes.length; i++) {
      var mode = modes[i];
      var out;
      try {
        out = await postGenerate(model, prompt, mode, key);
      } catch (e) {
        throw e;
      }

      if (!out.res.ok && out.res.status === 404 && !modelFixed) {
        modelFixed = true;
        model = await pickModelFromList(key, model);
        i--; // جرّب نفس الوضع على الموديل الجديد
        continue;
      }

      if (!out.res.ok) {
        var err = apiError(out.res, out.data);
        // لو المشكلة فى شكل إعدادات الرد، جرّب الوضع اللى بعده
        if (mode !== 'plain' && out.res.status === 400 &&
            /response_format|response_mime_type|response_schema|mime_type|Unknown name/i.test(err.message)) {
          lastErr = err;
          continue;
        }
        throw err;
      }

      var lesson = parseLesson(extractText(out.data));
      if (lesson) { lesson.model = model; return lesson; }
      lastErr = new Error('الرد رجع مش JSON مفهوم. جرّب تانى.');
    }
    throw lastErr || new Error('مش عارف أطلع الدرس من الرد.');
  }

  // ---------- pdf ----------
  var pdfReady = false;
  function ensurePdfJs() {
    if (window.pdfjsLib) { return true; }
    return false;
  }

  function loadFakeWorkerScript() {
    return new Promise(function (resolve, reject) {
      if (window.pdfjsWorker) { resolve(true); return; }
      var s = document.createElement('script');
      s.src = './vendor/pdf.worker.min.js';
      s.onload = function () { resolve(true); };
      s.onerror = function () { reject(new Error('worker')); };
      document.body.appendChild(s);
    });
  }

  async function openPdf(arrayBuffer) {
    if (!ensurePdfJs()) {
      throw new Error('مكتبة قراءة الـ PDF مش موجودة (vendor/pdf.min.js).');
    }
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.js';
    var data = new Uint8Array(arrayBuffer);
    try {
      return await window.pdfjsLib.getDocument({ data: data, isEvalSupported: false }).promise;
    } catch (e) {
      // WebView من file:// بيمنع الـ worker، فبنشغّل نسخة الـ fake worker ونحاول تانى
      await loadFakeWorkerScript();
      return await window.pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer), isEvalSupported: false }).promise;
    }
  }

  async function pageText(page) {
    var tc = await page.getTextContent();
    var lines = [];
    var cur = [];
    var lastY = null;
    for (var i = 0; i < tc.items.length; i++) {
      var it = tc.items[i];
      if (typeof it.str !== 'string') { continue; }
      var y = it.transform ? it.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) {
        lines.push(cur.join(' '));
        cur = [];
      }
      if (it.str) { cur.push(it.str); }
      if (it.hasEOL) { lines.push(cur.join(' ')); cur = []; lastY = null; continue; }
      lastY = y;
    }
    if (cur.length) { lines.push(cur.join(' ')); }
    return lines.map(function (l) { return l.replace(/[ \t]+/g, ' ').trim(); })
      .filter(function (l) { return l.length > 0; })
      .join('\n');
  }

  async function readPdfFile(file) {
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      throw new Error('الملف ده مش PDF.');
    }
    if (file.size > 40 * 1024 * 1024) {
      throw new Error('الملف كبير أوى (أكبر من 40 ميجا).');
    }
    var buf = await new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(new Error('مش قادر أقرا الملف من الجهاز.')); };
      fr.readAsArrayBuffer(file);
    });

    var doc = await openPdf(buf);
    state.doc = doc;
    state.fileName = file.name;

    var n = Math.min(doc.numPages, MAX_PAGES);
    state.pages = [];
    $('file-info').hidden = false;
    $('file-info').textContent = file.name + ' · ' + doc.numPages + ' صفحة' +
      (doc.numPages > MAX_PAGES ? ' (بقرا أول ' + MAX_PAGES + ' بس)' : '');

    for (var p = 1; p <= n; p++) {
      $('file-info').textContent = file.name + ' · بقرا الصفحة ' + p + ' من ' + n + '...';
      var pg = await doc.getPage(p);
      var txt = await pageText(pg);
      var words = txt ? txt.split(/\s+/).length : 0;
      state.pages.push({ num: p, text: txt, words: words });
    }
    $('file-info').textContent = file.name + ' · ' + doc.numPages + ' صفحة · اتقرأ ' + n;
    renderPageList();
  }

  function renderPageList() {
    var list = $('page-list');
    list.textContent = '';
    list.hidden = false;
    state.pageIndex = null;
    $('btn-generate').disabled = true;
    $('sel-note').textContent = 'اختار صفحة الأول.';

    var withText = state.pages.filter(function (p) { return p.words > 0; }).length;
    if (!withText) {
      $('sel-note').textContent = 'الـ PDF ده صور مش نص، فمفيش حاجة تتقرا. استخدم تبويب "أو الصق نص".';
    }

    state.pages.forEach(function (p, i) {
      var b = el('button', 'page-item');
      b.type = 'button';
      var num = el('span', 'page-num', 'صفحة ' + p.num);
      var body = el('span', 'page-body');
      if (p.words) {
        body.appendChild(el('span', 'page-snippet', p.text.replace(/\s+/g, ' ').slice(0, 150)));
      } else {
        body.appendChild(el('span', 'page-empty', 'مفيش نص مقروء (صورة/سكانر)'));
      }
      b.appendChild(num);
      b.appendChild(body);
      b.addEventListener('click', function () { selectPage(i); });
      list.appendChild(b);
    });
  }

  function selectPage(i) {
    var p = state.pages[i];
    if (!p || !p.words) {
      toast('الصفحة دى مفيش فيها نص يتقرا.', true);
      return;
    }
    state.pageIndex = i;
    var items = $('page-list').children;
    for (var k = 0; k < items.length; k++) {
      items[k].className = 'page-item' + (k === i ? ' is-on' : '');
    }
    $('sel-note').textContent = 'هتشرح صفحة ' + p.num + ' (' + p.words + ' كلمة).';
    updateGenerateButton();
  }

  function updateGenerateButton() {
    var btn = $('btn-generate');
    var tab = $('tab-text').getAttribute('aria-selected') === 'true';
    if (tab) {
      btn.disabled = false;
      return;
    }
    btn.disabled = state.pageIndex === null;
  }

  function setProgress(pct, msg) {
    $('progress').hidden = false;
    $('progress-fill').style.width = Math.max(6, Math.min(100, pct)) + '%';
    $('progress-text').textContent = msg;
  }

  async function onGenerate() {
    var isPaste = $('tab-text').getAttribute('aria-selected') === 'true';
    var text = '';
    var meta = '';
    if (isPaste) {
      text = $('paste-text').value.trim();
      meta = 'نص ملزوق';
      if (text.length < 40) { toast('النص قصير أوى. الصق صفحة كاملة.', true); return; }
    } else {
      if (state.pageIndex === null) { toast('اختار صفحة الأول.', true); return; }
      var p = state.pages[state.pageIndex];
      text = p.text;
      meta = (state.fileName || 'PDF') + ' · صفحة ' + p.num;
    }
    if (!hasActiveUnlock()) {
      openUnlock('الوضع الحى محتاج كود تفعيل. عندك كود؟');
      toast('الوضع الحى محتاج كود تفعيل.', true);
      return;
    }
    if (!getKey()) { openSettings(); toast('محتاج مفتاح جيمينى الأول.', true); return; }

    text = text.slice(0, MAX_CHARS);
    var btn = $('btn-generate');
    btn.disabled = true;
    setProgress(15, 'بقرا الصفحة وبجهز الشرح...');
    try {
      var lesson = await generateLesson(text, meta);
      setProgress(80, 'بكتب على السبورة...');
      state.lesson = lesson;
      state.mode = 'live';
      state.sourceText = text;
      var savedOk = saveLessonRecord(lesson, meta);
      renderBoard(lesson, { sub: meta + ' · الوضع الحى · ' + (lesson.model || getModel()) });
      toast(savedOk ? 'الدرس اتحفظ على جهازك، هتلاقيه فى الرئيسية.' : 'الدرس جاهز، بس مساحة التخزين على الجهاز مليانة.');
      setProgress(100, 'خلص.');
      setTimeout(function () { $('progress').hidden = true; }, 600);
      show('screen-board');
    } catch (e) {
      $('progress').hidden = true;
      if (e.message === 'NO_KEY') { openSettings(); toast('محتاج مفتاح جيمينى الأول.', true); }
      else { toast(arabicApiMessage(e), true); }
    } finally {
      btn.disabled = false;
      updateGenerateButton();
    }
  }

  // ---------- board ----------
  function underlineSvg() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'underline');
    svg.setAttribute('viewBox', '0 0 200 10');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M3 6.5 C 40 2.5, 75 9, 110 5.5 S 175 2.5, 197 6');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'rgba(246,217,121,0.85)');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    path.style.strokeDasharray = '260';
    path.style.strokeDashoffset = '260';
    path.style.animation = 'drawLine .7s .15s ease forwards';
    svg.appendChild(path);
    return svg;
  }

  function connectSvg() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'connect');
    svg.setAttribute('viewBox', '0 0 40 34');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M31 3 C 26 14, 18 20, 9 27');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'rgba(244,247,238,0.4)');
    path.setAttribute('stroke-width', '1.4');
    path.setAttribute('stroke-linecap', 'round');
    var head = document.createElementNS(ns, 'path');
    head.setAttribute('d', 'M9 27 l7.5 -1.6 M9 27 l1.4 -7.2');
    head.setAttribute('fill', 'none');
    head.setAttribute('stroke', 'rgba(244,247,238,0.4)');
    head.setAttribute('stroke-width', '1.4');
    head.setAttribute('stroke-linecap', 'round');
    svg.appendChild(path);
    svg.appendChild(head);
    return svg;
  }

  // الكود إنجليزى والتعليق عربى، فبنفصلهم سطر سطر بدل ما الاتجاه يتلخبط
  function renderExample(box, text) {
    var lines = String(text).split('\n');
    lines.forEach(function (line) {
      var hasAr = /[\u0600-\u06FF]/.test(line);
      var cut = line.lastIndexOf('//');
      if (hasAr && cut > 0) {
        var row = el('div', 'ex-row');
        row.appendChild(el('span', 'ex-code', line.slice(0, cut).replace(/\s+$/, '')));
        row.appendChild(el('span', 'ex-comment', line.slice(cut + 2).trim()));
        box.appendChild(row);
      } else if (hasAr) {
        box.appendChild(el('div', 'ex-note-line', line.replace(/^\s*\/\/\s*/, '').trim()));
      } else {
        box.appendChild(el('div', 'ex-code-line', line));
      }
    });
  }

  function buildStep(step, i) {
    var art = el('article', 'step');
    art.setAttribute('data-n', String(i + 1));

    if (i > 0) {
      var connRow = el('div', 'connect-row');
      connRow.appendChild(connectSvg());
      art.appendChild(connRow);
    }

    var head = el('div', 'step-head');
    head.appendChild(el('span', 'step-num', String(i + 1)));
    var termWrap = el('span', 'step-term');
    fillBidi(termWrap, step.term || ('خطوة ' + (i + 1)));
    termWrap.appendChild(underlineSvg());
    head.appendChild(termWrap);
    art.appendChild(head);

    if (step.english) {
      var src = el('div', 'src');
      src.appendChild(el('span', 'src-label', 'من المحاضرة، زى ما هى'));
      var p = el('p', null, step.english);
      p.setAttribute('dir', 'ltr');
      p.style.textAlign = 'left';
      src.appendChild(p);
      art.appendChild(src);
    }

    if (step.arabic) {
      var arP = el('p', 'ar');
      fillBidi(arP, step.arabic);
      art.appendChild(arP);
    }

    if (step.example) {
      var ex = el('div', 'example');
      ex.appendChild(el('span', 'ex-label', 'مثال'));
      renderExample(ex, step.example);
      if (step.exampleAr) {
        var noteP = el('p', 'ex-note');
        fillBidi(noteP, step.exampleAr);
        ex.appendChild(noteP);
      }
      art.appendChild(ex);
    }
    return art;
  }

  function renderBoard(lesson, opts) {
    opts = opts || {};
    state.lesson = lesson;
    state.stepIndex = 0;
    state.built = [];

    $('board-title').textContent = '';
    fillBidi($('board-title'), lesson.title || 'الدرس');
    $('board-sub').textContent = '';
    fillBidi($('board-sub'), opts.sub || '');
    $('board-page').textContent = '';
    fillBidi($('board-page'), lesson.sourceLabel || '');
    $('board-mode').textContent = state.mode === 'demo' ? 'درس جاهز · من غير نت'
      : (state.mode === 'saved' ? 'محفوظ على جهازك · من غير نت' : 'من صفحتك');

    $('steps').textContent = '';
    $('closing').hidden = true;
    $('source-text').textContent = state.sourceText || lesson.sourceText || '';
    $('source-panel').hidden = true;

    $('counter').textContent = 'خطوة 1 من ' + lesson.steps.length;
    renderDots();
    revealStep(0);
  }

  function renderDots() {
    var box = $('dots');
    box.textContent = '';
    var total = state.lesson.steps.length;
    var limit = Math.min(total, 14);
    for (var i = 0; i < limit; i++) {
      box.appendChild(el('span', 'dot'));
    }
  }

  function updateDots() {
    var dots = $('dots').children;
    for (var i = 0; i < dots.length; i++) {
      dots[i].className = 'dot' + (i === state.stepIndex ? ' is-on' : (i < state.stepIndex ? ' is-done' : ''));
    }
  }

  function revealStep(i) {
    var lesson = state.lesson;
    if (!lesson || i < 0 || i >= lesson.steps.length) { return; }
    while (state.built.length <= i) {
      var idx = state.built.length;
      var node = buildStep(lesson.steps[idx], idx);
      $('steps').appendChild(node);
      state.built.push(node);
    }
    for (var k = 0; k < state.built.length; k++) {
      state.built[k].style.display = (k <= i) ? '' : 'none';
    }
    state.stepIndex = i;
    $('counter').textContent = 'خطوة ' + (i + 1) + ' من ' + lesson.steps.length;
    updateDots();
    $('btn-prev').disabled = (i === 0);
    $('btn-next').textContent = (i === lesson.steps.length - 1) ? 'خلصنا' : 'الخطوة اللي بعدها';
    $('closing').hidden = true;
    var node = state.built[i];
    if (node && node.scrollIntoView) {
      setTimeout(function () { node.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
    }
  }

  function showClosing() {
    var lesson = state.lesson;
    var box = $('closing');
    box.textContent = '';
    var text = lesson.closing || 'خلص الدرس. تحب تشرح صفحة تانية؟';
    var closeP = el('p');
    fillBidi(closeP, text);
    box.appendChild(closeP);
    var again = el('button', 'chip-btn', 'ابدأ من الأول');
    again.type = 'button';
    again.addEventListener('click', function () {
      $('steps').textContent = '';
      state.built = [];
      revealStep(0);
    });
    box.appendChild(again);
    box.hidden = false;
    $('btn-next').textContent = 'خلصنا';
    $('btn-next').disabled = true;
    setTimeout(function () { box.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60);
  }

  function nextStep() {
    var lesson = state.lesson;
    if (!lesson) { return; }
    if (state.stepIndex >= lesson.steps.length - 1) { showClosing(); return; }
    revealStep(state.stepIndex + 1);
  }

  function prevStep() {
    if (!state.lesson || state.stepIndex <= 0) { return; }
    revealStep(state.stepIndex - 1);
  }

  function lessonAsText() {
    var l = state.lesson;
    if (!l) { return ''; }
    var out = ['فهمنى (Fahhemni) - ' + (l.title || 'درس'), state.mode === 'demo' ? 'درس جاهز' : 'من صفحتك', ''];
    l.steps.forEach(function (s, i) {
      out.push('خطوة ' + (i + 1) + ': ' + s.term);
      if (s.english) { out.push('EN: ' + s.english); }
      if (s.arabic) { out.push('AR: ' + s.arabic); }
      if (s.example) { out.push('مثال: ' + s.example.replace(/\n/g, ' | ')); }
      if (s.exampleAr) { out.push('ملاحظة: ' + s.exampleAr); }
      out.push('');
    });
    if (l.closing) { out.push(l.closing); }
    out.push('');
    out.push('— فهمنى · Fahhemni');
    return out.join('\n');
  }

  function saveLesson() {
    var text = lessonAsText();
    if (!text) { toast('مفيش درس مفتوح.'); return; }
    var name = 'fahhemni-lesson.txt';
    try {
      var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1500);
      toast('الدرس اتحفظ كملف نص.');
    } catch (e) {
      // WebView من غير دعم تنزيل: نوريله النص ينسخه
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.readOnly = true;
      ta.style.cssText = 'position:fixed;inset:10% 5% 15%;z-index:99;width:90%;height:75%;font-size:13px;direction:rtl;background:#fffdf7;color:#23291f;border-radius:12px;padding:12px';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      toast('التنزيل مش مدعوم هنا، فالنص ظاهر: انسخه وحدده.');
    }
  }

  // ---------- wiring ----------
  function setTab(which) {
    var isFile = which === 'file';
    $('tab-file').className = 'tab' + (isFile ? ' is-on' : '');
    $('tab-text').className = 'tab' + (isFile ? '' : ' is-on');
    $('tab-file').setAttribute('aria-selected', isFile ? 'true' : 'false');
    $('tab-text').setAttribute('aria-selected', isFile ? 'false' : 'true');
    $('pane-file').hidden = !isFile;
    $('pane-text').hidden = isFile;
    updateGenerateButton();
  }

  function init() {
    refreshKeyStatus();
    updateGenerateButton();
    renderSaved();
    renderUnlockUI();
    if (window.FahhemniLicense) { $('fp-value').textContent = window.FahhemniLicense.fingerprint(); }

    $('btn-demo').addEventListener('click', function () {
      if (!window.DEMO_LESSON) { toast('الدرس الجاهز مش محمّل.', true); return; }
      state.mode = 'demo';
      state.sourceText = window.DEMO_LESSON.sourceText || '';
      renderBoard(window.DEMO_LESSON, { sub: 'درس جاهز على C++ · شغال من غير نت ومن غير مفتاح' });
      show('screen-board');
    });

    $('btn-open-upload').addEventListener('click', function () { show('screen-upload'); });
    $('btn-upload-back').addEventListener('click', function () { show('screen-home'); });
    $('btn-board-back').addEventListener('click', function () {
      show(state.mode === 'live' ? 'screen-upload' : 'screen-home');
    });

    $('tab-file').addEventListener('click', function () { setTab('file'); });
    $('tab-text').addEventListener('click', function () { setTab('text'); });

    $('file-input').addEventListener('change', async function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) { return; }
      $('drop-zone').className = 'drop is-busy';
      $('page-list').hidden = true;
      try {
        await readPdfFile(file);
        toast('الصفحات جاهزة. اختار اللى مش فاهمها.');
      } catch (e) {
        $('file-info').hidden = false;
        $('file-info').textContent = 'مشكلة: ' + (e && e.message ? e.message : 'الملف مش مقروء');
        toast('مش قادر أقرا الـ PDF ده.', true);
      } finally {
        $('drop-zone').className = 'drop';
        ev.target.value = '';
      }
    });

    $('btn-generate').addEventListener('click', onGenerate);
    $('btn-next').addEventListener('click', nextStep);
    $('btn-prev').addEventListener('click', prevStep);

    $('btn-source').addEventListener('click', function () {
      var p = $('source-panel');
      p.hidden = !p.hidden;
    });
    $('btn-save').addEventListener('click', saveLesson);

    $('btn-open-unlock').addEventListener('click', function () { openUnlock(''); });
    $('btn-unlock-back').addEventListener('click', function () { show('screen-home'); });
    $('btn-activate').addEventListener('click', activateCode);
    $('code-input').addEventListener('input', formatCodeInput);
    $('code-input').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { activateCode(); }
    });

    $('btn-settings').addEventListener('click', openSettings);
    $('btn-open-settings-2').addEventListener('click', openSettings);
    $('btn-settings-close').addEventListener('click', closeSettings);
    $('btn-save-settings').addEventListener('click', saveSettings);
    $('btn-test-key').addEventListener('click', testKey);
    $('btn-clear-key').addEventListener('click', function () {
      storageDel(KEY_STORE);
      $('key-input').value = '';
      refreshKeyStatus();
      updateGenerateButton();
      toast('المفتاح اتمسح من المتصفح.');
    });
    $('btn-toggle-key').addEventListener('click', function () {
      var inp = $('key-input');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });
    $('btn-list-models').addEventListener('click', testKey);
    $('model-select').addEventListener('change', function (ev) {
      if (ev.target.value) { $('model-input').value = ev.target.value; }
    });
    $('settings-modal').addEventListener('click', function (ev) {
      if (ev.target === $('settings-modal')) { closeSettings(); }
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { closeSettings(); }
      if ($('screen-board').hidden) { return; }
      if (ev.key === 'ArrowLeft') { nextStep(); }   // RTL: شمال = اللى بعدها
      if (ev.key === 'ArrowRight') { prevStep(); }
    });

    window.addEventListener('online', refreshKeyStatus);
    window.addEventListener('offline', refreshKeyStatus);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
