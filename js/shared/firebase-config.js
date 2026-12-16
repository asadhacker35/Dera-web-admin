/* =========================================================
   DERA SHANWARI — SHARED FIREBASE CONFIGURATION & ENV GUARD
   - Supports newly provisioned /firebase-applet-config.json first
   - Supports isolated Emulator / Staging / Local Sandbox overrides
   - Preserves existing config reference without silent overwrites
   ========================================================= */

export const OWNER_BOOTSTRAP_EMAILS = Object.freeze([
  'derashanwarirestaurantfastfood@gmail.com',
  'derashanwariresturantfastfood@gmail.com'
]);

export const PRODUCTION_FIREBASE_CONFIG = Object.freeze({
  projectId: 'gen-lang-client-0720723059',
  appId: '1:1062585678016:web:0287b16466c046ec4a1525',
  apiKey: 'AIzaSyA-iOJ7Sx0pENh5EKh3gPSYEnibjIGVdnA',
  authDomain: 'gen-lang-client-0720723059.firebaseapp.com',
  storageBucket: 'gen-lang-client-0720723059.firebasestorage.app',
  messagingSenderId: '1062585678016'
});

export const PRODUCTION_FIRESTORE_DB_ID =
  'ai-studio-android-derashan-98dceec4-93fc-4e01-84ca-3f9b56493693';

export const IMG_BASE =
  'https://botline-media.s3.ap-southeast-1.amazonaws.com/13f22484-af5c-4bed-bb19-f452fd39b8c9/inventory/';

export const DEFAULT_CUSTOMER_WEBSITE_URL = 'https://derashanwariss.cc.cd/';

export function isOwnerBootstrapEmail(email) {
  const norm = String(email || '').trim().toLowerCase();
  return Boolean(norm && OWNER_BOOTSTRAP_EMAILS.includes(norm));
}

/**
 * Fetches /firebase-applet-config.json if provisioned in this workspace.
 * Returns null cleanly when not yet provisioned.
 */
export async function fetchProvisionedAppletConfig() {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return null;
  try {
    const res = await fetch('/firebase-applet-config.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json || !json.projectId || json.projectId === 'remixed-project-id') return null;
    return json;
  } catch (_) {
    return null;
  }
}

/**
 * Resolves runtime environment (provisioned applet project vs staging vs emulator vs existing config).
 */
export function resolveFirebaseRuntime(provisionedConfig = null) {
  const g = typeof globalThis !== 'undefined' ? globalThis : {};
  const override = g.__DERA_ENV__ || null;

  let queryEnv = '';
  try {
    if (typeof window !== 'undefined' && window.location && window.location.search) {
      const p = new URLSearchParams(window.location.search);
      queryEnv = (p.get('env') || '').toLowerCase();
    }
  } catch (_) {}

  if (override && override.mode === 'staging' && override.firebaseConfig) {
    return {
      mode: 'staging',
      config: override.firebaseConfig,
      databaseId: override.firestoreDatabaseId || '(default)',
      useEmulator: false,
      source: 'window_override',
      appCheckSiteKey: override.appCheckSiteKey || '',
      functionsBaseUrl: override.functionsBaseUrl || ''
    };
  }

  if (queryEnv === 'emulator' || (override && override.mode === 'emulator')) {
    return {
      mode: 'emulator',
      config: {
        ...PRODUCTION_FIREBASE_CONFIG,
        projectId: (override && override.projectId) || 'demo-dera-shanwari-staging'
      },
      databaseId: '(default)',
      useEmulator: true,
      source: 'emulator',
      emulatorHosts: (override && override.emulatorHosts) || {
        firestore: ['127.0.0.1', 8080],
        auth: 'http://127.0.0.1:9099',
        storage: ['127.0.0.1', 9199],
        functions: ['127.0.0.1', 5001]
      },
      appCheckSiteKey: '',
      functionsBaseUrl:
        (override && override.functionsBaseUrl) ||
        'http://127.0.0.1:5001/demo-dera-shanwari-staging/us-central1'
    };
  }

  if (provisionedConfig && provisionedConfig.projectId) {
    return {
      mode: 'production',
      config: provisionedConfig,
      databaseId: provisionedConfig.firestoreDatabaseId || '(default)',
      useEmulator: false,
      source: 'applet_config',
      appCheckSiteKey: (override && override.appCheckSiteKey) || '',
      functionsBaseUrl: (override && override.functionsBaseUrl) || ''
    };
  }

  return {
    mode: 'production',
    config: PRODUCTION_FIREBASE_CONFIG,
    databaseId: PRODUCTION_FIRESTORE_DB_ID,
    useEmulator: false,
    source: 'legacy_default',
    appCheckSiteKey: (override && override.appCheckSiteKey) || '',
    functionsBaseUrl: (override && override.functionsBaseUrl) || ''
  };
}
