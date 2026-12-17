import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.CUBE_ANDROID === '1' ? './' : '/kostkareact/',
  esbuild: { jsx: 'automatic' },
});
