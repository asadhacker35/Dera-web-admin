# Dera Shanwari — Admin Portal

Central monitoring, RBAC permissions, KDS, inventory, Khata, financial reporting, and rider dispatch console (`https://asadhacker35.github.io/Dera-web-admin/`).

## Canonical Firebase Configuration
- **Project ID:** `gen-lang-client-0720723059`
- **Firestore Database ID:** `ai-studio-android-derashan-98dceec4-93fc-4e01-84ca-3f9b56493693`
- **Web App ID:** `1:1062585678016:web:0287b16466c046ec4a1525`

## Order Flow Repairs Applied
- Fixed Counter Offline POS mode trap (`dera_offline_pos_mode_v1`) so signed-in staff connect live Firestore listeners immediately.
- Fixed Waiter `orders` query filter (`where('orderType', '==', 'dine_in')`) backed by composite index `orders(orderType ASC, createdAt DESC)`.
- Fixed Waiter `publicOrderTracking` sync on new dine-in orders and Waiter add-on / Rider `delivery_failed` rule compatibility.
- Updated Workbox precache revisions (`sw.js`) and service worker cache version (`dera-offline-app-v11`).

## Local Run & Verification
```bash
npm install
npm run lint
npm run build
npm test
npm start
```
