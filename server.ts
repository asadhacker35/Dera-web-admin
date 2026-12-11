import 'dotenv/config';
import express, {type Request, type Response, type NextFunction} from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI, Type} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({limit: '15mb'}));

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(firebaseConfigPath)
  ? JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'))
  : {apiKey: ''};

const ALLOWED_OWNER_EMAILS = new Set([
  'derashanwariresturantfastfood@gmail.com',
  'derashanwarirestaurantfastfood@gmail.com',
]);

interface VerifiedUser {
  localId: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({error: 'Authorization Bearer token is required.'});
    return;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || !firebaseConfig.apiKey) {
    res.status(401).json({error: 'Missing Firebase token or project configuration.'});
    return;
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({idToken}),
      },
    );
    if (!resp.ok) {
      res.status(401).json({error: 'Invalid or expired Firebase session.'});
      return;
    }
    const data = (await resp.json()) as {users?: VerifiedUser[]};
    const user = data.users?.[0];
    if (!user || !user.emailVerified) {
      res.status(403).json({error: 'Verified Google account required.'});
      return;
    }
    (req as Request & {verifiedUser?: VerifiedUser}).verifiedUser = user;
    next();
  } catch (err) {
    res.status(500).json({error: err instanceof Error ? err.message : 'Auth verification error'});
  }
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'dera-shanwari-admin',
    timestamp: new Date().toISOString(),
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
  });
});

app.post('/api/ai/manager', verifyFirebaseIdToken, async (req: Request, res: Response) => {
  try {
    const {prompt, restaurantContext, ownerInstructions, history} = req.body as {
      prompt?: string;
      restaurantContext?: Record<string, unknown>;
      ownerInstructions?: string;
      history?: {role: 'user' | 'model'; text: string}[];
    };

    if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
      res.status(400).json({error: 'Prompt is required.'});
      return;
    }

    const ai = getAiClient();
    const systemInstruction = [
      'You are the Dera Shanwari Admin Operations Analyst.',
      'Rules you MUST strictly follow:',
      '1. Only use the authorized restaurant data JSON provided in the request context. NEVER invent sales, costs, inventory, attendance, or customer numbers.',
      '2. Clearly distinguish Gross Sales from Profit. Only compute Gross/Net Profit if cost data is present; otherwise state that cost/recipe data is missing.',
      '3. Always cite the exact date range, timezone (Asia/Karachi), and formula used for any calculation.',
      '4. If the user asks for a destructive or state-changing action (deleting records, resetting menu, refunding orders, changing roles), DO NOT claim you executed it; instead output a clear confirmation checklist for the Admin UI.',
      '5. Respond concisely in the user’s language (English or Urdu).',
      ownerInstructions ? `Owner Operating Context: ${ownerInstructions.slice(0, 2000)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const safeHistory = Array.isArray(history)
      ? history.slice(-8).map((h) => `${h.role.toUpperCase()}: ${String(h.text).slice(0, 800)}`).join('\n')
      : '';

    const fullPrompt = [
      'Authorized Live Restaurant Data Snapshot (JSON):',
      JSON.stringify(restaurantContext ?? {}, null, 2).slice(0, 28000),
      safeHistory ? `\nRecent Conversation:\n${safeHistory}` : '',
      `\nAdmin Question: ${prompt.slice(0, 2000)}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: fullPrompt,
      config: {
        systemInstruction,
      },
    });

    const user = (req as Request & {verifiedUser?: VerifiedUser}).verifiedUser;
    res.json({
      reply: response.text ?? 'No response generated.',
      model: 'gemini-4-hydrogen',
      isOwner: Boolean(user?.email && ALLOWED_OWNER_EMAILS.has(user.email.toLowerCase())),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to query AI Manager.';
    res.status(500).json({error: message});
  }
});

app.post('/api/ai/match-image', verifyFirebaseIdToken, async (req: Request, res: Response) => {
  try {
    const {imageBase64, mimeType, fileName, catalogSummary} = req.body as {
      imageBase64?: string;
      mimeType?: string;
      fileName?: string;
      catalogSummary?: {id: string; name: string; categoryId: string; categoryName: string}[];
    };

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({error: 'imageBase64 is required.'});
      return;
    }

    const ai = getAiClient();
    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || 'image/jpeg',
              data: cleanBase64,
            },
          },
          {
            text: [
              `File name: ${fileName || 'upload.jpg'}`,
              'Analyze this food/restaurant image and match it strictly to the closest item in Dera Shanwari catalog below.',
              'If the image does NOT clearly show one of these menu dishes (e.g., it is a receipt, UI screenshot, blurry photo, or unknown dish), set confidence below 50 and explain why.',
              'Catalog items JSON:',
              JSON.stringify((catalogSummary ?? []).slice(0, 120)),
            ].join('\n'),
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedSubject: {type: Type.STRING, description: 'What is visually shown in the photo'},
            suggestedItemId: {type: Type.STRING, description: 'Matching catalog item id, or empty string if none'},
            suggestedItemName: {type: Type.STRING, description: 'Matching catalog item name, or Unmatched'},
            suggestedCategoryId: {type: Type.STRING, description: 'Matching category id'},
            suggestedCategoryName: {type: Type.STRING, description: 'Matching category name'},
            confidence: {type: Type.INTEGER, description: 'Confidence percentage from 0 to 100'},
            reasoning: {type: Type.STRING, description: 'Brief visual explanation'},
          },
          required: ['detectedSubject', 'suggestedItemId', 'suggestedItemName', 'suggestedCategoryId', 'suggestedCategoryName', 'confidence', 'reasoning'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to analyze image.';
    res.status(500).json({error: message});
  }
});

app.get('/api/source-catalog/refresh', verifyFirebaseIdToken, async (_req: Request, res: Response) => {
  try {
    // Strictly pinned to the owner's Cartline catalog host (no arbitrary URL input)
    const response = await fetch('https://dera-shanwari.cartline.pk/catalog');
    if (!response.ok) {
      res.status(502).json({error: `Source catalog returned HTTP ${response.status}`});
      return;
    }
    const html = await response.text();
    const decode = (s: string | undefined) =>
      s
        ? s
            .replace(/&amp;/g, '&')
            .replace(/&#39;/g, "'")
            .replace(/&quot;/g, '"')
            .replace(/<[^>]+>/g, '')
            .trim()
        : '';

    const parts = html.split(/<section[^>]*class="bl-blm-cat"[^>]*>/g);
    const secTags = [...html.matchAll(/<section[^>]*class="bl-blm-cat"[^>]*>/g)].map((m) => {
      const idM = m[0].match(/id="([^"]+)"/);
      return idM ? idM[1] : '';
    });

    const categories: {id: string; name: string; sortOrder: number; active: boolean}[] = [];
    const items: {
      id: string;
      slug: string;
      categoryId: string;
      categoryName: string;
      name: string;
      description: string;
      pricePkr: number;
      imageUrl: string;
      available: boolean;
      sortOrder: number;
    }[] = [];

    for (let i = 1; i < parts.length; i++) {
      const secBody = parts[i].split('</section>')[0];
      const catSlug = secTags[i - 1].replace(/^blm-/, '') || `cat-${i}`;
      const hMatch = secBody.match(/<h2[^>]*class="bl-blm-cat-h"[^>]*>([\s\S]*?)<span>/);
      const catName = decode(hMatch ? hMatch[1] : catSlug);
      categories.push({id: catSlug, name: catName, sortOrder: i, active: true});

      const cardMatches = [
        ...secBody.matchAll(
          /<a[^>]*class="bl-blm-card"[^>]*href="([^"]*)"[^>]*data-blm-link="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g,
        ),
      ];
      let sortItem = 0;
      for (const cm of cardMatches) {
        sortItem++;
        const href = cm[1];
        const sourceId = cm[2];
        const inner = cm[3];
        const imgM = inner.match(/<img[^>]+src="([^"]+)"/);
        const nameM = inner.match(/class="bl-blm-card-name">([\s\S]*?)<\/span>/);
        const descM = inner.match(/class="bl-blm-card-desc">([\s\S]*?)<\/span>/);
        const priceM = inner.match(/class="bl-blm-chip">([\s\S]*?)<\/span>/);
        const priceRaw = priceM ? decode(priceM[1]) : 'Rs 0';
        const pricePkr = parseInt(priceRaw.replace(/[^0-9]/g, ''), 10) || 0;
        items.push({
          id: sourceId,
          slug: href.replace(/^\/product\//, ''),
          categoryId: catSlug,
          categoryName: catName,
          name: decode(nameM?.[1]),
          description: decode(descM?.[1]),
          pricePkr,
          imageUrl: imgM ? imgM[1] : '',
          available: true,
          sortOrder: sortItem,
        });
      }
    }

    res.json({
      sourceUrl: 'https://dera-shanwari.cartline.pk/catalog',
      fetchedAt: new Date().toISOString(),
      categoryCount: categories.length,
      itemCount: items.length,
      categories,
      items,
    });
  } catch (err) {
    res.status(502).json({error: err instanceof Error ? err.message : 'Unable to reach Cartline catalog.'});
  }
});

app.get('/api/print-bridge/script', (_req: Request, res: Response) => {
  const script = `// Dera Shanwari Local Thermal Print Bridge (Windows / macOS / Linux)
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
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="dera-print-bridge.mjs"');
  res.send(script);
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vitePromise = (async () => {
      const {createServer: createViteServer} = await import('vite');
      return createViteServer({
        server: {
          middlewareMode: true,
          hmr: process.env.DISABLE_HMR === 'true' ? false : {server: httpServer},
        },
        appType: 'spa',
      });
    })();

    app.use((req, res, next) => {
      vitePromise
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Dera Shanwari Admin server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
