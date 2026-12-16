import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const requiredFiles = [
  'index.html',
  'server.js',
  'css/styles.css',
  'css/common.css',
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

const missing = requiredFiles.filter((f) => !fs.existsSync(path.join(root, f)));
if (missing.length) {
  console.error('Missing required files:', missing.join(', '));
  process.exit(1);
}

const jsFiles = requiredFiles.filter((f) => f.endsWith('.js') || f.endsWith('.mjs'));
for (const file of jsFiles) {
  execFileSync(process.execPath, ['--check', path.join(root, file)], { stdio: 'inherit' });
}

console.log(`Build verification passed: ${jsFiles.length} JS modules syntax-checked and all assets present.`);
