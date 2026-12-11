# تلفيف "فهمنى" (Fahhemni) كتطبيق أندرويد (WebView)

الموقع كله ملفات ثابتة (HTML/CSS/JS + خطوط + pdf.js محلى). مفيش build، ومفيش طلبات لسيرفر بتاعنا.
الطلبات الوحيدة على الشبكة هى نداء جيمينى وقت الوضع الحى.

## أسهل طريقة: حمّل الملفات جوه التطبيق

حط فولدر المشروع كامل فى `app/src/main/assets/fahhemni/`، وبعدين:

```java
WebView web = findViewById(R.id.web);
WebSettings s = web.getSettings();
s.setJavaScriptEnabled(true);
s.setDomStorageEnabled(true);        // مهم: المفتاح والدروس المحفوظة بتتخزن فى localStorage
s.setAllowFileAccess(true);          // لو هتفتح من file://
s.setAllowContentAccess(true);
web.setWebViewClient(new WebViewClient());
web.setWebChromeClient(new WebChromeClient() {
  // ده اللى بيخلى زرار "اختار ملف PDF" يفتح منتقى الملفات
  @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
    // شغّل Intent.ACTION_GET_CONTENT بـ "application/pdf" وارجع النتيجة لـ cb
    return true;
  }
});
web.loadUrl("file:///android_asset/fahhemni/index.html");
```

## الأنضف: WebViewAssetLoader

أندرويد بينصح بتحميل الملفات عبر `https://appassets.androidplatform.net/` بدل `file://`:

```java
web.setWebViewClient(new WebViewClientCompat() {
  private final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
      .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
      .build();
  @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
    return loader.shouldInterceptRequest(r.getUrl());
  }
});
web.loadUrl("https://appassets.androidplatform.net/assets/fahhemni/index.html");
```

الميزة: الـ Web Worker بتاع pdf.js بيشتغل عادى، و`localStorage` بيفضل ثابت لنفس الأصل.

## اللى لازم تعرفه

- **`INTERNET` permission** مطلوب للوضع الحى بس. الدرس الجاهز والدروس المحفوظة شغالة من غيره.
- **منتقى الملفات:** من غير `onShowFileChooser` الزرار مش هيفتح حاجة. فيه بديل جوه التطبيق أصلاً: تبويب "أو الصق نص".
- **`file://` والـ Worker:** كروم بيمنع الـ Worker من أصل `file://`. التطبيق بيتعامل مع ده لوحده (بيحمّل نسخة الـ fake worker ويقرا الـ PDF على الـ main thread). اتجرّب من `file://` وقرا الـ PDF تمام، بس `https://appassets...` أسرع وأنضف.
- **التنزيل:** زرار "نزّل الدرس" بيستخدم `Blob` + `a.download`. لو الـ WebView مش بيدعم التنزيل، التطبيق بيعرض النص فى مربع تنسخه منه (مش بيقف).
- **`localStorage`** لازم `setDomStorageEnabled(true)`، وإلا المفتاح والدروس المحفوظة وكود التفعيل مش هيتخزنوا (التطبيق بيكمل شغل، بس من غير حفظ).
- **كود التفعيل** بيتحقق منه أوفلاين فى `license.js`، فمحتاج JavaScript بس، مفيش نت. المولّد `generator.html` صفحة مستقلة تفتحها على اللابتوب.
- **مفيش Service Worker** ومفيش طلبات CDN، فمفيش حاجة تتعطل أوفلاين.
- **الشاشة:** الواجهة RTL، متظبطة للموبايل، وفيها `env(safe-area-inset-*)` للشاشات اللى فيها notch.

## لو حبيت تعمله APK جاهز من غير كود

أى أداة "website to APK" بتشتغل، بشرط تحط الملفات محلياً جوه التطبيق (مش تفتح لينك)، وتفعّل JavaScript و DOM Storage.
