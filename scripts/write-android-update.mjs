import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { APP_PACKAGE, SIGNING_CERT_SHA256, UPDATE_APK_URL } from '../src/domain/appUpdates.js';

const versionCode = Number(process.env.CUBE_ANDROID_VERSION_CODE);
if (!Number.isSafeInteger(versionCode) || versionCode < 2 || versionCode > 2100000000) throw new Error('Invalid Android version code');
const apk = await readFile('dist/downloads/Cubert-test.apk');
const metadata = { versionCode, versionName: `1.0.${versionCode}`, packageName: APP_PACKAGE, certificateSha256: SIGNING_CERT_SHA256, apkUrl: UPDATE_APK_URL, sha256: createHash('sha256').update(apk).digest('hex') };
await mkdir('dist/updates', { recursive: true });
await writeFile('dist/updates/android.json', `${JSON.stringify(metadata, null, 2)}\n`);
