import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Serve `/resources/` and `/blogs/` directory indexes cleanly in dev & preview to match GitHub Pages / Cloudflare static assets. */
function staticDirectoryIndexPlugin(): Plugin {
  const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
    if (req.url) {
      const qIdx = req.url.indexOf('?');
      const pathname = qIdx >= 0 ? req.url.slice(0, qIdx) : req.url;
      const qs = qIdx >= 0 ? req.url.slice(qIdx) : '';
      if (/^\/(?:resources|blogs)(?:\/[^.]+)?\/?$/.test(pathname)) {
        const clean = pathname.endsWith('/') ? pathname : `${pathname}/`;
        req.url = `${clean}index.html${qs}`;
      }
    }
    next();
  };
  return {
    name: 'static-directory-index',
    configureServer(server) {
      server.middlewares.use(rewrite);
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), staticDirectoryIndexPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  build: {
    target: 'esnext',
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'vendor-three';
          if (id.includes('node_modules/pdfjs-dist')) return 'vendor-pdf';
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) {
            return 'vendor-react';
          }
        },
      },
    },
  },
});
