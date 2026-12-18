import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { type Plugin, defineConfig } from 'vite';

/** Preload the Latin subset of the UI font so text renders in it on first paint more often. */
function preloadLatinFont(): Plugin {
  return {
    name: 'slotwise:preload-latin-font',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const font = Object.keys(ctx.bundle ?? {}).find((f) => /plus-jakarta-sans-latin-wght-normal-.*\.woff2$/.test(f));
        if (!font) return [];
        return [{ tag: 'link', attrs: { rel: 'preload', href: `/${font}`, as: 'font', type: 'font/woff2', crossorigin: '' }, injectTo: 'head-prepend' }];
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), preloadLatinFont()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://localhost:3103', changeOrigin: false },
    },
  },
  preview: { port: 5173, strictPort: true },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    // Never inline assets as data: URIs; the Content-Security-Policy only allows same-origin fonts.
    assetsInlineLimit: 0,
  },
});
