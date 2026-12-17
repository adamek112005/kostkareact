# Android build

The Android version uses Capacitor and a native BLE bridge. The APK is a test build: connection and move timing still need verification on a physical cube.

Requirements: Node.js 24 or newer, JDK 21, Android SDK Platform 37 and the Android build tools. Keep the existing application ID and signing key for updates that preserve Android app data.

```powershell
npm ci
$env:CUBE_ANDROID = '1'
npm run build
npx cap sync android
Push-Location android
.\gradlew.bat assembleDebug
Pop-Location
```

The output is `android/app/build/outputs/apk/debug/app-debug.apk`. The debug signing key is local to the build machine; do not commit signing keys. The Android app has separate local storage from the web app, so move existing results with the JSON backup export and import.

`src/native/bluetoothShim.js` is based on the Web Bluetooth shim from `@capgo/capacitor-bluetooth-low-energy` and includes native device selection, advertisement forwarding, and GATT serialization. The upstream MPL 2.0 license is included in `src/native/BLUETOOTH_SHIM_LICENSE.txt`.
