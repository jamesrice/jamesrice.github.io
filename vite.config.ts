import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Serve `/resources/` -> `/resources/index.html` cleanly in dev & preview to match Cloudflare Workers Static Assets. */
function resourcesDirectoryIndexPlugin(): Plugin {
  const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
    if (req.url && /^\/resources\/?(?:\?|$)/.test(req.url)) {
      const qIdx = req.url.indexOf('?');
      const qs = qIdx >= 0 ? req.url.slice(qIdx) : '';
      req.url = `/resources/index.html${qs}`;
    }
    next();
  };
  return {
    name: 'resources-directory-index',
    configureServer(server) {
      server.middlewares.use(rewrite);
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), resourcesDirectoryIndexPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  build: {
    target: 'esnext',
    outDir: 'dist',
    sourcemap: false,
  },
});
