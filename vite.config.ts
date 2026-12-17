import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Allows root index.html to remain a ready-to-serve production HTML file
 * (for GitHub Pages main-root deployment and Express static serving) while
 * seamlessly compiling from /src/main.tsx during `vite` dev and `vite build`.
 */
function rootStaticEntryPlugin(): Plugin {
  return {
    name: 'dera-root-static-entry',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        let next = html
          .replace(/<link[^>]+rel="modulepreload"[^>]+href="\.\/js\/admin\.js[^"]*"[^>]*>\s*/g, '')
          .replace(/<link[^>]+href="\.\/css\/styles\.css[^"]*"[^>]*>\s*/g, '')
          .replace(/<link[^>]+rel="manifest"[^>]*>\s*/g, '')
          .replace(/<link[^>]+rel="apple-touch-icon"[^>]*>\s*/g, '')
          .replace(/<link[^>]+rel="icon"[^>]*>\s*/g, '')
          .replace(/<link[^>]+rel="shortcut icon"[^>]*>\s*/g, '')
          .replace(/<script[^>]+src="\.\/registerSW\.js[^"]*"[^>]*><\/script>\s*/g, '');

        if (/src="\.\/js\/admin\.js[^"]*"/.test(next)) {
          next = next.replace(
            /<script[^>]+src="\.\/js\/admin\.js[^"]*"[^>]*><\/script>/,
            '<script type="module" src="/src/main.tsx"></script>',
          );
        }
        next = next.replace(/<div id="root">[\s\S]*<\/body>/, '<div id="root"></div>\n  </body>');
        return next;
      },
    },
  };
}

export default defineConfig({
  plugins: [rootStaticEntryPlugin(), react(), tailwindcss()],
  base: './',
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        entryFileNames: 'js/admin.js',
        chunkFileNames: 'js/[name]-[hash].js',
        assetFileNames: (assetInfo) => {
          const names = assetInfo.names ?? (assetInfo.name ? [assetInfo.name] : []);
          if (names.some((n) => n.endsWith('.css'))) {
            return 'css/styles.css';
          }
          return 'assets/[name]-[hash][extname]';
        },
      },
    },
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
});
