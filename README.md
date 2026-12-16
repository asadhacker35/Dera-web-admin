# Dera Shanwari — Admin Operations Console

Web-based restaurant administration, real-time KDS/order/rider monitoring, RBAC management, financial Z-Report reconciliation, immutable audit log viewer, and server-proxied AI operations assistant.

## Entry Point & Structure
- `index.html` — Responsive single-page dashboard (viewport zoom enabled, 320px–desktop)
- `css/common.css`, `css/styles.css` — Shared accessibility/RTL/sync styling + dashboard styles
- `js/admin.js` — Main Admin controller
- `js/shared/` — Self-contained shared modules (`firebase-config.js`, `firebase-sdk-loader.js`, `schema.js`, `offline-queue.js`, `ui-helpers.js`)

## Roles & Access Control
- Requires Firebase Auth sign-in with an allowlisted active document in `admins/{uid}` (`active: true`).
- Hardcoded delete PIN (`1755`) and browser-side Gemini API key storage have been removed.
- Sensitive AI operations return a confirmation proposal card; nothing executes without explicit Admin confirmation and an append-only `auditEvents` entry.

## Environment & Staging Setup
- Production Firebase config (`gen-lang-client-0720723059`, named DB `ai-studio-android-derashan-98dceec4-93fc-4e01-84ca-3f9b56493693`) is preserved untouched in `js/shared/firebase-config.js`.
- **Staging / Emulator**: Append `?env=emulator` or inject `window.__DERA_ENV__ = { mode: 'staging', firebaseConfig: {...}, databaseId: '(default)' }` before loading `js/admin.js`.
- Server-side AI requires deploying `Shared_Backend` Cloud Function `aiOperationsManager` with Secret Manager secret `GEMINI_API_KEY`.

## Local Preview (No Build Step Required)
```bash
npx serve . -l 5001
# Open http://localhost:5001/?env=emulator
```

## Staging-First Deployment
1. Copy `.firebaserc.example` to `.firebaserc` and configure your staging project & hosting site.
2. Deploy `Shared_Backend` rules, indexes, and Cloud Functions to staging first.
3. Deploy Admin hosting to staging:
   ```bash
   firebase use staging
   firebase deploy --only hosting:admin
   ```
4. Validate login, Orders, KDS, Riders, COD verification, Z-Report, Audit Logs, and AI confirmation flow on staging.
5. **Production Gate**: Never run `firebase deploy` to production until the owner approves the exact target and confirms Firestore export/backup.

## Rollback
```bash
firebase hosting:clone <SOURCE_SITE_ID>:<PREVIOUS_VERSION_ID> <TARGET_SITE_ID>:live
```
Or restore the untouched original archive from `baseline_original/Admin`.
