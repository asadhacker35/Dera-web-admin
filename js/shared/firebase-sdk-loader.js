/* =========================================================
   DERA SHANWARI — OFFLINE-RESILIENT FIREBASE SDK LOADER
   - Dynamically imports Firebase v11.4.0 ES modules so offline
     or blocked-CDN boots never crash the UI before hydration.
   - Enables multi-tab persistent local cache + auto-detect long polling
     to eliminate WebChannel stalls and cross-tab sync lock errors.
   - Implements startup testConnection() and structured Firestore errors.
   ========================================================= */

import {
  fetchProvisionedAppletConfig,
  resolveFirebaseRuntime
} from './firebase-config.js';

const FB_CDN = 'https://www.gstatic.com/firebasejs/11.4.0';

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
});

export function buildFirestoreErrorInfo(error, operationType, path, auth = null) {
  const user = auth?.currentUser || null;
  return {
    error: error instanceof Error ? error.message : String(error || 'Unknown Firestore error'),
    code: String(error?.code || 'unknown'),
    operationType: operationType || OperationType.GET,
    path: path || null,
    authInfo: {
      userId: user?.uid || null,
      email: user?.email || null,
      emailVerified: Boolean(user?.emailVerified),
      isAnonymous: Boolean(user?.isAnonymous),
      tenantId: user?.tenantId || null,
      providerInfo: Array.isArray(user?.providerData)
        ? user.providerData.map((p) => ({ providerId: p.providerId, email: p.email }))
        : []
    }
  };
}

export function handleFirestoreError(error, operationType, path, auth = null) {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path, auth);
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

export async function testFirestoreConnection(db, fsMod) {
  if (!db || !fsMod || typeof fsMod.getDocFromServer !== 'function') {
    return { ok: false, offline: true, reason: 'Firestore SDK unavailable' };
  }
  try {
    await fsMod.getDocFromServer(fsMod.doc(db, 'test', 'connection'));
    return { ok: true, offline: false, reason: '' };
  } catch (err) {
    const msg = String(err?.message || err || '');
    const code = String(err?.code || '');
    if (msg.toLowerCase().includes('the client is offline') || code === 'unavailable') {
      return { ok: false, offline: true, reason: 'Firestore client is offline or unreachable' };
    }
    // Permission denied on test/connection still proves server connectivity!
    if (code === 'permission-denied') {
      return { ok: true, offline: false, reason: '' };
    }
    return { ok: false, offline: false, reason: msg };
  }
}

export async function initFirebaseBundle({ needAuth = false, needStorage = false } = {}) {
  const provisionedConfig = await fetchProvisionedAppletConfig();
  const runtime = resolveFirebaseRuntime(provisionedConfig);
  try {
    const [appMod, fsMod, authMod, storageMod] = await Promise.all([
      import(`${FB_CDN}/firebase-app.js`),
      import(`${FB_CDN}/firebase-firestore.js`),
      needAuth ? import(`${FB_CDN}/firebase-auth.js`) : Promise.resolve(null),
      needStorage ? import(`${FB_CDN}/firebase-storage.js`) : Promise.resolve(null)
    ]);

    const existingApps = typeof appMod.getApps === 'function' ? appMod.getApps() : [];
    const app = existingApps.length ? appMod.getApp() : appMod.initializeApp(runtime.config);

    let db = null;
    try {
      const localCache =
        typeof fsMod.persistentLocalCache === 'function' &&
        typeof fsMod.persistentMultipleTabManager === 'function'
          ? fsMod.persistentLocalCache({ tabManager: fsMod.persistentMultipleTabManager() })
          : undefined;

      const fsSettings = {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
        ...(localCache ? { localCache } : {})
      };
      db = fsMod.initializeFirestore(app, fsSettings, runtime.databaseId);
    } catch (_) {
      // Fallback if initializeFirestore already called or IndexedDB blocked in private mode
      db = fsMod.getFirestore(app, runtime.databaseId);
    }

    const auth = authMod ? authMod.getAuth(app) : null;
    const storage = storageMod ? storageMod.getStorage(app) : null;

    if (runtime.useEmulator && runtime.emulatorHosts) {
      try {
        if (auth && authMod && runtime.emulatorHosts.auth) {
          authMod.connectAuthEmulator(auth, runtime.emulatorHosts.auth, { disableWarnings: true });
        }
        if (runtime.emulatorHosts.firestore) {
          const [fh, fp] = runtime.emulatorHosts.firestore;
          fsMod.connectFirestoreEmulator(db, fh, fp);
        }
        if (storage && storageMod && runtime.emulatorHosts.storage) {
          const [sh, sp] = runtime.emulatorHosts.storage;
          storageMod.connectStorageEmulator(storage, sh, sp);
        }
      } catch (_) {}
    }

    return {
      available: true,
      runtime,
      app,
      db,
      auth,
      storage,
      fs: fsMod,
      authApi: authMod,
      storageApi: storageMod,
      error: null
    };
  } catch (err) {
    return {
      available: false,
      runtime,
      app: null,
      db: null,
      auth: null,
      storage: null,
      fs: null,
      authApi: null,
      storageApi: null,
      error: err
    };
  }
}
