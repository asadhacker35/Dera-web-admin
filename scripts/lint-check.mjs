import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const targets = [
  'server.js',
  'js/admin.js',
  'js/views/ops-views.js',
  'js/views/mgmt-views.js',
  'js/shared/firebase-config.js',
  'js/shared/firebase-sdk-loader.js',
  'js/shared/offline-queue.js',
  'js/shared/schema.js',
  'js/shared/sync-engine.js',
  'js/shared/qr.js',
  'js/shared/i18n.js',
  'js/shared/printer.js',
  'js/shared/ui-helpers.js'
];

let errors = 0;
for (const rel of targets) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    console.error(`Lint error: missing ${rel}`);
    errors++;
    continue;
  }
  try {
    execFileSync(process.execPath, ['--check', full], { stdio: 'pipe' });
  } catch (err) {
    console.error(`Syntax error in ${rel}:`, err.stderr?.toString() || err.message);
    errors++;
  }
}

// Verify relative ES module imports resolve to real files AND exported names exist
const importRe = /import\s+(?:(\{[\s\S]*?\})\s+from\s+)?['"](\.[^'"]+)['"]/g;
for (const rel of targets) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) continue;
  const content = fs.readFileSync(full, 'utf-8');
  let m;
  while ((m = importRe.exec(content)) !== null) {
    const namedBlock = m[1];
    const spec = m[2];
    const resolved = path.resolve(path.dirname(full), spec);
    if (!fs.existsSync(resolved)) {
      console.error(`Broken relative import in ${rel}: ${spec}`);
      errors++;
      continue;
    }
    if (namedBlock) {
      const targetSrc = fs.readFileSync(resolved, 'utf-8');
      const names = namedBlock
        .replace(/[{}]/g, '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => s.split(/\s+as\s+/)[0].trim());
      for (const name of names) {
        const exportPatterns = [
          new RegExp(`export\\s+(?:async\\s+)?(?:function|const|let|var|class)\\s+${name}\\b`),
          new RegExp(`export\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`)
        ];
        if (!exportPatterns.some((re) => re.test(targetSrc))) {
          console.error(`Missing named export '${name}' in ${spec} (imported by ${rel})`);
          errors++;
        }
      }
    }
  }
}

if (errors > 0) {
  process.exit(1);
}
console.log(`Lint check passed across ${targets.length} modules with 0 errors.`);
