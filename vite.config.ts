import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const ROOT_DIR = import.meta.dirname;
const SINGLE_BUNDLE = process.env.VITE_SINGLE_BUNDLE === '1';

export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  plugins: [
    react(),
    tailwindcss(),
    ...(!SINGLE_BUNDLE
      ? [
          VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'],
            manifest: {
              id: './',
              name: 'Dera Shanwari Admin',
              short_name: 'Dera Admin',
              description: 'Restaurant management, POS, KDS, inventory, and rider dispatch for Dera Shanwari.',
              theme_color: '#070b14',
              background_color: '#060913',
              display: 'standalone',
              start_url: './',
              scope: './',
              icons: [
                {src: './pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any'},
                {src: './pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any'},
                {src: './pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable'},
              ],
            },
            workbox: {
              globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
              maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
              runtimeCaching: [
                {
                  urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                  handler: 'CacheFirst',
                  options: {
                    cacheName: 'google-fonts-cache',
                    expiration: {maxEntries: 15, maxAgeSeconds: 60 * 60 * 24 * 365},
                    cacheableResponse: {statuses: [0, 200]},
                  },
                },
                {
                  urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                  handler: 'CacheFirst',
                  options: {
                    cacheName: 'gstatic-fonts-cache',
                    expiration: {maxEntries: 25, maxAgeSeconds: 60 * 60 * 24 * 365},
                    cacheableResponse: {statuses: [0, 200]},
                  },
                },
                {
                  urlPattern: /^https:\/\/botline-media\.s3\.ap-southeast-1\.amazonaws\.com\/.*/i,
                  handler: 'CacheFirst',
                  options: {
                    cacheName: 'dera-menu-images',
                    expiration: {maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 60},
                    cacheableResponse: {statuses: [0, 200]},
                  },
                },
              ],
            },
            devOptions: {
              enabled: false,
              type: 'module',
            },
          }),
        ]
      : []),
    {
      name: 'app-html-entry',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          const url = req.url?.split('?')[0];
          if (url === '/' || url === '/index.html') {
            const raw = fs.readFileSync(path.resolve(ROOT_DIR, 'app.html'), 'utf-8');
            const html = await server.transformIndexHtml(req.url || '/', raw);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html');
            res.end(html);
            return;
          }
          next();
        });
      },
      writeBundle(): void {
        const distDir = path.resolve(ROOT_DIR, 'dist');
        const distApp = path.resolve(distDir, 'app.html');
        const distIndex = path.resolve(distDir, 'index.html');
        if (fs.existsSync(distApp)) {
          fs.renameSync(distApp, distIndex);
        }
        if (fs.existsSync(distIndex)) {
          fs.copyFileSync(distIndex, path.resolve(distDir, '404.html'));
          fs.writeFileSync(path.resolve(distDir, '.nojekyll'), '');
        }
      },
    },
  ],
  build: {
    rollupOptions: {
      input: path.resolve(ROOT_DIR, 'app.html'),
      ...(SINGLE_BUNDLE ? {output: {codeSplitting: false}} : {}),
    },
  },
  resolve: {
    alias: {
      '@': ROOT_DIR,
    },
  },
  server: {
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
});
