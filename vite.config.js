import { offlineApp } from './scripts/offline.mjs';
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
    writeBundle({ dir }) {
      cpSync(publicRoot, resolve(dir), { recursive: true, filter: source => relative(publicRoot, source).split(sep)[0] !== 'downloads' });
    },
  }] : [offlineApp()],
  build: {
    rollupOptions: { output: { manualChunks(id) {
      if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react-core';
    } } },
  },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['cubing'] },
  esbuild: { jsx: 'automatic' },
});
