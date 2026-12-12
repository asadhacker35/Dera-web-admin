import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const ROOT_DIR = import.meta.dirname;
const APP_MODE = (process.env.VITE_APP_MODE || 'dual').toLowerCase();
const IS_CUSTOMER_ONLY = APP_MODE === 'customer';

export default defineConfig(() => {
  return {
    base: process.env.VITE_BASE_PATH || './',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'],
        manifest: {
          id: './',
          name: IS_CUSTOMER_ONLY ? 'Dera Shanwari — Order Online' : 'Dera Shanwari Admin',
          short_name: IS_CUSTOMER_ONLY ? 'Dera Shanwari' : 'Dera Admin',
          description: IS_CUSTOMER_ONLY
            ? 'Order authentic Shanwari Karahi, BBQ, and Fast Food online with GPS delivery, EasyPaisa, JazzCash & Cash on Delivery.'
            : 'Restaurant management, POS, KDS, inventory, and rider dispatch for Dera Shanwari.',
          theme_color: IS_CUSTOMER_ONLY ? '#EA580C' : '#070b14',
          background_color: IS_CUSTOMER_ONLY ? '#FFF8F2' : '#060913',
          display: 'standalone',
          start_url: './',
          scope: './',
          icons: [
            {
              src: './pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/*.zip', 'assets/**'],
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
      {
        name: 'mode-html-and-flat-github-pages',
        apply: 'build',
        transformIndexHtml(html: string): string {
          if (!IS_CUSTOMER_ONLY) return html;
          return html
            .replace(/<html lang="en" class="dark">/, '<html lang="en">')
            .replace(/<title>.*?<\/title>/, '<title>Dera Shanwari — Order Online</title>')
            .replace(
              /<meta name="description" content=".*?" \/>/,
              '<meta name="description" content="Order authentic Shanwari Karahi, BBQ, and Fast Food online with GPS delivery, EasyPaisa, JazzCash & Cash on Delivery." />',
            )
            .replace(
              /<meta property="og:title" content=".*?" \/>/,
              '<meta property="og:title" content="Dera Shanwari — Order Online" />',
            )
            .replace(
              /<meta property="og:description" content=".*?" \/>/,
              '<meta property="og:description" content="Order authentic Shanwari Karahi, BBQ, and Fast Food online with GPS delivery, EasyPaisa, JazzCash & Cash on Delivery." />',
            )
            .replace(
              /<meta name="theme-color" content=".*?" \/>/,
              '<meta name="theme-color" content="#EA580C" />',
            )
            .replace(
              /<meta name="apple-mobile-web-app-title" content=".*?" \/>/,
              '<meta name="apple-mobile-web-app-title" content="Dera Shanwari" />',
            )
            .replace(
              /class="bg-\[#060913\] text-slate-100 antialiased[^"]*"/,
              'class="bg-[#FFF8F2] text-stone-900 antialiased"',
            );
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          // Keep dist 100% flat for direct GitHub file upload (exclude chat attachment directory)
          const leakedAssetsDir = path.resolve(distDir, 'assets');
          if (fs.existsSync(leakedAssetsDir)) {
            fs.rmSync(leakedAssetsDir, {recursive: true, force: true});
          }
          // Generate GitHub Pages SPA 404 fallback and .nojekyll directly at root
          const distIndex = path.resolve(distDir, 'index.html');
          if (fs.existsSync(distIndex)) {
            fs.copyFileSync(distIndex, path.resolve(distDir, '404.html'));
            fs.writeFileSync(path.resolve(distDir, '.nojekyll'), '');
          }
        },
      },
    ],
    build: {
      assetsDir: '',
      cssCodeSplit: false,
      rolldownOptions: {
        output: {
          codeSplitting: false,
          entryFileNames: 'app.js',
          chunkFileNames: '[name].js',
          assetFileNames: (assetInfo: {names?: string[]; name?: string}) => {
            const firstName = assetInfo.names?.[0] || assetInfo.name || '';
            return firstName.endsWith('.css') ? 'style.css' : '[name][extname]';
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': ROOT_DIR,
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch:
        process.env.DISABLE_HMR === 'true'
          ? null
          : {
              ignored: ['**/*.zip'],
            },
    },
  };
});
