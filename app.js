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
    if (pill) {
      if (has) { pill.textContent = 'الوضع الحى شغال'; pill.className = 'pill is-live'; }
      else { pill.textContent = 'درس جاهز'; pill.className = 'pill'; }
    }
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
      'كل حاجة تقولها لازم تكون موجودة فى نص الصفحة. ممنوع تضيف رقم أو تعريف أو مثال أو معلومة مش مكتوبة فيها.',
      'فى anchor: انسخ السطر اللى بتشرحه من النص حرفيًا زى ما هو (بنفس الكلمات والترتيب)، من غير أى تعديل.',
      'المصطلح أو التعريف الإنجليزى لازم يتنقل حرفيًا زى ما هو مكتوب فى النص، من غير ترجمة ولا تصحيح ولا إضافة.',
      'لو السطر ناقص أو مش مفهوم، قولها فى جملة عربية قصيرة واحدة بدل ما تخمّن.',
      'الشرح كله بالعامية المصرية اللى بيتكلم بيها الطلبة، مفيش فصحى ولا كلام أكاديمى ولا مقدمات، جمل قصيرة زى مدرس واقف على السبورة.',
      'الإنجليزى يظهر بس فى المصطلح أو التعريف المنقول حرفيًا من المحاضرة. باقى الشرح عربى، والكود بس هو اللى إنجليزى.',
      'كل خطوة: مصطلح واحد بس. متجمعش اتنين فى خطوة.',
      'كل خطوة لازم يكون معاها مثال ملموس (كود لو الكود مناسب، أو رقم/حالة لو مش كود).',
      'من 5 لـ 8 خطوات. متخترعش معلومات مش فى الصفحة.',
      'رجّع JSON بس بالشكل ده: {"title": "...", "steps": [{"term": "...", "anchor": "...", "english": "...", "arabic": "...", "example": "...", "exampleAr": "..."}]}'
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
            anchor: { type: 'string' },
            english: { type: 'string' },
            arabic: { type: 'string' },
            example: { type: 'string' },
            exampleAr: { type: 'string' }
          },
          required: ['term', 'anchor', 'english', 'arabic', 'example']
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
          anchor: String(s.anchor || '').trim(),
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
      renderBoard(lesson, { sub: meta + ' · الوضع الحى · ' + (lesson.model || getModel()), pageNum: (state.pageIndex !== null && state.pages[state.pageIndex]) ? state.pages[state.pageIndex].num : 1 });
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

  // ---------- board: صفحة المحاضرة + التظليل + الشرح ----------
  var pageState = { doc: null, pageNum: 1, scale: 1, lines: [], lesson: null };

  function loadDemoDoc() {
    if (pageState.demoDoc) { return Promise.resolve(pageState.demoDoc); }
    if (!window.DEMO_PAGE_B64) { return Promise.reject(new Error('صفحة الدرس الجاهز مش محمّلة.')); }
    var bin = atob(window.DEMO_PAGE_B64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) { bytes[i] = bin.charCodeAt(i); }
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.js';
    return window.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise.then(function (doc) {
      pageState.demoDoc = doc;
      return doc;
    }, function () {
      return loadFakeWorkerScript().then(function () {
        return window.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
      });
    });
  }

  function normText(s) {
    return String(s || '').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  }

  function tokens(s) { return normText(s).split(' ').filter(function (t) { return t.length > 1; }); }

  // سطور الصفحة بمستطيلاتها (بالبكسل بتاع الكانفس)
  function extractLines(page, viewport) {
    return page.getTextContent().then(function (tc) {
      var items = [];
      for (var i = 0; i < tc.items.length; i++) {
        var it = tc.items[i];
        if (typeof it.str !== 'string' || !it.str.trim()) { continue; }
        var tx = window.pdfjsLib.Util.transform(viewport.transform, it.transform);
        var h = Math.hypot(tx[2], tx[3]) || 10;
        var x = tx[4];
        var y = tx[5];
        var w = (it.width || 0) * (viewport.scale || 1);
        items.push({ str: it.str, x: x, y: y, w: w, h: h });
      }
      items.sort(function (a, b) { return (a.y - b.y) || (a.x - b.x); });
      var lines = [];
      var cur = null;
      items.forEach(function (it) {
        if (!cur || Math.abs(it.y - cur.y) > Math.max(4, it.h * 0.55)) {
          cur = { y: it.y, h: it.h, items: [] };
          lines.push(cur);
        }
        cur.items.push(it);
        cur.h = Math.max(cur.h, it.h);
      });
      lines.forEach(function (ln) {
        ln.items.sort(function (a, b) { return a.x - b.x; });
        var x0 = ln.items[0].x;
        var last = ln.items[ln.items.length - 1];
        var x1 = last.x + last.w;
        ln.text = ln.items.map(function (it) { return it.str; }).join(' ');
        ln.left = x0;
        ln.width = Math.max(8, x1 - x0);
        ln.top = ln.y - ln.h * 0.82;
        ln.height = ln.h * 1.14;
      });
      return lines.filter(function (l) { return l.text.trim().length > 1; });
    });
  }

  function lineScore(stepTokens, textTokens) {
    if (!stepTokens.length || !textTokens.length) { return 0; }
    var set = {};
    textTokens.forEach(function (t) { set[t] = 1; });
    var hit = 0;
    stepTokens.forEach(function (t) { if (set[t]) { hit++; } });
    return hit / stepTokens.length;
  }

  // بندوّر على أنسب نافذة سطور (خطوة ممكن تاخد سطر أو اتنين)
  function matchStep(step, lines, fromIndex) {
    var wanted = tokens(step.english);
    if (wanted.length < 3) { wanted = tokens(step.term); }
    var best = { score: 0, start: -1, end: -1 };
    var i, j, span, text, sc;
    for (i = 0; i < lines.length; i++) {
      for (span = 1; span <= 4 && i + span <= lines.length; span++) {
        text = lines.slice(i, i + span).map(function (l) { return l.text; }).join(' ');
        sc = lineScore(wanted, tokens(text));
        if (sc > best.score + 0.001) {
          best = { score: sc, start: i, end: i + span - 1 };
        }
      }
    }
    if (best.score < 0.55) { return null; }
    if (fromIndex >= 0 && best.start < fromIndex) {
      var fwd = null;
      for (i = fromIndex; i < lines.length; i++) {
        for (span = 1; span <= 4 && i + span <= lines.length; span++) {
          text = lines.slice(i, i + span).map(function (l) { return l.text; }).join(' ');
          sc = lineScore(wanted, tokens(text));
          if (sc >= 0.55 && (!fwd || sc > fwd.score)) { fwd = { score: sc, start: i, end: i + span - 1 }; }
        }
      }
      if (fwd) { return fwd; }
    }
    return best;
  }

  // مطابقة نص السطر اللى رجّع الموديل: لازم يتلاقى حرفيًا، وإلا الخطوة تتشال
  function findAnchor(anchor, lines, fromIndex) {
    var a = normText(anchor);
    if (!a || a.length < 8) { return null; }
    var i, span, t;
    for (span = 1; span <= 4; span++) {
      for (i = 0; i + span <= lines.length; i++) {
        if (fromIndex >= 0 && i < fromIndex) { continue; }
        t = normText(lines.slice(i, i + span).map(function (l) { return l.text; }).join(' '));
        if (t.indexOf(a) !== -1 || a.indexOf(t) !== -1) {
          return { score: 1, start: i, end: i + span - 1 };
        }
      }
    }
    return null;
  }

  function computeTargets(lesson, lines) {
    var targets = [];
    var last = -1;
    lesson.steps.forEach(function (step) {
      var m = matchStep(step, lines, last);
      if (m) { last = m.end; }
      targets.push(m);
    });
    return targets;
  }

  function targetsFromLines(lesson, lines) {
    var wins = computeTargets(lesson, lines);
    return wins.map(function (w) {
      if (!w) { return null; }
      var rects = [];
      for (var i = w.start; i <= w.end; i++) {
        var ln = lines[i];
        if (!ln) { continue; }
        rects.push({ x: ln.left - 3, y: ln.top, w: ln.width + 6, h: ln.height });
      }
      return rects.length ? rects : null;
    });
  }

  function drawHighlights(targets, current) {
    var layer = $('hl-layer');
    layer.textContent = '';
    (targets || []).forEach(function (rects, idx) {
      if (!rects) { return; }
      rects.forEach(function (r, li) {
        var d = document.createElement('div');
        d.className = 'hl ' + (idx === current ? 'is-now' : (idx < current ? 'is-past' : 'is-future'));
        if (idx === current && li) { d.style.animationDelay = (li * 110) + 'ms'; }
        d.style.left = Math.round(r.x) + 'px';
        d.style.top = Math.round(r.y) + 'px';
        d.style.width = Math.round(r.w) + 'px';
        d.style.height = Math.round(r.h) + 'px';
        layer.appendChild(d);
      });
    });
  }

  // الدرس الجاهز: صورة الصفحة + إحداثياتها المحفوظة

  // عرض الصفحة المتاح: على الموبايل بنحسبه من عرض الشاشة (أدق من الستيدج وقت الرسم)
  function measureStage(stage) {
    var vw = window.innerWidth || document.documentElement.clientWidth || 390;
    if (vw < 900) { return Math.max(240, vw - 28); }
    return (stage && stage.clientWidth) || 600;
  }

  function paintDemoPage(lesson) {
    return new Promise(function (resolve, reject) {
      var img = $('page-img');
      var canvas = $('page-canvas');
      canvas.style.display = 'none';
      img.hidden = false;
      function done() {
        var stageEl = $('page-stage');
        var sw = measureStage(stageEl);
        var zoom = 1;   // الصفحة بتتقاس على عرض الورقة، مفيش قص ولا تمرير أفقى
        img.style.width = Math.round(Math.max(220, sw * zoom - 16)) + 'px';
        img.style.height = 'auto';
        var w = img.clientWidth || img.naturalWidth;
        var h = img.clientHeight || img.naturalHeight;
        $('page-inner').style.width = w + 'px';
        $('page-inner').style.height = h + 'px';
        pageState.pageW = w; pageState.pageH = h;
        pageState.pageUrl = img.getAttribute('src') || './demo-page.png';
        var targets = lesson.steps.map(function (st) {
          if (!st.line) { return null; }
          return [{ x: st.line.x * w, y: st.line.y * h, w: st.line.w * w, h: st.line.h * h }];
        });
        resolve(targets);
      }
      if (img.complete && img.naturalWidth) { done(); return; }
      img.onload = done;
      img.onerror = function () { reject(new Error('صورة الصفحة مش موجودة (demo-page.png).')); };
      if (!img.getAttribute('src')) { img.src = (lesson && lesson.pageImage) || './demo-page.png'; }
    });
  }

  function scrollStageTo(rectTop, rectHeight) {
    var stage = $('page-stage');
    if (!stage) { return; }
    var inner = $('page-inner');
    var target = inner.offsetTop + rectTop - (stage.clientHeight / 2) + (rectHeight / 2);
    var max = stage.scrollHeight - stage.clientHeight;
    target = Math.max(0, Math.min(max, target));
    var cx = arguments[2] || 0;
    var maxLeft = Math.max(0, stage.scrollWidth - stage.clientWidth);
    var left = cx < 46 ? 0 : Math.max(0, Math.min(maxLeft, (inner.offsetLeft || 0) + cx - 12));
    if (stage.scrollLeft !== undefined) { /* RTL/LTR: الستيدج LTR فالأرقام مباشرة */ }
    if (stage.scrollTo) { stage.scrollTo({ top: target, left: left, behavior: 'smooth' }); }
    else { stage.scrollTop = target; stage.scrollLeft = left; }
  }

  function paintPage(doc, pageNum) {
    return doc.getPage(pageNum).then(function (page) {
      var base = page.getViewport({ scale: 1 });
      var stage = $('page-stage');
      var sw = measureStage(stage);
      var zoom = 1;   // الصفحة بتتقاس على عرض الورقة، والتكبير بقى فى بلوك منفصل
      var avail = Math.max(220, sw * zoom - 16);
      var scale = avail / base.width;
      var vp = page.getViewport({ scale: scale });
      var dpr = window.devicePixelRatio || 1;
      var canvas = $('page-canvas');
      canvas.width = Math.floor(vp.width * dpr);
      canvas.height = Math.floor(vp.height * dpr);
      canvas.style.width = vp.width + 'px';
      canvas.style.height = vp.height + 'px';
      var ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, vp.width, vp.height);
      return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () {
        var inner = $('page-inner');
        inner.style.width = vp.width + 'px';
        inner.style.height = vp.height + 'px';
        pageState.scale = scale;
        pageState.pageW = vp.width; pageState.pageH = vp.height;
        try { pageState.pageUrl = canvas.toDataURL('image/png'); } catch (e) { pageState.pageUrl = ''; }
        return extractLines(page, vp);
      });
    }).then(function (lines) {
      pageState.lines = lines;
      return lines;
    });
  }

  // ---------- الصوت ----------
  var voice = { supported: ('speechSynthesis' in window) && ('SpeechSynthesisUtterance' in window), picked: null, utter: null, state: 'idle' };

  function pickArabicVoice() {
    if (!voice.supported) { return null; }
    var list = [];
    try { list = window.speechSynthesis.getVoices() || []; } catch (e) { list = []; }
    var eg = null, any = null;
    for (var i = 0; i < list.length; i++) {
      var lg = String(list[i].lang || '').replace('_', '-');
      if (/^ar-EG/i.test(lg) && !eg) { eg = list[i]; }
      else if (/^ar/i.test(lg) && !any) { any = list[i]; }
    }
    return eg || any || null;
  }

  function updateVoiceUI() {
    var btn = $('btn-voice');
    var note = $('voice-note');
    if (!voice.supported) {
      btn.disabled = true;
      btn.textContent = 'اسمع';
      note.hidden = false;
      note.textContent = 'المتصفح ده مابيدعمش النطق، فالكلام مكتوب تحت زى ما هو.';
      return;
    }
    voice.picked = pickArabicVoice();
    if (!voice.picked) {
      btn.disabled = true;
      btn.style.display = 'none';   // مفيش صوت عربى: بنشيل الزرار بدل ما يبقى ميت
      note.hidden = false;
      note.textContent = 'مفيش صوت عربى متسطب على الجهاز ده. الكلام مكتوب تحت زى ما هو، وتقدر تسطب صوت عربى من إعدادات الجهاز.';
      return;
    }
    btn.disabled = false;
    btn.style.display = '';
    note.hidden = true;
    note.textContent = '';
  }

  function stopSpeech() {
    if (!voice.supported) { return; }
    try { window.speechSynthesis.cancel(); } catch (e) {}
    voice.state = 'idle';
    setVoiceBtn('idle');
  }

  function setVoiceBtn(mode) {
    var btn = $('btn-voice');
    if (mode === 'speaking') {
      btn.innerHTML = '<span class="vbars"><i></i><i></i><i></i></span> بيقرا';
      btn.setAttribute('aria-pressed', 'true');
    } else if (mode === 'paused') {
      btn.innerHTML = '<span class="vbars is-paused"><i></i><i></i><i></i></span> كمّل';
      btn.setAttribute('aria-pressed', 'true');
    } else {
      btn.textContent = 'اسمع';
      btn.setAttribute('aria-pressed', 'false');
    }
  }

  function speakText(text) {
    if (!voice.supported || !voice.picked || !String(text || '').trim()) { return false; }
    try {
      var u = new window.SpeechSynthesisUtterance(text);
      try { u.lang = voice.picked.lang || 'ar-EG'; } catch (e1) {}
      try { u.voice = voice.picked; } catch (e2) { /* بعض المتصفحات بترفض الكائن، بنكمل باللغة بس */ }
      try { u.rate = 0.95; u.pitch = 1; } catch (e3) {}
      u.onboundary = function (e) { if (e && typeof e.charIndex === 'number') { syncToChar(e.charIndex); } };
      u.onend = function () { voice.state = 'idle'; setVoiceBtn('idle'); finishWriting(); };
      u.onerror = function () { voice.state = 'idle'; setVoiceBtn('idle'); finishWriting(); };
      voice.utter = u;
      try { window.speechSynthesis.cancel(); } catch (e4) {}
      window.speechSynthesis.speak(u);
      voice.state = 'speaking';
      setVoiceBtn('speaking');
      return true;
    } catch (e) {
      voice.state = 'idle';
      $('voice-note').hidden = false;
      $('voice-note').textContent = 'الصوت مش شغال على الجهاز ده، والكلام مكتوب تحت زى ما هو.';
      return false;
    }
  }

  function stepSpeechText(step) {
    if (!step) { return ''; }
    return String(step.arabic || '') + (step.exampleAr ? ' ' + step.exampleAr : '');
  }

  function toggleSpeech() {
    if (!voice.supported || !voice.picked || !state.lesson) { return; }
    var step = state.lesson.steps[state.stepIndex];
    if (!step) { return; }
    if (voice.state === 'speaking') {
      try { window.speechSynthesis.pause(); } catch (e) {}
      voice.state = 'paused';
      pauseWriting();
      setVoiceBtn('paused');
      return;
    }
    if (voice.state === 'paused') {
      try { window.speechSynthesis.resume(); } catch (e) {}
      voice.state = 'speaking';
      resumeWriting();
      setVoiceBtn('speaking');
      return;
    }
    // من الأول: بنكتب الكلمة من جديد وبعدها بنقرا
    startWriting(step.arabic || '');
    speakText(stepSpeechText(step));
  }

  // ---------- عرض الدرس ----------
  function renderExampleInto(box, text) {
    box.textContent = '';
    String(text || '').split('\n').forEach(function (line) {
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


  // ---------- الكتابة التدريجية: الكلام بيتكتب كلمة كلمة زي اللى بيشرح على السبورة ----------
  var writer = { words: [], i: 0, timer: null, active: false, paused: false, msPerWord: 320 };

  function reducedMotion() {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  function splitIntoWords(box, text) {
    box.textContent = '';
    var src = String(text || '');
    var words = [];
    var re = /(\S+)/g, m, last = 0;
    while ((m = re.exec(src)) !== null) {
      if (m.index > last) { box.appendChild(document.createTextNode(' ')); }
      var sp = document.createElement('span');
      sp.className = 'w is-hidden';
      if (/[A-Za-z]/.test(m[0])) { sp.className += ' lat'; sp.setAttribute('dir', 'ltr'); }
      sp.textContent = m[0];
      box.appendChild(sp);
      words.push({ el: sp, at: m.index });
      last = m.index + m[0].length;
    }
    return words;
  }

  function startWriting(text) {
    clearTimeout(writer.timer);
    writer.words = splitIntoWords($('ex-ar'), text);
    writer.i = 0;
    writer.active = writer.words.length > 0;
    writer.paused = false;
    if (!writer.active) { return; }
    if (reducedMotion()) { finishWriting(); return; }
    writer.timer = setTimeout(revealNextWord, 140);
  }

  function revealNextWord() {
    if (!writer.active || writer.paused) { return; }
    var w = writer.words[writer.i];
    if (!w) { finishWriting(); return; }
    if (writer.i > 0) { writer.words[writer.i - 1].el.classList.remove('is-cur'); }
    w.el.classList.remove('is-hidden');
    w.el.classList.add('is-cur');
    writer.i++;
    writer.timer = setTimeout(revealNextWord, writer.msPerWord);
  }

  function finishWriting() {
    clearTimeout(writer.timer);
    writer.active = false;
    writer.paused = false;
    writer.words.forEach(function (w) { w.el.classList.remove('is-hidden', 'is-cur'); });
    writer.i = writer.words.length;
  }

  function pauseWriting() { writer.paused = true; clearTimeout(writer.timer); }

  function resumeWriting() {
    if (!writer.active) { return; }
    writer.paused = false;
    clearTimeout(writer.timer);
    writer.timer = setTimeout(revealNextWord, 40);
  }

  // لما الصوت يقول مكانه فى الكلام، بنخلى الكتابة تسبقه بالظبط
  function syncToChar(ci) {
    if (!writer.active) { return; }
    var idx = -1, k;
    for (k = 0; k < writer.words.length; k++) {
      if (writer.words[k].at <= ci) { idx = k; } else { break; }
    }
    if (idx < 0) { return; }
    var target = Math.min(idx + 1, writer.words.length);
    if (target <= writer.i) { return; }
    for (k = writer.i; k < target; k++) {
      writer.words[k].el.classList.remove('is-hidden');
      if (k > 0) { writer.words[k - 1].el.classList.remove('is-cur'); }
      writer.words[k].el.classList.add('is-cur');
    }
    writer.i = target;
    clearTimeout(writer.timer);
    writer.timer = setTimeout(revealNextWord, writer.msPerWord);
  }

  function renderExplain(step, i, total) {
    $('ex-num').textContent = 'خطوة ' + (i + 1);
    $('ex-term').textContent = '';
    fillBidi($('ex-term'), step.term || '');
    $('ex-en').textContent = step.anchor || step.english || '';
    $('ex-ar').textContent = '';   // بتتكتب كلمة كلمة فى showStep
    var ex = $('ex-example');
    if (step.example) {
      ex.hidden = false;
      renderExampleInto($('ex-code'), step.example);
      $('ex-note').textContent = '';
      fillBidi($('ex-note'), step.exampleAr || '');
    } else {
      ex.hidden = true;
    }
    $('counter').textContent = 'خطوة ' + (i + 1) + ' من ' + total;
    $('btn-prev').disabled = (i === 0);
    $('btn-next').textContent = (i === total - 1) ? 'خلصنا' : 'الخطوة اللي بعدها';
    $('closing').hidden = true;
    var dots = $('dots').children;
    for (var k = 0; k < dots.length; k++) {
      dots[k].className = 'dot' + (k === i ? ' is-on' : (k < i ? ' is-done' : ''));
    }
  }

  function renderNotes(lesson, opts) {
    pageState.lesson = lesson;
    pageState.lines = [];
    $('hl-layer').textContent = '';
    var canvas = $('page-canvas');
    canvas.width = 0; canvas.height = 0; canvas.style.width = '0px'; canvas.style.height = '0px';
    canvas.style.display = 'none';
    $('page-img').hidden = true;
    var inner = $('page-inner');
    inner.style.width = 'auto'; inner.style.height = 'auto';
    inner.classList.add('is-notes');
    inner.textContent = '';
    var box = el('div', 'notes');
    box.appendChild(el('p', 'notes-h', 'الدرس محفوظ كنص، من غير صورة الصفحة.'));
    lesson.steps.forEach(function (s, i) {
      var card = el('div', 'note-step');
      card.appendChild(el('span', 'note-num', String(i + 1)));
      var t = el('span', 'note-term');
      fillBidi(t, s.term || '');
      card.appendChild(t);
      if (s.english) { card.appendChild(el('p', 'note-en', s.english)); }
      var ar = el('p', 'note-ar');
      fillBidi(ar, s.arabic || '');
      card.appendChild(ar);
      box.appendChild(card);
    });
    inner.appendChild(box);
    $('explain').hidden = true;
    $('board-foot').hidden = true;
    $('board-title').textContent = '';
    fillBidi($('board-title'), lesson.title || 'الدرس');
    setBoardSub(opts && opts.sub ? opts.sub : '');
  }

  function renderBoard(lesson, opts) {
    opts = opts || {};
    state.lesson = lesson;
    state.stepIndex = 0;
    pageState.lesson = lesson;
    stopSpeech();

    $('board-title').textContent = '';
    fillBidi($('board-title'), lesson.title || 'الدرس');
    setBoardSub(opts.sub || '');
    $('explain').hidden = false;
    $('board-foot').hidden = false;
    $('page-inner').classList.remove('is-notes');

    if (state.mode === 'saved') {
      renderNotes(lesson, opts);
      return;
    }

    $('page-stage').classList.add('is-loading');
    var paintPromise;
    if (state.mode === 'demo') {
      $('page-canvas').style.display = 'none';
      paintPromise = paintDemoPage(lesson);
    } else {
      $('page-img').hidden = true;
      $('page-canvas').style.display = 'block';
      paintPromise = Promise.resolve(state.doc).then(function (doc) {
        if (!doc) { throw new Error('مفيش صفحة.'); }
        pageState.doc = doc;
        pageState.pageNum = opts.pageNum || 1;
        return paintPage(doc, pageState.pageNum);
      }).then(function (lines) {
        var keep = [], targets = [], last = -1;
        lesson.steps.forEach(function (st) {
          var m = st.anchor ? findAnchor(st.anchor, lines, last) : matchStep(st, lines, last);
          if (!m) { return; }
          last = m.end;
          var rects = [];
          for (var i = m.start; i <= m.end; i++) {
            var ln = lines[i];
            if (ln) { rects.push({ x: ln.left - 3, y: ln.top, w: ln.width + 6, h: ln.height }); }
          }
          if (!rects.length) { return; }
          keep.push(st);
          targets.push(rects);
        });
        if (!keep.length) { throw new Error('مش لاقى نص الخطوات على الصفحة. جرّب صفحة تانية.'); }
        var skipped = lesson.steps.length - keep.length;
        if (skipped > 0) {
          lesson.steps = keep;
          var extra = 'اتخطّت ' + skipped + ' خطوة مش موجودة على الصفحة · ';
          setBoardSub(extra + (opts.sub || ''));
        }
        return targets;
      });
    }

    paintPromise.then(function (targets) {
      $('page-stage').classList.remove('is-loading');
      pageState.targets = targets;
      renderDots();
      showStep(0);
      updateVoiceUI();
    }).catch(function (e) {
      $('page-stage').classList.remove('is-loading');
      setBoardSub('مش قادر أعرض الصفحة: ' + (e && e.message ? e.message : 'خطأ'));
      pageState.targets = lesson.steps.map(function () { return null; });
      renderDots();
      showStep(0);
      updateVoiceUI();
    });
  }


  function setBoardSub(text) {
    var sub = $('board-sub');
    var head = document.querySelector('.board-head');
    sub.textContent = '';
    if (text) { fillBidi(sub, text); }
    if (head) { head.classList.toggle('has-note', !!text); }
  }

  function renderDots() {
    var box = $('dots');
    box.textContent = '';
    var total = state.lesson ? state.lesson.steps.length : 0;
    for (var i = 0; i < Math.min(total, 14); i++) { box.appendChild(el('span', 'dot')); }
  }


  // بلوك مكبّر للسطر الحالى: السطر نفسه مكتوب كبير بعلامة الماركر تحته.
  // (تكبير صورة السطر مش ممكن من غير ما الكلمة تتقطع، لأن السطر واخد عرض الورقة كله)
  function renderZoomBlock(idx) {
    var box = $('zoom-block'), inner = $('zoom-inner');
    if (!box || !inner) { return; }
    var vw = window.innerWidth || document.documentElement.clientWidth || 390;
    var step = state.lesson && state.lesson.steps ? state.lesson.steps[idx] : null;
    var line = step ? String(step.anchor || step.english || '') : '';
    if (vw >= 900 || !line) { box.hidden = true; inner.textContent = ''; return; }
    box.hidden = false;
    inner.textContent = '';
    var p = document.createElement('p');
    p.className = 'zoom-line';
    p.setAttribute('dir', 'ltr');
    var span = document.createElement('span');
    span.className = 'zoom-mark';
    span.textContent = line;
    p.appendChild(span);
    inner.appendChild(p);
    if (step && step.term) {
      var tag = document.createElement('span');
      tag.className = 'zoom-tag';
      tag.textContent = step.term;
      inner.appendChild(tag);
    }
  }

  function showStep(i) {
    var lesson = state.lesson;
    if (!lesson || i < 0 || i >= lesson.steps.length) { return; }
    state.stepIndex = i;
    state.reached = Math.max(state.reached || 0, i + 1);
    stopSpeech();
    renderExplain(lesson.steps[i], i, lesson.steps.length);
    startWriting(lesson.steps[i].arabic || '');
    var targets = pageState.targets || [];
    drawHighlights(targets, i);
    var t = targets[i];
    if (t && t.length) { scrollStageTo(t[0].y, t[0].h, t[0].x); }
    renderZoomBlock(i);
    if (voice.supported && voice.picked && !reducedMotion()) {
      speakText(stepSpeechText(lesson.steps[i]));
    }
    ensureCardVisible();
  }

  function ensureCardVisible() {
    var card = $('explain');
    if (!card || card.hidden) { return; }
    if (window.innerWidth < 900) { return; }   // على الموبايل البطاقة بتتحرك لوحدها
    var foot = $('board-foot');
    var footH = (foot && !foot.hidden) ? foot.getBoundingClientRect().height : 0;
    var box = card.getBoundingClientRect();
    var room = window.innerHeight - footH - 10;
    if (box.bottom > room) {
      var delta = box.bottom - room;
      window.scrollBy({ top: delta, behavior: 'smooth' });
    }
  }

  function showClosing() {
    var lesson = state.lesson;
    var box = $('closing');
    box.textContent = '';
    var text = lesson.closing || 'خلص الدرس. تحب تشرح صفحة تانية؟';
    var p = el('p');
    fillBidi(p, text);
    box.appendChild(p);
    var total = lesson.steps.length;
    var done = Math.max(state.reached || 0, total);
    var prog = el('p', 'closing-progress', 'خلصت ' + Math.min(done, total) + ' من ' + total + ' خطوة.');
    box.appendChild(prog);
    box.hidden = false;
    $('btn-next').textContent = 'خلصنا';
    $('btn-next').disabled = true;
  }

  function nextStep() {
    var lesson = state.lesson;
    if (!lesson) { return; }
    if (state.stepIndex >= lesson.steps.length - 1) { showClosing(); return; }
    showStep(state.stepIndex + 1);
  }

  function prevStep() {
    if (!state.lesson || state.stepIndex <= 0) { return; }
    showStep(state.stepIndex - 1);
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
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.readOnly = true;
      ta.style.cssText = 'position:fixed;inset:10% 5% 15%;z-index:99;width:90%;height:75%;font-size:13px;direction:rtl;background:#fffdf7;color:#23291f;border-radius:12px;padding:12px';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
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
      renderBoard(window.DEMO_LESSON, { sub: 'درس جاهز · شغال من غير نت ولا مفتاح' });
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

    $('btn-save').addEventListener('click', saveLesson);
    var keepBtn = $('btn-keep');
    if (keepBtn) {
      keepBtn.addEventListener('click', function () {
        if (!state.lesson) { return; }
        var ok = saveLessonRecord(state.lesson, state.mode === 'demo' ? 'درس جاهز · C++' : ($('board-sub').textContent || ''));
        toast(ok ? 'الدرس اتحفظ، هتلاقيه فى الرئيسية.' : 'مساحة التخزين على الجهاز مليانة.');
      });
    }
    $('btn-voice').addEventListener('click', toggleSpeech);
    var card = $('explain');
    if (card) {
      card.addEventListener('click', function (e) {
        var t = e.target;
        while (t && t !== card) {
          if (t.id === 'btn-voice') { return; }
          t = t.parentNode;
        }
        if (writer.active) { finishWriting(); }
      });
    }
    if (voice.supported) {
      window.speechSynthesis.addEventListener
        ? window.speechSynthesis.addEventListener('voiceschanged', updateVoiceUI)
        : (window.speechSynthesis.onvoiceschanged = updateVoiceUI);
      setTimeout(updateVoiceUI, 400);
    }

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
