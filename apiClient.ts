export interface SafeApiResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  isStaticHost?: boolean;
}

export async function safeApiJsonFetch<T>(
  url: string,
  options?: RequestInit,
): Promise<SafeApiResult<T>> {
  try {
    const resp = await fetch(url, options);
    const contentType = (resp.headers.get('content-type') || '').toLowerCase();

    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        isStaticHost: true,
        error:
          'Server API endpoint is not active in static hosting mode (e.g. GitHub Pages). POS, KDS, Thermal Printing, Daily/Weekly PDF Reports, and Firebase Live Sync all work normally; run the Node server (npm start) to use server-side Gemini AI.',
      };
    }

    const parsed = (await resp.json()) as T & {error?: string};
    if (!resp.ok) {
      return {
        ok: false,
        error: parsed?.error || `Request failed with HTTP ${resp.status}`,
      };
    }

    return {ok: true, data: parsed};
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error reaching backend API.',
    };
  }
}

export const PRINT_BRIDGE_MJS_SCRIPT = `// Dera Shanwari Local Thermal Print Bridge (Windows / macOS / Linux)
// Run with Node.js 18+: node dera-print-bridge.mjs
import http from 'http';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const PORT = 18080;
const PRINTER_SHARE = process.env.THERMAL_PRINTER_NAME || 'POS80';

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (req.method === 'GET' && req.url === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, printer: PRINTER_SHARE, platform: os.platform() }));
    return;
  }

  if (req.method === 'POST' && req.url === '/print') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      try {
        const { text, jobId } = JSON.parse(body || '{}');
        const tmpFile = path.join(os.tmpdir(), \`dera_receipt_\${jobId || Date.now()}.txt\`);
        fs.writeFileSync(tmpFile, String(text || ''), 'utf8');
        if (os.platform() === 'win32') {
          execFile('notepad.exe', ['/p', tmpFile], (err) => {
            res.writeHead(err ? 500 : 200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: !err, error: err ? err.message : null }));
          });
        } else {
          execFile('lp', ['-d', PRINTER_SHARE, tmpFile], (err) => {
            res.writeHead(err ? 500 : 200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: !err, error: err ? err.message : null }));
          });
        }
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(\`Dera Shanwari Print Bridge listening on http://127.0.0.1:\${PORT} -> \${PRINTER_SHARE}\`);
});
`;

export function downloadPrintBridgeScript(): void {
  const blob = new Blob([PRINT_BRIDGE_MJS_SCRIPT], {type: 'application/javascript;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'dera-print-bridge.mjs';
  a.click();
  URL.revokeObjectURL(url);
}
