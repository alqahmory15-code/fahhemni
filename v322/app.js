/* فهمنى (Fahhemni) - محادثة تشرح المحاضرات على سبورة.
   classic script (مش module) عشان يشتغل من file:// جوه WebView كمان. */
(function () {
  'use strict';

  var API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
  // بصمة البناء: تظهر فى الرئيسية والإعدادات، عشان أى سكرين شوت يقول إحنا على أنهى نسخة
  var BUILD = 'v3-22 · 20261212-0036';
  // الترتيب ده من تجربة حقيقية على مفتاح المستخدم: 3.5-flash-lite بيرد فى ثانية،
  // و4-* بيهنج، و2.5 خلاص مش متاح. بنجرب بالترتيب ولو واحد فشل بنروح للى بعده.
  var MODEL_ORDER = ['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-3.6-flash'];
  var DEFAULT_MODEL = MODEL_ORDER[0];
  var TEXT_MODEL_BLOCK = /(tts|image|imagen|embed|veo|live|audio|realtime|transcribe|omni|genie|lyria|nano-banana|banana|music|video|4-|2\.5)/i;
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
    abort: null,
    user: null,
    lectureId: null
  };

  // ---------- أدوات ----------
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined && text !== null) { n.textContent = text; }
    return n;
  }
  function acctKey(k) { return 'fh.' + (state.user ? state.user.id : 'guest') + '.' + k; }
  function store(k, v) { try { window.localStorage.setItem(acctKey(k), v); return true; } catch (e) { return false; } }
  function load(k) { try { return window.localStorage.getItem(acctKey(k)) || ''; } catch (e) { return ''; } }
  function drop(k) { try { window.localStorage.removeItem(acctKey(k)); } catch (e) {} }

  // ---------- الحسابات: على الجهاز بس ----------
  var RAW = { accounts: 'fh.accounts', session: 'fh.session' };
  function rawGet(k) { try { return window.localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function rawSet(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function rawDel(k) { try { window.localStorage.removeItem(k); } catch (e) {} }
  function accountsList() {
    try { var a = JSON.parse(rawGet(RAW.accounts) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function saveAccounts(a) { rawSet(RAW.accounts, JSON.stringify(a)); }
  function currentSessionId() { return rawGet(RAW.session); }
  function findAccount(id) {
    var a = accountsList();
    for (var i = 0; i < a.length; i++) { if (a[i].id === id) { return a[i]; } }
    return null;
  }
  // SHA-256: WebCrypto لو موجود، وإلا نسخة JS عشان تشتغل من file:// جوه الـAPK
  function bufToHex(buf) {
    var b = new Uint8Array(buf), out = '', i;
    for (i = 0; i < b.length; i++) { out += ('0' + b[i].toString(16)).slice(-2); }
    return out;
  }
  function hexToBytes(hex) {
    var n = Math.floor(hex.length / 2), out = new Uint8Array(n), i;
    for (i = 0; i < n; i++) { out[i] = parseInt(hex.substr(i * 2, 2), 16); }
    return out;
  }
  function randomSalt() {
    var a = new Uint8Array(16), i;
    try { window.crypto.getRandomValues(a); } catch (e) { for (i = 0; i < 16; i++) { a[i] = Math.floor(Math.random() * 256); } }
    return bufToHex(a.buffer);
  }
  function sha256Js(bytes) {
    var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var l = bytes.length, withOne = l + 1, padLen = ((withOne + 8 + 63) >> 6) << 6;
    var m = new Uint8Array(padLen), i, j;
    m.set(bytes); m[l] = 0x80;
    var bitLen = l * 8;
    m[padLen - 4] = (bitLen >>> 24) & 255; m[padLen - 3] = (bitLen >>> 16) & 255;
    m[padLen - 2] = (bitLen >>> 8) & 255; m[padLen - 1] = bitLen & 255;
    var w = new Array(64), rotr = function (x, n) { return (x >>> n) | (x << (32 - n)); };
    for (i = 0; i < padLen; i += 64) {
      for (j = 0; j < 16; j++) { w[j] = (m[i + j * 4] << 24) | (m[i + j * 4 + 1] << 16) | (m[i + j * 4 + 2] << 8) | m[i + j * 4 + 3]; }
      for (j = 16; j < 64; j++) {
        var s0 = rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
        var s1 = rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (j = 0; j < 64; j++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[j] + w[j]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = new Uint8Array(32);
    for (i = 0; i < 8; i++) {
      out[i * 4] = (H[i] >>> 24) & 255; out[i * 4 + 1] = (H[i] >>> 16) & 255;
      out[i * 4 + 2] = (H[i] >>> 8) & 255; out[i * 4 + 3] = H[i] & 255;
    }
    return out;
  }
  function hashPass(pw, saltHex) {
    var enc = new TextEncoder();
    var salt = hexToBytes(saltHex || '');
    var pass = enc.encode(String(pw || ''));
    var all = new Uint8Array(salt.length + pass.length);
    all.set(salt, 0); all.set(pass, salt.length);
    if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
      return window.crypto.subtle.digest('SHA-256', all).then(bufToHex).catch(function () { return bufToHex(sha256Js(all)); });
    }
    return Promise.resolve(bufToHex(sha256Js(all)));
  }
  function nameFromEmail(em) {
    var local = String(em || '').split('@')[0] || '';
    return local.replace(/[._-]+/g, ' ').trim() || 'صاحبى';
  }
  function findAccountByEmail(em) {
    var list = accountsList();
    for (var i = 0; i < list.length; i++) { if (String(list[i].email || '').toLowerCase() === em) { return list[i]; } }
    return null;
  }
  function startSession(acc) {
    state.user = acc;
    rawSet(RAW.session, acc.id);
    return { user: acc };
  }
  function signUp(email, pass, pass2) {
    var em = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) { return Promise.resolve({ error: 'الإيميل مش مظبوط، اكتبه زى name@example.com' }); }
    if (String(pass || '').length < 6) { return Promise.resolve({ error: 'كلمة السر لازم 6 حروف أو أرقام على الأقل.' }); }
    if (String(pass) !== String(pass2)) { return Promise.resolve({ error: 'كلمتين السر مش زى بعض.' }); }
    var existing = findAccountByEmail(em);
    if (existing && existing.hash) { return Promise.resolve({ error: 'الإيميل ده معمول عليه حساب قبل كده، اعمل دخول.' }); }
    var salt = randomSalt();
    return hashPass(pass, salt).then(function (hash) {
      var list = accountsList();
      var acc = existing;
      if (acc) {
        // حساب قديم من غير كلمة سر: بنكمّله
        acc.salt = salt; acc.hash = hash; acc.name = acc.name || nameFromEmail(em);
      } else {
        acc = { id: 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), email: em, name: nameFromEmail(em), salt: salt, hash: hash, createdAt: Date.now() };
        list.push(acc);
      }
      saveAccounts(list);
      return startSession(acc);
    });
  }
  function signInWithPassword(email, pass) {
    var em = String(email || '').trim().toLowerCase();
    var acc = findAccountByEmail(em);
    if (!acc) { return Promise.resolve({ error: 'مفيش حساب بالإيميل ده. اعمل تسجيل جديد.' }); }
    if (!acc.salt || !acc.hash) { return Promise.resolve({ error: 'الحساب ده محتاج تسجيل جديد بكلمة سر.' }); }
    return hashPass(pass, acc.salt).then(function (hash) {
      if (hash !== acc.hash) { return { error: 'كلمة السر غلط.' }; }
      return startSession(acc);
    });
  }
  function signOutNow() {
    rawDel(RAW.session);
    state.user = null;
    state.chats = [];
    state.doc = null;
    state.pages = [];
    state.lectureId = null;
    try { stopSpeech(); } catch (e) {}
    window.location.reload();
  }

  // ---------- المكتبة: ملفات المحاضرات فى IndexedDB ----------
  var idbDb = null;
  function openDB() {
    return new Promise(function (res, rej) {
      if (idbDb) { res(idbDb); return; }
      if (!window.indexedDB) { rej(new Error('no-idb')); return; }
      var r = window.indexedDB.open('fahhemni', 2);
      r.onupgradeneeded = function () {
        var db = r.result;
        if (!db.objectStoreNames.contains('lectures')) { db.createObjectStore('lectures', { keyPath: 'id' }); }
        if (!db.objectStoreNames.contains('pages')) { db.createObjectStore('pages', { keyPath: 'id' }); }
        if (!db.objectStoreNames.contains('ttsaudio')) { db.createObjectStore('ttsaudio', { keyPath: 'id' }); }
      };
      r.onsuccess = function () { idbDb = r.result; res(idbDb); };
      r.onerror = function () { rej(r.error || new Error('idb')); };
    });
  }
  function idbTx(store, mode, fn) {
    return openDB().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction(store, mode);
        var os = t.objectStore(store);
        var out = fn(os);
        t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
        t.onerror = function () { rej(t.error); };
        t.onabort = function () { rej(t.error); };
      });
    });
  }
  function lectureSave(rec) { return idbTx('lectures', 'readwrite', function (os) { os.put(rec); return { result: rec }; }); }
  function lectureGet(id) { return idbTx('lectures', 'readonly', function (os) { return os.get(id); }); }
  function lectureDel(id) { return idbTx('lectures', 'readwrite', function (os) { os.delete(id); return { result: true }; }); }
  function lectureAll() {
    return openDB().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction('lectures', 'readonly');
        var req = t.objectStore('lectures').getAll();
        req.onsuccess = function () { res(req.result || []); };
        req.onerror = function () { rej(req.error); };
      });
    });
  }
  function pageImgSave(id, dataUrl) { return idbTx('pages', 'readwrite', function (os) { os.put({ id: id, data: dataUrl }); return { result: true }; }).catch(function () {}); }
  function pageImgGet(id) {
    return idbTx('pages', 'readonly', function (os) { return os.get(id); }).then(function (r) { return r && r.data ? r.data : ''; }).catch(function () { return ''; });
  }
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
  function placeComposer(screen) {
    var comp = $('composer');
    if (!comp) { return; }
    var target = (screen === 'screen-home') ? $('home-composer-slot') : $('chat-composer-slot');
    if (target && comp.parentNode !== target) { target.appendChild(comp); }
    var inp = $('input');
    if (inp) {
      inp.placeholder = (screen === 'screen-home' && state.mode === 'board') ? 'اكتب موضوع أشرحه لك…' : 'اكتب سؤالك…';
    }
  }

  function show(screen) {
    ['screen-welcome', 'screen-signin', 'screen-onboarding', 'screen-home', 'screen-chat'].forEach(function (id) {
      var n = $(id);
      if (n) { n.hidden = (id !== screen); }
    });
    if (screen === 'screen-home' || screen === 'screen-chat') { placeComposer(screen); }
  }

  // ---------- الدخول ----------
  function showWelcome() {
    show('screen-welcome');
    if (state.user) {
      var b = $('btn-welcome-start');
      if (b) { b.textContent = 'كمّل يا ' + (state.user.name || ''); }
    }
  }
  var authMode = 'signup';
  function setAuthMode(mode) {
    authMode = (mode === 'login') ? 'login' : 'signup';
    var signup = authMode === 'signup';
    $('tab-signup').classList.toggle('is-on', signup);
    $('tab-login').classList.toggle('is-on', !signup);
    $('auth-title').textContent = signup ? 'اعمل حسابك' : 'ادخل على حسابك';
    $('auth-sub').textContent = signup
      ? 'إيميل وكلمة سر، بيتحفظوا على الجهاز بس. مفيش سيرفر ومفيش حاجة بتطلع من عندك.'
      : 'اكتب الإيميل وكلمة السر اللى عملت بيهم حسابك.';
    $('su-confirm-wrap').hidden = !signup;
    $('btn-auth-go').textContent = signup ? 'تسجيل جديد' : 'دخول';
    $('su-pass').setAttribute('autocomplete', signup ? 'new-password' : 'current-password');
    var st = $('su-status');
    if (st) { st.textContent = ''; st.className = 'status'; }
    setTimeout(function () { var em = $('su-email'); if (em) { em.focus(); } }, 60);
  }
  function showSignin(mode) {
    show('screen-signin');
    setAuthMode(mode || 'signup');
  }
  function authBusy(on) {
    var b = $('btn-auth-go');
    if (!b) { return; }
    b.disabled = !!on;
    b.textContent = on ? 'لحظة…' : (authMode === 'signup' ? 'تسجيل جديد' : 'دخول');
  }
  function doAuth() {
    var em = $('su-email'), pass = $('su-pass'), pass2 = $('su-pass2'), st = $('su-status');
    authBusy(true);
    var p = authMode === 'signup'
      ? signUp(em ? em.value : '', pass ? pass.value : '', pass2 ? pass2.value : '')
      : signInWithPassword(em ? em.value : '', pass ? pass.value : '');
    p.then(function (out) {
      authBusy(false);
      if (!out || out.error) {
        if (st) { st.textContent = (out && out.error) || 'حصلت مشكلة، جرّب تانى.'; st.className = 'status bad'; }
        return;
      }
      if (st) { st.textContent = ''; st.className = 'status'; }
      if (pass) { pass.value = ''; }
      if (pass2) { pass2.value = ''; }
      afterSignin();
    }).catch(function () {
      authBusy(false);
      if (st) { st.textContent = 'حصلت مشكلة، جرّب تانى.'; st.className = 'status bad'; }
    });
  }
  function afterSignin() {
    loadChats();
    renderHome();
    var hasKey = !!getKey();
    if (!hasKey && load(K.onboarded) !== '1') { showOnboarding(); }
    else { show('screen-home'); }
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
  var KEY_RE = /^AIza[0-9A-Za-z_\-]{20,}$/;
  function getKey() {
    var k = load(K.key).trim();
    if (!KEY_RE.test(k)) {
      // مفتاح قديم بصيغة تانية؟ بنهاجر لو صالح، وإلا بنتجاهله
      var legacy = '';
      try { legacy = String(window.localStorage.getItem('fahhemni.geminiKey') || '').trim(); } catch (e) { legacy = ''; }
      if (KEY_RE.test(legacy)) {
        store(K.key, legacy);
        k = legacy;
      } else {
        return '';
      }
    }
    return k;
  }
  function setKey(k) { store(K.key, String(k || '').trim()); }
  function isTextModel(name) {
    var n = String(name || '').trim().replace(/^models\//, '');
    if (!n || n.indexOf('gemini') !== 0) { return false; }
    return !TEXT_MODEL_BLOCK.test(n);
  }
  function pickBestModel(names) {
    var i, j;
    for (i = 0; i < MODEL_ORDER.length; i++) {
      for (j = 0; j < names.length; j++) { if (names[j] === MODEL_ORDER[i]) { return names[j]; } }
    }
    var flashes = names.filter(function (n) { return /flash/i.test(n) && isTextModel(n); });
    if (flashes.length) { return flashes[0]; }
    for (j = 0; j < names.length; j++) { if (isTextModel(names[j])) { return names[j]; } }
    return '';
  }
  function getModel() {
    var m = load(K.model).trim();
    if (m && isTextModel(m)) { return m; }
    if (m) { store(K.model, DEFAULT_MODEL); }   // موديل مش بيكتب كلام: بنستبدله
    var auto = load('modelAuto').trim();
    if (auto && isTextModel(auto)) { return auto; }
    if (auto) { store('modelAuto', ''); }
    return DEFAULT_MODEL;
  }
  function fallbackModel(current) {
    var auto = load('modelAuto').trim();
    if (auto && isTextModel(auto) && auto !== current) { return auto; }
    return DEFAULT_MODEL === current ? '' : DEFAULT_MODEL;
  }
  function modelChain(first) {
    var out = [];
    function push(m) {
      m = String(m || '').trim();
      if (m && out.indexOf(m) === -1 && isTextModel(m)) { out.push(m); }
    }
    push(first);
    MODEL_ORDER.forEach(push);
    push(load('modelAuto').trim());
    push(DEFAULT_MODEL);
    return out.slice(0, 4);
  }
  function timeoutError() { var e = new Error('timeout'); e.isTimeout = true; return e; }
  // بيجرب الموديلات بالترتيب، وكل محاولة ليها وقتها. أول رد ناجح بيكسب.
  function withModelRetry(makeAttempt, perTryMs) {
    var chain = modelChain(getModel());
    var i = 0, lastErr = null, useThinking = true;
    function next() {
      if (i >= chain.length) { throw (lastErr || timeoutError()); }
      var model = chain[i++];
      var ctrl = new AbortController();
      var timedOut = false;
      var timer = setTimeout(function () { timedOut = true; try { ctrl.abort(); } catch (er) {} }, perTryMs || 25000);
      return makeAttempt(model, ctrl.signal, useThinking).then(function (res) {
        clearTimeout(timer);
        if (res.ok) { store(K.model, model); store('modelAuto', model); return res; }
        return readJson(res).then(function (d) {
          var raw = JSON.stringify(d);
          if (useThinking && res.status === 400 && /thinking|Unknown name|Invalid JSON payload|invalid argument|INVALID_ARGUMENT/i.test(raw)) {
            useThinking = false;
            i--;
            return next();
          }
          var err = apiError(res, d);
          err.status = res.status;
          chainNote({ model: model, status: res.status, detail: errDetail(err) });
          if (needsModelFallback(res.status, raw) || res.status >= 500) { lastErr = err; return next(); }
          throw err;
        });
      }).catch(function (err) {
        clearTimeout(timer);
        if (err && err.status && !err.isTimeout) { throw err; }
        if (timedOut) {
          chainNote({ model: model, status: 0, detail: 'timeout بعد ' + Math.round((perTryMs || 25000) / 1000) + ' ثانية' });
          lastErr = timeoutError();
          return next();
        }
        chainNote({ model: model, status: 0, detail: String((err && err.message) || err) });
        throw err;
      });
    }
    return Promise.resolve().then(next);
  }
  function needsModelFallback(status, body) {
    if (status === 404) { return true; }
    if (status !== 400) { return false; }
    return /modalit|supported combination|not supported|does not support|unsupported|invalid argument|INVALID_ARGUMENT/i.test(String(body || ''));
  }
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
  // تفاصيل المزوّد كما هى، عشان نقدر نشوف السبب بدل جملة واحدة مبهمة
  function errDetail(err) {
    if (!err) { return ''; }
    var st = err.status ? String(err.status) : '';
    var raw = String(err.raw || err.message || '').replace(/\s+/g, ' ').trim();
    if (raw.length > 160) { raw = raw.slice(0, 157) + '…'; }
    if (st && raw) { return st + ' · ' + raw; }
    return raw || st;
  }
  function chainLog() {
    try { return state.chain || []; } catch (e) { return []; }
  }
  function chainNote(entry) {
    try {
      state.chain = state.chain || [];
      state.chain.push(entry);
      if (state.chain.length > 8) { state.chain.shift(); }
    } catch (e) {}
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
    // خطأ من عندنا (مش من جوجل): بنسيب رسالته زى ما هى
    if (!s && !/Failed to fetch|NetworkError|Load failed|network/i.test(m) && m) {
      return m;
    }
    if (!getKey()) { return 'مفيش مفتاح جيمينى. افتح الإعدادات وحط المفتاح.'; }
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) {
      return 'مفيش اتصال بالنت. اتأكد من الشبكة وجرّب تانى.';
    }
    if (s === 400 && /API key not valid|API_KEY_INVALID/i.test(m)) { return 'المفتاح غلط. راجع المفتاح فى الإعدادات.'; }
    if (s === 403) { return 'المفتاح مش مسموح له بالموديل ده. جرّب موديل تانى من الإعدادات.'; }
    if (s === 404) { return 'الموديل مش موجود للمفتاح ده. اضغط "هات المتاح" فى الإعدادات.'; }
    if (s === 429) { return 'طلبات كتير على المفتاح. استنى شوية وجرّب تانى.'; }
    if (/user location is not supported|location is not supported/i.test(m)) {
      return 'جوجل بترفض المفتاح من مكانك. جرّب مفتاح تانى أو شبكة تانية.';
    }
    if (/free tier is not available in your country|not available in your country/i.test(m)) {
      return 'الطبقة المجانية مش متاحة فى بلدك للمفتاح ده. لازم تفعّل الفوترة أو مفتاح تانى.';
    }
    if (/API key expired|API_KEY_EXPIRED|key expired/i.test(m)) {
      return 'المفتاح انتهت صلاحيته. اعمل مفتاح جديد وحطه فى الإعدادات.';
    }
    if (/billing|BILLING/i.test(m)) {
      return 'فيه مشكلة فى الفوترة على حساب جوجل بتاع المفتاح ده.';
    }
    if (/quota|RESOURCE_EXHAUSTED/i.test(m)) {
      return 'خلصت حصة المفتاح. استنى شوية أو استخدم مفتاح تانى.';
    }
    if (s === 400 && /safety|SAFETY|blocked/i.test(m)) { return 'جوجل رفضت المحتوى ده. جرّب صيغة تانية للسؤال.'; }
    if (s >= 500) { return 'سيرفر جوجل مش شغال دلوقتى. جرّب تانى بعد شوية.'; }
    if (s === 400 && /modalit|supported combination|not supported|does not support/i.test(m)) {
      return 'الموديل اللى متسجل مش بيرد بكلام. رجّعته للموديل الافتراضى، جرّب تانى.';
    }
    return 'حصلت مشكلة من جوجل. جرّب تانى بعد شوية.';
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
          if (!n || !isTextModel(n)) { return; }
          if (methods.length && methods.indexOf('generateContent') === -1) { return; }
          names.push(n);
        });
        var best = pickBestModel(names);
        if (best) { store('modelAuto', best); }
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
    var base = {
      systemInstruction: { parts: [{ text: SYS }] },
      contents: contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
    };
    function makeAttempt(modelName, sig, useThinking) {
      var body = JSON.parse(JSON.stringify(base));
      // مبنبعتش thinkingConfig خالص: موديلات 3.x بترفضها بـ INVALID_ARGUMENT
      return fetch(API_BASE + '/models/' + encodeURIComponent(modelName) + ':streamGenerateContent?alt=sse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: sig
      });
    }
    function handle(res) {
      if (!res.body || typeof res.body.getReader !== 'function') {
        return readJson(res).then(function (d) { return collectText(d); });
      }
      var reader = res.body.getReader();
      var dec = new TextDecoder('utf-8');
      var buf = '';
      var full = '';
      var stall = setTimeout(function () { try { reader.cancel(); } catch (e) {} }, 20000);
      function pump() {
        return reader.read().then(function (r) {
          clearTimeout(stall);
          stall = setTimeout(function () { try { reader.cancel(); } catch (e) {} }, 20000);
          if (r.done) { clearTimeout(stall); return full; }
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
        }).catch(function () { clearTimeout(stall); return full; });
      }
      return pump().then(function (txt) {
        if (txt && txt.trim()) { return txt; }
        return plainChat(contents);
      });
    }
    return withModelRetry(makeAttempt, 25000, signal).then(handle);
  }

  // لو الستريم رجع فاضى (سيرفر أو شبكة بتمنعه) بنجيب الرد مرة واحدة
  function plainChat(contents) {
    var key = getKey();
    var base = {
      systemInstruction: { parts: [{ text: SYS }] },
      contents: contents,
      generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
    };
    function makeAttempt(modelName, sig, useThinking) {
      var body = JSON.parse(JSON.stringify(base));
      // مبنبعتش thinkingConfig خالص: موديلات 3.x بترفضها بـ INVALID_ARGUMENT
      return fetch(API_BASE + '/models/' + encodeURIComponent(modelName) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: sig
      });
    }
    return withModelRetry(makeAttempt, 25000).then(function (res) {
      return readJson(res).then(function (d) {
        var txt = collectText(d);
        if (!String(txt || '').trim()) {
          throw new Error('الموديل رجّع رد فاضى. جرّب تانى، ولو حصل تانى غيّر الموديل من الإعدادات.');
        }
        return txt;
      });
    });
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
      'حوّلها لدرس على سبورة بيشرحه مدرس للطالب، خطوة خطوة. الطالب فى أولى حاسبات، الانجليزى بتاعه ضعيف، والامتحان انجليزى.\n' +
      'القواعد الصارمة:\n' +
      '1) كل حاجة تقولها لازم تكون موجودة فى نص الصفحة. ممنوع تضيف رقم أو تعريف أو مثال مش مكتوب فيها.\n' +
      '2) فى anchor: انسخ السطر اللى بتشرحه من النص حرفيًا زى ما هو (نفس الكلمات والترتيب).\n' +
      '3) المصطلح الإنجليزى يتنقل حرفيًا من النص، من غير ترجمة ولا تصحيح.\n' +
      '4) الشرح بالعامية المصرية، زى مدرس واقف على السبورة، جمل قصيرة.\n' +
      '5) ده درس مش تلخيص. فى كل خطوة: ابدأ من حاجة الطالب يعرفها، بعدين قول ليه الخطوة دى محتاجة، بعدين اشرحها، بعدين ورّيه المثال كامل.\n' +
      '6) المثال لازم يكون محلول لآخره: كل خطوة حسابية أو كود فى سطر لوحده، وممنوع تقفز للنتيجة. لو المثال كود، اكتب السطر وبعده تعليق قصير.\n' +
      '7) كل خطوة من 4 لـ 6 جمل عربية كاملة. لو جملة مش هتعلّم حاجة، شيلها.\n' +
      '8) كل خطوة مصطلح واحد بس، ومعاها مثال ملموس.\n' +
      '9) الرياضة تُكتب مقروءة: dy/dx مش \\frac، وx² مش x^{2}، ومن غير $ ولا أوامر LaTeX خالص.\n' +
      '10) من 4 لـ 6 خطوات. لو سطر ناقص أو مش مفهوم قولها فى جملة عربية قصيرة.\n' +
      'رجّع JSON بس: {"title":"...","steps":[{"term":"...","anchor":"...","english":"...","arabic":"...","example":"...","exampleAr":"..."}]}\n\n' +
      'نص الصفحة:\n<<<\n' + pageText + '\n>>>';
  }

  // درس عن موضوع من دماغه (مش من صفحة): نفس شكل الخطوات، بس من غير anchor
  function topicPrompt(topic) {
    return 'الطالب طلب: «' + topic + '».\n' +
      'اعمله درس على سبورة بيشرحه مدرس، خطوة خطوة، بالعامية المصرية.\n' +
      'القواعد:\n' +
      '1) ده درس مش تلخيص. فى كل خطوة: ابدأ من حاجة الطالب يعرفها، قول ليه الخطوة محتاجة، اشرحها، وبعدين ورّيه المثال كامل.\n' +
      '2) المثال محلول لآخره: كل خطوة حسابية فى سطر لوحدها، وممنوع تقفز للنتيجة.\n' +
      '3) كل خطوة من 4 لـ 6 جمل عربية كاملة، جمل قصيرة زى مدرس واقف على السبورة.\n' +
      '4) المصطلح الإنجليزى زى ما هو، والشرح تحته بالعربى.\n' +
      '5) الرياضة تُكتب مقروءة: dy/dx مش \\frac، وx² مش x^{2}، ومن غير $ ولا أوامر LaTeX خالص.\n' +
      '6) anchor سيبه فاضى "" لأن مفيش صفحة.\n' +
      '7) من 4 لـ 6 خطوات، كل خطوة مصطلح واحد بس.\n' +
      'رجّع JSON بس: {"title":"...","steps":[{"term":"...","anchor":"","english":"...","arabic":"...","example":"...","exampleAr":"..."}]}';
  }

  function generateTopicLesson(topic) {
    var key = getKey();
    if (!key) { return Promise.reject(Object.assign(new Error('مفيش مفتاح'), { status: 401 })); }
    var base = {
      systemInstruction: { parts: [{ text: SYS }] },
      contents: [{ role: 'user', parts: [{ text: topicPrompt(topic) }] }],
      generationConfig: {
        temperature: 0.35,
        maxOutputTokens: 4096,
        responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: LESSON_SCHEMA } }
      }
    };
    function makeAttempt(modelName, sig) {
      return fetch(API_BASE + '/models/' + encodeURIComponent(modelName) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(base),
        signal: sig
      });
    }
    return withModelRetry(makeAttempt, 30000).then(function (res) {
      return readJson(res).then(function (data) {
        var lesson = parseLesson(collectText(data));
        if (!lesson) { throw new Error('الرد رجع مش مفهوم. جرّب تانى، ولو حصل تانى غيّر الموديل من الإعدادات.'); }
        (lesson.steps || []).forEach(function (st) {
          st.arabic = formatMath(st.arabic || '');
          st.exampleAr = formatMath(st.exampleAr || '');
        });
        return lesson;
      });
    });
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
    var base = {
      systemInstruction: { parts: [{ text: SYS }] },
      contents: [{ role: 'user', parts: [{ text: lessonPrompt(pageText, label) }] }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 4096,
        responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: LESSON_SCHEMA } }
      }
    };
    function makeAttempt(modelName, sig, useThinking) {
      var body = JSON.parse(JSON.stringify(base));
      // مبنبعتش thinkingConfig خالص: موديلات 3.x بترفضها بـ INVALID_ARGUMENT
      return fetch(API_BASE + '/models/' + encodeURIComponent(modelName) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: sig
      });
    }
    return withModelRetry(makeAttempt, 30000).then(function (res) {
      return readJson(res).then(function (data) {
        var lesson = parseLesson(collectText(data));
        if (!lesson) { throw new Error('الرد رجع مش مفهوم. جرّب تانى، ولو حصل تانى غيّر الموديل من الإعدادات.'); }
        (lesson.steps || []).forEach(function (st) {
          st.arabic = formatMath(st.arabic || '');
          st.exampleAr = formatMath(st.exampleAr || '');
        });
        return lesson;
      });
    });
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
  // محركين: جسر AndroidTTS جوه تطبيق الأندرويد، أو speechSynthesis فى المتصفح.
  // لو مفيش ولا واحد فيهم، بنقولها للمستخدم بجملة واحدة بدل ما يفضل ساكت.
  var VOICE_LINE = 'الصوت مش متاح على الجهاز ده، والكلام بيتكتب عادى.';
  // مفتاح واحد: لو عايز توقف الصوت التلقائى، خليه false
  var AUTOPLAY_VOICE = true;
  // سرعة الكتابة: ملي ثانية لكل حرف. كل ما الرقم يكبر، الكتابة تبطأ
  var WRITE_MS_PER_CHAR = 100;
  var voice = { engine: 'none', supported: false, picked: null, state: 'idle', said: false };

  function nativeTTS() {
    try { return (typeof window.AndroidTTS !== 'undefined' && window.AndroidTTS) ? window.AndroidTTS : null; } catch (e) { return null; }
  }
  function nativeReady() {
    var n = nativeTTS();
    if (!n || typeof n.isAvailable !== 'function') { return false; }
    try { var v = n.isAvailable(); return v === true || v === 'true' || v === 1 || v === '1'; } catch (e) { return false; }
  }
  function browserReady() {
    try { return !!window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function'; } catch (e) { return false; }
  }
  function detectVoice() {
    if (nativeReady()) { voice.engine = 'native'; voice.supported = true; }
    else if (browserReady()) { voice.engine = 'browser'; voice.supported = true; }
    else { voice.engine = 'none'; voice.supported = false; }
    return voice.engine;
  }
  function pickArabicVoice() {
    if (!browserReady()) { return null; }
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
  // بيرجع سبب المشكلة أو '' لو الصوت شغال
  function voiceProblem() {
    detectVoice();
    if (voice.engine === 'none') { return 'none'; }
    if (voice.engine === 'browser' && !pickArabicVoice()) { return 'novoice'; }
    return '';
  }
  function showVoiceNote(card) {
    if (!card || !card._ui || !card._ui.note) { return; }
    card._ui.note.hidden = false;
  }
  function voiceFail() {
    voice.engine = 'none'; voice.supported = false; voice.state = 'idle';
    try {
      if (activeBoard && activeBoard.card) {
        setVoiceBtn(activeBoard.card._ui, 'idle');
        showVoiceNote(activeBoard.card);
      }
    } catch (e) {}
    toast(VOICE_LINE);
  }

  // جسر الأندرويد: بننده AndroidTTS.isAvailable / speak(text, lang, rate) / stop
  // والجسر بينده علينا: FahhemniTTS.onStart / onRangeStart(charIndex) / onDone / onError
  var tts = { chunks: [], i: 0, onBoundary: null, onEnd: null, active: false, guard: null };

  function splitChunks(text) {
    var src = String(text || '');
    var out = [];
    var re = /[^.!؟\n]*[.!؟\n]+|[^.!؟\n]+$/g, m;
    while ((m = re.exec(src)) !== null) {
      var t = m[0];
      if (!t.replace(/\s/g, '')) { continue; }
      var lead = t.length - t.replace(/^\s+/, '').length;
      out.push({ text: t.replace(/\s+$/, '').replace(/^\s+/, ''), start: m.index + lead });
    }
    if (!out.length) { out.push({ text: src, start: 0 }); }
    return out;
  }
  function nativeStop() {
    clearTimeout(tts.guard);
    tts.active = false; tts.chunks = []; tts.i = 0;
    tts.onEnd = null; tts.onBoundary = null;
    try { if (window.AndroidTTS && window.AndroidTTS.stop) { window.AndroidTTS.stop(); } } catch (e) {}
  }
  function nativeFinish() {
    clearTimeout(tts.guard);
    tts.active = false;
    voice.state = 'idle';
    var cb = tts.onEnd;
    tts.onEnd = null; tts.onBoundary = null;
    if (cb) { cb(); }
  }
  function nativeNext() {
    clearTimeout(tts.guard);
    if (!tts.active) { return; }
    if (tts.i >= tts.chunks.length) { nativeFinish(); return; }
    var ch = tts.chunks[tts.i];
    var ok = false;
    try { ok = (window.AndroidTTS.speak(ch.text, 'ar-EG', 0.95) !== false); } catch (e) { ok = false; }
    if (!ok) { tts.active = false; voiceFail(); return; }
    voice.state = 'speaking';
    // شبكة أمان لو الجسر ما ناداش onDone: نمشى بالوقت المتوقع للجملة
    var words = ch.text.split(/\s+/).length;
    tts.guard = setTimeout(function () { tts.i++; nativeNext(); }, 2500 + words * 520);
  }
  function speakNative(text, onBoundary, onEnd) {
    if (!nativeTTS()) { return false; }
    nativeStop();
    tts.chunks = splitChunks(text);
    tts.i = 0;
    tts.onBoundary = onBoundary || null;
    tts.onEnd = onEnd || null;
    tts.active = true;
    voice.said = true;
    nativeNext();
    return true;
  }
  window.FahhemniTTS = {
    onStart: function () { if (tts.active) { voice.state = 'speaking'; } },
    onRangeStart: function (ci) {
      if (!tts.active || !tts.onBoundary) { return; }
      var ch = tts.chunks[tts.i];
      var n = Number(ci);
      if (!ch || isNaN(n) || n < 0) { return; }
      tts.onBoundary(ch.start + n);
    },
    onDone: function () {
      if (!tts.active) { return; }
      tts.i++;
      nativeNext();
    },
    onError: function () { if (tts.active) { nativeFinish(); } }
  };

  // ---------- صوت حقيقى من جيمينى TTS ----------
  // الترتيب: صوت محفوظ على الجهاز، بعدين gemini-3.8-flash-tts، بعدين جسر الأندرويد،
  // وبعدهم جملة «الصوت مش متاح». الكتابة بتكمل فى كل الحالات.
  var TTS_MODEL = 'gemini-3.8-flash-tts';
  var TTS_VOICES = ['Kore', 'Aoede', 'Puck', 'Charon'];
  (function () {
    var v = load('fahhemni.ttsVoice');
    if (v) { state.ttsVoice = v; }
  })();
  function ttsVoiceName() {
    var v = state.ttsVoice;
    return TTS_VOICES.indexOf(v) >= 0 ? v : 'Kore';
  }
  function ttsHash(str) {
    var h = 5381, i;
    for (i = 0; i < str.length; i++) { h = ((h << 5) + h + str.charCodeAt(i)) | 0; }
    return (h >>> 0).toString(36) + '-' + str.length;
  }
  function b64ToBlob(b64, mime) {
    var bin = window.atob(b64), n = bin.length, u8 = new Uint8Array(n), i;
    for (i = 0; i < n; i++) { u8[i] = bin.charCodeAt(i); }
    return new Blob([u8], { type: mime || 'audio/wav' });
  }
  function ttsAudioGet(key) {
    return idbTx('ttsaudio', 'readonly', function (os) { return os.get(key); })
      .then(function (r) { return (r && r.blob) ? r.blob : null; })
      .catch(function () { return null; });
  }
  function ttsAudioPut(key, blob) {
    return idbTx('ttsaudio', 'readwrite', function (os) { os.put({ id: key, blob: blob }); return { result: true }; })
      .catch(function () {});
  }
  function ttsFetch(text) {
    var key = getKey();
    if (!key) { return Promise.reject(new Error('no-key')); }
    var url = API_BASE + '/models/' + TTS_MODEL + ':generateContent?key=' + encodeURIComponent(key);
    var body = {
      contents: [{ parts: [{ text: text }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: ttsVoiceName() } } }
      }
    };
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) { try { ctl.abort(); } catch (e) {} } }, 14000);
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctl ? ctl.signal : undefined
    }).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) { throw new Error('tts-' + r.status); }
      return r.json();
    }).then(function (d) {
      var parts = (d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [];
      for (var i = 0; i < parts.length; i++) {
        var inl = parts[i].inlineData || parts[i].inline_data;
        if (inl && inl.data) {
          return b64ToBlob(inl.data, inl.mimeType || inl.mime_type || 'audio/wav');
        }
      }
      throw new Error('tts-empty');
    });
  }
  var cloudAudio = null, cloudUrl = '';
  function playCloud(blob, onProgress, onEnd) {
    return new Promise(function (res, rej) {
      try {
        stopCloud();
        cloudUrl = URL.createObjectURL(blob);
        var a = new Audio(cloudUrl);
        cloudAudio = a;
        var done = false, guard = null;
        a.ontimeupdate = function () {
          try {
            if (a.duration && isFinite(a.duration)) { onProgress(a.currentTime / a.duration); }
          } catch (e1) {}
        };
        // شبكة أمان: لو 'ended' ماجاش (بيدحصل على أجهزة كتير)، بنمشى بالمدة
        a.onloadedmetadata = function () {
          try {
            var d = a.duration;
            if (d && isFinite(d) && d > 0) {
              clearTimeout(guard);
              guard = setTimeout(function () {
                if (done) { return; }
                done = true;
                try { a.pause(); } catch (eP) {}
                onEnd(); res('cloud');
              }, Math.round(d * 1000) + 600);
            }
          } catch (eM) {}
        };
        a.onended = function () {
          if (done) { return; }
          done = true;
          clearTimeout(guard);
          onEnd(); res('cloud');
        };
        a.onerror = function () { if (done) { return; } done = true; rej(new Error('audio-error')); };
        var pr = a.play();
        if (pr && pr.then) {
          pr.then(function () {}).catch(function () {
            if (done) { return; }
            done = true;
            rej(new Error('play-blocked'));
          });
        }
      } catch (e) { rej(e); }
    });
  }
  // ---------- مالك الصوت: صوت واحد بس فى نفس الوقت ----------
  var speech = { token: 0, busy: false };
  function haltSpeech() {
    speech.busy = false;
    try { stopCloud(); } catch (e1) {}
    try { stopSpeech(); } catch (e2) {}
    try { if (window.speechSynthesis) { window.speechSynthesis.cancel(); } } catch (e3) {}
    try { if (window.AndroidTTS && window.AndroidTTS.stop) { window.AndroidTTS.stop(); } } catch (e4) {}
    return new Promise(function (res) { setTimeout(res, 140); });
  }
  function say(text, onEnd) {
    var t = String(text || '').trim();
    if (!t) { return Promise.resolve('none'); }
    speech.token++;
    var mine = speech.token;
    speech.busy = true;
    vlog('call', t);
    // بنلغي اللى شغال، ونستنى لحظة لحد ما الإلغاء ياخد مفعوله، وبعدين نبدأ
    return haltSpeech().then(function () {
      if (mine !== speech.token) { return 'none'; }
      return speakSmart(t, function () {}, function () {
        if (mine === speech.token) { speech.busy = false; }
        if (onEnd) { onEnd(); }
      });
    }).then(function (src) {
      if (mine === speech.token) { speech.busy = false; }
      return src || 'none';
    }).catch(function () {
      if (mine === speech.token) { speech.busy = false; }
      return 'none';
    });
  }

  function stopCloud() {
    if (cloudAudio) { try { cloudAudio.pause(); } catch (e) {} cloudAudio = null; }
    if (cloudUrl) { try { URL.revokeObjectURL(cloudUrl); } catch (e2) {} cloudUrl = ''; }
  }
  // بيقول جملة: كاش ← جيمينى ← جسر الأندرويد. بيرجع اسم الطريق اللى اشتغل.
  // ---------- قرار الصوت: محرك واحد لكل الجلسة ----------
  // 'cloud' = صوت جيمينى (الحلو)، 'device' = صوت الجهاز. القرار بيتاخد مرة واحدة
  // ومبيتغيرش فى نص الدرس، عشان ميبقاش صوتين مختلفين ورا بعض.
  var voiceSession = { engine: '', reason: '' };
  var preBuf = {};   // صوت جاهز قبل ما الجملة تبدأ
  function vlog(engine, txt) {
    try {
      window.__voiceLog = window.__voiceLog || [];
      window.__voiceLog.push({ t: Math.round(performance.now()), engine: engine, txt: String(txt || '').slice(0, 16) });
    } catch (e) {}
  }
  function resetVoiceSession(why) {
    voiceSession.engine = '';
    voiceSession.reason = why || '';
    preBuf = {};
  }
  function ttsKey(t) { return 'tts.' + ttsVoiceName() + '.' + ttsHash(t); }
  // نجهّز صوت الجملة اللى جاية واحنا بنتكلم فى الحالية
  function prefetchSentence(t) {
    var text = String(t || '').trim();
    if (!text || voiceSession.engine === 'device') { return; }
    var k = ttsKey(text);
    if (preBuf[k]) { return; }
    ttsAudioGet(k).then(function (b) {
      if (b) { preBuf[k] = b; return; }
      return ttsFetch(text).then(function (nb) { ttsAudioPut(k, nb); preBuf[k] = nb; }).catch(function () {});
    }).catch(function () {});
  }
  function deviceSay(t, onProgress, onEnd) {
    detectVoice();
    if (voice.engine === 'native' || (voice.engine === 'browser' && pickArabicVoice())) {
      var ok = speak(t, function (ci) { try { onProgress(ci / Math.max(1, t.length)); } catch (e) {} }, onEnd);
      return ok ? 'device' : 'none';
    }
    return 'none';
  }
  function speakSmart(text, onProgress, onEnd) {
    var t = String(text || '').trim();
    if (!t) { return Promise.resolve('none'); }
    var k = ttsKey(t);
    // القرار اتاخد خلاص: صوت الجهاز للدرس كله
    if (voiceSession.engine === 'device') {
      vlog('device', t);
      return Promise.resolve(deviceSay(t, onProgress, onEnd));
    }
    var getBlob = preBuf[k]
      ? Promise.resolve({ blob: preBuf[k], src: 'cloud' })
      : ttsAudioGet(k).then(function (blob) {
          if (blob) { return { blob: blob, src: 'cloud' }; }
          return ttsFetch(t).then(function (b) { ttsAudioPut(k, b); return { blob: b, src: 'cloud' }; });
        });
    return getBlob.then(function (r) {
      return playCloud(r.blob, onProgress, onEnd).then(function () {
        voiceSession.engine = 'cloud';
        vlog('cloud', t);
        delete preBuf[k];
        return 'cloud';
      });
    }).catch(function (err) {
      try { window.__ttsErr = String(err && err.message || err); } catch (e0) {}
      try { stopCloud(); } catch (eC) {}
      // فشل الصوت الحلو: قرار الجلسة يتحول لصوت الجهاز ومش بيرجع تانى
      voiceSession.engine = 'device';
      voiceSession.reason = String((err && err.message) || err);
      vlog('device', t);
      return deviceSay(t, onProgress, onEnd);
    });
  }

  // زر «جرّب الصوت» فى الإعدادات: بيقول جملة قصيرة وبيقول النتيجة على طول.
  var VOICE_SAY = {
    ok: 'الصوت شغال',
    novoice: 'ميفيش صوت عربى متسطب على الجهاز',
    none: 'الصوت مش متاح'
  };
  function testVoice(done) {
    detectVoice();
    if (voice.engine === 'none') { done('none'); return; }
    if (voice.engine === 'browser') { voice.picked = voice.picked || pickArabicVoice(); }
    if (voice.engine === 'browser' && !voice.picked) { done('novoice'); return; }
    var text = 'أهلاً، الصوت شغال كويس.';
    var settled = false, wd = null, restore = function () {};
    function fin(r) {
      if (settled) { return; }
      settled = true;
      clearTimeout(wd);
      restore();
      done(r);
    }
    wd = setTimeout(function () { fin('none'); }, 9000);
    if (voice.engine === 'native') {
      var T = window.FahhemniTTS || {};
      var prev = { s: T.onStart, e: T.onError, d: T.onDone };
      restore = function () {
        T.onStart = prev.s; T.onError = prev.e; T.onDone = prev.d;
        try { window.AndroidTTS.stop(); } catch (e1) {}
      };
      T.onStart = function () { fin('ok'); };
      T.onError = function () { fin('novoice'); };
      T.onDone = function () {};
      var ok = false;
      try { ok = (window.AndroidTTS.speak(text, 'ar-EG', 0.95) !== false); } catch (e2) { ok = false; }
      if (!ok) { fin('none'); }
      return;
    }
    try {
      var u = new window.SpeechSynthesisUtterance(text);
      try { u.lang = (voice.picked && voice.picked.lang) || 'ar-EG'; } catch (e3) {}
      try { u.voice = voice.picked; } catch (e4) {}
      u.onstart = function () { fin('ok'); };
      u.onerror = function () { fin('novoice'); };
      window.speechSynthesis.speak(u);
    } catch (e5) { fin('none'); }
  }

  function stopSpeech() {
    detectVoice();
    if (voice.engine === 'native') { nativeStop(); }
    else if (browserReady()) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    voice.state = 'idle';
  }
  function speak(text, onBoundary, onEnd) {
    detectVoice();
    if (!state.voiceOn) { return false; }
    if (voice.engine === 'native') { return speakNative(text, onBoundary, onEnd); }
    if (voice.engine !== 'browser') { return false; }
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
      // لو المحرك مالوش صوت فعلى (WebView) بيبقى ساكت من غير أى خطأ، فبنكتشفها بالوقت
      var started = false;
      u.onstart = function () { started = true; clearTimeout(wd); };
      var wd = setTimeout(function () {
        if (started) { return; }
        try { window.speechSynthesis.cancel(); } catch (e5) {}
        voiceFail();
      }, 3000);
      try { window.speechSynthesis.cancel(); } catch (e4) {}
      window.speechSynthesis.speak(u);
      voice.state = 'speaking';
      voice.said = true;
      return true;
    } catch (e) { voice.state = 'idle'; return false; }
  }

  // ---------- الكتابة كلمة كلمة ----------
  // النص كله بيتكتب مرة واحدة كـ text node واحد (عشان التشكيل والاتجاه يتحسبوا مرة واحدة)،
  // والكشف بيحصل بـ clip-path بيتوسع كلمة كلمة. مفيش تقسيم حروف ولا كلمات.
  var CLIP_OK = (function () {
    try { return !!(window.CSS && CSS.supports && CSS.supports('clip-path', 'polygon(0px 0px, 1px 0px, 1px 1px)')); } catch (e) { return false; }
  })();

  function Writer() {
    this.words = []; this.i = 0; this.timer = null; this.active = false; this.paused = false;
    this.box = null; this.node = null; this.nib = null; this.len = 0; this.onTick = null;
  }
  Writer.prototype.measureWords = function (text) {
    var out = [], re = /\S+/g, m;
    while ((m = re.exec(text)) !== null) { out.push(m.index + m[0].length); }
    return out;
  };
  Writer.prototype.start = function (box, text, onTick) {
    var self = this;
    this.stop();
    var src = String(text || '');
    box.textContent = '';
    box.style.clipPath = '';
    box.style.webkitClipPath = '';
    var node = document.createTextNode(src);
    box.appendChild(node);
    var nib = document.createElement('span');
    nib.className = 'pen-nib';
    box.appendChild(nib);
    this.box = box; this.node = node; this.nib = nib; this.len = src.length;
    this.onTick = onTick || null;
    this.words = this.measureWords(src);
    this.i = 0;
    this.active = this.len > 0;
    this.paused = false;
    if (!this.active) { box.style.clipPath = 'none'; return; }
    if (!CLIP_OK || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) { this.finish(); return; }
    this.reveal(0);
    this.timer = setTimeout(function () { self.next(); }, WRITE_MS_PER_CHAR);
  };
  // الكشف حرف حرف: القناع بيغطى السطور اللى خلصت + الجزء اللى اتكتب من السطر الحالى،
  // والقلم بيقف على آخر حرف ظاهر بالظبط.
  Writer.prototype.reveal = function (chars) {
    var box = this.box;
    if (!box || !this.node) { return; }
    var k = Math.max(0, Math.min(this.len, chars));
    if (k >= this.len) {
      box.style.clipPath = 'none';
      box.style.webkitClipPath = 'none';
      if (this.nib) { this.nib.style.opacity = '0'; }
      return;
    }
    if (k <= 0) {
      box.style.clipPath = 'inset(0 0 100% 0)';
      box.style.webkitClipPath = 'inset(0 0 100% 0)';
      if (this.nib) { this.nib.style.opacity = '0'; }
      return;
    }
    var rects, b;
    try {
      var r = document.createRange();
      r.setStart(this.node, 0);
      r.setEnd(this.node, k);
      rects = r.getClientRects();
      b = box.getBoundingClientRect();
    } catch (e) { box.style.clipPath = 'none'; return; }
    var last = null;
    for (var i = rects.length - 1; i >= 0; i--) {
      var rc = rects[i];
      if (rc.width >= 1 && rc.height >= 1) { last = rc; break; }
    }
    if (!last) { return; }
    var W = box.clientWidth || b.width || 1;
    var yTop = last.top - b.top;
    var yBot = last.bottom - b.top;
    // فى العربى الكلام بيبدأ من اليمين: الجزء الظاهر من السطر الحالى هو من x لليمين
    var xCur = Math.max(0, Math.min(W, last.left - b.left));
    var poly = 'polygon(0px 0px, ' + W + 'px 0px, ' + W + 'px ' + yBot.toFixed(1) + 'px, ' +
      xCur.toFixed(1) + 'px ' + yBot.toFixed(1) + 'px, ' + xCur.toFixed(1) + 'px ' + yTop.toFixed(1) + 'px, 0px ' + yTop.toFixed(1) + 'px)';
    box.style.clipPath = poly;
    box.style.webkitClipPath = poly;
    if (this.nib) {
      this.nib.style.opacity = '1';
      this.nib.style.left = Math.max(0, xCur - 5).toFixed(1) + 'px';
      this.nib.style.top = ((yTop + yBot) / 2 - 6).toFixed(1) + 'px';
    }
    // اللوح بيتحرك مع الكتابة
    try {
      var wrap = box.closest ? box.closest('.bc-zoomwrap') : null;
      if (wrap && this.nib) {
        var nr = this.nib.getBoundingClientRect();
        var wr = wrap.getBoundingClientRect();
        if (nr.bottom > wr.bottom - 26) {
          wrap.scrollTop = Math.max(0, wrap.scrollTop + (nr.bottom - wr.bottom) + 40);
        }
      }
    } catch (e3) {}
  };
  Writer.prototype.next = function () {
    var self = this;
    if (!this.active || this.paused) { return; }
    if (this.i >= this.len) { this.finish(); return; }
    this.i++;
    this.reveal(this.i);
    if (this.onTick) { try { this.onTick(this.i); } catch (e) {} }
    if (this.i >= this.len) { this.finish(); return; }
    this.timer = setTimeout(function () { self.next(); }, WRITE_MS_PER_CHAR);
  };
  Writer.prototype.syncTo = function (ci) {
    if (!this.active) { return; }
    var target = -1;
    for (var k = 0; k < this.words.length; k++) { if (this.words[k] <= ci) { target = k; } else { break; } }
    if (target < 0) { return; }
    var chars = this.words[target];
    if (target + 1 <= this.i && chars <= this.words[this.i - 1]) { return; }
    this.reveal(chars);
    this.i = Math.max(this.i, target + 1);
    clearTimeout(this.timer);
    var self = this;
    this.timer = setTimeout(function () { self.next(); }, 320);
  };
  // الكشف من الصوت نفسه: النسبة من مدة الصوت = نسبة الكلام الظاهر
  Writer.prototype.syncFraction = function (f) {
    if (!this.active) { return; }
    clearTimeout(this.timer);
    this.paused = true;
    var k = Math.round(Math.max(0, Math.min(1, f)) * this.len);
    this.reveal(k);
    if (k >= this.len) { this.finish(); }
  };
  Writer.prototype.finish = function () {
    clearTimeout(this.timer);
    this.active = false; this.paused = false;
    if (this.box) { this.box.style.clipPath = 'none'; }
    if (this.nib) { this.nib.style.opacity = '0'; }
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
    if (this.box) { this.box.style.clipPath = ''; }
    if (this.nib && this.nib.parentNode) { this.nib.parentNode.removeChild(this.nib); }
    this.active = false; this.paused = false;
    this.words = []; this.i = 0; this.box = null; this.node = null; this.nib = null; this.len = 0;
  };

  // ---------- عرض نص غنى ----------
  // ---------- الرياضة: بنحوّل LaTeX لنص مقروء ----------
  var GREEK = {
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', theta: 'θ', lambda: 'λ', mu: 'μ',
    pi: 'π', sigma: 'σ', phi: 'φ', omega: 'ω', Omega: 'Ω', partial: '∂', infty: '∞',
    sum: '∑', int: '∫', times: '×', cdot: '·', div: '÷', to: '→', rightarrow: '→',
    leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', pm: '±',
    lim: 'lim', log: 'log', ln: 'ln', sin: 'sin', cos: 'cos', tan: 'tan', sqrt: '√'
  };
  var SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', 'n': 'ⁿ', 'i': 'ⁱ' };
  var SUB = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', 'n': 'ₙ', 'i': 'ᵢ' };
  function toSup(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) { var c = SUP[s[i]]; if (!c) { return '^(' + s + ')'; } out += c; }
    return out;
  }
  function toSub(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) { var c = SUB[s[i]]; if (!c) { return '_(' + s + ')'; } out += c; }
    return out;
  }
  function formatMath(text) {
    var t = String(text == null ? '' : text);
    if (!/[\\$]/.test(t)) { return t; }
    t = t.replace(/\\(?:text|mathrm|mathbf|mathit)\s*\{([^{}]*)\}/g, '$1');
    // \frac{a}{b} → a/b
    for (var pass = 0; pass < 3; pass++) {
      t = t.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, function (_, a, b) {
        var A = /[+\-]/.test(a) ? '(' + a + ')' : a;
        var B = /[+\-]/.test(b) ? '(' + b + ')' : b;
        return A + '/' + B;
      });
    }
    t = t.replace(/\\sqrt\s*\{([^{}]*)\}/g, '√($1)');
    t = t.replace(/\^\{([^{}]*)\}/g, function (_, e) { return toSup(e); });
    t = t.replace(/_\{([^{}]*)\}/g, function (_, e) { return toSub(e); });
    t = t.replace(/\^([0-9A-Za-z+\-])/g, function (_, e) { return toSup(e); });
    t = t.replace(/_([0-9A-Za-z+\-])/g, function (_, e) { return toSub(e); });
    t = t.replace(/\\([A-Za-z]+)/g, function (m, name) { return GREEK[name] || name; });
    t = t.replace(/\\left|\\right/g, '');
    t = t.replace(/\\[,;:! ]/g, ' ');
    t = t.replace(/\\\\/g, '\n');
    t = t.replace(/\$\$?/g, '');
    t = t.replace(/[ \t]{2,}/g, ' ');
    return t;
  }

  function renderRich(node, text) {
    node.textContent = '';
    var src = String(text || '').replace(/\r/g, '');
    var blocks = src.split(/```/);
    blocks.forEach(function (block, bi) {
      if (bi % 2 === 0) { block = formatMath(block); }   // الرياضة تتظبط قبل أى حاجة تانية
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
    text = formatMath(text);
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
  function libDate(ts) {
    try {
      var d = new Date(ts);
      var f = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' });
      return f.format(d);
    } catch (e) { return ''; }
  }
  function renderLib() {
    var box = $('lib-list');
    if (!box) { return; }
    box.textContent = '';
    if (!state.user) { return; }
    lectureAll().then(function (all) {
      var mine = all.filter(function (r) { return r.accountId === state.user.id; })
        .sort(function (a, b) { return (b.addedAt || 0) - (a.addedAt || 0); });
      box.textContent = '';
      var emp = $('lib-empty');
      if (emp) { emp.hidden = mine.length > 0; }
      mine.forEach(function (rec) {
        var row = el('div', 'lib-row');
        var main = el('button', 'lib-main');
        main.type = 'button';
        main.appendChild(el('div', 'lib-title', rec.title || rec.fileName || 'محاضرة'));
        main.appendChild(el('div', 'lib-sub', (rec.pages ? rec.pages + ' صفحة · ' : '') + libDate(rec.addedAt)));
        main.addEventListener('click', function () { openLecture(rec.id); });
        var del = el('button', 'lib-del');
        del.type = 'button';
        del.setAttribute('aria-label', 'امسح المحاضرة');
        del.innerHTML = '<svg class="ico" style="width:18px;height:18px"><use href="#i-x"></use></svg>';
        del.addEventListener('click', function (e) { e.stopPropagation(); deleteLecture(rec); });
        row.appendChild(main);
        row.appendChild(del);
        box.appendChild(row);
      });
    }).catch(function () {});
  }
  function openLecture(id) {
    lectureGet(id).then(function (rec) {
      if (!rec) { toast('المحاضرة مش موجودة على الجهاز.'); return; }
      if (rec.chatId) {
        var chat = state.chats.filter(function (c) { return c.id === rec.chatId; })[0];
        if (chat) { openChat(rec.chatId); return; }
      }
      // مفيش شرح محفوظ: بنفتح الملف نفسه ونختار صفحة
      state.lectureId = rec.id;
      toast('بفتح المحاضرة…');
      openPdf(rec.bytes).then(function (doc) {
        state.doc = doc;
        state.fileName = rec.fileName || rec.title;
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
        if (!state.chatId) { newChat(); }
        openPagePicker();
      }).catch(function () { toast('مش قادر أفتح المحاضرة دى.'); });
    }).catch(function () { toast('حصلت مشكلة فى القراءة من الجهاز.'); });
  }
  function deleteLecture(rec) {
    lectureDel(rec.id).then(function () {
      if (rec.chatId) {
        state.chats = state.chats.filter(function (c) { return c.id !== rec.chatId; });
        saveChats();
        if (state.chatId === rec.chatId) { state.chatId = null; }
      }
      renderHome();
      toast('المحاضرة وشرحها اتمسحوا.');
    }).catch(function () { toast('مش قادر أمسح المحاضرة.'); });
  }

  function renderHome() {
    renderLib();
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
  function renderDrawerAccount() {
    var box = $('drawer-account');
    if (!box) { return; }
    box.textContent = '';
    if (!state.user) { box.hidden = true; return; }
    box.hidden = false;
    var who = el('div', 'drawer-who');
    who.appendChild(el('div', 'drawer-name', state.user.name || ''));
    who.appendChild(el('div', 'drawer-mail', state.user.email || ''));
    var out = el('button', 'drawer-out', 'خروج');
    out.type = 'button';
    out.addEventListener('click', function () { signOutNow(); });
    box.appendChild(who);
    box.appendChild(out);
  }

  function renderDrawer() {
    renderDrawerAccount();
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
    var d = $('drawer'), sc = $('drawer-scrim');
    d.hidden = false;
    sc.hidden = false;
    // لو الـrAF اتأخر (تاب فى الخلفية أو WebView بطىء) بنفتحه بالوقت برضه
    var open = function () { d.classList.add('is-open'); sc.classList.add('is-open'); };
    requestAnimationFrame(open);
    setTimeout(open, 50);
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
    if (m.kind === 'file') {
      wrap.appendChild(buildFileCard(m));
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
  // كلمات بتخلى الشات يفتح السبورة بدل ما يرد بكلام. عدّل القايمة دى بس
  var TEACH_WORDS = ['اشرحلى', 'اشرح لي', 'اشرحلي', 'اشرح', 'فسرلى', 'فسر لي', 'فسّرلى', 'فسّر', 'فسر',
    'وضحلى', 'وضح لي', 'وضّح', 'حللى', 'حل لي', 'علمنى', 'علمني', 'ممكن تشرح', 'عايز تفهمنى', 'فهّمنى', 'فهمنى'];
  function isTeachRequest(text) {
    var t = String(text || '').replace(/[\u064B-\u065F\u0670]/g, '');  // من غير تشكيل
    for (var i = 0; i < TEACH_WORDS.length; i++) {
      var w = TEACH_WORDS[i].replace(/[\u064B-\u065F\u0670]/g, '');
      if (t.indexOf(w) !== -1) { return true; }
    }
    return false;
  }
  // رقم الصفحة لو الطلب بيشاور على صفحة
  function pageFromText(text) {
    var t = String(text || '');
    if (!/صفح(ة|ه)/.test(t)) { return 0; }
    var m = /صفح(?:ة|ه)\s*([0-9٠-٩]+)/.exec(t);
    if (!m) { return 0; }
    var ar = '٠١٢٣٤٥٦٧٨٩';
    var num = String(m[1]).replace(/[٠-٩]/g, function (d) { return String(ar.indexOf(d)); });
    var n = parseInt(num, 10);
    return (n > 0) ? n : 0;
  }

  function looksLikeQuestion(text) {
    var t = String(text || '');
    if (/[؟?]/.test(t)) { return true; }
    return /^\s*(ايه|إيه|ليه|لماذا|امتى|إمتى|كام|هل|مين|فين|ازاى|إزاي|عايز اعرف|عايز أعرف)\b/.test(t);
  }

  function sendText(text, fromHome) {
    text = String(text || '').trim();
    if (!text || state.busy) { return; }
    var draft = text;
    pushMessage({ role: 'me', kind: 'text', text: text, ts: Date.now(), id: uid() });
    // وضع السبورة: الكلام اللى مش سؤال يفتح اللوح ويشرحه، والسؤال العادى يترد عليه فى الشات
    var onHome = (typeof fromHome === 'boolean') ? fromHome : !$('screen-home').hidden;
    if (state.mode === 'board' && !looksLikeQuestion(text) && (onHome || isTeachRequest(text))) {
      if (!currentChat()) { newChat(); }
      var pgB = pageFromText(text);
      if (pgB && state.pages && state.pages.length) { startBoardForPage(pgB); return; }
      startBoardForTopic(text);
      return;
    }
    // طلب شرح؟ السبورة تتفتح وتشرح، مش رد كلام
    if (isTeachRequest(text)) {
      var pg = pageFromText(text);
      if (pg && state.pages && state.pages.length) { startBoardForPage(pg); return; }
      if (pg && state.doc) { startBoardForPage(pg); return; }
      startBoardForTopic(text);
      return;
    }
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

  // ---------- الصور ----------
  var IMG_MAX_EDGE = 1280;      // أطول ضلع بعد التصغير
  var IMG_QUALITY = 0.82;       // جودة الـ JPEG
  function isImageFile(file) {
    if (!file) { return false; }
    var t = String(file.type || '');
    if (/^image\//.test(t)) { return true; }
    return /\.(jpe?g|png|webp|heic|heif)$/i.test(String(file.name || ''));
  }
  // نصغّر الصورة قبل ما تتبعت: 1280 بكسل كفاية والنص يفضل مقروء
  function shrinkImage(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          if (!w || !h) { URL.revokeObjectURL(url); rej(new Error('الصورة مش مقروءة.')); return; }
          var scale = Math.min(1, IMG_MAX_EDGE / Math.max(w, h));
          var tw = Math.max(1, Math.round(w * scale)), th = Math.max(1, Math.round(h * scale));
          var cv = document.createElement('canvas');
          cv.width = tw; cv.height = th;
          var ctx = cv.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, tw, th);
          ctx.drawImage(img, 0, 0, tw, th);
          var dataUrl = cv.toDataURL('image/jpeg', IMG_QUALITY);
          URL.revokeObjectURL(url);
          res({ dataUrl: dataUrl, w: tw, h: th, name: file.name || 'صورة' });
        } catch (e) { URL.revokeObjectURL(url); rej(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('الصورة مش مقروءة. جرّب صورة تانية.')); };
      img.src = url;
    });
  }
  function imgPart(dataUrl) {
    var b64 = String(dataUrl || '').split(',')[1] || '';
    return { inlineData: { mimeType: 'image/jpeg', data: b64 } };
  }

  // درس من صورة: نفس السبورة، والصورة هى الصفحة
  function imageLessonPrompt(label) {
    return 'دى صورة صفحة محاضرة' + (label ? ' (' + label + ')' : '') + '.\n' +
      'اقرا اللى فيها وحوّلها لدرس على سبورة بيشرحه مدرس، خطوة خطوة، بالعامية المصرية.\n' +
      '1) ده درس مش تلخيص: ابدأ من حاجة الطالب يعرفها، قول ليه الخطوة محتاجة، اشرحها، وبعدين ورّيه المثال كامل.\n' +
      '2) المثال محلول لآخره، كل خطوة فى سطر لوحدها، وممنوع تقفز للنتيجة.\n' +
      '3) المصطلح الإنجليزى زى ما هو فى الصورة، والشرح تحته بالعربى.\n' +
      '4) الرياضة مقروءة: dy/dx مش \\frac، ومن غير $ ولا LaTeX.\n' +
      '5) anchor سيبه فاضى "" لأن دى صورة مش PDF.\n' +
      '6) من 3 لـ 6 خطوات، كل خطوة مصطلح واحد.\n' +
      'رجّع JSON بس: {"title":"...","steps":[{"term":"...","anchor":"","english":"...","arabic":"...","example":"...","exampleAr":"..."}]}';
  }
  function generateImageLesson(dataUrl, label) {
    var key = getKey();
    if (!key) { return Promise.reject(Object.assign(new Error('مفيش مفتاح'), { status: 401 })); }
    var base = {
      systemInstruction: { parts: [{ text: SYS }] },
      contents: [{ role: 'user', parts: [imgPart(dataUrl), { text: imageLessonPrompt(label) }] }],
      generationConfig: {
        temperature: 0.35, maxOutputTokens: 4096,
        responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: LESSON_SCHEMA } }
      }
    };
    function makeAttempt(modelName, sig) {
      return fetch(API_BASE + '/models/' + encodeURIComponent(modelName) + ':generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(base), signal: sig
      });
    }
    return withModelRetry(makeAttempt, 30000).then(function (res) {
      return readJson(res).then(function (data) {
        var lesson = parseLesson(collectText(data));
        if (!lesson) { throw new Error('مش قادر أقرا الصورة دى. جرّب صورة أوضح.'); }
        (lesson.steps || []).forEach(function (st) {
          st.arabic = formatMath(st.arabic || '');
          st.exampleAr = formatMath(st.exampleAr || '');
        });
        return lesson;
      });
    });
  }

  function startBoardForImage(dataUrl, name) {
    try { resetVoiceSession('lesson'); } catch (eRV) {}
    var msg = {
      role: 'ai', kind: 'board', status: 'loading', ts: Date.now(),
      mode: 'image', label: 'سبورة · ' + (name || 'صورة'), pageNum: 1, fileName: name || 'صورة',
      pageText: '', lesson: null, rects: [], pageImage: dataUrl, pageW: 0, pageH: 0, skipped: 0
    };
    pushMessage(msg);
    if (!$('screen-home').hidden) { show('screen-chat'); }
    setBusy(true);
    try { state.chain = []; } catch (e0) {}
    generateImageLesson(dataUrl, name).then(function (lesson) {
      msg.lesson = { title: lesson.title, steps: lesson.steps };
      msg.rects = [];
      msg.status = 'ready';
      saveChats();
      paintBoard(msg);
    }).catch(function (err) {
      msg.status = 'error';
      msg.error = arabicError(err);
      msg.detail = errDetail(err);
      msg.chain = chainLog().slice(-4);
      saveChats();
      paintBoard(msg);
    }).finally(function () { setBusy(false); });
  }

  // صورة فى الشات: تتبعت للموديل كصورة، والرد كلام عادى
  function askAboutImage(dataUrl, name) {
    var c = currentChat();
    if (!c) { newChat(); c = currentChat(); }
    var note = 'صورة: ' + (name || '');
    pushMessage({ role: 'me', kind: 'text', text: note, ts: Date.now(), id: uid() });
    var aiMsg = { role: 'ai', kind: 'text', text: '', ts: Date.now(), id: uid() };
    c.messages.push(aiMsg);
    saveChats();
    var box = $('msgs');
    var wrap = el('div', 'msg ai');
    var bubble = el('div', 'bubble');
    bubble.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
    wrap.appendChild(bubble);
    box.appendChild(wrap);
    scrollDown();
    setBusy(true);
    var ask = { role: 'user', parts: [imgPart(dataUrl), { text: 'دى صورة من محاضرة. اقراها واشرح اللى فيها ببساطة بالعامية المصرية، ولو فيها كود أو معادلة فسّرها خطوة خطوة.' }] };
    plainChat([ask]).then(function (txt) {
      aiMsg.text = formatMath(txt || 'مش قادر أقرا الصورة دى. جرّب صورة أوضح.');
      renderRich(bubble, aiMsg.text);
      if (wrap.parentNode) { wrap.appendChild(actionsEl(aiMsg)); }
      saveChats();
      scrollDown();
    }).catch(function (err) {
      aiMsg.text = arabicError(err);
      renderRich(bubble, aiMsg.text);
      if (wrap.parentNode) { wrap.appendChild(actionsEl(aiMsg)); }
      saveChats();
    }).finally(function () { setBusy(false); });
  }

  function handleFile(file) {
    if (!file) { return; }
    // صور: تتبعت للموديل، وفى وضع السبورة تبقى هى الصفحة
    if (isImageFile(file)) {
      toast('بجهز الصورة…');
      shrinkImage(file).then(function (r) {
        if (state.mode === 'board') { startBoardForImage(r.dataUrl, r.name); }
        else { askAboutImage(r.dataUrl, r.name); }
      }).catch(function (err) {
        pushMessage({ role: 'ai', kind: 'text', ts: Date.now(), text: (err && err.message) || 'الصورة مش مقروءة. جرّب صورة تانية.' });
        toast('الصورة مش مقروءة');
      });
      return;
    }
    if (state.mode === 'chat') {
      // إحنا فى وضع المحادثة: بنرد بالكلام، مش بنفتح سبورة
      pushMessage({
        role: 'ai', kind: 'text', ts: Date.now(),
        text: 'إحنا فى وضع المحادثة، والملفات بتتشرح فى وضع السبورة. دوس «سبورة» فوق وارفع الصفحة، وأنا أشرحها لك على اللوح.'
      });
      toast('الملفات فى وضع السبورة');
      return;
    }
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { toast('الملف ده مش PDF.'); return; }
    if (file.size > 40 * 1024 * 1024) { toast('الملف كبير أوى (أكبر من 40 ميجا).'); return; }
    toast('بقرا الملف…');
    var fr = new FileReader();
    fr.onload = function () {
      // بنحفظ الملف نفسه فى المكتبة على الجهاز
      var recId = uid();
      state.lectureId = recId;
      lectureSave({
        id: recId, accountId: state.user ? state.user.id : 'guest',
        title: String(file.name || '').replace(/\.pdf$/i, ''),
        fileName: file.name, addedAt: Date.now(), size: file.size,
        pages: 0, bytes: fr.result, chatId: ''
      }).catch(function () {});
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
        if (!state.chatId) { newChat(); }
        var fm = {
          role: 'ai', kind: 'file', ts: Date.now(), id: uid(),
          fileName: state.fileName, pageCount: state.pages.length,
          page: 1, lectureId: state.lectureId || ''
        };
        pushMessage(fm);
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

  // سبورة عن موضوع: بتفتح اللوح وتشرح، والرسالة بتاعته بتفضل فى الشات
  function startBoardForTopic(topic) {
    try { resetVoiceSession('lesson'); } catch (eRV) {}
    var clean = String(topic || '')
      .replace(/^(ممكن\s+)?(اشرحلى|اشرح لي|اشرحلي|اشرح|فسرلى|فسر لي|فسّرلى|فسّر|فسر|وضحلى|وضح لي|وضّح|حللى|حل لي|علمنى|علمني)\s*/i, '')
      .trim();
    var msg = {
      role: 'ai', kind: 'board', status: 'loading', ts: Date.now(),
      mode: 'topic', topic: clean || String(topic || ''),
      label: 'سبورة · ' + (clean || 'شرح'), pageNum: 0, fileName: '',
      pageText: '', lesson: null, rects: [], pageImage: '', pageW: 0, pageH: 0, skipped: 0
    };
    pushMessage(msg);
    if (!$('screen-home').hidden) { show('screen-chat'); }
    setBusy(true);
    try { state.chain = []; } catch (e0) {}
    generateTopicLesson(clean || String(topic || '')).then(function (lesson) {
      msg.lesson = { title: lesson.title, steps: lesson.steps };
      msg.rects = [];
      msg.status = 'ready';
      saveChats();
      paintBoard(msg);
    }).catch(function (err) {
      msg.status = 'error';
      msg.error = arabicError(err);
      msg.detail = errDetail(err);
      msg.chain = chainLog().slice(-4);
      saveChats();
      paintBoard(msg);
    }).finally(function () { setBusy(false); });
  }

  function startBoardForPage(pageNum) {
    try { resetVoiceSession('lesson'); } catch (eRV) {}
    try { state.chain = []; } catch (e0) {}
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
    if (state.lectureId) {
      (function (lid, cid) {
        lectureGet(lid).then(function (rec) {
          if (!rec) { return; }
          rec.chatId = cid;
          rec.pages = Math.max(rec.pages || 0, state.pages.length);
          return lectureSave(rec);
        }).catch(function () {});
      })(state.lectureId, state.chatId);
    }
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
      msg.detail = errDetail(err);
      msg.chain = chainLog().slice(-4);
      saveChats();
      paintBoard(msg);
    }).finally(function () { setBusy(false); });
  }

  // ---------- كارت السبورة ----------
  var activeBoard = null;

  // ---------- السبورة: شاشة مقسومة (صفحة + لوح أسود) ----------
  function svgNode(tag, attrs) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) { for (var k in attrs) { if (attrs.hasOwnProperty(k)) { n.setAttribute(k, attrs[k]); } } }
    return n;
  }
  function dist2(t) {
    var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function relTo(node, base, scale) {
    var a = node.getBoundingClientRect(), b = base.getBoundingClientRect();
    var s = scale || 1;
    return { x: (a.left - b.left) / s, y: (a.top - b.top) / s, w: a.width / s, h: a.height / s };
  }

  function applyZoom(card) {
    var ui = card._ui;
    if (!ui || !ui.zoom) { return; }
    var s = card._zoom.s;
    ui.zoom.style.transform = 'scale(' + s + ')';
    if (ui.zLvl) { ui.zLvl.textContent = Math.round(s * 100) + '%'; }
    drawDiagram(card);
  }
  function setZoom(card, s) {
    card._zoom.s = Math.max(1, Math.min(2.8, Math.round(s * 100) / 100));
    applyZoom(card);
  }
  function wireZoom(card) {
    var ui = card._ui;
    ui.zIn.addEventListener('click', function () { setZoom(card, card._zoom.s + .25); });
    ui.zOut.addEventListener('click', function () { setZoom(card, card._zoom.s - .25); });
    ui.zReset.addEventListener('click', function () {
      setZoom(card, 1);
      if (ui.zoomWrap.scrollTo) { ui.zoomWrap.scrollTo({ top: 0, left: 0, behavior: 'smooth' }); }
      else { ui.zoomWrap.scrollTop = 0; ui.zoomWrap.scrollLeft = 0; }
    });

    // قرصة بإصبعين
    var pinch = null;
    ui.zoomWrap.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) { pinch = { d: dist2(e.touches), s: card._zoom.s }; }
    }, { passive: false });
    ui.zoomWrap.addEventListener('touchmove', function (e) {
      if (pinch && e.touches.length === 2) {
        e.preventDefault();
        var d = dist2(e.touches);
        if (pinch.d > 0) { setZoom(card, pinch.s * (d / pinch.d)); }
      }
    }, { passive: false });
    ui.zoomWrap.addEventListener('touchend', function () { pinch = null; }, { passive: true });
    ui.zoomWrap.addEventListener('touchcancel', function () { pinch = null; }, { passive: true });

    // عجلة الماوس مع ctrl (قرصة التراك باد)
    ui.zoomWrap.addEventListener('wheel', function (e) {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(card, card._zoom.s * (e.deltaY > 0 ? .92 : 1.08)); }
    }, { passive: false });

    // سحب بالماوس للتنقل وانت مكبّر
    var drag = null;
    ui.zoomWrap.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button === 0 && card._zoom.s > 1) {
        drag = { x: e.clientX, y: e.clientY, l: ui.zoomWrap.scrollLeft, t: ui.zoomWrap.scrollTop };
      }
    });
    ui.zoomWrap.addEventListener('pointermove', function (e) {
      if (!drag) { return; }
      ui.zoomWrap.scrollLeft = drag.l - (e.clientX - drag.x);
      ui.zoomWrap.scrollTop = drag.t - (e.clientY - drag.y);
    });
    ui.zoomWrap.addEventListener('pointerup', function () { drag = null; });
    ui.zoomWrap.addEventListener('pointercancel', function () { drag = null; });

    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () { drawDiagram(card); });
      ro.observe(ui.zoom);
    }
  }
  function wireGutter(card) {
    var ui = card._ui;
    var start = null;
    ui.gutter.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      try { ui.gutter.setPointerCapture(e.pointerId); } catch (er) {}
      var r = ui.split.getBoundingClientRect();
      start = { row: getComputedStyle(ui.split).flexDirection === 'row', left: r.left, top: r.top, w: r.width || 1, h: r.height || 1 };
      document.body.classList.add('bc-dragging');
    });
    ui.gutter.addEventListener('pointermove', function (e) {
      if (!start) { return; }
      var f = start.row ? ((e.clientX - start.left) / start.w) : ((e.clientY - start.top) / start.h);
      f = Math.max(.18, Math.min(.82, f));
      ui.split.style.setProperty('--split', f.toFixed(3));
      drawDiagram(card);
    });
    function end() { start = null; document.body.classList.remove('bc-dragging'); }
    ui.gutter.addEventListener('pointerup', end);
    ui.gutter.addEventListener('pointercancel', end);
  }

  // الرسم بالقلم: خط الزمن، خط تحت المصطلح، قوس تحت الجملة العربية، وسهم بينهم
  // ---------- الخريطة على الورق ----------
  // عنوان بخط اليد + خط تحته مرسوم، وبعده صناديق صغيرة بينها وصلات منحنية،
  // والقلم بيمشى عليها بالترتيب مع الصوت.
  // لافتة قصيرة كاملة: كلمة أو جملة قصيرة تخلص، من غير قطع بـ «...»
  var SHORT_LABELS = {
    'variable': 'المتغير',
    'data type': 'نوع البيانات',
    'declaration': 'التعريف',
    'initialization': 'القيمة الأولى',
    'int': 'رقم صحيح',
    'double': 'رقم بفاصلة',
    'float': 'رقم بفاصلة',
    'char': 'حرف واحد',
    'bool': 'صح وغلط',
    'string': 'نص'
  };
  function shortLabel(st) {
    if (!st) { return ''; }
    if (st.label) { return String(st.label); }
    var term = String(st.term || '').trim().toLowerCase();
    if (SHORT_LABELS[term]) { return SHORT_LABELS[term]; }
    var ar = String(st.arabic || '').replace(/\s+/g, ' ').trim();
    var clause = ar.split(/[.،؟!:؛]/)[0] || ar;
    if (clause.length <= 26) { return clause; }
    // نقص عند آخر مسافة قبل 26، وبنسيب الجملة تخلص
    var cut = clause.slice(0, 26);
    var sp = cut.lastIndexOf(' ');
    if (sp > 12) { cut = cut.slice(0, sp); }
    return cut;
  }

  function buildMap(msg) {
    var steps = (msg.lesson && msg.lesson.steps) || [];
    var n = Math.max(1, Math.min(steps.length, 5));
    var W = 340, boxW = 214, boxH = 30, top = 98, gap = 28;
    var H = top + n * (boxH + gap) + 6;
    var wrap = el('div', 'map-wrap');
    var svg = svgNode('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'map-svg', 'aria-hidden': 'true' });

    // العنوان
    var t = svgNode('text', { x: W / 2, y: 30, 'text-anchor': 'middle', class: 'map-title', direction: 'rtl' });
    t.textContent = (msg.lesson && msg.lesson.title) || 'الدرس';
    t.style.animationDelay = '0ms';
    svg.appendChild(t);
    var ul = svgNode('path', {
      d: 'M' + (W / 2 - 78) + ' 42 q26 7 52 3 q30 -4 56 -1 q18 2 32 6',
      class: 'map-ul'
    });
    ul.style.animationDelay = '180ms';
    svg.appendChild(ul);

    // العقدة الوسطى
    var oval = svgNode('g', { class: 'map-node' });
    oval.style.animationDelay = '320ms';
    oval.appendChild(svgNode('ellipse', { cx: W / 2, cy: 72, rx: 50, ry: 15, class: 'map-oval' }));
    var ot = svgNode('text', { x: W / 2, y: 77, 'text-anchor': 'middle', class: 'map-oval-t', direction: 'rtl' });
    ot.textContent = (msg.lesson && msg.lesson.title ? msg.lesson.title.split(' ')[0] : 'الفكرة');
    oval.appendChild(ot);
    svg.appendChild(oval);

    // الصناديق + الوصلات
    var prevY = 88, prevX = W / 2;
    for (var i = 0; i < n; i++) {
      var cy = top + i * (boxH + gap) + boxH / 2;
      var cx = W / 2 + (i % 2 === 0 ? 16 : -16);
      var x = cx - boxW / 2, y = cy - boxH / 2;
      var d = 'M' + prevX + ' ' + prevY + ' C' + prevX + ' ' + (prevY + 18) + ' ' + cx + ' ' + (y - 18) + ' ' + cx + ' ' + y;
      var conn = svgNode('path', { d: d, class: 'map-conn', pathLength: 100 });
      conn.style.animationDelay = (420 + i * 620) + 'ms';
      svg.appendChild(conn);
      var g = svgNode('g', { class: 'map-box', 'data-i': String(i) });
      g.style.animationDelay = (560 + i * 620) + 'ms';
      var rect = svgNode('rect', { x: x, y: y, width: boxW, height: boxH, rx: 12, class: 'map-rect' });
      g.appendChild(rect);
      var bt = svgNode('text', { x: cx, y: cy + 5, 'text-anchor': 'middle', class: 'map-box-t', direction: 'rtl' });
      bt.textContent = shortLabel(steps[i]);
      g.appendChild(bt);
      svg.appendChild(g);
      // الصندوق على قد الكلام، مش الكلام على قد الصندوق
      try {
        var tw = bt.getComputedTextLength();
        if (tw > 0) {
          var bw = Math.min(W - 20, Math.max(104, Math.round(tw + 34)));
          rect.setAttribute('width', bw);
          rect.setAttribute('x', (cx - bw / 2).toFixed(1));
        }
      } catch (eTW) {}
      prevY = y + boxH; prevX = cx;
    }
    // هامش: رقم الخطوة الحالية

    var nib = el('span', 'map-nib');
    wrap.appendChild(svg);
    wrap.appendChild(nib);
    wrap._svg = svg;
    wrap._nib = nib;
    svg.setAttribute('preserveAspectRatio', 'xMidYMin meet');
    setTimeout(function () { fitMap(wrap); }, 30);
    return wrap;
  }

  // نصغّر الرسم كله لحد ما الصناديق كلها تبان فى اللوح مرة واحدة
  function fitMap(map) {
    if (!map || !map._svg) { return; }
    var avail = 0;
    try {
      var zw = map.closest ? map.closest('.bc-zoomwrap') : null;
      if (zw) { avail = zw.clientHeight || 0; }
    } catch (e) {}
    var vb = map._svg.viewBox && map._svg.viewBox.baseVal;
    var cw = map.clientWidth || 320;
    if (!vb || !vb.width) { return; }
    var nat = cw * (vb.height / vb.width);
    var h = nat;
    // بنحسب الفقرة اللى تحت الرسم كمان، عشان الجملة متتقصش من تحت
    var paraH = 0;
    try {
      var zoom = map.parentNode;
      if (zoom) { paraH = Math.max(0, zoom.scrollHeight - map.offsetTop - map.offsetHeight); }
    } catch (e2) { paraH = 0; }
    if (avail > 120) {
      var room = avail - paraH - 10;
      h = Math.min(nat, Math.max(104, Math.round(room)));
      if (h > nat) { h = nat; }
    }
    map._svg.style.width = '100%';
    map._svg.style.height = h + 'px';
  }

  // القلم بيمشى على الصناديق بالترتيب
  function mapPen(map, idx) {
    if (!map || !map._svg || !map._nib) { return; }
    var g = map._svg.querySelector('.map-box[data-i="' + idx + '"] rect');
    if (!g) { map._nib.style.opacity = '0'; return; }
    var r = g.getBoundingClientRect(), w = map.getBoundingClientRect();
    map._nib.style.opacity = '1';
    map._nib.style.left = (r.left - w.left + r.width - 14) + 'px';
    map._nib.style.top = (r.top - w.top + r.height / 2 - 7) + 'px';
    var all = map._svg.querySelectorAll('.map-box');
    for (var i = 0; i < all.length; i++) {
      all[i].classList.toggle('is-now', i === idx);
      all[i].classList.toggle('is-past', i < idx);
    }
  }

  function drawDiagram(card) {
    var ui = card._ui, msg = card._msg;
    if (!ui || !ui.draw || !msg || !msg.lesson) { return; }
    var draw = ui.draw;
    var s = (card._zoom && card._zoom.s) || 1;
    var W = ui.zoom.clientWidth || 1;
    var H = ui.zoom.clientHeight || 1;
    draw.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    draw.setAttribute('width', W);
    draw.setAttribute('height', H);
    draw.textContent = '';
    var steps = msg.lesson.steps || [];
    var idx = (activeBoard && activeBoard.card === card) ? activeBoard.idx : 0;

    // 2) خط تحت المصطلح الإنجليزى
    var t = relTo(ui.term, ui.zoom, s);
    var hasTerm = !!(ui.term.textContent || '').replace(/\s/g, '');
    if (hasTerm && t.w > 10) {
      var ux1 = t.x + 3, ux2 = t.x + t.w - 3, uy = t.y + t.h - 2;
      var und = svgNode('path', { d: 'M' + ux1.toFixed(1) + ' ' + uy.toFixed(1) + ' q' + ((ux2 - ux1) / 2).toFixed(1) + ' 3 ' + (ux2 - ux1).toFixed(1) + ' 0', 'class': 'ink', pathLength: 100 });
      und.style.animationDelay = '160ms';
      draw.appendChild(und);
    }

    // 3) قوس تحت أول جملة عربية + لافتة صغيرة
    var box = null;
    try {
      var tn = ui.ar.firstChild;
      if (tn && tn.nodeType === 3 && tn.nodeValue) {
        var txt = tn.nodeValue;
        var stop = txt.length;
        var mm = /[،.؟!]/.exec(txt);
        if (mm && mm.index > 0) { stop = mm.index + 1; }
        stop = Math.max(1, Math.min(stop, 48));
        var rr = document.createRange();
        rr.setStart(tn, 0);
        rr.setEnd(tn, stop);
        var rects = rr.getClientRects();
        var zr = ui.zoom.getBoundingClientRect();
        var topLine = null;
        for (var q = 0; q < rects.length; q++) {
          var rc = rects[q];
          if (rc.width < 2 || rc.height < 2) { continue; }
          if (topLine === null) { topLine = rc.top; }
          if (rc.top - topLine > 6) { break; }
          var x1 = (rc.left - zr.left) / s, y1 = (rc.top - zr.top) / s;
          var w1 = rc.width / s, h1 = rc.height / s;
          box = box
            ? { x: Math.min(box.x, x1), y: Math.min(box.y, y1), x2: Math.max(box.x2, x1 + w1), y2: Math.max(box.y2, y1 + h1) }
            : { x: x1, y: y1, x2: x1 + w1, y2: y1 + h1 };
        }
      }
    } catch (e) { box = null; }
    if (false && box) {
      if (box && (box.x2 - box.x) > 24) {
        var by = box.y2 + 7, bx1 = box.x, bx2 = box.x2;
        var br = svgNode('path', { d: 'M' + bx1.toFixed(1) + ' ' + (by - 5).toFixed(1) + ' v5 H' + bx2.toFixed(1) + ' v-5', 'class': 'ink thin', pathLength: 100 });
        br.style.animationDelay = '280ms';
        draw.appendChild(br);
        var lbl = svgNode('text', { x: ((bx1 + bx2) / 2).toFixed(1), y: (by + 14).toFixed(1), 'text-anchor': 'middle' });
        lbl.textContent = 'بالعربى';
        lbl.style.animationDelay = '420ms';
        lbl.style.opacity = '0';
        lbl.style.animation = 'fadeIn .5s ease 420ms forwards';
        draw.appendChild(lbl);
        // 4) سهم من المصطلح للجملة العربية
        if (hasTerm && t.w > 10) {
          var ax = t.x + t.w / 2, ay = t.y + t.h - 1;
          var mx = (bx1 + bx2) / 2, my = by - 4;
          if (my - ay > 18) {
            var d = 'M' + ax.toFixed(1) + ' ' + ay.toFixed(1) + ' C' + ax.toFixed(1) + ' ' + (ay + (my - ay) * .55).toFixed(1) + ' ' + mx.toFixed(1) + ' ' + (my - (my - ay) * .45).toFixed(1) + ' ' + mx.toFixed(1) + ' ' + my.toFixed(1);
            var arw = svgNode('path', { d: d, 'class': 'ink thin', pathLength: 100 });
            arw.style.animationDelay = '460ms';
            draw.appendChild(arw);
            var tip = svgNode('path', { d: 'M' + (mx - 4.5).toFixed(1) + ' ' + (my - 6).toFixed(1) + ' L' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' L' + (mx + 4.5).toFixed(1) + ' ' + (my - 6).toFixed(1), 'class': 'ink thin', pathLength: 100 });
            tip.style.animationDelay = '620ms';
            draw.appendChild(tip);
          }
        }
      }
    }
  }
  function redrawSoon(card) {
    requestAnimationFrame(function () { drawDiagram(card); });
    setTimeout(function () { drawDiagram(card); }, 120);
    setTimeout(function () { drawDiagram(card); }, 480);
  }

  // كارت الملف: بيظهر بعد الرفع وفيه زرار "اشرح" واضح
  function buildFileCard(msg) {
    var card = el('div', 'file-card');
    var ic = el('div', 'file-ic');
    ic.innerHTML = '<svg viewBox="0 0 24 24" class="ico"><use href="#i-clip"></use></svg>';
    var info = el('div', 'file-info');
    info.appendChild(el('div', 'file-name', msg.fileName || 'محاضرة'));
    info.appendChild(el('div', 'file-sub', (msg.pageCount || 0) + ' صفحة · جاهزة للشرح'));
    card.appendChild(ic);
    card.appendChild(info);

    var pages = msg.pageCount || 0;
    var cur = msg.page || 1;
    if (pages > 1) {
      var chips = el('div', 'file-pages');
      for (var i = 1; i <= Math.min(pages, 20); i++) {
        (function (n) {
          var b = el('button', 'file-chip' + (n === cur ? ' is-on' : ''), String(n));
          b.type = 'button';
          b.addEventListener('click', function () {
            msg.page = n;
            var all = chips.querySelectorAll('.file-chip');
            for (var k = 0; k < all.length; k++) { all[k].classList.toggle('is-on', Number(all[k].textContent) === n); }
            lab.textContent = 'اشرح صفحة ' + n;
          });
          chips.appendChild(b);
        })(i);
      }
      card.appendChild(chips);
    }

    var lab = el('button', 'file-go');
    lab.type = 'button';
    lab.textContent = pages > 1 ? ('اشرح صفحة ' + cur) : 'اشرح';
    lab.addEventListener('click', function () {
      if (state.busy) { toast('استنى الشرح اللى شغال يخلص.'); return; }
      lab.disabled = true;
      lab.textContent = 'بجهز…';
      ensurePdf(msg).then(function (ok) {
        lab.disabled = false;
        lab.textContent = pages > 1 ? ('اشرح صفحة ' + (msg.page || 1)) : 'اشرح';
        if (!ok) { return; }
        startBoardForPage(msg.page || 1);
      });
    });
    card.appendChild(lab);
    return card;
  }

  // بنتأكد إن صفحات الملف موجودة فى الذاكرة، ولو لأ بنجيبها من المكتبة
  function ensurePdf(msg) {
    if (state.doc && state.pages && state.pages.length) { return Promise.resolve(true); }
    var lid = msg.lectureId || state.lectureId;
    if (!lid) { toast('الملف ده مش محفوظ. ارفعه تانى.'); return Promise.resolve(false); }
    return lectureGet(lid).then(function (rec) {
      if (!rec || !rec.bytes) { toast('مش لاقى الملف على الجهاز.'); return false; }
      state.lectureId = rec.id;
      return openPdf(rec.bytes).then(function (doc) {
        state.doc = doc;
        state.fileName = rec.fileName || rec.title || msg.fileName;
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
        return chain.then(function () { return true; });
      });
    }).catch(function () { toast('مش قادر أفتح الملف.'); return false; });
  }

  function buildBoardCard(msg) {
    var card = el('div', 'board-card');
    card._msg = msg;
    card._zoom = { s: 1 };
    card._map = null;
    var head = el('div', 'bc-head');
    head.appendChild(el('span', 'bc-label', msg.label || 'سبورة'));
    card.appendChild(head);

    if (msg.status === 'loading') {
      var wait = el('div', 'bc-note');
      wait.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
      card.appendChild(wait);
      var noteL = el('p', 'bc-note', 'بجهز السبورة من الصفحة…');
      card.appendChild(noteL);
      return card;
    }
    if (msg.status === 'error') {
      card.appendChild(el('p', 'bc-note', msg.error || 'حصلت مشكلة.'));
      if (msg.detail) {
        var det = el('p', 'bc-detail', msg.detail);
        det.setAttribute('dir', 'ltr');
        card.appendChild(det);
      }
      var chain = (msg.chain && msg.chain.length) ? msg.chain : [];
      if (chain.length) {
        var last = chain[chain.length - 1];
        var chainLine = el('p', 'bc-chain', 'آخر محاولة: ' + (last.model || '?') + ' · ' + (last.detail || ''));
        chainLine.setAttribute('dir', 'ltr');
        card.appendChild(chainLine);
        // لو كل المحاولات رجعت نفس 400، المشكلة فى المفتاح نفسه: لازم طريق خروج
        var same = chain.length >= 2;
        var st0 = null;
        for (var ci = 0; ci < chain.length; ci++) {
          var sti = String(chain[ci].status || '');
          if (st0 === null) { st0 = sti; }
          else if (sti !== st0) { same = false; }
        }
        if (same && st0 === '400') {
          var hintRow = el('div', 'bc-hint');
          hintRow.appendChild(el('span', 'bc-hint-t', 'المفتاح نفسه بيرفض الطلب — افتح الإعدادات وجرب مفتاح تانى'));
          var goSet = el('button', 'btn btn-primary bc-hint-b', 'الإعدادات');
          goSet.type = 'button';
          goSet.addEventListener('click', function () {
            var sb = $('btn-settings');
            if (sb) { sb.click(); }
          });
          hintRow.appendChild(goSet);
          card.appendChild(hintRow);
        }
      }
      var retry = el('button', 'bc-next', 'جرّب تانى');
      retry.type = 'button';
      retry.addEventListener('click', function () { startBoardForPage(msg.pageNum); });
      var f0 = el('div', 'bc-foot');
      f0.appendChild(retry);
      card.appendChild(f0);
      return card;
    }

    // الشاشة المقسومة: الصفحة فوق (أو شمال) واللوح الأسود تحت (أو يمين)
    var split = el('div', 'bc-split');
    var isTopic = (msg.mode === 'topic');
    var pagePane = el('div', 'bc-pane bc-pane-page');
    var stage = el('div', 'bc-stage');
    var inner = el('div', 'bc-inner');
    var img = document.createElement('img');
    img.alt = 'صفحة المحاضرة';
    if (!isTopic) { img.src = msg.pageImage || './demo-page.png'; }
    inner.appendChild(img);
    var layer = el('div', 'hl-layer');
    inner.appendChild(layer);
    stage.appendChild(inner);
    pagePane.appendChild(stage);
    if (isTopic) { split.classList.add('is-topic'); }

    var gutter = el('div', 'bc-gutter');
    gutter.setAttribute('role', 'separator');
    gutter.setAttribute('aria-label', 'اسحب لتوسيع الصفحة أو اللوح');

    var boardPane = el('div', 'bc-pane bc-pane-board');
    var zoomWrap = el('div', 'bc-zoomwrap');
    var zoom = el('div', 'bc-zoom');
    var draw = svgNode('svg', { 'class': 'bc-draw' });
    var quote = el('p', 'bc-quote');
    var term = el('p', 'bc-term');
    var ar = el('p', 'bc-ar');
    var ex = el('div', 'bc-explain');
    var exBox = el('div', 'bc-ex');
    exBox.appendChild(el('span', 'lbl', 'مثال'));
    var pre = document.createElement('pre');
    exBox.appendChild(pre);
    var exNote = el('p', 'note');
    exBox.appendChild(exNote);
    ex.appendChild(exBox);
    zoom.appendChild(draw);
    if (msg.lesson && msg.lesson.steps && msg.lesson.steps.length) {
      try {
        card._map = buildMap(msg);
        zoom.appendChild(card._map);
      } catch (eMap) { card._map = null; }
    }
    zoom.appendChild(quote);
    quote.hidden = true;
    quote.style.display = 'none';
    zoom.appendChild(ar);
    zoom.appendChild(term);
    zoom.appendChild(ex);
    zoomWrap.appendChild(zoom);

    var ctl = el('div', 'bc-zoomctl');
    var zOut = el('button', 'bc-zbtn', '−');
    zOut.type = 'button'; zOut.setAttribute('aria-label', 'تصغير');
    var zLvl = el('span', 'bc-zlvl', '100%');
    var zIn = el('button', 'bc-zbtn', '+');
    zIn.type = 'button'; zIn.setAttribute('aria-label', 'تكبير');
    var zReset = el('button', 'bc-zbtn', '⟲');
    zReset.type = 'button'; zReset.setAttribute('aria-label', 'رجّع الحجم');
    ctl.appendChild(zOut); ctl.appendChild(zLvl); ctl.appendChild(zIn); ctl.appendChild(zReset);
    ctl.appendChild(el('span', 'bc-zhint', 'قرّب بإصبعين أو اسحب'));
    boardPane.appendChild(zoomWrap);
    boardPane.appendChild(ctl);

    if (!isTopic) {
      split.appendChild(pagePane);
      split.appendChild(gutter);
    }
    split.appendChild(boardPane);
    card.appendChild(split);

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
    count.hidden = true;
    var next = el('button', 'bc-next bc-next-ico');
    next.type = 'button';
    next.setAttribute('aria-label', 'الخطوة اللى بعدها');
    next.innerHTML = '<svg class="ico"><use href="#i-back"></use></svg>';
    foot.appendChild(vbtn);
    foot.appendChild(micBtn);
    foot.appendChild(count);
    foot.appendChild(next);
    card.appendChild(foot);

    var vnote = el('p', 'bc-note');
    vnote.hidden = true;
    vnote.textContent = VOICE_LINE;
    card.appendChild(vnote);

    var done = el('p', 'bc-done');
    done.hidden = true;
    card.appendChild(done);

    card._ui = {
      split: split, pagePane: pagePane, boardPane: boardPane, zoomWrap: zoomWrap, zoom: zoom, draw: draw,
      stage: stage, inner: inner, img: img, layer: layer, quote: quote, term: term, ar: ar,
      pre: pre, exNote: exNote, exBox: exBox, vbtn: vbtn, micBtn: micBtn, count: count, next: next,
      done: done, note: vnote, gutter: gutter, zLvl: zLvl, zIn: zIn, zOut: zOut, zReset: zReset
    };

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

    wireZoom(card);
    wireGutter(card);
    applyZoom(card);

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
    // ملاحظة الصوت بتظهر بس لما هو يدوس بنفسه، مش على التشغيل التلقائى
    detectVoice();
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

    // السطر المكبّر من الصفحة (فوق اللوح الأسود)
    var line = step.anchor || step.english || '';
    ui.quote.textContent = line;
    ui.quote.hidden = !line;

    ui.term.textContent = step.term || '';
    ui.exBox.hidden = !step.example;
    renderExample(ui.pre, step.example || '');
    ui.exNote.textContent = step.exampleAr || '';
    ui.next.hidden = (idx >= steps.length - 1);
    ui.done.hidden = true;
    try { if (card._map) { mapPen(card._map, idx); } } catch (eM) {}

    // جملة جملة: الكتابة والكلام بيبدأوا مع بعض، والجملة اللى بعدها مش بتبدأ
    // غير لما كتابة الجملة دى وكلامها يخلصوا. مفيش كلام بيتقطع.
    var fullText = String(step.arabic || '');
    var chunks = splitChunks(fullText);
    var autoSpeak = false;
    var cur = -1, wDoneCur = false, sDoneCur = false;
    var finished = false, advanced = false;
    function finishStep() {
      if (advanced || !autoSpeak) { return; }
      advanced = true;
      setVoiceBtn(ui, 'idle');
      autoNext(card);
    }
    function startSentence(i) {
      wDoneCur = false; sDoneCur = false;
      if (!autoSpeak || !state.voiceOn) { sDoneCur = true; return; }
      say(chunks[i].text, function () {
        sDoneCur = true;
        if (wDoneCur) { nextSentence(); }
      });
      // نجهّز صوت الجملة اللى جاية واحنا فى دى
      if (chunks[i + 1] && chunks[i + 1].text) { prefetchSentence(chunks[i + 1].text); }
    }
    function nextSentence() {
      if (cur >= chunks.length - 1) {
        if (finished) { return; }
        finished = true;
        finishStep();
        return;
      }
      cur++;
      startSentence(cur);
      A.writer.resume();
    }
    function onTick(k) {
      if (cur < 0) { cur = 0; startSentence(0); }
      if (cur < 0 || cur >= chunks.length) { return; }
      var endCur = chunks[cur].start + chunks[cur].text.length;
      if (!wDoneCur && k >= endCur) {
        wDoneCur = true;
        if (sDoneCur) { nextSentence(); }
        else { A.writer.pause(); }
      }
    }

    // الصفحة تتحرك للسطر
    var first = msg.rects && msg.rects[idx] && msg.rects[idx][0];
    if (first) {
      var p = boardRect(ui, first);
      var target = ui.inner.offsetTop + p.y - (ui.stage.clientHeight / 2) + (p.h / 2);
      var max = ui.stage.scrollHeight - ui.stage.clientHeight;
      target = Math.max(0, Math.min(max, target));
      if (ui.stage.scrollTo) { ui.stage.scrollTo({ top: target, behavior: 'smooth' }); }
      else { ui.stage.scrollTop = target; }
    }

    // الصوت: بيشتغل لوحده أول ما الخطوة تظهر (لو AUTOPLAY_VOICE مفتوح)
    var text = String(step.arabic || '') + (step.exampleAr ? ' ' + step.exampleAr : '');
    var prob = voiceProblem();
    var auto = AUTOPLAY_VOICE && (speakFirst !== false) && state.voiceOn && !prob;
    // نوقف أى كلام شغال قبل ما نبدأ، عشان مايتكلموش مع بعض
    try { stopSpeech(); } catch (eS) {}
    try { stopCloud(); } catch (eC) {}
    autoSpeak = !!auto;
    if (auto) { setVoiceBtn(ui, 'speaking'); } else { setVoiceBtn(ui, 'idle'); }
    A.writer.start(ui.ar, fullText, onTick);

    // القلم بيرسم على اللوح بعد ما المحتوى يستقر
    redrawSoon(card);
  }

  function autoNext(card) {
    var msg = card._msg;
    if (!msg || !msg.lesson) { return; }
    var idx = activeStepIndex(card);
    if (idx >= msg.lesson.steps.length - 1) { return; }
    setTimeout(function () {
      if (activeBoard && activeBoard.card === card && activeStepIndex(card) === idx) {
        showBoardStep(card, idx + 1, true);
      }
    }, 1100);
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
    var text = String(step.arabic || '') + (step.exampleAr ? ' ' + step.exampleAr : '');
    var prob = voiceProblem();
    if (prob) { showVoiceNote(card); setVoiceBtn(ui, 'idle'); toast(VOICE_LINE); return; }
    if (voice.state === 'speaking') {
      if (voice.engine === 'browser') {
        try { window.speechSynthesis.pause(); } catch (e) {}
        voice.state = 'paused';
      } else {
        stopSpeech();
      }
      A.writer.pause();
      setVoiceBtn(ui, 'idle');
      return;
    }
    if (voice.state === 'paused' && voice.engine === 'browser') {
      try { window.speechSynthesis.resume(); } catch (e) {}
      voice.state = 'speaking';
      A.writer.resume();
      setVoiceBtn(ui, 'speaking');
      return;
    }
    // هو داس بنفسه: نكتب من الأول، ونتكلم جملة جملة مع الكتابة
    var manualChunks = splitChunks(String(step.arabic || ''));
    var manualEnds = [];
    for (var mi = 0; mi < manualChunks.length; mi++) { manualEnds.push(manualChunks[mi].start + manualChunks[mi].text.length); }
    var mStarted = -1, mNone = false, mWritingDone = false, mSpeechDone = false, mAdvanced = false;
    setVoiceBtn(ui, 'speaking');
    function mMaybeAdvance() {
      if (mAdvanced || !mWritingDone || !mSpeechDone) { return; }
      mAdvanced = true;
      setVoiceBtn(ui, 'idle');
      autoNext(card);
    }
    A.writer.start(ui.ar, String(step.arabic || ''), function (k) {
      if (k >= String(step.arabic || '').length) { mWritingDone = true; mMaybeAdvance(); }
      for (var mi2 = mStarted + 1; mi2 < manualChunks.length; mi2++) {
        if (k < manualChunks[mi2].start) { break; }
        mStarted = mi2;
        (function (idx) {
          say(manualChunks[idx].text, function () {
            if (idx === manualChunks.length - 1) { mSpeechDone = true; mMaybeAdvance(); }
          }).then(function (src) {
            if (src === 'none' && !mNone) {
              mNone = true;
              setVoiceBtn(ui, 'idle');
              showVoiceNote(card);
              toast(VOICE_LINE);
            } else if (src === 'device') {
              toast('الصوت من الجهاز');
            }
          });
        })(mi2);
      }
    });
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
    $('btn-new-chat').addEventListener('click', function () {
      if (state.mode === 'board') { pickFile(); return; }
      newChat();
    });

    // الوضعين: محادثة (كلام بس، من غير ملف) وسبورة (صفحة محاضرة على اللوح)
    var MODE = 'chat';
    state.mode = 'chat';
    function setMode(m) {
      MODE = (m === 'board') ? 'board' : 'chat';
      try { state.mode = MODE; } catch (e) {}
      var c = $('mode-chat'), b = $('mode-board');
      if (c && b) {
        c.classList.toggle('is-on', MODE === 'chat');
        b.classList.toggle('is-on', MODE === 'board');
        c.setAttribute('aria-selected', MODE === 'chat' ? 'true' : 'false');
        b.setAttribute('aria-selected', MODE === 'board' ? 'true' : 'false');
      }
      var nb = $('btn-new-chat');
      if (nb) { nb.querySelector('span').textContent = MODE === 'board' ? 'ارفع صفحة محاضرة' : 'محادثة جديدة'; }
      try { state.mode = MODE; } catch (e2) {}
      try { placeComposer(!$('screen-home').hidden ? 'screen-home' : 'screen-chat'); } catch (e3) {}
    }
    if ($('mode-chat')) {
      $('mode-chat').addEventListener('click', function () { setMode('chat'); });
      $('mode-board').addEventListener('click', function () { setMode('board'); });
      setMode('chat');
    }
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

    $('btn-voice-test').addEventListener('click', function () {
      var st = $('set-voice-status');
      st.className = 'status';
      st.textContent = 'بجرّب...';
      speakSmart('أهلاً، أنا فهمنى. هشرحلك الدرس خطوة خطوة.', function () {}, function () {}).then(function (src) {
        var msg = '', ok = true;
        if (src === 'cloud' || src === 'cache') { msg = 'الصوت شغال · صوت جيمينى'; }
        else if (src === 'device') { msg = 'الصوت شغال · صوت الجهاز'; }
        else {
          ok = false;
          var prob = voiceProblem();
          msg = (prob === 'novoice') ? 'ميفيش صوت عربى متسطب على الجهاز' : 'الصوت مش متاح';
        }
        st.textContent = msg;
        st.className = 'status ' + (ok ? 'ok' : 'bad');
      });
    });

    // اختيار صوت الشرح + عيّنة
    var vsel = $('set-tts-voice');
    TTS_VOICES.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v;
      o.textContent = v;
      vsel.appendChild(o);
    });
    vsel.value = ttsVoiceName();
    vsel.addEventListener('change', function () {
      state.ttsVoice = vsel.value;
      put('fahhemni.ttsVoice', vsel.value);
      resetVoiceSession('voice-changed');   // صوت جديد: قرار جديد
    });
    $('btn-tts-preview').addEventListener('click', function () {
      var st = $('set-voice-status');
      st.className = 'status';
      st.textContent = 'بسمعك العيّنة...';
      speakSmart('أهلاً بيك. أنا فهمنى، وهشرحلك المحاضرة بالراحة.', function () {}, function () {}).then(function (src) {
        if (src === 'none') { st.textContent = 'الصوت مش متاح'; st.className = 'status bad'; }
        else { st.textContent = 'دى عيّنة من صوت ' + ttsVoiceName(); st.className = 'status ok'; }
      });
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
        if (names.length) {
          sel.value = names.indexOf(getModel()) !== -1 ? getModel() : (pickBestModel(names) || names[0]);
          store('modelAuto', sel.value);
        }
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

    if ($('btn-welcome-start')) {
      $('btn-welcome-start').addEventListener('click', function () { showSignin('signup'); });
      $('btn-signin-back').addEventListener('click', function () { showWelcome(); });
      $('btn-auth-go').addEventListener('click', doAuth);
      $('tab-signup').addEventListener('click', function () { setAuthMode('signup'); });
      $('tab-login').addEventListener('click', function () { setAuthMode('login'); });
      $('su-email').addEventListener('keydown', function (e) { if (e.key === 'Enter') { $('su-pass').focus(); } });
      $('su-pass').addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') { return; }
        if (authMode === 'signup') { $('su-pass2').focus(); } else { doAuth(); }
      });
      $('su-pass2').addEventListener('keydown', function (e) { if (e.key === 'Enter') { doAuth(); } });
    }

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

    if (browserReady()) {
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
    var onHome = !$('screen-home').hidden;
    input.value = '';
    input.style.height = 'auto';
    $('btn-send').disabled = true;
    // من الرئيسية: لو مفيش محادثة مفتوحة، نعمل واحدة الأول عشان الرسالة متضيعش
    if (onHome && !currentChat()) { newChat(); }
    else if (onHome) { show('screen-chat'); }
    sendText(text, onHome);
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
      var first = getModel();
      function attempt(modelName) {
        return fetch(API_BASE + '/models/' + encodeURIComponent(modelName) + ':generateContent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify(body),
          signal: ctrl.signal
        });
      }
      return attempt(first).then(function (res) {
        return readJson(res).then(function (d) {
          if (res.ok) { return collectText(d).trim(); }
          if (!needsModelFallback(res.status, JSON.stringify(d))) { throw apiError(res, d); }
          var fb = fallbackModel(first);
          if (!fb) { throw apiError(res, d); }
          store(K.model, fb);
          return attempt(fb).then(function (res2) {
            return readJson(res2).then(function (d2) {
              if (!res2.ok) { throw apiError(res2, d2); }
              return collectText(d2).trim();
            });
          });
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
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function (reg) {
        try { reg.update(); } catch (e) {}
        // بنسأل عن نسخة جديدة كل شوية، وكل ما ترجع للتاب
        setInterval(function () { try { reg.update(); } catch (e2) {} }, 60000);
        document.addEventListener('visibilitychange', function () {
          if (!document.hidden) { try { reg.update(); } catch (e3) {} }
        });
      }).catch(function () { /* مش مشكلة */ });

      // أول ما نسخة جديدة تاخد التحكم، بنعمل reload مرة واحدة بس
      var reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (reloaded) { return; }
        reloaded = true;
        var flag = '';
        try { flag = sessionStorage.getItem('fh.sw.reloaded') || ''; } catch (e4) { flag = ''; }
        if (flag === '1') { return; }
        try { sessionStorage.setItem('fh.sw.reloaded', '1'); } catch (e5) {}
        window.location.reload();
      });
    });
  }

  // ---------- البداية ----------
  function stampBuild() {
    try {
      var a = document.getElementById('build-stamp-home');
      var b = document.getElementById('build-stamp-settings');
      var c = document.getElementById('build-stamp-settings-head');
      if (a) { a.textContent = BUILD; }
      if (b) { b.textContent = BUILD; }
      if (c) { c.textContent = BUILD; }
    } catch (e) {}
  }

  function init() {
    var sid = currentSessionId();
    state.user = sid ? findAccount(sid) : null;
    state.theme = load(K.theme) === 'dark' ? 'dark' : 'light';
    state.voiceOn = load(K.voice) !== '0';
    applyTheme(state.theme);
    loadChats();
    renderHome();
    wire();
    wireInstall();
    wireServiceWorker();
    stampBuild();
    var hasKey = !!getKey();
    var onboarded = load(K.onboarded) === '1';
    var last = load(K.lastChat);
    var lastChat = state.chats.filter(function (c) { return c.id === last; })[0];
    if (!state.user) { showWelcome(); }
    else if (!hasKey && !onboarded) { showOnboarding(); }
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
