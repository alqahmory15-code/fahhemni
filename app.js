/* فهمنى (Fahhemni) - محادثة تشرح المحاضرات على سبورة.
   classic script (مش module) عشان يشتغل من file:// جوه WebView كمان. */
(function () {
  'use strict';

  var API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
  var DEFAULT_MODEL = 'gemini-3.8-flash';
  var MAX_PAGES = 60;
  var CHAT_TIMEOUT = 60000;
  var LESSON_TIMEOUT = 90000;

  var K = {
    key: 'fahhemni.key',
    model: 'fahhemni.model',
    chats: 'fahhemni.chats',
    theme: 'fahhemni.theme',
    voice: 'fahhemni.voice',
    unlock: 'fahhemni.unlock',
    used: 'fahhemni.used',
    onboarded: 'fahhemni.onboarded'
  };

  var SYS = 'انت "فهمنى"، مساعد مصرى بيشرح لطالب فى أولى حاسبات فى مصر، الإنجليزى بتاعه ضعيف والامتحان بالإنجليزى. ' +
    'بترد بالعامية المصرية البسيطة، جمل قصيرة، من غير مقدمات ولا كلام أكاديمى. ' +
    'المصطلح الإنجليزى بتسيبه زى ما هو وبسّطه بعده بالعربى. ' +
    'لو السؤال محتاج كود، اكتب الكود وبعده سطر شرح. لو مش متأكد من حاجة، قول إنك مش متأكد بدل ما تخترع.';

  var state = {
    chats: [],
    chatId: null,
    busy: false,
    theme: 'light',
    voiceOn: true,
    doc: null,
    fileName: '',
    pages: [],
    abort: null
  };

  // ---------- أدوات ----------
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined && text !== null) { n.textContent = text; }
    return n;
  }
  function store(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function load(k) { try { return window.localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function drop(k) { try { window.localStorage.removeItem(k); } catch (e) {} }
  function getJSON(k, fallback) {
    var raw = load(k);
    if (!raw) { return fallback; }
    try { var v = JSON.parse(raw); return (v === null || v === undefined) ? fallback : v; } catch (e) { return fallback; }
  }
  function setJSON(k, v) { return store(k, JSON.stringify(v)); }
  function uid() { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function nowTime() {
    var d = new Date();
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function show(screen) {
    ['screen-onboarding', 'screen-home', 'screen-chat'].forEach(function (id) {
      var n = $(id);
      if (n) { n.hidden = (id !== screen); }
    });
  }

  // ---------- الثيم ----------
  function applyTheme(mode) {
    state.theme = (mode === 'dark') ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    store(K.theme, state.theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) { meta.setAttribute('content', state.theme === 'dark' ? '#141210' : '#FBF7F0'); }
    ['ico-theme-home', 'ico-theme-chat'].forEach(function (id) {
      var use = $(id);
      if (use) { use.innerHTML = '<use href="#' + (state.theme === 'dark' ? 'i-sun' : 'i-moon') + '"></use>'; }
    });
    var sw = $('sw-dark');
    if (sw) { sw.setAttribute('aria-checked', state.theme === 'dark' ? 'true' : 'false'); }
  }
  function toggleTheme() { applyTheme(state.theme === 'dark' ? 'light' : 'dark'); }

  // ---------- المفتاح والموديل ----------
  function getKey() { return load(K.key).trim(); }
  function setKey(k) { store(K.key, String(k || '').trim()); }
  function getModel() { return load(K.model).trim() || DEFAULT_MODEL; }
  function setModel(m) { store(K.model, String(m || '').trim()); }

  // ---------- التفعيل ----------
  function activeUnlock() {
    var u = getJSON(K.unlock, null);
    if (!u || !u.expiry) { return null; }
    var today = new Date().toISOString().slice(0, 10);
    if (u.expiry < today) { return null; }
    return u;
  }
  function usedCodes() { return getJSON(K.used, []); }

  // ---------- الشبكة ----------
  function apiError(res, data) {
    var msg = '';
    try { msg = (data && data.error && data.error.message) || ''; } catch (e) {}
    var err = new Error(msg || ('HTTP ' + (res ? res.status : '?')));
    err.status = res ? res.status : 0;
    err.raw = msg;
    return err;
  }
  function readJson(res) {
    return res.text().then(function (t) {
      if (!t) { return {}; }
      try { return JSON.parse(t); } catch (e) { return { raw: t }; }
    });
  }
  function arabicError(err) {
    var m = String((err && err.message) || '');
    var s = err && err.status;
    if (err && err.name === 'AbortError') { return 'خد وقت أطول من المسموح. جرّب تانى.'; }
    if (!getKey()) { return 'مفيش مفتاح جيمينى. افتح الإعدادات وحط المفتاح.'; }
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) {
      return 'مفيش اتصال بالنت. اتأكد من الشبكة وجرّب تانى.';
    }
    if (s === 400 && /API key not valid|API_KEY_INVALID/i.test(m)) { return 'المفتاح غلط. راجع المفتاح فى الإعدادات.'; }
    if (s === 403) { return 'المفتاح مش مسموح له بالموديل ده. جرّب موديل تانى من الإعدادات.'; }
    if (s === 404) { return 'الموديل مش موجود للمفتاح ده. اضغط "هات المتاح" فى الإعدادات.'; }
    if (s === 429) { return 'طلبات كتير على المفتاح. استنى شوية وجرّب تانى.'; }
    if (s === 400 && /safety|SAFETY|blocked/i.test(m)) { return 'جوجل رفضت المحتوى ده. جرّب صيغة تانية للسؤال.'; }
    if (s >= 500) { return 'سيرفر جوجل مش شغال دلوقتى. جرّب تانى بعد شوية.'; }
    return 'حصلت مشكلة: ' + (m || 'مش معروف').slice(0, 160);
  }

  function listModels(key) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 20000);
    return fetch(API_BASE + '/models?pageSize=200', {
      headers: { 'x-goog-api-key': key }, signal: ctrl.signal
    }).then(function (res) {
      return readJson(res).then(function (data) {
        if (!res.ok) { throw apiError(res, data); }
        var names = [];
        (data.models || []).forEach(function (m) {
          var n = String(m.name || '').replace(/^models\//, '');
          var methods = m.supportedGenerationMethods || [];
          if (n && (methods.indexOf('generateContent') !== -1 || !methods.length)) { names.push(n); }
        });
        return names;
      });
    }).finally(function () { clearTimeout(timer); });
  }

  // ---------- محادثة عادية (streaming لو ينفع) ----------
  function buildContents(messages) {
    var out = [];
    messages.slice(-12).forEach(function (m) {
      if (!m.text || m.kind === 'board') { return; }
      out.push({ role: m.role === 'me' ? 'user' : 'model', parts: [{ text: String(m.text) }] });
    });
    while (out.length && out[0].role === 'model') { out.shift(); }
    return out;
  }

  function chatRequest(contents, onDelta, signal) {
    var key = getKey();
    if (!key) { return Promise.reject(Object.assign(new Error('مفيش مفتاح'), { status: 401 })); }
    var model = getModel();
    var body = {
      systemInstruction: { parts: [{ text: SYS }] },
      contents: contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
    };
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, CHAT_TIMEOUT);
    if (signal) {
      if (signal.aborted) { ctrl.abort(); }
      else { signal.addEventListener('abort', function () { ctrl.abort(); }); }
    }
    var url = API_BASE + '/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse';
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: ctrl.signal
    }).then(function (res) {
      if (!res.ok) {
        return readJson(res).then(function (d) {
          var e = apiError(res, d);
          if (res.status === 404) { e.modelMissing = true; }
          throw e;
        });
      }
      if (!res.body || typeof res.body.getReader !== 'function') {
        return readJson(res).then(function (d) { return collectText(d); });
      }
      var reader = res.body.getReader();
      var dec = new TextDecoder('utf-8');
      var buf = '';
      var full = '';
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) { return full; }
          buf += dec.decode(r.value, { stream: true });
          var idx;
          while ((idx = buf.indexOf('\n')) !== -1) {
            var line = buf.slice(0, idx).trim();
            buf = buf.slice(idx + 1);
            if (!line || line.indexOf('data:') !== 0) { continue; }
            var payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') { continue; }
            try {
              var obj = JSON.parse(payload);
              var t = collectText(obj);
              if (t) { full += t; onDelta(t, full); }
            } catch (e) { /* سطر ناقص، بنكمل */ }
          }
          return pump();
        });
      }
      return pump().then(function (full) {
        if (full && full.trim()) { return full; }
        return plainChat(contents);
      });
    }).finally(function () { clearTimeout(timer); });
  }

  // لو الستريم رجع فاضى (سيرفر أو شبكة بتمنعه) بنجيب الرد مرة واحدة
  function plainChat(contents) {
    var key = getKey();
    var model = getModel();
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, CHAT_TIMEOUT);
    return fetch(API_BASE + '/models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYS }] },
        contents: contents,
        generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
      }),
      signal: ctrl.signal
    }).then(function (res) {
      return readJson(res).then(function (d) {
        if (!res.ok) { throw apiError(res, d); }
        return collectText(d);
      });
    }).finally(function () { clearTimeout(timer); });
  }

  function collectText(data) {
    var out = '';
    try {
      (data.candidates || []).forEach(function (c) {
        (c.content && c.content.parts || []).forEach(function (p) {
          if (typeof p.text === 'string') { out += p.text; }
        });
      });
    } catch (e) {}
    return out;
  }

  // ---------- الدرس من صفحة ----------
  function lessonPrompt(pageText, label) {
    return 'دى صفحة من محاضرة جامعية' + (label ? ' (' + label + ')' : '') + '.\n' +
      'حوّلها لدرس على سبورة، خطوة خطوة.\n' +
      '1) كل حاجة تقولها لازم تكون موجودة فى نص الصفحة. ممنوع تضيف رقم أو تعريف أو مثال مش مكتوب فيها.\n' +
      '2) فى anchor: انسخ السطر اللى بتشرحه من النص حرفيًا زى ما هو (نفس الكلمات والترتيب).\n' +
      '3) المصطلح الإنجليزى يتنقل حرفيًا من النص، من غير ترجمة ولا تصحيح.\n' +
      '4) الشرح بالعامية المصرية، جمل قصيرة، زى مدرس واقف على السبورة.\n' +
      '5) كل خطوة مصطلح واحد بس، ومعاها مثال ملموس (كود لو الكود مناسب، أو رقم/حالة لو مش كود).\n' +
      '6) من 5 لـ 8 خطوات. لو سطر ناقص أو مش مفهوم قولها فى جملة عربية قصيرة.\n' +
      'رجّع JSON بس: {"title":"...","steps":[{"term":"...","anchor":"...","english":"...","arabic":"...","example":"...","exampleAr":"..."}]}\n\n' +
      'نص الصفحة:\n<<<\n' + pageText + '\n>>>';
  }

  var LESSON_SCHEMA = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            term: { type: 'string' }, anchor: { type: 'string' }, english: { type: 'string' },
            arabic: { type: 'string' }, example: { type: 'string' }, exampleAr: { type: 'string' }
          },
          required: ['term', 'anchor', 'english', 'arabic', 'example']
        }
      }
    },
    required: ['title', 'steps']
  };

  function generateLesson(pageText, label) {
    var key = getKey();
    if (!key) { return Promise.reject(Object.assign(new Error('مفيش مفتاح'), { status: 401 })); }
    var model = getModel();
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, LESSON_TIMEOUT);
    var body = {
      systemInstruction: { parts: [{ text: SYS }] },
      contents: [{ role: 'user', parts: [{ text: lessonPrompt(pageText, label) }] }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 4096,
        responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: LESSON_SCHEMA } }
      }
    };
    return fetch(API_BASE + '/models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: ctrl.signal
    }).then(function (res) {
      return readJson(res).then(function (data) {
        if (!res.ok) { throw apiError(res, data); }
        var lesson = parseLesson(collectText(data));
        if (!lesson) { throw new Error('الرد رجع مش مفهوم. جرّب تانى.'); }
        return lesson;
      });
    }).finally(function () { clearTimeout(timer); });
  }

  function parseLesson(raw) {
    var txt = String(raw || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    var a = txt.indexOf('{'), b = txt.lastIndexOf('}');
    if (a === -1 || b <= a) { return null; }
    var obj;
    try { obj = JSON.parse(txt.slice(a, b + 1)); } catch (e) { return null; }
    if (!obj || !obj.steps || !obj.steps.length) { return null; }
    var steps = obj.steps.filter(function (s) { return s && (s.arabic || s.english); }).map(function (s) {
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
    return { title: String(obj.title || '').trim() || 'درس من الصفحة', steps: steps.slice(0, 12) };
  }

  // ---------- PDF ----------
  function openPdf(arrayBuffer) {
    if (!window.pdfjsLib) { return Promise.reject(new Error('مكتبة الـ PDF مش موجودة.')); }
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = './vendor/pdf.worker.min.js';
    var opts = { data: new Uint8Array(arrayBuffer), isEvalSupported: false };
    return window.pdfjsLib.getDocument(opts).promise.catch(function () {
      return loadWorkerScript().then(function () {
        return window.pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer), isEvalSupported: false }).promise;
      });
    });
  }
  function loadWorkerScript() {
    return new Promise(function (resolve, reject) {
      if (window.pdfjsWorker) { resolve(true); return; }
      var s = document.createElement('script');
      s.src = './vendor/pdf.worker.min.js';
      s.onload = function () { resolve(true); };
      s.onerror = function () { reject(new Error('مش قادر أشغّل قارئ الـ PDF.')); };
      document.body.appendChild(s);
    });
  }
  function pageText(page) {
    return page.getTextContent().then(function (tc) {
      var lines = [], cur = [], lastY = null;
      for (var i = 0; i < tc.items.length; i++) {
        var it = tc.items[i];
        if (typeof it.str !== 'string') { continue; }
        var y = it.transform ? it.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) { lines.push(cur.join(' ')); cur = []; }
        if (it.str) { cur.push(it.str); }
        if (it.hasEOL) { lines.push(cur.join(' ')); cur = []; lastY = null; continue; }
        lastY = y;
      }
      if (cur.length) { lines.push(cur.join(' ')); }
      return lines.map(function (l) { return l.replace(/[ \t]+/g, ' ').trim(); })
        .filter(function (l) { return l.length > 0; }).join('\n');
    });
  }
  function normText(s) {
    return String(s || '').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  }
  function extractLines(page, viewport) {
    return page.getTextContent().then(function (tc) {
      var items = [];
      for (var i = 0; i < tc.items.length; i++) {
        var it = tc.items[i];
        if (typeof it.str !== 'string' || !it.str.trim()) { continue; }
        var tx = window.pdfjsLib.Util.transform(viewport.transform, it.transform);
        var h = Math.hypot(tx[2], tx[3]) || 10;
        items.push({ str: it.str, x: tx[4], y: tx[5], w: (it.width || 0) * (viewport.scale || 1), h: h });
      }
      items.sort(function (a, b) { return (a.y - b.y) || (a.x - b.x); });
      var lines = [], cur = null;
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
        ln.text = ln.items.map(function (it) { return it.str; }).join(' ');
        ln.left = x0;
        ln.width = Math.max(8, (last.x + last.w) - x0);
        ln.top = ln.y - ln.h * 0.82;
        ln.height = ln.h * 1.14;
      });
      return lines.filter(function (l) { return l.text.trim().length > 1; });
    });
  }
  function findAnchor(anchor, lines, fromIndex) {
    var a = normText(anchor);
    if (!a || a.length < 8) { return null; }
    for (var span = 1; span <= 4; span++) {
      for (var i = 0; i + span <= lines.length; i++) {
        if (fromIndex >= 0 && i < fromIndex) { continue; }
        var t = normText(lines.slice(i, i + span).map(function (l) { return l.text; }).join(' '));
        if (t.indexOf(a) !== -1 || a.indexOf(t) !== -1) { return { start: i, end: i + span - 1 }; }
      }
    }
    return null;
  }

  // ---------- الصوت ----------
  var voice = { supported: ('speechSynthesis' in window) && ('SpeechSynthesisUtterance' in window), picked: null, state: 'idle' };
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
  function stopSpeech() {
    if (!voice.supported) { return; }
    try { window.speechSynthesis.cancel(); } catch (e) {}
    voice.state = 'idle';
  }
  function speak(text, onBoundary, onEnd) {
    if (!voice.supported || !state.voiceOn) { return false; }
    voice.picked = voice.picked || pickArabicVoice();
    if (!voice.picked) { return false; }
    try {
      var u = new window.SpeechSynthesisUtterance(text);
      try { u.lang = voice.picked.lang || 'ar-EG'; } catch (e1) {}
      try { u.voice = voice.picked; } catch (e2) {}
      try { u.rate = 0.95; u.pitch = 1; } catch (e3) {}
      u.onboundary = function (e) { if (e && typeof e.charIndex === 'number' && onBoundary) { onBoundary(e.charIndex); } };
      u.onend = function () { voice.state = 'idle'; if (onEnd) { onEnd(); } };
      u.onerror = function () { voice.state = 'idle'; if (onEnd) { onEnd(); } };
      try { window.speechSynthesis.cancel(); } catch (e4) {}
      window.speechSynthesis.speak(u);
      voice.state = 'speaking';
      return true;
    } catch (e) { voice.state = 'idle'; return false; }
  }

  // ---------- الكتابة كلمة كلمة ----------
  function Writer() {
    this.words = []; this.i = 0; this.timer = null; this.active = false; this.paused = false;
  }
  Writer.prototype.start = function (box, text) {
    var self = this;
    this.stop();
    box.textContent = '';
    var src = String(text || '');
    var re = /(\S+)/g, m, last = 0;
    this.words = [];
    while ((m = re.exec(src)) !== null) {
      if (m.index > last) { box.appendChild(document.createTextNode(' ')); }
      var sp = document.createElement('span');
      sp.className = 'w is-hidden';
      if (/[A-Za-z]/.test(m[0])) { sp.className += ' lat'; sp.setAttribute('dir', 'ltr'); }
      sp.textContent = m[0];
      box.appendChild(sp);
      this.words.push({ el: sp, at: m.index });
      last = m.index + m[0].length;
    }
    this.i = 0;
    this.active = this.words.length > 0;
    this.paused = false;
    if (!this.active) { return; }
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { this.finish(); return; }
    this.timer = setTimeout(function () { self.next(); }, 140);
  };
  Writer.prototype.next = function () {
    var self = this;
    if (!this.active || this.paused) { return; }
    var w = this.words[this.i];
    if (!w) { this.finish(); return; }
    if (this.i > 0) { this.words[this.i - 1].el.classList.remove('is-cur'); }
    w.el.classList.remove('is-hidden');
    w.el.classList.add('is-cur');
    this.i++;
    this.timer = setTimeout(function () { self.next(); }, 320);
  };
  Writer.prototype.syncTo = function (ci) {
    if (!this.active) { return; }
    var idx = -1;
    for (var k = 0; k < this.words.length; k++) {
      if (this.words[k].at <= ci) { idx = k; } else { break; }
    }
    if (idx < 0) { return; }
    var target = Math.min(idx + 1, this.words.length);
    if (target <= this.i) { return; }
    for (var j = this.i; j < target; j++) {
      this.words[j].el.classList.remove('is-hidden');
      if (j > 0) { this.words[j - 1].el.classList.remove('is-cur'); }
      this.words[j].el.classList.add('is-cur');
    }
    this.i = target;
    clearTimeout(this.timer);
    var self = this;
    this.timer = setTimeout(function () { self.next(); }, 320);
  };
  Writer.prototype.finish = function () {
    clearTimeout(this.timer);
    this.active = false; this.paused = false;
    this.words.forEach(function (w) { w.el.classList.remove('is-hidden', 'is-cur'); });
    this.i = this.words.length;
  };
  Writer.prototype.pause = function () { this.paused = true; clearTimeout(this.timer); };
  Writer.prototype.resume = function () {
    if (!this.active) { return; }
    this.paused = false;
    clearTimeout(this.timer);
    var self = this;
    this.timer = setTimeout(function () { self.next(); }, 40);
  };
  Writer.prototype.stop = function () {
    clearTimeout(this.timer);
    this.active = false; this.paused = false;
    this.words = []; this.i = 0;
  };

  // ---------- عرض نص غنى ----------
  function renderRich(node, text) {
    node.textContent = '';
    var src = String(text || '').replace(/\r/g, '');
    var blocks = src.split(/```/);
    blocks.forEach(function (block, bi) {
      if (bi % 2 === 1) {
        var wrap = el('div', 'code-wrap');
        var pre = el('pre');
        var codeText = block.replace(/^\w*\n/, '');
        var code = el('code', null, codeText);
        pre.appendChild(code);
        var cp = el('button', 'code-copy', 'نسخ');
        cp.type = 'button';
        cp.addEventListener('click', function () {
          copyText(codeText).then(function () { cp.textContent = 'اتنسخ'; setTimeout(function () { cp.textContent = 'نسخ'; }, 1600); });
        });
        wrap.appendChild(pre);
        wrap.appendChild(cp);
        node.appendChild(wrap);
        return;
      }
      block.split(/\n{2,}/).forEach(function (para) {
        para = para.trim();
        if (!para) { return; }
        if (/^###\s/.test(para)) {
          node.appendChild(el('h3', null, para.replace(/^###\s*/, '')));
          return;
        }
        var lines = para.split('\n');
        if (lines.every(function (l) { return /^\s*[-*•]\s+/.test(l); })) {
          var ul = el('ul');
          lines.forEach(function (l) { ul.appendChild(el('li', null, l.replace(/^\s*[-*•]\s+/, ''))); });
          node.appendChild(ul);
          return;
        }
        if (lines.every(function (l) { return /^\s*\d+[.)]\s+/.test(l); })) {
          var ol = el('ol');
          lines.forEach(function (l) { ol.appendChild(el('li', null, l.replace(/^\s*\d+[.)]\s+/, ''))); });
          node.appendChild(ol);
          return;
        }
        var p = el('p');
        appendInline(p, para);
        node.appendChild(p);
      });
    });
    return node;
  }
  function appendInline(node, text) {
    var parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    parts.forEach(function (part) {
      if (!part) { return; }
      if (/^\*\*[^*]+\*\*$/.test(part)) { node.appendChild(el('strong', null, part.slice(2, -2))); }
      else if (/^`[^`]+`$/.test(part)) { node.appendChild(el('code', null, part.slice(1, -1))); }
      else { appendBidiText(node, part); }
    });
  }

  // الإنجليزى جوه العربي بيتعزل عشان ما يلخبطش ترتيب الكلام
  function appendBidiText(node, text) {
    var re = /[A-Za-z][A-Za-z0-9+#._\-]*(?:\s+[A-Za-z0-9+#._\-]+)*/g;
    var last = 0, m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) { node.appendChild(document.createTextNode(text.slice(last, m.index))); }
      var b = document.createElement('bdi');
      b.setAttribute('dir', 'ltr');
      b.textContent = m[0];
      node.appendChild(b);
      last = m.index + m[0].length;
    }
    if (last < text.length) { node.appendChild(document.createTextNode(text.slice(last))); }
  }

  // ---------- المحادثات ----------
  function loadChats() {
    var list = getJSON(K.chats, []);
    state.chats = Array.isArray(list) ? list : [];
  }
  function saveChats() {
    var ok = setJSON(K.chats, state.chats);
    if (!ok) { toast('مساحة التخزين على الجهاز مليانة. امسح محادثة قديمة.'); }
  }
  function currentChat() {
    for (var i = 0; i < state.chats.length; i++) {
      if (state.chats[i].id === state.chatId) { return state.chats[i]; }
    }
    return null;
  }
  function renderHome() {
    var list = $('chat-list');
    list.textContent = '';
    var chats = state.chats.slice().sort(function (a, b) { return (b.updated || 0) - (a.updated || 0); });
    $('home-empty').hidden = chats.length > 0;
    $('chats-head').hidden = chats.length === 0;
    chats.forEach(function (c) {
      var row = el('div', 'chat-row');
      var main = el('button', 'chat-row-main');
      main.type = 'button';
      main.appendChild(el('div', 'chat-row-title', c.title || 'محادثة'));
      var last = '';
      for (var i = c.messages.length - 1; i >= 0; i--) {
        var m = c.messages[i];
        last = m.kind === 'board' ? 'سبورة: ' + (m.label || 'شرح صفحة') : (m.text || '');
        if (last) { break; }
      }
      main.appendChild(el('div', 'chat-row-sub', last.slice(0, 90) || 'لسه فاضية'));
      main.addEventListener('click', function () { openChat(c.id); });
      var del = el('button', 'chat-row-del');
      del.type = 'button';
      del.setAttribute('aria-label', 'امسح المحادثة');
      del.innerHTML = '<svg class="ico" style="width:18px;height:18px"><use href="#i-x"></use></svg>';
      del.addEventListener('click', function (e) {
        e.stopPropagation();
        state.chats = state.chats.filter(function (x) { return x.id !== c.id; });
        saveChats();
        renderHome();
      });
      row.appendChild(main);
      row.appendChild(del);
      list.appendChild(row);
    });
  }
  function renderDrawer() {
    var box = $('drawer-list');
    if (!box) { return; }
    box.textContent = '';
    var home = el('button', 'drawer-row-main drawer-home');
    home.type = 'button';
    home.textContent = 'الرئيسية';
    home.addEventListener('click', function () { closeDrawer(); stopSpeech(); renderHome(); show('screen-home'); });
    box.appendChild(home);
    var chats = state.chats.slice().sort(function (x, y) { return (y.updated || 0) - (x.updated || 0); });
    if (!chats.length) { box.appendChild(el('p', 'drawer-empty', 'مفيش محادثات لسه.')); }
    chats.forEach(function (c) {
      var row = el('div', 'drawer-row' + (c.id === state.chatId ? ' is-on' : ''));
      var main = el('button', 'drawer-row-main');
      main.type = 'button';
      main.appendChild(el('span', 'drawer-row-title', c.title || 'محادثة'));
      main.addEventListener('click', function () { closeDrawer(); openChat(c.id); });
      var ren = el('button', 'drawer-ico');
      ren.type = 'button';
      ren.setAttribute('aria-label', 'غيّر الاسم');
      ren.innerHTML = '<svg class="ico"><use href="#i-pencil"></use></svg>';
      ren.addEventListener('click', function () {
        var name = window.prompt('اسم المحادثة', c.title || '');
        if (name === null) { return; }
        c.title = String(name).trim().slice(0, 60) || c.title;
        saveChats();
        renderDrawer();
        renderHome();
        if (c.id === state.chatId) { $('chat-title').textContent = c.title; }
      });
      var del = el('button', 'drawer-ico');
      del.type = 'button';
      del.setAttribute('aria-label', 'امسح');
      del.innerHTML = '<svg class="ico"><use href="#i-x"></use></svg>';
      del.addEventListener('click', function () {
        if (!window.confirm('تمسح المحادثة دى؟')) { return; }
        state.chats = state.chats.filter(function (x) { return x.id !== c.id; });
        saveChats();
        renderDrawer();
        renderHome();
        if (c.id === state.chatId) { show('screen-home'); }
      });
      row.appendChild(main);
      row.appendChild(ren);
      row.appendChild(del);
      box.appendChild(row);
    });
  }
  function openDrawer() {
    renderDrawer();
    $('drawer').hidden = false;
    $('drawer-scrim').hidden = false;
    requestAnimationFrame(function () {
      $('drawer').classList.add('is-open');
      $('drawer-scrim').classList.add('is-open');
    });
  }
  function closeDrawer() {
    var d = $('drawer');
    if (!d || d.hidden) { return; }
    d.classList.remove('is-open');
    $('drawer-scrim').classList.remove('is-open');
    setTimeout(function () { d.hidden = true; $('drawer-scrim').hidden = true; }, 180);
  }

  function newChat() {
    var c = { id: uid(), title: 'محادثة جديدة', updated: Date.now(), messages: [] };
    state.chats.push(c);
    saveChats();
    openChat(c.id);
  }
  function openChat(id) {
    state.chatId = id;
    var c = currentChat();
    if (!c) { show('screen-home'); return; }
    $('chat-title').textContent = c.title || 'محادثة';
    store(K.lastChat, c.id);
    show('screen-chat');
    renderMessages();
    scrollDown();
    setTimeout(function () { $('input').focus(); }, 120);
  }
  function renderMessages() {
    var box = $('msgs');
    box.textContent = '';
    var c = currentChat();
    if (!c) { return; }
    c.messages.forEach(function (m) { box.appendChild(messageEl(m)); });
  }
  function scrollDown(force) {
    var box = $('msgs');
    if (!box) { return; }
    box.scrollTop = box.scrollHeight + 400;
  }

  function messageEl(m) {
    var wrap = el('div', 'msg ' + (m.role === 'me' ? 'me' : 'ai'));
    if (!m.id) { m.id = uid(); }
    if (m.kind === 'board') {
      wrap.appendChild(buildBoardCard(m));
      return wrap;
    }
    var b = el('div', 'bubble');
    if (m.role === 'me') { b.textContent = m.text; } else { renderRich(b, m.text); }
    wrap.appendChild(b);
    if (m.role !== 'me' && m.text) { wrap.appendChild(actionsEl(m)); }
    return wrap;
  }

  function actionsEl(m) {
    var row = el('div', 'msg-actions');
    var cp = el('button', 'act-btn');
    cp.type = 'button';
    cp.innerHTML = '<svg class="ico"><use href="#i-copy"></use></svg><span>نسخ</span>';
    cp.addEventListener('click', function () {
      copyText(m.text).then(function () { toast('اتنسخ'); });
    });
    row.appendChild(cp);
    var c = currentChat();
    var isLast = c && c.messages[c.messages.length - 1] === m;
    if (isLast) {
      var rg = el('button', 'act-btn');
      rg.type = 'button';
      rg.innerHTML = '<svg class="ico"><use href="#i-redo"></use></svg><span>تانى</span>';
      rg.addEventListener('click', function () { regenerate(m); });
      row.appendChild(rg);
    }
    return row;
  }

  function copyText(text) {
    var t = String(text || '');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(t).catch(function () { return fallbackCopy(t); });
    }
    return Promise.resolve(fallbackCopy(t));
  }
  function fallbackCopy(t) {
    try {
      var ta = document.createElement('textarea');
      ta.value = t;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) {}
  }

  function pushMessage(msg) {
    var c = currentChat();
    if (!c) { return null; }
    c.messages.push(msg);
    c.updated = Date.now();
    if (c.title === 'محادثة جديدة' && msg.role === 'me' && msg.text) {
      c.title = msg.text.slice(0, 42);
      $('chat-title').textContent = c.title;
    }
    saveChats();
    var box = $('msgs');
    box.appendChild(messageEl(msg));
    scrollDown();
    return msg;
  }

  // ---------- إرسال ----------
  function sendText(text) {
    text = String(text || '').trim();
    if (!text || state.busy) { return; }
    var draft = text;
    pushMessage({ role: 'me', kind: 'text', text: text, ts: Date.now(), id: uid() });
    runAssistant(draft);
  }

  function runAssistant(draft, boardCtx) {
    var c = currentChat();
    if (!c) { return; }
    var aiMsg = { role: 'ai', kind: 'text', text: '', ts: Date.now(), id: uid() };
    c.messages.push(aiMsg);
    var wrap = el('div', 'msg ai msg-board');
    var bubble = el('div', 'bubble');
    var typing = el('span', 'typing');
    typing.innerHTML = '<i></i><i></i><i></i>';
    bubble.appendChild(typing);
    wrap.appendChild(bubble);
    $('msgs').appendChild(wrap);
    scrollDown();
    setBusy(true);
    state.abort = new AbortController();

    var contents = buildContents(c.messages.slice(0, -1));
    var ctx = boardCtx
      ? ('الصفحة اللى بنشرحها:\n<<<\n' + String(boardCtx.pageText || '').slice(0, 5000) + '\n>>>\n\n' +
         'الخطوة اللى هو واقف عليها دلوقتى: ' + (boardCtx.term || '') + '\n' +
         'السطر من المحاضرة: ' + (boardCtx.english || '') + '\n' +
         'الشرح اللى اتقال: ' + (boardCtx.arabic || ''))
      : pageContext(c);
    if (ctx && contents.length) {
      contents[contents.length - 1].parts.push({ text: '\n\n(سياق من الصفحة اللى بنشرحها، استخدمه لو السؤال عنها)\n<<<\n' + ctx + '\n>>>' });
    }
    var partial = '';
    chatRequest(contents, function (delta, full) {
      partial = full;
      if (typing.parentNode) { typing.remove(); }
      renderRich(bubble, full);
      scrollDown();
    }, state.abort.signal).then(function (full) {
      if (typing.parentNode) { typing.remove(); }
      aiMsg.text = full || 'مش قادر أرد دلوقتى. جرّب تانى.';
      renderRich(bubble, aiMsg.text);
      if (wrap.parentNode) { wrap.appendChild(actionsEl(aiMsg)); }
      c.updated = Date.now();
      saveChats();
      scrollDown();
      setBusy(false);
      state.abort = null;
    }).catch(function (err) {
      if (typing.parentNode) { typing.remove(); }
      var stopped = err && (err.name === 'AbortError' || /abort/i.test(String(err.message)));
      if (stopped) {
        aiMsg.text = (partial ? partial + '\n\n' : '') + '_(وقفت الرد)_';
        renderRich(bubble, partial || 'وقفت الرد.');
        if (!partial) { aiMsg.text = 'وقفت الرد.'; }
      } else {
        aiMsg.text = arabicError(err);
        renderRich(bubble, aiMsg.text);
        // بنرجّع اللى كتبه لو الإرسال فشل
        var input = $('input');
        if (draft && !input.value.trim()) {
          input.value = draft;
          input.dispatchEvent(new Event('input'));
        }
      }
      if (wrap.parentNode) { wrap.appendChild(actionsEl(aiMsg)); }
      c.updated = Date.now();
      saveChats();
      setBusy(false);
      state.abort = null;
      if (err && err.modelMissing) { tryModelFallback(); }
    });
  }

  function pageContext(chat) {
    if (!chat) { return ''; }
    for (var i = chat.messages.length - 1; i >= 0; i--) {
      var m = chat.messages[i];
      if (m.kind === 'board' && m.pageText) { return String(m.pageText).slice(0, 6000); }
    }
    return '';
  }

  function stopStream() {
    if (state.abort) {
      try { state.abort.abort(); } catch (e) {}
    }
  }

  function regenerate(m) {
    if (state.busy) { return; }
    var c = currentChat();
    if (!c) { return; }
    var idx = c.messages.indexOf(m);
    if (idx < 1) { return; }
    var userText = '';
    for (var i = idx - 1; i >= 0; i--) {
      if (c.messages[i].role === 'me') { userText = c.messages[i].text; break; }
    }
    c.messages.splice(idx, 1);
    saveChats();
    renderMessages();
    runAssistant(userText);
  }

  function setBusy(v) {
    state.busy = v;
    var btn = $('btn-send');
    btn.classList.toggle('is-stop', v);
    btn.innerHTML = v
      ? '<svg class="ico"><use href="#i-stop"></use></svg>'
      : '<svg class="ico"><use href="#i-send"></use></svg>';
    btn.disabled = v ? false : !$('input').value.trim();
  }

  function tryModelFallback() {
    listModels(getKey()).then(function (names) {
      if (!names || !names.length) { return; }
      var pick = names.filter(function (n) { return /flash/i.test(n) && !/vision|thinking/i.test(n); })[0] || names[0];
      if (pick && pick !== getModel()) {
        setModel(pick);
        toast('جربت موديل تانى: ' + pick);
      }
    }).catch(function () {});
  }

  // ---------- المرفقات ----------
  function pickFile() { $('file-input').click(); }

  function handleFile(file) {
    if (!file) { return; }
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { toast('الملف ده مش PDF.'); return; }
    if (file.size > 40 * 1024 * 1024) { toast('الملف كبير أوى (أكبر من 40 ميجا).'); return; }
    toast('بقرا الملف…');
    var fr = new FileReader();
    fr.onload = function () {
      openPdf(fr.result).then(function (doc) {
        state.doc = doc;
        state.fileName = file.name;
        var n = Math.min(doc.numPages, MAX_PAGES);
        state.pages = [];
        var chain = Promise.resolve();
        for (var p = 1; p <= n; p++) {
          (function (num) {
            chain = chain.then(function () { return doc.getPage(num); }).then(function (pg) {
              return pageText(pg).then(function (t) { state.pages.push({ num: num, text: t }); });
            });
          })(p);
        }
        return chain;
      }).then(function () {
        openPagePicker();
      }).catch(function (e) {
        toast(e && e.message ? e.message : 'مش قادر أفتح الملف ده.');
      });
    };
    fr.onerror = function () { toast('مش قادر أقرا الملف من الجهاز.'); };
    fr.readAsArrayBuffer(file);
  }

  function openPagePicker() {
    var grid = $('page-grid');
    grid.textContent = '';
    $('pages-hint').textContent = state.fileName + ' · ' + state.pages.length + ' صفحة';
    state.pages.forEach(function (p) {
      var b = el('button', 'page-cell', String(p.num));
      b.type = 'button';
      b.addEventListener('click', function () {
        $('pages-modal').hidden = true;
        startBoardForPage(p.num);
      });
      grid.appendChild(b);
    });
    $('pages-modal').hidden = false;
  }

  function startBoardForPage(pageNum) {
    var page = state.pages.filter(function (p) { return p.num === pageNum; })[0];
    if (!page) { return; }
    var label = state.fileName + ' · صفحة ' + pageNum;
    pushMessage({ role: 'me', kind: 'text', text: 'اشرح صفحة ' + pageNum + ' من ' + state.fileName, ts: Date.now() });
    var msg = {
      role: 'ai', kind: 'board', status: 'loading', ts: Date.now(),
      label: label, pageNum: pageNum, fileName: state.fileName,
      pageText: String(page.text || '').slice(0, 6000),
      lesson: null, rects: null, pageImage: '', pageW: 0, pageH: 0, skipped: 0
    };
    currentChat().messages.push(msg);
    saveChats();
    var wrap = el('div', 'msg ai msg-board');
    var card = buildBoardCard(msg);
    wrap.appendChild(card);
    $('msgs').appendChild(wrap);
    scrollDown();
    setBusy(true);

    // نرسم الصفحة ونطلع السطور
    var doc = state.doc;
    doc.getPage(pageNum).then(function (pg) {
      var base = pg.getViewport({ scale: 1 });
      var targetW = Math.min(900, Math.max(560, Math.round(base.width * 1.6)));
      var scale = targetW / base.width;
      var vp = pg.getViewport({ scale: scale });
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return pg.render({ canvasContext: ctx, viewport: vp }).promise.then(function () {
        msg.pageW = canvas.width;
        msg.pageH = canvas.height;
        try { msg.pageImage = canvas.toDataURL('image/jpeg', 0.72); } catch (e) { msg.pageImage = ''; }
        return extractLines(pg, vp);
      });
    }).then(function (lines) {
      return generateLesson(page.text, label).then(function (lesson) {
        var keep = [], rects = [], last = -1;
        lesson.steps.forEach(function (st) {
          var m = st.anchor ? findAnchor(st.anchor, lines, last) : null;
          if (!m) { return; }
          last = m.end;
          var rs = [];
          for (var i = m.start; i <= m.end; i++) {
            var ln = lines[i];
            if (!ln) { continue; }
            rs.push({
              x: (ln.left - 3) / msg.pageW, y: ln.top / msg.pageH,
              w: (ln.width + 6) / msg.pageW, h: ln.height / msg.pageH
            });
          }
          if (!rs.length) { return; }
          keep.push(st);
          rects.push(rs);
        });
        if (!keep.length) { throw new Error('مش لاقى نص الخطوات على الصفحة. جرّب صفحة تانية.'); }
        msg.lesson = { title: lesson.title, steps: keep };
        msg.rects = rects;
        msg.skipped = lesson.steps.length - keep.length;
        msg.status = 'ready';
        saveChats();
        paintBoard(msg);
      });
    }).catch(function (err) {
      msg.status = 'error';
      msg.error = arabicError(err);
      saveChats();
      paintBoard(msg);
    }).finally(function () { setBusy(false); });
  }

  // ---------- كارت السبورة ----------
  var activeBoard = null;

  function buildBoardCard(msg) {
    var card = el('div', 'board-card');
    card._msg = msg;
    var head = el('div', 'bc-head');
    head.appendChild(el('span', 'bc-label', msg.label || 'سبورة'));
    card.appendChild(head);

    if (msg.status === 'loading') {
      var wait = el('div', 'bc-note');
      wait.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
      card.appendChild(wait);
      var note = el('p', 'bc-note', 'بجهز السبورة من الصفحة…');
      card.appendChild(note);
      return card;
    }
    if (msg.status === 'error') {
      card.appendChild(el('p', 'bc-note', msg.error || 'حصلت مشكلة.'));
      var retry = el('button', 'bc-next', 'جرّب تانى');
      retry.type = 'button';
      retry.addEventListener('click', function () { startBoardForPage(msg.pageNum); });
      var f = el('div', 'bc-foot');
      f.appendChild(retry);
      card.appendChild(f);
      return card;
    }

    // جاهز
    var stage = el('div', 'bc-stage');
    var inner = el('div', 'bc-inner');
    var img = document.createElement('img');
    img.alt = 'صفحة المحاضرة';
    img.src = msg.pageImage || './demo-page.png';
    inner.appendChild(img);
    var layer = el('div', 'hl-layer');
    inner.appendChild(layer);
    stage.appendChild(inner);
    card.appendChild(stage);

    var callout = el('div', 'bc-callout');
    card.appendChild(callout);

    var ex = el('div', 'bc-explain');
    var term = el('p', 'bc-term');
    ex.appendChild(term);
    var ar = el('p', 'bc-ar');
    ex.appendChild(ar);
    var exBox = el('div', 'bc-ex');
    exBox.appendChild(el('span', 'lbl', 'مثال'));
    var pre = document.createElement('pre');
    exBox.appendChild(pre);
    var exNote = el('p', 'note');
    exBox.appendChild(exNote);
    ex.appendChild(exBox);
    card.appendChild(ex);

    var foot = el('div', 'bc-foot');
    var micBtn = el('button', 'bc-voice bc-mic');
    micBtn.type = 'button';
    micBtn.setAttribute('aria-label', 'اتكلم عن الخطوة');
    micBtn.innerHTML = '<svg class="ico"><use href="#i-mic"></use></svg><span>اسأل بالصوت</span>';
    if (!micSupported()) { micBtn.hidden = true; }
    var vbtn = el('button', 'bc-voice');
    vbtn.type = 'button';
    vbtn.innerHTML = '<svg class="ico"><use href="#i-speak"></use></svg><span>اسمع</span>';
    var count = el('span', 'bc-count');
    var next = el('button', 'bc-next', 'الخطوة اللى بعدها');
    next.type = 'button';
    foot.appendChild(vbtn);
    foot.appendChild(micBtn);
    foot.appendChild(count);
    foot.appendChild(next);
    card.appendChild(foot);

    var done = el('p', 'bc-done');
    done.hidden = true;
    card.appendChild(done);

    card._ui = { stage: stage, inner: inner, img: img, layer: layer, callout: callout, term: term, ar: ar, pre: pre, exNote: exNote, exBox: exBox, vbtn: vbtn, micBtn: micBtn, count: count, next: next, done: done };

    // اتصال الأحداث
    next.addEventListener('click', function () { boardNext(card); });
    micBtn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      var st = card._msg.lesson && card._msg.lesson.steps[activeStepIndex(card)];
      startRec('board', {
        pageText: card._msg.pageText || '',
        term: st ? st.term : '',
        english: st ? (st.anchor || st.english) : '',
        arabic: st ? st.arabic : ''
      });
    });
    micBtn.addEventListener('pointerup', function (e) { e.preventDefault(); stopRec(false); });
    micBtn.addEventListener('pointerleave', function () { if (rec.active) { stopRec(false); } });
    micBtn.addEventListener('pointercancel', function () { stopRec(true); });
    vbtn.addEventListener('click', function () { boardVoice(card); });
    ar.addEventListener('click', function () {
      if (activeBoard && activeBoard.card === card && activeBoard.writer.active) { activeBoard.writer.finish(); }
    });

    if (msg.status === 'ready') {
      setTimeout(function () { initBoardCard(card, true); }, 30);
    }
    return card;
  }

  function paintBoard(msg) {
    // بعد ما الدرس يجهز، بنستبدل الكارت الفاضى بكارت كامل
    var box = $('msgs');
    var nodes = box.querySelectorAll('.board-card');
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i]._msg === msg) {
        var parent = nodes[i].parentNode;
        var fresh = buildBoardCard(msg);
        parent.replaceChild(fresh, nodes[i]);
        scrollDown();
        return;
      }
    }
  }

  function initBoardCard(card, speakFirst) {
    var msg = card._msg;
    if (!msg || !msg.lesson) { return; }
    var ui = card._ui;
    activeBoard = { card: card, msg: msg, idx: -1, writer: new Writer(), voiceOn: false };
    // بنعرض أول خطوة
    showBoardStep(card, 0, speakFirst);
  }

  // المثال: الكود LTR والتعليق العربى جنبه RTL عشان ما يتلخبطش
  function renderExample(pre, text) {
    pre.textContent = '';
    String(text || '').split('\n').forEach(function (line) {
      var cut = line.lastIndexOf('//');
      var code = line, note = '';
      if (cut > 0 && /[\u0600-\u06FF]/.test(line.slice(cut))) {
        code = line.slice(0, cut).replace(/\s+$/, '');
        note = line.slice(cut + 2).trim();
      }
      var row = el('div', 'ex-row');
      if (code.trim()) { row.appendChild(el('span', 'ex-code', code)); }
      if (note) { row.appendChild(el('span', 'ex-note-ar', note)); }
      pre.appendChild(row);
    });
  }

  function activeStepIndex(card) {
    if (activeBoard && activeBoard.card === card) { return activeBoard.idx; }
    return 0;
  }

  function boardRect(ui, r) {
    var w = ui.img.clientWidth || ui.inner.clientWidth || 1;
    var h = ui.img.clientHeight || ui.inner.clientHeight || 1;
    return { x: r.x * w, y: r.y * h, w: r.w * w, h: r.h * h };
  }

  function showBoardStep(card, idx, speakFirst) {
    var msg = card._msg;
    var ui = card._ui;
    var steps = msg.lesson.steps;
    var step = steps[idx];
    if (!step) { return; }
    if (!activeBoard || activeBoard.card !== card) {
      activeBoard = { card: card, msg: msg, idx: idx, writer: new Writer(), voiceOn: false };
    }
    var A = activeBoard;
    A.idx = idx;
    stopSpeech();

    // الماركر
    ui.layer.textContent = '';
    msg.rects.forEach(function (rs, i) {
      rs.forEach(function (r, li) {
        var d = el('div', 'hl ' + (i === idx ? 'is-now' : (i < idx ? 'is-past' : 'is-future')));
        var p = boardRect(ui, r);
        d.style.left = Math.round(p.x) + 'px';
        d.style.top = Math.round(p.y) + 'px';
        d.style.width = Math.round(p.w) + 'px';
        d.style.height = Math.round(p.h) + 'px';
        if (i === idx && li) { d.style.animationDelay = (li * 110) + 'ms'; }
        ui.layer.appendChild(d);
      });
    });

    // السطر المكبّر
    ui.callout.textContent = '';
    var line = step.anchor || step.english || '';
    if (line) {
      var span = el('span', 'zm', line);
      ui.callout.appendChild(span);
    }

    ui.term.textContent = step.term || '';
    ui.exBox.hidden = !step.example;
    renderExample(ui.pre, step.example || '');
    ui.exNote.textContent = step.exampleAr || '';
    ui.count.textContent = 'خطوة ' + (idx + 1) + ' من ' + steps.length;
    ui.next.textContent = (idx === steps.length - 1) ? 'خلصنا' : 'الخطوة اللى بعدها';
    ui.done.hidden = true;

    // الكتابة
    A.writer.start(ui.ar, step.arabic || '');

    // الصفحة تتحرك للسطر
    var first = msg.rects[idx] && msg.rects[idx][0];
    if (first) {
      var p = boardRect(ui, first);
      var target = ui.inner.offsetTop + p.y - (ui.stage.clientHeight / 2) + (p.h / 2);
      var max = ui.stage.scrollHeight - ui.stage.clientHeight;
      target = Math.max(0, Math.min(max, target));
      if (ui.stage.scrollTo) { ui.stage.scrollTo({ top: target, behavior: 'smooth' }); }
      else { ui.stage.scrollTop = target; }
    }

    // الصوت
    var text = String(step.arabic || '') + (step.exampleAr ? ' ' + step.exampleAr : '');
    if (speakFirst !== false && voice.supported && state.voiceOn) {
      voice.picked = pickArabicVoice();
      if (voice.picked) {
        var ok = speak(text, function (ci) { A.writer.syncTo(ci); }, function () {
          A.writer.finish();
          setVoiceBtn(ui, 'idle');
        });
        setVoiceBtn(ui, ok ? 'speaking' : 'idle');
      } else {
        setVoiceBtn(ui, 'idle');
      }
    } else {
      setVoiceBtn(ui, 'idle');
    }
  }

  function setVoiceBtn(ui, mode) {
    if (!ui || !ui.vbtn) { return; }
    var icon = mode === 'speaking' ? '#i-pause' : '#i-speak';
    var label = mode === 'speaking' ? 'بيقرا' : 'اسمع';
    ui.vbtn.innerHTML = '<svg class="ico"><use href="' + icon + '"></use></svg><span>' + label + '</span>';
    ui.vbtn.classList.toggle('is-on', mode === 'speaking');
  }

  function boardVoice(card) {
    var A = activeBoard;
    if (!A || A.card !== card) { return; }
    var ui = card._ui;
    var step = card._msg.lesson.steps[A.idx];
    if (!step) { return; }
    if (voice.state === 'speaking') {
      try { window.speechSynthesis.pause(); } catch (e) {}
      voice.state = 'paused';
      A.writer.pause();
      setVoiceBtn(ui, 'idle');
      return;
    }
    if (voice.state === 'paused') {
      try { window.speechSynthesis.resume(); } catch (e) {}
      voice.state = 'speaking';
      A.writer.resume();
      setVoiceBtn(ui, 'speaking');
      return;
    }
    A.writer.start(ui.ar, step.arabic || '');
    var text = String(step.arabic || '') + (step.exampleAr ? ' ' + step.exampleAr : '');
    var ok = speak(text, function (ci) { A.writer.syncTo(ci); }, function () {
      A.writer.finish();
      setVoiceBtn(ui, 'idle');
    });
    setVoiceBtn(ui, ok ? 'speaking' : 'idle');
    if (!ok) { toast('مفيش صوت عربى على الجهاز ده، والكلام مكتوب زى ما هو.'); }
  }

  function askAboutStep(text, ctx) {
    if (state.busy) { return; }
    pushMessage({ role: 'me', kind: 'text', text: text, ts: Date.now(), id: uid() });
    runAssistant(text, ctx);
  }

  function summarizePage(msg) {
    if (state.busy) { return; }
    pushMessage({ role: 'me', kind: 'text', text: 'لخّص لى الصفحة دى فى نقاط قصيرة', ts: Date.now(), id: uid() });
    runAssistant('لخّص لى الصفحة دى فى نقاط قصيرة');
  }

  function boardNext(card) {
    var A = activeBoard;
    var msg = card._msg;
    if (!msg || !msg.lesson) { return; }
    var idx = (A && A.card === card) ? A.idx : 0;
    if (idx >= msg.lesson.steps.length - 1) {
      var done = card._ui.done;
      done.hidden = false;
      done.textContent = 'خلصنا الصفحة دى.';
      var acts = el('div', 'bc-done-actions');
      var sum = el('button', 'act-pill', 'لخّص الصفحة');
      sum.type = 'button';
      sum.addEventListener('click', function () { summarizePage(msg); });
      var ask = el('button', 'act-pill', 'اسأل سؤال عنها');
      ask.type = 'button';
      ask.addEventListener('click', function () {
        var input = $('input');
        input.focus();
        input.placeholder = 'اسأل أى حاجة عن الصفحة دى…';
      });
      acts.appendChild(sum);
      acts.appendChild(ask);
      done.appendChild(acts);
      card._ui.next.disabled = true;
      stopSpeech();
      return;
    }
    showBoardStep(card, idx + 1, true);
  }

  // ---------- الإعدادات ----------
  function openSettings() {
    $('set-key').value = getKey();
    $('set-key-status').textContent = getKey() ? 'المفتاح محفوظ.' : 'مفيش مفتاح لسه.';
    $('set-key-status').className = 'status';
    var sel = $('set-model');
    sel.textContent = '';
    var cur = getModel();
    var opt = el('option', null, cur);
    opt.value = cur;
    sel.appendChild(opt);
    var u = activeUnlock();
    $('set-code-status').textContent = u ? ('مفعّل لحد ' + u.expiry) : 'مش مفعّل بكود.';
    $('set-code-status').className = 'status' + (u ? ' ok' : '');
    $('sw-voice').setAttribute('aria-checked', state.voiceOn ? 'true' : 'false');
    $('sw-dark').setAttribute('aria-checked', state.theme === 'dark' ? 'true' : 'false');
    $('settings-modal').hidden = false;
  }
  function testKeyFrom(input, statusEl, btn) {
    var key = String(input.value || '').trim();
    if (!key) { statusEl.textContent = 'الصق المفتاح الأول.'; statusEl.className = 'status bad'; return Promise.resolve(false); }
    statusEl.textContent = 'بختبر المفتاح…';
    statusEl.className = 'status';
    btn.disabled = true;
    return listModels(key).then(function (names) {
      setKey(key);
      var pick = names.filter(function (n) { return /flash/i.test(n) && !/vision|thinking/i.test(n); })[0] || names[0];
      if (pick) { setModel(pick); }
      statusEl.textContent = 'المفتاح شغال ✓' + (pick ? ' · ' + pick : '');
      statusEl.className = 'status ok';
      btn.disabled = false;
      return true;
    }).catch(function (err) {
      statusEl.textContent = arabicError(err);
      statusEl.className = 'status bad';
      btn.disabled = false;
      return false;
    });
  }

  // ---------- الأونبوردينج ----------
  function showOnboarding() { show('screen-onboarding'); }

  function startDemo() {
    var d = window.DEMO_LESSON;
    if (!d) { toast('الدرس الجاهز مش موجود.'); return; }
    store(K.onboarded, '1');
    var c = { id: uid(), title: 'درس جاهز: ' + (d.title || 'C++'), updated: Date.now(), messages: [] };
    c.messages.push({
      role: 'me', kind: 'text', text: 'اشرح لى صفحة أنواع البيانات فى C++', ts: Date.now()
    });
    var steps = d.steps.map(function (s) {
      return {
        term: s.term, anchor: s.english, english: s.english, arabic: s.arabic,
        example: s.example, exampleAr: s.exampleAr
      };
    });
    var rects = d.steps.map(function (s) {
      return [{ x: s.line.x, y: s.line.y, w: s.line.w, h: s.line.h }];
    });
    c.messages.push({
      role: 'ai', kind: 'board', status: 'ready', ts: Date.now(),
      label: 'درس جاهز · ' + (d.sourceLabel || 'C++'),
      pageNum: 1, fileName: 'demo-page.png',
      pageText: String(d.sourceText || '').slice(0, 6000),
      lesson: { title: d.title, steps: steps }, rects: rects,
      pageImage: d.pageImage || './demo-page.png', pageW: 0, pageH: 0, skipped: 0
    });
    state.chats.push(c);
    saveChats();
    openChat(c.id);
  }

  // ---------- الأحداث ----------
  function wire() {
    $('btn-settings').addEventListener('click', openSettings);
    $('btn-settings-close').addEventListener('click', function () { $('settings-modal').hidden = true; });
    $('btn-settings-done').addEventListener('click', function () { $('settings-modal').hidden = true; });
    $('btn-theme-home').addEventListener('click', toggleTheme);
    $('btn-theme-chat').addEventListener('click', toggleTheme);
    $('btn-new-chat').addEventListener('click', newChat);
    $('btn-drawer').addEventListener('click', openDrawer);
    $('chat-title').addEventListener('click', function () {
      stopSpeech(); renderHome(); show('screen-home');
    });
    $('btn-drawer-close').addEventListener('click', closeDrawer);
    $('drawer-scrim').addEventListener('click', closeDrawer);
    $('btn-drawer-new').addEventListener('click', function () { closeDrawer(); newChat(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeDrawer();
        if (!$('settings-modal').hidden) { $('settings-modal').hidden = true; }
        if (!$('pages-modal').hidden) { $('pages-modal').hidden = true; }
      }
    });

    $('btn-set-test').addEventListener('click', function () {
      testKeyFrom($('set-key'), $('set-key-status'), this);
    });
    $('btn-set-models').addEventListener('click', function () {
      var btn = this;
      var key = String($('set-key').value || '').trim() || getKey();
      if (!key) { $('set-key-status').textContent = 'الصق المفتاح الأول.'; return; }
      btn.disabled = true;
      listModels(key).then(function (names) {
        var sel = $('set-model');
        sel.textContent = '';
        names.forEach(function (n) {
          var o = el('option', null, n);
          o.value = n;
          sel.appendChild(o);
        });
        if (names.indexOf(getModel()) === -1 && names.length) { sel.value = names[0]; }
        $('set-key-status').textContent = names.length + ' موديل متاح.';
        $('set-key-status').className = 'status ok';
        btn.disabled = false;
      }).catch(function (err) {
        $('set-key-status').textContent = arabicError(err);
        $('set-key-status').className = 'status bad';
        btn.disabled = false;
      });
    });
    $('set-model').addEventListener('change', function () { setModel(this.value); });
    $('btn-set-code').addEventListener('click', function () {
      var raw = $('set-code').value;
      var lib = window.FahhemniLicense;
      var st = $('set-code-status');
      if (!lib) { st.textContent = 'مكتبة الأكواد مش موجودة.'; return; }
      var res = lib.verifyCode(raw);
      if (!res.ok) { st.textContent = res.message; st.className = 'status bad'; return; }
      var used = usedCodes();
      if (used.indexOf(res.code) !== -1) { st.textContent = 'الكود ده اتستخدم قبل كده.'; st.className = 'status bad'; return; }
      used.push(res.code);
      setJSON(K.used, used);
      setJSON(K.unlock, { code: res.code, expiry: res.expiry });
      st.textContent = 'مفعّل لحد ' + res.expiry;
      st.className = 'status ok';
    });
    $('sw-voice').addEventListener('click', function () {
      state.voiceOn = !state.voiceOn;
      store(K.voice, state.voiceOn ? '1' : '0');
      this.setAttribute('aria-checked', state.voiceOn ? 'true' : 'false');
      if (!state.voiceOn) { stopSpeech(); }
    });
    $('sw-dark').addEventListener('click', toggleTheme);
    $('btn-clear-chats').addEventListener('click', function () {
      if (!window.confirm('تمسح كل المحادثات من الجهاز؟')) { return; }
      state.chats = [];
      saveChats();
      $('settings-modal').hidden = true;
      renderHome();
      show('screen-home');
    });

    // الأونبوردينج
    $('btn-onb-test').addEventListener('click', function () {
      var btn = this;
      testKeyFrom($('onb-key'), $('onb-status'), btn).then(function (ok) {
        $('btn-onb-start').disabled = !ok;
      });
    });
    $('btn-onb-start').addEventListener('click', function () {
      store(K.onboarded, '1');
      renderHome();
      show('screen-home');
    });
    $('btn-onb-code').addEventListener('click', openSettings);
    $('btn-onb-demo').addEventListener('click', startDemo);

    // المحادثة
    var input = $('input');
    input.addEventListener('input', function () {
      input.style.height = 'auto';
      input.style.height = Math.min(132, input.scrollHeight) + 'px';
      $('btn-send').disabled = state.busy || !input.value.trim();
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        submitInput();
      }
    });
    $('btn-send').addEventListener('click', function () {
      if (state.busy) { stopStream(); return; }
      submitInput();
    });
    $('btn-attach').addEventListener('click', pickFile);
    var mic = $('btn-mic');
    if (mic) {
      if (!micSupported()) { mic.hidden = true; }
      else {
        mic.addEventListener('pointerdown', function (e) { e.preventDefault(); startRec(); });
        mic.addEventListener('pointerup', function (e) { e.preventDefault(); stopRec(false); });
        mic.addEventListener('pointerleave', function () { if (rec.active) { stopRec(false); } });
        mic.addEventListener('pointercancel', function () { stopRec(true); });
        mic.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      }
    }
    var cancelBtn = $('rec-cancel');
    if (cancelBtn) { cancelBtn.addEventListener('click', function () { stopRec(true); }); }
    $('file-input').addEventListener('change', function () {
      var f = this.files && this.files[0];
      this.value = '';
      handleFile(f);
    });
    $('btn-pages-close').addEventListener('click', function () { $('pages-modal').hidden = true; });

    if (window.visualViewport) {
      var vv = function () {
        document.documentElement.style.setProperty('--vvh', window.visualViewport.height + 'px');
        scrollDown();
      };
      window.visualViewport.addEventListener('resize', vv);
      window.visualViewport.addEventListener('scroll', vv);
    }
    input.addEventListener('focus', function () {
      setTimeout(function () { scrollDown(); }, 320);
    });

    if (voice.supported) {
      var refresh = function () { voice.picked = pickArabicVoice(); };
      if (window.speechSynthesis.addEventListener) { window.speechSynthesis.addEventListener('voiceschanged', refresh); }
      else { window.speechSynthesis.onvoiceschanged = refresh; }
      setTimeout(refresh, 400);
    }
  }

  function submitInput() {
    var input = $('input');
    var text = input.value.trim();
    if (!text || state.busy) { return; }
    input.value = '';
    input.style.height = 'auto';
    $('btn-send').disabled = true;
    sendText(text);
  }


  // ---------- إدخال بالصوت ----------
  var rec = { active: false, stream: null, mr: null, chunks: [], startedAt: 0, tick: null, cancelled: false, busy: false, target: 'input', ctx: null };
  var REC_MAX_MS = 60000;

  function micSupported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  }

  function recBar(show) {
    var bar = $('rec-bar');
    if (!bar) { return; }
    bar.hidden = !show;
    $('btn-mic').classList.toggle('is-rec', show);
  }

  function recTick() {
    var el2 = $('rec-time');
    if (!el2) { return; }
    var s = Math.floor((Date.now() - rec.startedAt) / 1000);
    el2.textContent = Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
    if (Date.now() - rec.startedAt > REC_MAX_MS) { stopRec(false); }
  }

  function startRec(target, ctx) {
    if (rec.active || rec.busy) { return; }
    rec.target = target || 'input';
    rec.ctx = ctx || null;
    if (!micSupported()) { toast('المتصفح ده مش بيسجل صوت.'); return; }
    rec.cancelled = false;
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      rec.stream = stream;
      var mime = '';
      ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].forEach(function (m) {
        if (!mime && window.MediaRecorder.isTypeSupported && window.MediaRecorder.isTypeSupported(m)) { mime = m; }
      });
      try { rec.mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); }
      catch (e) { rec.mr = new MediaRecorder(stream); }
      rec.chunks = [];
      rec.mr.ondataavailable = function (e) { if (e.data && e.data.size) { rec.chunks.push(e.data); } };
      rec.mr.onstop = function () { finishRec(); };
      rec.mr.start();
      rec.active = true;
      rec.startedAt = Date.now();
      recBar(true);
      $('rec-hint').textContent = 'بتسجل… سيب الزرار لما تخلص';
      $('rec-time').textContent = '0:00';
      clearInterval(rec.tick);
      rec.tick = setInterval(recTick, 250);
    }).catch(function (err) {
      var name = (err && err.name) || '';
      if (/NotAllowed|Permission/i.test(name)) { toast('محتاج إذن المايك. اسمح للموقع بالميكروفون من إعدادات المتصفح وجرّب تانى.'); }
      else if (/NotFound|Devices/i.test(name)) { toast('مفيش مايك على الجهاز ده.'); }
      else { toast('مش قادر أفتح المايك. جرّب تانى.'); }
    });
  }

  function stopRec(cancelled) {
    if (!rec.active) { return; }
    rec.cancelled = !!cancelled;
    try { rec.mr.stop(); } catch (e) {}
    rec.active = false;
    clearInterval(rec.tick);
    if (cancelled) { recBar(false); cleanupStream(); }
  }

  function cleanupStream() {
    try { rec.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    rec.stream = null;
    rec.mr = null;
  }

  function finishRec() {
    cleanupStream();
    recBar(false);
    if (rec.cancelled) { rec.chunks = []; return; }
    var blob = new Blob(rec.chunks, { type: (rec.chunks[0] && rec.chunks[0].type) || 'audio/webm' });
    rec.chunks = [];
    if (blob.size < 1200) { toast('مسمعتش حاجة. جرّب تانى.'); return; }
    transcribe(blob);
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () {
        var s = String(fr.result || '');
        resolve(s.slice(s.indexOf(',') + 1));
      };
      fr.onerror = function () { reject(new Error('read')); };
      fr.readAsDataURL(blob);
    });
  }

  function transcribe(blob) {
    var key = getKey();
    if (!key) { toast('محتاج مفتاح جيمينى الأول.'); return; }
    rec.busy = true;
    var btn = $('btn-mic');
    if (btn) { btn.classList.add('is-busy'); }
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 45000);
    blobToBase64(blob).then(function (b64) {
      var mime = blob.type || 'audio/webm';
      var body = {
        contents: [{
          role: 'user',
          parts: [
            { text: 'اكتب اللى اتقال فى التسجيل ده بالعربي المصرى زى ما هو، من غير شرح ولا تعليق ولا ترجمة. لو مفيش كلام مفهوم ارجع بنص فاضى.' },
            { inlineData: { mimeType: mime, data: b64 } }
          ]
        }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 512 }
      };
      return fetch(API_BASE + '/models/' + encodeURIComponent(getModel()) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: ctrl.signal
      }).then(function (res) {
        return readJson(res).then(function (d) {
          if (!res.ok) { throw apiError(res, d); }
          return collectText(d).trim();
        });
      });
    }).then(function (text) {
      rec.busy = false;
      if (btn) { btn.classList.remove('is-busy'); }
      if (!text) { toast('مسمعتش كلام واضح. جرّب تانى.'); return; }
      if (rec.target === 'board') {
        var ctx = rec.ctx;
        rec.ctx = null;
        rec.target = 'input';
        if (ctx) { askAboutStep(text, ctx); return; }
      }
      var input = $('input');
      input.value = (input.value ? input.value.replace(/\s+$/, '') + ' ' : '') + text;
      input.dispatchEvent(new Event('input'));
      input.focus();
    }).catch(function (err) {
      rec.busy = false;
      if (btn) { btn.classList.remove('is-busy'); }
      toast(err && err.name === 'AbortError' ? 'التسجيل خد وقت أطول من المسموح.' : arabicError(err));
    }).finally(function () { clearTimeout(timer); });
  }

  // ---------- التثبيت (PWA) ----------
  var installEvent = null;
  function wireInstall() {
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      installEvent = e;
      var block = $('install-block');
      if (block) { block.hidden = false; }
    });
    var btn = $('btn-install');
    if (btn) {
      btn.addEventListener('click', function () {
        if (!installEvent) { toast('التثبيت مش متاح من المتصفح ده. جرّب من كروم.'); return; }
        installEvent.prompt();
        installEvent.userChoice.then(function () {
          installEvent = null;
          var block = $('install-block');
          if (block) { block.hidden = true; }
        }).catch(function () {});
      });
    }
    window.addEventListener('appinstalled', function () {
      var block = $('install-block');
      if (block) { block.hidden = true; }
      toast('اتثبت. هتلاقيه مع تطبيقاتك.');
    });
  }

  function wireServiceWorker() {
    if (!('serviceWorker' in navigator)) { return; }
    if (location.protocol === 'file:') { return; }   // الـ SW محتاج http(s) بس
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* مش مشكلة */ });
    });
  }

  // ---------- البداية ----------
  function init() {
    state.theme = load(K.theme) === 'dark' ? 'dark' : 'light';
    state.voiceOn = load(K.voice) !== '0';
    applyTheme(state.theme);
    loadChats();
    renderHome();
    wire();
    wireInstall();
    wireServiceWorker();
    var hasKey = !!getKey();
    var onboarded = load(K.onboarded) === '1';
    var last = load(K.lastChat);
    var lastChat = state.chats.filter(function (c) { return c.id === last; })[0];
    if (!hasKey && !onboarded) { showOnboarding(); }
    else if (lastChat) { openChat(lastChat.id); }
    else { show('screen-home'); }
    // لو فيه مفتاح محفوظ بنختبره بهدوء
    if (hasKey && !onboarded) { store(K.onboarded, '1'); }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
