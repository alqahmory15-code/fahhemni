/* فهمنى (Fahhemni) - نظام أكواد التفعيل (أوفلاين بالكامل)
   نفس الملف بيتحمّل فى التطبيق (index.html) وفى مولّد الأكواد (generator.html).
   الكود بيشيل: نسخة + تاريخ آخر الترم + رقم عشوائى + توقيع (checksum) من السر.

   تحذير مقصود: أى حد يفتح الملف ده يقدر يقرا SECRET ويولّد أكواد بنفسه.
   ده بداية بسيطة، مش حماية على نطاق واسع. التفاصيل فى README. */

(function (global) {
  'use strict';

  var ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // 32 حرف، بدون I L O U
  var SECRET = 'FAHHEMNI-2026-CHANGE-THIS-SECRET'; // غيّره قبل ما توزّع أكواد
  var VERSION = 1;
  var EPOCH_UTC = Date.UTC(2026, 0, 1);
  var DAY_MS = 86400000;
  var PAYLOAD_CHARS = 10; // 6 بايت = 48 بت
  var TAG_CHARS = 5;      // 3 بايت = 24 بت
  var CODE_CHARS = PAYLOAD_CHARS + TAG_CHARS;

  // ---------- SHA-256 (متزامن، بدون مكتبات) ----------
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function sha256(bytes) {
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var l = bytes.length;
    var k = (56 - ((l + 1) % 64) + 64) % 64;
    var total = l + 1 + k + 8;
    var m = new Uint8Array(total);
    m.set(bytes);
    m[l] = 0x80;
    var bitsHi = Math.floor(l / 536870912); // l*8 / 2^32
    var bitsLo = (l * 8) >>> 0;
    m[total - 8] = (bitsHi >>> 24) & 0xff;
    m[total - 7] = (bitsHi >>> 16) & 0xff;
    m[total - 6] = (bitsHi >>> 8) & 0xff;
    m[total - 5] = bitsHi & 0xff;
    m[total - 4] = (bitsLo >>> 24) & 0xff;
    m[total - 3] = (bitsLo >>> 16) & 0xff;
    m[total - 2] = (bitsLo >>> 8) & 0xff;
    m[total - 1] = bitsLo & 0xff;

    var w = new Int32Array(64);
    for (var off = 0; off < total; off += 64) {
      for (var i = 0; i < 16; i++) {
        var j = off + i * 4;
        w[i] = ((m[j] << 24) | (m[j + 1] << 16) | (m[j + 2] << 8) | m[j + 3]) | 0;
      }
      for (var i2 = 16; i2 < 64; i2++) {
        var s0 = rotr(w[i2 - 15], 7) ^ rotr(w[i2 - 15], 18) ^ (w[i2 - 15] >>> 3);
        var s1 = rotr(w[i2 - 2], 17) ^ rotr(w[i2 - 2], 19) ^ (w[i2 - 2] >>> 10);
        w[i2] = (w[i2 - 16] + s0 + w[i2 - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (var t = 0; t < 64; t++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var temp1 = (h + S1 + ch + K[t] + w[t]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = new Uint8Array(32);
    for (var i3 = 0; i3 < 8; i3++) {
      out[i3 * 4] = (H[i3] >>> 24) & 0xff;
      out[i3 * 4 + 1] = (H[i3] >>> 16) & 0xff;
      out[i3 * 4 + 2] = (H[i3] >>> 8) & 0xff;
      out[i3 * 4 + 3] = H[i3] & 0xff;
    }
    return out;
  }

  function utf8(str) {
    if (typeof TextEncoder !== 'undefined') { return new TextEncoder().encode(str); }
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) { out.push(c); }
      else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 63)); }
      else { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    }
    return new Uint8Array(out);
  }

  function hex(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) { s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16); }
    return s;
  }

  // ---------- base32 ----------
  function b32encode(bytes, chars) {
    var bits = 0, value = 0, out = '';
    for (var i = 0; i < bytes.length; i++) {
      value = (value << 8) | bytes[i];
      bits += 8;
      while (bits >= 5) {
        out += ALPHABET[(value >>> (bits - 5)) & 31];
        bits -= 5;
      }
    }
    if (bits > 0) { out += ALPHABET[(value << (5 - bits)) & 31]; }
    while (out.length < chars) { out += ALPHABET[0]; }
    return out.slice(0, chars);
  }

  function b32decode(str) {
    var bits = 0, value = 0, out = [];
    for (var i = 0; i < str.length; i++) {
      var idx = ALPHABET.indexOf(str[i]);
      if (idx < 0) { return null; }
      value = (value << 5) | idx;
      bits += 5;
      if (bits >= 8) {
        out.push((value >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    return new Uint8Array(out);
  }

  function normalize(code) {
    return String(code || '')
      .toUpperCase()
      .replace(/[^0-9A-Z]/g, '')
      .replace(/O/g, '0')
      .replace(/[IL]/g, '1');
  }

  function format(code) {
    var c = normalize(code);
    return [c.slice(0, 5), c.slice(5, 10), c.slice(10, 15)].filter(Boolean).join('-');
  }

  // ---------- تواريخ ----------
  function daysFromDate(date) {
    var utc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    return Math.round((utc - EPOCH_UTC) / DAY_MS);
  }

  function dateFromDays(days) {
    return new Date(EPOCH_UTC + days * DAY_MS);
  }

  function isoDate(d) {
    var m = d.getUTCMonth() + 1, day = d.getUTCDate();
    return d.getUTCFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  function todayDays() {
    var n = new Date();
    return daysFromDate(new Date(n.getFullYear(), n.getMonth(), n.getDate()));
  }

  // ---------- الكود نفسه ----------
  function tagFor(payload) {
    return sha256(utf8(SECRET + ':' + hex(payload))).slice(0, 3);
  }

  function generateCode(expiryDate, serialBytes) {
    var days = daysFromDate(expiryDate);
    if (days < 0 || days > 65535) { throw new Error('التاريخ بره المدى المسموح'); }
    var serial = serialBytes || randomBytes(3);
    var payload = new Uint8Array(6);
    payload[0] = VERSION;
    payload[1] = (days >> 8) & 0xff;
    payload[2] = days & 0xff;
    payload[3] = serial[0];
    payload[4] = serial[1];
    payload[5] = serial[2];
    return b32encode(payload, PAYLOAD_CHARS) + b32encode(tagFor(payload), TAG_CHARS);
  }

  function randomBytes(n) {
    var out = new Uint8Array(n);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(out);
    } else {
      for (var i = 0; i < n; i++) { out[i] = Math.floor(Math.random() * 256); }
    }
    return out;
  }

  function verifyCode(rawCode) {
    var code = normalize(rawCode);
    if (code.length !== CODE_CHARS) {
      return { ok: false, reason: 'format', message: 'الكود لازم يكون 15 حرف/رقم.' };
    }
    var payload = b32decode(code.slice(0, PAYLOAD_CHARS));
    var tag = b32decode(code.slice(PAYLOAD_CHARS));
    if (!payload || !tag || payload.length < 6 || tag.length < 3) {
      return { ok: false, reason: 'format', message: 'فيه حرف مش من حروف الكود.' };
    }
    var expect = tagFor(payload);
    var same = expect.length === tag.length;
    for (var i = 0; same && i < 3; i++) { if (expect[i] !== tag[i]) { same = false; } }
    if (!same) {
      return { ok: false, reason: 'checksum', message: 'الكود غلط. راجع الحروف وجرب تانى.' };
    }
    if (payload[0] !== VERSION) {
      return { ok: false, reason: 'version', message: 'الكود ده من نسخة قديمة مش مدعومة.' };
    }
    var days = (payload[1] << 8) | payload[2];
    var expiry = dateFromDays(days);
    if (days < todayDays()) {
      return { ok: false, reason: 'expired', expiry: isoDate(expiry), message: 'الكود ده انتهت صلاحيته (' + isoDate(expiry) + ').' };
    }
    return {
      ok: true,
      code: format(code),
      expiry: isoDate(expiry),
      daysLeft: days - todayDays(),
      serial: hex(payload.slice(3, 6))
    };
  }

  function fingerprint() {
    return hex(sha256(utf8(SECRET))).slice(0, 8);
  }

  var api = {
    SECRET_LEN: SECRET.length,
    CODE_CHARS: CODE_CHARS,
    generateCode: generateCode,
    verifyCode: verifyCode,
    normalize: normalize,
    format: format,
    fingerprint: fingerprint,
    isoDate: isoDate,
    daysFromDate: daysFromDate,
    sha256Hex: function (s) { return hex(sha256(utf8(s))); }
  };

  // لو عايز توقف طلب الكود (مثلاً فى المعرض)، خليها false
  global.SABOORA_REQUIRE_UNLOCK = true;

  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  global.FahhemniLicense = api;
})(typeof window !== 'undefined' ? window : this);
