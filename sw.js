/* فهمنى - service worker: بيخلى التطبيق يفتح من غير نت وبعد التثبيت.
   كل المسارات نسبية عشان يشتغل من GitHub Pages project path ومن أى فولدر. */
var VERSION = 'fahhemni-v3-13';
var SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './license.js',
  './demo-lesson.js',
  './demo-page.png',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './apple-touch-icon.png',
  './vendor/pdf.min.js',
  './vendor/pdf.worker.min.js',
  './vendor/fonts/fonts.css',
  './vendor/fonts/Cairo-400-6.woff2',
  './vendor/fonts/Cairo-400-8.woff2',
  './vendor/fonts/Cairo-600-600-ar.woff2',
  './vendor/fonts/Cairo-600-600-lat.woff2',
  './vendor/fonts/Cairo-700-11.woff2',
  './vendor/fonts/Cairo-700-9.woff2',
  './vendor/fonts/Marhey-ar.woff2',
  './vendor/fonts/Marhey-lat.woff2',
  './sample/lecture-sample.pdf'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(VERSION).then(function (cache) {
      // لو ملف واحد ناقص، التثبيت مايفشلش كله
      return Promise.all(SHELL.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () { return null; });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return (k === VERSION) ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') { return; }
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) { return; }   // سيرفرات جوجل مالهاش دعوة بالكاش

  // صفحات: نجيب من النت الأول عشان التحديثات توصل، ولو مفيش نت نرجع للكاش
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(VERSION).then(function (c) { c.put('./index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match('./index.html').then(function (hit) {
          return hit || caches.match('./');
        });
      })
    );
    return;
  }

  // ملفات: من الكاش فورًا، وبنحدّثها فى الخلفية
  event.respondWith(
    caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(VERSION).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});
