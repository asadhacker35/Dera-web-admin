import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp, hasFileExtension, isBlockedPath } from './server.js';

test('isBlockedPath blocks dotfiles, server source, and traversal', () => {
  assert.equal(isBlockedPath('/.env'), true);
  assert.equal(isBlockedPath('/.env.example'), true);
  assert.equal(isBlockedPath('/package.json'), true);
  assert.equal(isBlockedPath('/server.js'), true);
  assert.equal(isBlockedPath('/node_modules/express/package.json'), true);
  assert.equal(isBlockedPath('/../etc/passwd'), true);
  assert.equal(isBlockedPath('/%E0%A4%A'), true);

  assert.equal(isBlockedPath('/'), false);
  assert.equal(isBlockedPath('/index.html'), false);
  assert.equal(isBlockedPath('/js/admin.js'), false);
  assert.equal(isBlockedPath('/css/styles.css'), false);
  assert.equal(isBlockedPath('/orders'), false);
});

test('hasFileExtension distinguishes static assets from SPA routes', () => {
  assert.equal(hasFileExtension('/js/admin.js'), true);
  assert.equal(hasFileExtension('/missing.png'), true);
  assert.equal(hasFileExtension('/orders'), false);
  assert.equal(hasFileExtension('/kds/live'), false);
  assert.equal(hasFileExtension('/'), false);
});

test('Express server serves index, static assets, SPA routes, and blocks private files', async () => {
  const app = createApp();
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.deepEqual(await healthRes.json(), { ok: true });

    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    const rootHtml = await rootRes.text();
    assert.match(rootHtml, /Dera Shanwari Admin/);
    assert.match(rootHtml, /\.\/js\/admin\.js/);
    assert.doesNotMatch(rootHtml, /\/src\/main\.tsx/);

    const jsRes = await fetch(`${baseUrl}/js/admin.js`);
    assert.equal(jsRes.status, 200);
    assert.match(jsRes.headers.get('content-type') || '', /javascript/);

    const cssRes = await fetch(`${baseUrl}/css/styles.css`);
    assert.equal(cssRes.status, 200);
    assert.match(cssRes.headers.get('content-type') || '', /text\/css/);

    const manifestRes = await fetch(`${baseUrl}/manifest.webmanifest`);
    assert.equal(manifestRes.status, 200);
    assert.match(manifestRes.headers.get('content-type') || '', /manifest\+json|json/);

    const spaRes = await fetch(`${baseUrl}/orders`);
    assert.equal(spaRes.status, 200);
    const spaHtml = await spaRes.text();
    assert.match(spaHtml, /id="root"/);

    const blockedSrc = await fetch(`${baseUrl}/src/main.tsx`);
    assert.equal(blockedSrc.status, 404);

    const blockedPkg = await fetch(`${baseUrl}/package.json`);
    assert.equal(blockedPkg.status, 404);

    const blockedEnv = await fetch(`${baseUrl}/.env.example`);
    assert.equal(blockedEnv.status, 404);

    const missingAsset = await fetch(`${baseUrl}/does-not-exist.png`);
    assert.equal(missingAsset.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
