import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = dirname(fileURLToPath(import.meta.url));

/*
 * The package build: the core in `src/` as one ES module in `dist/`, without the site.
 * What the package depends on (the mascot drawer, the video writer) stays outside the file.
 * The typeface the looks are drawn in goes along, with its licence.
 */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    minify: false,
    sourcemap: true,
    lib: { entry: join(root, 'src/index.ts'), formats: ['es'], fileName: 'index' },
    rollupOptions: { external: ['chirpling', 'mediabunny'] },
  },
  plugins: [
    {
      name: 'fonts',
      closeBundle() {
        mkdirSync(join(root, 'dist/fonts'), { recursive: true });
        for (const name of ['space-grotesk.woff2', 'space-grotesk-LICENSE.txt']) copyFileSync(join(root, 'site/public/fonts', name), join(root, 'dist/fonts', name));
      },
    },
  ],
});
