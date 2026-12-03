import { mkdirSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Extra page only. Writes dist/real360/index.html and does not empty dist/.
// Same root base as the main site so panoramas load from /panos/.
export default defineConfig({
  base: '/',
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'es2020',
    assetsInlineLimit: 0,
    sourcemap: false,
    rollupOptions: {
      input: { real360: resolve('real360.html') },
    },
  },
  plugins: [
    {
      name: 'real360-index',
      closeBundle() {
        mkdirSync(resolve('dist/real360'), { recursive: true });
        renameSync(resolve('dist/real360.html'), resolve('dist/real360/index.html'));
      },
    },
  ],
});
