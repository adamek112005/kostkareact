# Android build

The Android version uses Capacitor and a native BLE bridge. The APK is a test build: connection and move timing still need verification on a physical cube.

The postinstall script applies the local BLE compatibility changes to the pinned Capgo 9.0.0 Android source (MPL 2.0). Run `node scripts/patch-android-ble.mjs` before building if package scripts were disabled. Review this patch and the pinned smartcube driver adapter when upgrading either dependency. The latter uses the Gen3/4 decoder with a single serial queue in Cubert. Gen1 polling and Gen2 bundled deltas remain separate.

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

## Automatic test updates

For an upgrade test, set `CUBE_ANDROID_KEYSTORE` to the absolute path of the original signing keystore and build with `assembleRelease` in the Android directory. The resulting `app/build/outputs/apk/release/app-release.apk` must have the same certificate and a higher version code than the installed app. Export a JSON copy of all sessions before testing. Install over the existing app without uninstalling it or clearing its storage.

The Pages workflow builds a signed release APK on every push to `main`. It uses the repository Actions secret `CUBERT_ANDROID_SIGNING_KEY`, containing the base64-encoded **existing** debug keystore. The workflow rejects a missing key, a different signing certificate or a different app ID instead of publishing an incompatible update. The private key must never be committed, logged, or shared in chat. Anyone able to change workflows that access the secret can potentially misuse it; this is a test signing setup, not a production release key.

The workflow sets the same monotonically increasing version code for the Android build and the update checker, publishes the APK and a metadata file together, and checks their package and certificate before deployment. Android itself verifies the signing certificate when installing the APK. The application checks for updates while open and idle, and asks the user to download and approve installation; it cannot update silently. The first APK (version code 1) predates the checker, so it must be updated manually once. Switching to a new release key later cannot update the existing debug APK directly: export and verify a JSON backup before uninstalling it.

For a local test build with a chosen version, set both `CUBE_ANDROID_VERSION_CODE` and `VITE_ANDROID_VERSION_CODE` to the same positive integer before running the build commands above. Keep the existing package ID and signing key; never replace the debug keystore with a newly generated one if you want to install over the currently installed test APK.

`src/native/bluetoothShim.js` is based on the Web Bluetooth shim from `@capgo/capacitor-bluetooth-low-energy` and includes native device selection, advertisement forwarding, and GATT serialization. The upstream MPL 2.0 license is included in `src/native/BLUETOOTH_SHIM_LICENSE.txt`.
