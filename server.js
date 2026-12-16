import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Security & cache-control headers matching firebase.json
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (/\.(html|js|mjs|css|json)$/i.test(req.path) || req.path === '/') {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  }
  next();
});

// Health endpoint for container readiness checks
app.get('/api/health', (_req, res) => {
  const hasAppletConfig = fs.existsSync(path.join(__dirname, 'firebase-applet-config.json'));
  res.json({
    ok: true,
    service: 'dera-shanwari-restaurant',
    firebaseAppletConfigured: hasAppletConfig,
    timestamp: new Date().toISOString()
  });
});

// Safely expose firebase-applet-config.json when provisioned (404 JSON otherwise, never SPA HTML)
app.get('/firebase-applet-config.json', (_req, res) => {
  const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
  if (!fs.existsSync(cfgPath)) {
    return res.status(200).json({ configured: false });
  }
  try {
    const raw = fs.readFileSync(cfgPath, 'utf-8');
    res.type('application/json').send(raw);
  } catch (err) {
    res.status(500).json({ configured: false, error: 'Failed to read Firebase config' });
  }
});

// Block direct access to sensitive/internal files
const BLOCKED_PREFIXES = ['/server.js', '/package.json', '/package-lock.json', '/scripts/', '/tests/', '/.env'];
app.use((req, res, next) => {
  if (BLOCKED_PREFIXES.some((p) => req.path === p || req.path.startsWith(p))) {
    return res.status(404).send('Not Found');
  }
  next();
});

// Serve static application files
app.use(express.static(__dirname, {
  index: 'index.html',
  extensions: ['html']
}));

// SPA fallback to index.html for client-side routes
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API route not found' });
  }
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`[Dera Shanwari] Server running at http://${HOST}:${PORT}`);
});
