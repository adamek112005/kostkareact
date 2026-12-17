import { defineConfig } from 'vite';
import { cpSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';

const nativeBuild = process.env.CUBE_ANDROID === '1';
const publicRoot = resolve('public');

export default defineConfig({
  base: nativeBuild ? './' : '/kostkareact/',
  // The download directory contains an APK. Embedding it inside the next APK
  // wastes space and causes each generation to carry an old copy of itself.
  publicDir: nativeBuild ? false : 'public',
  plugins: nativeBuild ? [{
    name: 'copy-native-public-assets',
    closeBundle() {
      cpSync(publicRoot, resolve('dist'), { recursive: true, filter: source => relative(publicRoot, source).split(sep)[0] !== 'downloads' });
    },
  }] : [],
  esbuild: { jsx: 'automatic' },
});
