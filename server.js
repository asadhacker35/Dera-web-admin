import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BLOCKED_TOP_LEVEL = new Set([
  'node_modules',
  'src',
  'dist',
  'scripts',
  'server.js',
  'server.test.mjs',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'metadata.json',
  'README.md',
  'firestore.rules',
  'firestore.indexes.json',
  'firebase-applet-config.json',
]);

/**
 * Returns true if the requested URL path targets dotfiles, traversal segments,
 * or non-public project/server files.
 */
export function isBlockedPath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return true;
  }

  const normalized = decoded.replace(/\\/g, '/');
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return false;

  if (segments.some((seg) => seg === '..' || seg.startsWith('.'))) {
    return true;
  }

  return BLOCKED_TOP_LEVEL.has(segments[0]);
}

/**
 * Returns true if the path appears to request a static file with an extension.
 */
export function hasFileExtension(urlPath) {
  const base = path.posix.basename(urlPath);
  return base.includes('.') && !base.startsWith('.');
}

export function createApp(rootDir = __dirname) {
  const app = express();
  const distDir = path.join(rootDir, 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const rootIndexPath = path.join(rootDir, 'index.html');

  app.disable('x-powered-by');

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use((req, res, next) => {
    if (isBlockedPath(req.path)) {
      res.status(404).type('text/plain').send('Not Found');
      return;
    }
    next();
  });

  if (fs.existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        dotfiles: 'ignore',
        index: 'index.html',
        setHeaders(res, filePath) {
          if (filePath.endsWith('.webmanifest')) {
            res.type('application/manifest+json');
          }
        },
      }),
    );
  }

  app.use(
    express.static(rootDir, {
      dotfiles: 'ignore',
      index: fs.existsSync(distIndexPath) ? false : 'index.html',
      setHeaders(res, filePath) {
        if (filePath.endsWith('.webmanifest')) {
          res.type('application/manifest+json');
        }
      },
    }),
  );

  // SPA fallback for client-side routes without a file extension.
  app.use((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).type('text/plain').send('Method Not Allowed');
      return;
    }
    if (hasFileExtension(req.path)) {
      res.status(404).type('text/plain').send('Not Found');
      return;
    }
    const targetIndex = fs.existsSync(distIndexPath) ? distIndexPath : rootIndexPath;
    if (!fs.existsSync(targetIndex)) {
      res.status(500).type('text/plain').send('Missing index.html');
      return;
    }
    res.sendFile(targetIndex);
  });

  return app;
}

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const port = Number(process.env.PORT) || 3000;
  const host = '0.0.0.0';
  const app = createApp();
  app.listen(port, host, () => {
    console.log(`Dera Shanwari Admin listening on http://${host}:${port}`);
  });
}
