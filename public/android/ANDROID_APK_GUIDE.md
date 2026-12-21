# SmartAttend — Android APK & Capacitor Wrapper Guide (Offline Scanning)

This guide packages the **SmartAttend Student App** into a signed Android APK using **Capacitor 6/7**, preserving offline face-liveness scanning, AES-GCM encrypted local storage (IndexedDB), campus GPS geofencing, and auto-sync when connectivity returns.

---

## 1. Prerequisites (Install Locally)
- **Node.js** 20+ and **npm** 10+
- **Java JDK** 17 or 21 (`JAVA_HOME` configured)
- **Android Studio** (Koala or newer) with **Android SDK Platform 35** & Build-Tools 35
- A physical Android device (recommended for front-camera liveness + real GPS geofence testing)

---

## 2. Included Config Files (Ready to Copy)
| File | Destination in Android Project | Purpose |
| --- | --- | --- |
| `capacitor.config.json` | Project root (already placed) | HTTPS scheme (`https://localhost`), splash `#0F172A`, WebView settings |
| `public/android/capacitor.config.ts` | Optional typed replacement for `.json` | Same config in TypeScript |
| `public/android/AndroidManifest.xml` | `android/app/src/main/AndroidManifest.xml` | Camera, Fine GPS, Network, Notifications, `usesCleartextTraffic=false`, `allowBackup=false` |
| `public/android/data_extraction_rules.xml` | `android/app/src/main/res/xml/data_extraction_rules.xml` | Blocks OS backup/transfer of biometric & session data (DPDP Act 2023) |
| `public/android/app-build.gradle` | `android/app/build.gradle` | `minSdk 24`, `targetSdk 35`, uncompressed ML assets, env-var release signing |
| `public/android/MainActivity.java` | `android/app/src/main/java/edu/smartattend/student/MainActivity.java` | Runtime permissions + grants camera/GPS only to `https://localhost` |
| `public/android/proguard-rules.pro` | `android/app/proguard-rules.pro` | Protects Capacitor bridge & WebChromeClient in R8 release builds |
| `public/android/capacitor-native-bridge.ts` | Optional `src/lib/capacitor-native-bridge.ts` | Hardware Device ID, Network, GPS & StatusBar helpers |

---

## 3. Step-by-Step Build Commands

```bash
# 1. Install Capacitor core, CLI, Android platform & recommended native plugins
npm install @capacitor/core @capacitor/android @capacitor/camera @capacitor/geolocation @capacitor/network @capacitor/device @capacitor/status-bar @capacitor/splash-screen
npm install -D @capacitor/cli @capacitor/assets

# 2. Build the production React + Vite bundle into /dist
npm run build

# 3. Generate the native Android project (reads root capacitor.config.json)
npx cap add android

# 4. Copy the hardened config templates from public/android/ into android/
cp public/android/AndroidManifest.xml android/app/src/main/AndroidManifest.xml
mkdir -p android/app/src/main/res/xml
cp public/android/data_extraction_rules.xml android/app/src/main/res/xml/data_extraction_rules.xml
cp public/android/app-build.gradle android/app/build.gradle
cp public/android/proguard-rules.pro android/app/proguard-rules.pro
mkdir -p android/app/src/main/java/edu/smartattend/student
cp public/android/MainActivity.java android/app/src/main/java/edu/smartattend/student/MainActivity.java

# 5. Generate Android adaptive icons from SmartAttend brand SVGs
mkdir -p resources
cp public/brand/smartattend-app-icon-1024.svg resources/icon.svg
cp public/brand/smartattend-android-adaptive-fg.svg resources/icon-foreground.svg
cp public/brand/smartattend-android-adaptive-bg.svg resources/icon-background.svg
npx capacitor-assets generate --android

# 6. Sync web bundle & plugins into Android project
npx cap sync android
```

### Build a Debug APK (Quick Device Install)
```bash
cd android
./gradlew assembleDebug
# Output APK: android/app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

### Build a Signed Release APK (Production Rollout)
```bash
# Generate keystore ONCE and store safely outside git
keytool -genkey -v -keystore smartattend-release.keystore \
  -alias smartattend -keyalg RSA -keysize 2048 -validity 10000

# Export signing env vars (never hardcode passwords in build.gradle!)
export SMARTATTEND_KEYSTORE_PATH="$(pwd)/smartattend-release.keystore"
export SMARTATTEND_KEYSTORE_PASSWORD="YOUR_KEYSTORE_PASSWORD"
export SMARTATTEND_KEY_ALIAS="smartattend"
export SMARTATTEND_KEY_PASSWORD="YOUR_KEY_PASSWORD"

cd android
./gradlew assembleRelease
# Output APK: android/app/build/outputs/apk/release/app-release.apk
```

---

## 4. How Offline Student Scanning Works Inside the APK
1. **Trusted HTTPS Origin (`https://localhost`)**: Capacitor serves `/dist` locally from the APK over HTTPS so **Web Crypto AES-GCM**, **IndexedDB**, **front camera (`getUserMedia`)**, and **GPS (`navigator.geolocation`)** all run with zero internet connection.
2. **Encrypted Scan Queue**: When the network drops, `offlineQueue.ts` encrypts the match result, original timestamp, GPS coordinates, distance, `device_id`, and `risk_score` inside IndexedDB (`smartattend_offline_vault`).
3. **Banner & Auto-Sync**: The student sees `"Offline: scans encrypted locally & will sync automatically"` with a pending counter. As soon as Wi-Fi or mobile data reconnects, pending scans auto-upload with duplicate prevention.
4. **24-Hour Expiry Rule**: Scans stored offline for longer than 24 hours are automatically flagged for teacher review rather than auto-accepted.
5. **Uncompressed ML Assets**: `aaptOptions { noCompress 'tflite', 'wasm', 'bin', ... }` ensures bundled MediaPipe/face-api model weights load quickly from disk without decompression overhead.

---

## 5. Firebase & Security Checklist Before Rollout
- **Firebase SHA-1 / SHA-256**: Add both Debug and Release keystore fingerprints to Firebase Console → Project Settings → Android App (`edu.smartattend.student`) if using Google Sign-In.
- **Keep `/staff` Web-Only**: Distribute the APK exclusively to students. Student accounts remain blocked from `/staff` by both route guards and Firestore/RLS policies.
- **Mock-Location Detection**: Enable Android's native `location.isMock()` check on API 31+ (or Play Integrity API) in addition to SmartAttend's accuracy/jump heuristics.
- **Zero Cloud Backup**: `allowBackup="false"` and `data_extraction_rules.xml` prevent OS backup of local biometric/session storage.

---

## 6. GitHub Actions Automated APK Build (Optional)
```yaml
name: Build SmartAttend Android APK
on: [workflow_dispatch]
jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - uses: actions/setup-java@v4
        with { distribution: temurin, java-version: 17 }
      - run: npm ci && npm run build
      - run: npx cap sync android
      - run: cd android && chmod +x gradlew && ./gradlew assembleDebug
      - uses: actions/upload-artifact@v4
        with:
          name: smartattend-student-debug-apk
          path: android/app/build/outputs/apk/debug/app-debug.apk
```
