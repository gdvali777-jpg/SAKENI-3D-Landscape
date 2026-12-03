import { cpSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Second build only. Writes dist/google3d/ and does not empty dist/.
// Decoders are copied from the installed three package so the page can
// read Google's Draco / KTX2 tiles without a third-party CDN.
export default defineConfig({
  base: '/google3d/',
  publicDir: false,
  plugins: [
    {
      name: 'google3d-decoders',
      closeBundle() {
        const root = resolve('dist/google3d');
        renameSync(resolve(root, 'google3d.html'), resolve(root, 'index.html'));
        cpSync('node_modules/three/examples/jsm/libs/draco/gltf', resolve(root, 'draco'), { recursive: true });
        cpSync('node_modules/three/examples/jsm/libs/basis', resolve(root, 'basis'), { recursive: true });
      },
    },
  ],
  build: {
    outDir: 'dist/google3d',
    emptyOutDir: true,
    target: 'es2020',
    assetsInlineLimit: 0,
    sourcemap: false,
    rollupOptions: {
      input: { index: resolve('google3d.html') },
    },
  },
});
