export const UPDATE_METADATA_URL = 'https://adamek112005.github.io/kostkareact/updates/android.json';
export const UPDATE_APK_URL = 'https://adamek112005.github.io/kostkareact/downloads/Cubert-test.apk';
export const APP_PACKAGE = 'pl.cubetimer.app';
export const SIGNING_CERT_SHA256 = 'a20efcef5aa4e2825bf51f94dc191d6d6bde15592e0b5734a02f8432a8652dcf';

export function parseAvailableUpdate(value, installedVersion) {
  if (!Number.isSafeInteger(installedVersion) || installedVersion < 1 || !value || typeof value !== 'object') return null;
  const { versionCode, versionName, packageName, certificateSha256, apkUrl, sha256 } = value;
  if (!Number.isSafeInteger(versionCode) || versionCode <= installedVersion || versionCode > 2100000000) return null;
  if (typeof versionName !== 'string' || !/^[a-zA-Z0-9._-]{1,32}$/.test(versionName)) return null;
  if (packageName !== APP_PACKAGE || certificateSha256 !== SIGNING_CERT_SHA256 || apkUrl !== UPDATE_APK_URL) return null;
  if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) return null;
  return { versionCode, versionName, apkUrl };
}
