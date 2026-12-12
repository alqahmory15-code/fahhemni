# Android wrapper (source of the APKs)

`fahhemni-android-wrapper.zip` is the complete wrapper project that builds the Android app: manifest, MainActivity, TtsBridge (native Arabic TTS), CaptureProvider (camera capture), res/, debug.keystore, build.sh and BUILD-NOTES.md.

Build: unzip, then `cd fahhemni-android && VERSION_CODE=23 VERSION_NAME=3.2 ./build.sh`.
To ship a new web build, replace `assets/fahhemni/` with the new tree (drop generator.html, README.md, android-webview.md) before building.

Toolchain is fetched with curl (Temurin JDK 17, build-tools 34.0.0, platform-35 android.jar); no Android SDK install needed. Keep debug.keystore or the APK will not install over the previous one.
