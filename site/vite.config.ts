import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// With these two the page is "cross-origin isolated", which lets the speech model use several processor cores.
// The live site needs the same two headers from its host.
const isolation = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // `@/` is the site folder (the interface parts live in site/components).
  resolve: { alias: { '@': __dirname } },
  // The code lives one folder up, in src/.
  server: { fs: { allow: [resolve(__dirname, '..')] }, headers: isolation },
  preview: { headers: isolation },
  // Made ready when the server starts. Found later, Vite would reload the page in the middle of an export.
  optimizeDeps: { include: ['mediabunny', 'chirpling', '@huggingface/transformers', 'radix-ui', 'lucide-react', 'class-variance-authority', 'clsx', 'tailwind-merge'] },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: { input: { main: resolve(__dirname, 'index.html') } },
  },
  worker: { format: 'es' },
});
