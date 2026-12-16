/* =========================================================
   DERA SHANWARI — ENTERPRISE ADMIN PORTAL (js/admin.js)
   - Preserves production Firebase project & named Firestore DB
   - Canonical shared data contract + backward-compatible adapters
   - Crisp Canvas-to-PNG RawBT Printing (Urdu & English)
   - 4 Food Sections Analytics, Kitchen KDS, Riders/GPS/COD/SOS
   - Payment Proof Review, Daily/Monthly Financial Reconciliation
   - Server-side AI Proxy + Mandatory Action Confirmation + Audit Log
   - Zero hardcoded delete PINs; zero browser-stored Gemini API keys
   ========================================================= */
import {
  resolveFirebaseRuntime,
  DEFAULT_CUSTOMER_WEBSITE_URL
} from './shared/firebase-config.js';
import { initFirebaseBundle } from './shared/firebase-sdk-loader.js';
import {
  SCHEMA_VERSION,
  escapeHtml,
  toPkrInt,
  formatPkr,
  normalizeOrder,
  normalizeRider,
  normalizeTable,
  normalizeAssignment,
  normalizeOrderStatus,
  normalizePhoneKey,
  canTransitionOrder,
  derivePaymentStatusFromAmounts,
  buildAuditEvent,
  reconcileFinancialReport,
  orderTypeDisplayLabel
} from './shared/schema.js';
import {
  withActionLock,
  showConfirmDialog,
  formatAgeShort
} from './shared/ui-helpers.js';

(() => {
  'use strict';

  const runtime = resolveFirebaseRuntime();
  let auth = null;
  let db = null;
  let GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut;
  let collection, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, query, limit, runTransaction, serverTimestamp;

  async function connectFirebaseAsync() {
    const b = await initFirebaseBundle({ needAuth: true, needStorage: false });
    if (!b.available) {
      state.syncError = 'Offline: Firebase SDK unreachable';
      updateSyncBanner();
      return false;
    }
    auth = b.auth;
    db = b.db;
    ({ GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } = b.authApi);
    ({ collection, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, query, limit, runTransaction, serverTimestamp } = b.fs);
    return true;
  }

  const DEFAULT_CATEGORIES = [
    'Deals', 'Bar B Q', 'Chicken Karahi', 'Mutton Karahi', 'Beef Karahi',
    'Handi', 'Daal & Sabzi', 'Rice', 'Naan-Roti', 'Salad & Raita',
    'Pizza', 'Special Pizza', 'Burgers', 'Rolls & Shawarma', 'Wings & Fries',
    'Pasta', 'Sweets', 'Chai', 'Drinks'
  ];

  const FOOD_SECTIONS = [
    { id: 'tandoor', label: 'Tandoor', desc: 'Naan, Roti, Roghni Naan & Tandoori Breads' },
    { id: 'bbq', label: 'Bar B Q', desc: 'Tikka, Malai Boti, Leg/Chest Pieces & Kabab' },
    { id: 'fast_food', label: 'Fast Food', desc: 'Pizza, Burgers, Shawarma, Rolls, Wings & Pasta' },
    { id: 'pakistani', label: 'Pakistani Food', desc: 'Karahi, Handi, Daal, Sabzi, Biryani & Pulao' }
  ];

  function classifyFoodSection(itemName, categoryName = '', explicitDept = '') {
    if (explicitDept && ['tandoor', 'bbq', 'fast_food', 'pakistani'].includes(explicitDept)) return explicitDept;
    const text = `${categoryName} ${itemName}`.toLowerCase();
    if (text.includes('naan') || text.includes('roti') || text.includes('tandoor') || text.includes('kulcha')) return 'tandoor';
    if (text.includes('bar b q') || text.includes('bbq') || text.includes('tikka') || text.includes('boti') || text.includes('kabab') || text.includes('leg piece') || text.includes('chest piece')) return 'bbq';
    if (text.includes('pizza') || text.includes('burger') || text.includes('shawarma') || text.includes('roll') || text.includes('wings') || text.includes('fries') || text.includes('nuggets') || text.includes('pasta')) return 'fast_food';
    return 'pakistani';
  }

  const NAV_MODULES = [
    { id: 'overview', label: 'Dashboard', icon: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>' },
    { id: 'sections', label: 'Food For Section', icon: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>' },
    { id: 'orders', label: 'Live Orders', icon: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/>' },
    { id: 'kitchen', label: 'Kitchen KDS', icon: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>' },
    { id: 'riders', label: 'Riders & COD', icon: '<circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>' },
    { id: 'accounts', label: 'Accounts', icon: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>' },
    { id: 'menu', label: 'Menu & Deals', icon: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>' },
    { id: 'parchi', label: 'Parchi & RawBT', icon: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>' },
    { id: 'tables', label: 'Tables & QR', icon: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3z"/><path d="M18 18h3v3h-3z"/>' },
    { id: 'zreport', label: 'Z-Report & P&L', icon: '<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>' },
    { id: 'ai', label: 'AI Manager', icon: '<path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/>' },
    { id: 'permissions', label: 'Staff & RBAC', icon: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>' },
    { id: 'audit', label: 'Audit Log', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>' },
    { id: 'settings', label: 'Settings', icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>' }
  ];

  const DEFAULT_PARCHI = {
    headerTitle: 'DERA SHANWARI',
    headerSubtitle: 'Restaurant & Fast Food',
    phoneOverride: '',
    kitchenHeading: 'KITCHEN TOKEN / PARCHI',
    topBanner: 'Bismillah-ir-Rahman-ir-Rahim',
    preItemsNote: '',
    postTotalNote: '',
    urduGreeting: 'خوش آمدید - شکریہ',
    footerMessage: 'Thank you for dining with Dera Shanwari!',
    features: {
      printKitchenFirst: true,
      showHeader: true,
      showAddress: true,
      showPhone: true,
      showOrderNumber: true,
      showOrderType: true,
      showSource: true,
      showDateTime: true,
      showTableGuests: true,
      showCustomerName: true,
      showCustomerPhone: true,
      showDeliveryAddress: true,
      showDishNotes: true,
      showModifiers: true,
      showCustomerPrices: true,
      showKitchenPrices: false,
      showBreakdown: true,
      showPayment: true,
      showRider: true,
      showTopBanner: false,
      showPreItemsNote: false,
      showPostTotalNote: false,
      showUrduGreeting: true,
      showFooter: true
    },
    sectionOrder: [
      { id: 'banner', label: 'Top Banner / Bismillah Line' },
      { id: 'order_meta', label: 'Order #, Type, Table & Time' },
      { id: 'customer', label: 'Customer Name, Phone & Address' },
      { id: 'items', label: 'Ordered Items & Notes' },
      { id: 'totals', label: 'Subtotal, Delivery, Discount & Total' },
      { id: 'payment', label: 'Payment Method & Status' },
      { id: 'rider', label: 'Assigned Rider Details' },
      { id: 'footer', label: 'Post-Total Note, Urdu Greeting & Footer' }
    ]
  };

  const PAPER_PRESETS = {
    '58': { mm: 58, chars: 32, px: 384 },
    '80': { mm: 80, chars: 42, px: 576 }
  };

  // Clear any legacy client-side Gemini API key that previous versions may have saved in localStorage
  try { localStorage.removeItem('dera_gemini_api_key_v1'); } catch (_) {}

  const state = {
    user: null,
    adminProfile: null,
    activeModule: 'overview',
    activeFoodSection: 'tandoor',
    sectionDateFilter: 'today',
    reportRange: 'today', // today | 7d | month | all
    orderStatusFilter: 'all',
    orderSearch: '',
    customCategories: JSON.parse(localStorage.getItem('dera_custom_cats_v1') || '[]'),
    editingMenuId: null,
    menuSearch: '',
    menuCatFilter: 'All',
    draftImageDataUrl: '',
    draftVariants: [
      { name: 'Full', pricePkr: '' },
      { name: 'Half', pricePkr: '' }
    ],
    previewSlipType: 'customer',
    openingCashDrawer: toPkrInt(localStorage.getItem('dera_opening_cash_v1') || 5000),
    autoPrintedOrderIds: new Set(JSON.parse(localStorage.getItem('dera_autoprinted_ids_v1') || '[]')),

    orders: [],
    menuItems: [],
    tables: [],
    waiters: [],
    riders: [],
    assignments: [],
    riderSos: [],
    adminsList: [],
    expenses: [],
    auditEvents: [],
    usersList: [],
    customersList: [],
    customerAddresses: [],
    locationSessions: [],
    accountAuditLogs: [],
    staffActivities: [],
    dailyDeals: [],
    accountCategory: 'all',
    accountSearch: '',
    selectedAccountUid: null,

    dataLoaded: false,
    lastSyncAt: 0,
    syncError: '',

    settings: {
      id: 'default',
      name: 'Dera Shanwari seeray',
      urduName: 'دیرہ شنواری',
      phone: '0343-0100786',
      officialWhatsApp: '03430100786',
      easypaisaNumber: '0343-0100786',
      easypaisaTitle: 'Dera Shanwari Restaurant',
      jazzcashNumber: '0343-0100786',
      jazzcashTitle: 'Dera Shanwari Restaurant',
      openingTime: '12:00',
      closingTime: '02:00',
      openingHours: '12:00 PM - 02:00 AM',
      address: 'Seeray, Mandi Bahauddin',
      defaultDeliveryFeePkr: 50,
      taxPercent: 0,
      paperWidthPreset: localStorage.getItem('dera_admin_paper_preset') || '58',
      paperMm: Number(localStorage.getItem('dera_admin_paper_mm')) || 58,
      paperChars: Number(localStorage.getItem('dera_admin_paper_chars')) || 32,
      printerEngine: localStorage.getItem('dera_admin_printer_engine') || 'rawbt_image',
      autoPrintWebOrders: true,
      dailyClosingTime: '02:30',
      customerWebsiteUrl: DEFAULT_CUSTOMER_WEBSITE_URL,
      aiBackendEndpoint: localStorage.getItem('dera_ai_backend_url_v2') || (runtime.functionsBaseUrl ? `${runtime.functionsBaseUrl}/aiOperationsManager` : ''),
      aiModel: localStorage.getItem('dera_gemini_model_v1') || 'gemini-2.5-flash'
    },
    parchi: JSON.parse(localStorage.getItem('dera_parchi_layout_v1') || 'null') || structuredClone(DEFAULT_PARCHI),

    pendingAiAction: null,
    aiChat: [
      {
        role: 'bot',
        text: 'Assalam-o-Alaikum! Main Dera Shanwari ka Personal AI Operations Manager hoon.\n• Sensitive actions (Rider/Staff suspend ya approve) hamesha aap ki confirmation aur Audit Log ke baad hi execute honge.\n• Aap pooch sakte hain: "Aaj Tandoor aur Bar B Q kitna sale hua?", "Aaj ki daily report PDF bana do", ya "Usman Rider suspend kar do".'
      }
    ],
    aiLoading: false
  };

  let unsubs = [];
  const $ = (id) => document.getElementById(id);
  const esc = escapeHtml;
  const fmtPkr = formatPkr;

  function showToast(msg, isError = false) {
    const el = $('toastBanner');
    if (!el) return;
    el.textContent = msg;
    el.style.borderColor = isError ? '#ef4444' : '';
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), isError ? 4200 : 2800);
  }

  function updateSyncBanner() {
    const banner = $('syncStatusBanner');
    const dot = $('syncIndicatorDot');
    const txt = $('syncStatusText');
    const online = navigator.onLine;

    if (dot) dot.className = `sync-dot ${online && !state.syncError ? 'online' : 'offline'}`;
    if (txt) {
      if (!online) txt.textContent = 'Offline Mode';
      else if (state.syncError) txt.textContent = 'Sync Error';
      else if (state.lastSyncAt) txt.textContent = `Synced ${formatAgeShort(Date.now() - state.lastSyncAt)}`;
      else txt.textContent = 'Connecting...';
    }

    if (!banner) return;
    const msgs = [];
    if (runtime.mode !== 'production') {
      msgs.push(`ENVIRONMENT: ${runtime.mode.toUpperCase()} (${runtime.config.projectId})`);
    }
    if (!online) {
      msgs.push('Offline — live updates paused. Changes require network connectivity.');
    } else if (state.syncError) {
      msgs.push(`Sync warning: ${state.syncError}`);
    } else if (state.lastSyncAt && Date.now() - state.lastSyncAt > 180000) {
      msgs.push(`Data may be stale (last update ${formatAgeShort(Date.now() - state.lastSyncAt)}).`);
    }

    if (!msgs.length) {
      banner.classList.add('hidden');
      banner.innerHTML = '';
    } else {
      banner.classList.remove('hidden');
      banner.classList.toggle('has-failed', Boolean(state.syncError || !online));
      banner.classList.toggle('env-banner', runtime.mode !== 'production' && online && !state.syncError);
      banner.innerHTML = `<span>${esc(msgs.join(' • '))}</span>`;
    }
  }

  async function logAudit(params) {
    if (!state.user) return;
    const ev = buildAuditEvent({
      actorUid: state.user.uid,
      actorName: state.adminProfile?.name || state.user.displayName || state.user.email || 'Admin',
      actorRole: 'admin',
      serverTimestampFn: serverTimestamp,
      ...params
    });
    try {
      await setDoc(doc(db, 'auditEvents', ev.id), ev);
    } catch (err) {
      console.error('Audit log write failed:', err);
      showToast('Warning: audit event could not be recorded (' + (err.message || 'error') + ')', true);
    }
  }

  async function logAccountAudit({ targetUid, action, reason = '', before = null, after = null, summary = '' }) {
    if (!state.user) return;
    const logId = `acct_audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const entry = {
      id: logId,
      adminUid: state.user.uid,
      adminName: state.adminProfile?.name || state.user.displayName || state.user.email || 'Admin',
      targetUid: String(targetUid || ''),
      action: String(action || 'ACCOUNT_UPDATED'),
      reason: String(reason || ''),
      before: before || null,
      after: after || null,
      summary: summary || `${action} on ${targetUid}`,
      timestamp: serverTimestamp(),
      clientTimestamp: new Date().toISOString()
    };
    try {
      await setDoc(doc(db, 'accountAuditLogs', logId), entry);
    } catch (err) {
      console.warn('accountAuditLogs write warning:', err.message);
    }
    await logAudit({
      actionType: action,
      targetCollection: 'users',
      targetId: targetUid,
      summary: entry.summary,
      before,
      after
    });
  }

  function buildUnifiedAccountsList() {
    const map = new Map();
    const upsert = (uid, patch) => {
      if (!uid) return;
      const prev = map.get(uid) || {
        uid,
        name: 'Unnamed Account',
        photoUrl: '',
        phone: '',
        email: '',
        role: 'customer',
        status: 'active',
        blocked: false,
        isOnline: false,
        createdAt: '',
        lastActivityAt: '',
        permissions: {},
        sourceCollection: 'users',
        completedOrdersCount: 0,
        bike: ''
      };
      map.set(uid, {
        ...prev,
        ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined && v !== null && v !== '')),
        blocked: patch.blocked !== undefined ? Boolean(patch.blocked) : prev.blocked,
        isOnline: patch.isOnline !== undefined ? Boolean(patch.isOnline) : prev.isOnline,
        permissions: { ...(prev.permissions || {}), ...(patch.permissions || {}) }
      });
    };

    state.usersList.forEach((u) => {
      const st = u.blocked ? 'blocked' : String(u.status || 'active').toLowerCase();
      upsert(u.uid || u.id, {
        name: u.displayName || u.name,
        photoUrl: u.photoUrl || u.photoURL,
        phone: u.phone,
        email: u.email,
        role: String(u.role || 'customer').toLowerCase(),
        status: st,
        blocked: Boolean(u.blocked || st === 'blocked'),
        createdAt: u.createdAt,
        lastActivityAt: u.lastLoginAt || u.updatedAt,
        permissions: u.permissions || {},
        sourceCollection: 'users'
      });
    });

    state.customersList.forEach((c) => {
      const uid = c.uid || c.id;
      upsert(uid, {
        name: c.displayName || c.name || 'Customer',
        photoUrl: c.photoUrl || c.photoURL || '',
        phone: c.phone || '',
        email: c.email || '',
        role: 'customer',
        status: c.blocked ? 'blocked' : String(c.status || 'active').toLowerCase(),
        blocked: Boolean(c.blocked || c.status === 'blocked'),
        createdAt: c.createdAt || c.firstOrderAt || '',
        lastActivityAt: c.lastOrderAt || c.updatedAt || '',
        completedOrdersCount: Number(c.totalCompletedOrders || c.completedOrdersCount || 0),
        sourceCollection: 'customers'
      });
    });

    state.waiters.forEach((w) => {
      const roleVal = String(w.role || 'waiter').toLowerCase();
      const role = (roleVal === 'counter' || roleVal === 'cashier') ? 'counter' : 'waiter';
      const st = w.blocked ? 'blocked' : String(w.approvalStatus || w.status || 'pending').toLowerCase();
      upsert(w.uid || w.id, {
        name: w.name || 'Staff Member',
        photoUrl: w.photoUrl || '',
        phone: w.phone || '',
        email: w.email || '',
        role,
        status: st,
        blocked: Boolean(w.blocked || st === 'blocked'),
        isOnline: Boolean(w.isOnline),
        createdAt: w.createdAt || '',
        lastActivityAt: w.lastSeenAt || w.updatedAt || '',
        permissions: w.permissions || {},
        sourceCollection: 'waiters'
      });
    });

    state.riders.forEach((r) => {
      const st = r.blocked ? 'blocked' : String(r.approvalStatus || r.status || 'pending').toLowerCase();
      upsert(r.uid || r.id, {
        name: r.name || 'Rider',
        photoUrl: r.photoUrl || '',
        phone: r.phone || '',
        email: r.email || '',
        role: 'rider',
        status: st,
        blocked: Boolean(r.blocked || st === 'blocked'),
        isOnline: Boolean(r.isOnline),
        bike: r.bike || '',
        createdAt: r.createdAt || '',
        lastActivityAt: r.lastSeenAt || r.updatedAt || '',
        sourceCollection: 'riders'
      });
    });

    state.adminsList.forEach((a) => {
      const st = a.blocked ? 'blocked' : (a.active === false ? 'suspended' : 'active');
      upsert(a.uid || a.id, {
        name: a.name || 'Admin',
        photoUrl: a.photoUrl || '',
        phone: a.phone || '',
        email: a.email || '',
        role: 'admin',
        status: st,
        blocked: Boolean(a.blocked),
        createdAt: a.createdAt || '',
        lastActivityAt: a.updatedAt || '',
        sourceCollection: 'admins'
      });
    });

    // Attach active live location sessions & computed completed order counts
    const activeLocMap = new Map();
    state.locationSessions.forEach((s) => {
      if (s.isActive && s.ownerUid) activeLocMap.set(s.ownerUid, s);
    });

    return [...map.values()].map((acct) => {
      const phoneKey = normalizePhoneKey(acct.phone);
      const custCompleted = acct.role === 'customer'
        ? state.orders.filter((o) => o.status === 'completed' && ((o.customerUid && o.customerUid === acct.uid) || (phoneKey && normalizePhoneKey(o.customerPhone) === phoneKey))).length
        : 0;
      return {
        ...acct,
        completedOrdersCount: Math.max(Number(acct.completedOrdersCount || 0), custCompleted),
        liveLocationSession: activeLocMap.get(acct.uid) || null
      };
    }).sort((a, b) => String(b.lastActivityAt || b.createdAt || '').localeCompare(String(a.lastActivityAt || a.createdAt || '')));
  }

  function formatTime12h(hhmm) {
    if (!hhmm || !hhmm.includes(':')) return hhmm || '';
    const [hStr, mStr] = hhmm.split(':');
    let h = Number(hStr);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${mStr} ${ampm}`;
  }

  function updateHeaderBranding() {
    $('sidebarBrandTitle').textContent = state.settings.name || 'Dera Shanwari';
    $('sidebarBrandUrdu').textContent = state.settings.urduName || 'دیرہ شنواری';
    $('storeHoursText').textContent = state.settings.openingHours || `${formatTime12h(state.settings.openingTime)} - ${formatTime12h(state.settings.closingTime)}`;
  }

  function isWithinFilter(iso, mode) {
    if (mode === 'all' || !iso) return true;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return true;
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (mode === 'today') return d.getTime() >= startToday;
    if (mode === '7d') return d.getTime() >= startToday - 7 * 86400000;
    if (mode === 'month') {
      const startMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      return d.getTime() >= startMonth;
    }
    return true;
  }

  // ---------------- CRISP BITMAP PNG RAWBT PRINTING ----------------
  function padLine(left, right, width) {
    const l = String(left), r = String(right);
    const clip = l.slice(0, Math.max(4, width - r.length - 1));
    return clip + ' '.repeat(Math.max(1, width - clip.length - r.length)) + r;
  }

  function centerLine(txt, width) {
    const s = String(txt || '');
    if (s.length >= width) return s.slice(0, width);
    return ' '.repeat(Math.floor((width - s.length) / 2)) + s;
  }

  function buildCleanReceiptLines(rawOrder, slipType = 'customer') {
    const order = normalizeOrder(rawOrder.id, rawOrder);
    const w = state.settings.paperChars || 32;
    const sep = '-'.repeat(w);
    const p = state.parchi;
    const f = p.features;
    const isKitchen = slipType === 'kitchen';
    const items = order.items;
    const out = [];

    const pushSec = (secId) => {
      if (secId === 'banner' && f.showTopBanner && p.topBanner) {
        out.push({ text: p.topBanner, align: 'center', bold: true });
        out.push({ text: sep, align: 'left' });
      } else if (secId === 'order_meta') {
        if (f.showHeader) {
          out.push({ text: p.headerTitle || 'DERA SHANWARI', align: 'center', bold: true, size: 1.25 });
          if (p.headerSubtitle) out.push({ text: p.headerSubtitle, align: 'center' });
          if (state.settings.urduName) out.push({ text: state.settings.urduName, align: 'center', bold: true, urdu: true });
          if (f.showAddress && state.settings.address) out.push({ text: state.settings.address, align: 'center' });
          const tel = p.phoneOverride || state.settings.phone;
          if (f.showPhone && tel) out.push({ text: `Tel: ${tel}`, align: 'center' });
          out.push({ text: sep, align: 'left' });
        }
        out.push({ text: isKitchen ? (p.kitchenHeading || 'KITCHEN TOKEN / PARCHI') : 'CUSTOMER RECEIPT', align: 'center', bold: true });
        out.push({ text: sep, align: 'left' });
        const oId = f.showOrderNumber ? `Order: ${order.orderNumber}` : '';
        const oTp = f.showOrderType ? orderTypeDisplayLabel(order.orderType).toUpperCase() : '';
        if (oId || oTp) out.push({ text: padLine(oId, oTp, w), align: 'left', bold: true });
        if (f.showSource && order.channel) out.push({ text: `Channel: ${order.channel.toUpperCase()}`, align: 'left' });
        if (f.showDateTime) out.push({ text: `Time: ${order.timeStr || new Date().toLocaleString()}`, align: 'left' });
        if (f.showTableGuests && order.tableId) {
          out.push({ text: `Table: ${order.tableLabel || order.tableId} | ${order.guestCount} Guests`, align: 'left' });
        }
        out.push({ text: sep, align: 'left' });
      } else if (secId === 'customer') {
        let hasC = false;
        if (f.showCustomerName && order.customerName) { out.push({ text: `Customer: ${order.customerName}`, align: 'left' }); hasC = true; }
        if (f.showCustomerPhone && order.customerPhone) { out.push({ text: `Phone:    ${order.customerPhone}`, align: 'left' }); hasC = true; }
        if (f.showDeliveryAddress && order.deliveryAddress) { out.push({ text: `Address:  ${order.deliveryAddress}`, align: 'left' }); hasC = true; }
        if (f.showDeliveryAddress && order.note) { out.push({ text: `Note:     ${order.note}`, align: 'left' }); hasC = true; }
        if (hasC) out.push({ text: sep, align: 'left' });
      } else if (secId === 'items') {
        if (f.showPreItemsNote && p.preItemsNote) {
          out.push({ text: p.preItemsNote, align: 'left' });
          out.push({ text: sep, align: 'left' });
        }
        items.forEach((it) => {
          const showP = isKitchen ? f.showKitchenPrices : f.showCustomerPrices;
          const lbl = `${it.quantity}x ${it.name}${it.variantName ? ' (' + it.variantName + ')' : ''}`;
          out.push({ text: showP ? padLine(lbl, fmtPkr(it.lineTotalPkr), w) : lbl, align: 'left', bold: true });
          if (f.showDishNotes && it.notes) out.push({ text: `  Note: ${it.notes}`, align: 'left' });
        });
        out.push({ text: sep, align: 'left' });
      } else if (secId === 'totals' && !isKitchen) {
        if (f.showBreakdown) {
          out.push({ text: padLine('Subtotal', fmtPkr(order.subtotalPkr), w), align: 'left' });
          if (order.discountPkr > 0) out.push({ text: padLine('Discount', '-' + fmtPkr(order.discountPkr), w), align: 'left' });
          if (order.deliveryFeePkr > 0) out.push({ text: padLine('Delivery Fee', fmtPkr(order.deliveryFeePkr), w), align: 'left' });
          if (order.taxPkr > 0) out.push({ text: padLine('Tax', fmtPkr(order.taxPkr), w), align: 'left' });
          out.push({ text: sep, align: 'left' });
        }
        out.push({ text: padLine('TOTAL', fmtPkr(order.totalPkr), w), align: 'left', bold: true, size: 1.2 });
        if (order.paidPkr > 0 && order.balancePkr > 0) {
          out.push({ text: padLine('Paid', fmtPkr(order.paidPkr), w), align: 'left' });
          out.push({ text: padLine('Balance Due', fmtPkr(order.balancePkr), w), align: 'left', bold: true });
        }
        out.push({ text: sep, align: 'left' });
      } else if (secId === 'payment' && !isKitchen && f.showPayment) {
        out.push({ text: padLine('Payment', `${order.paymentMethod} (${order.paymentStatus.toUpperCase()})`, w), align: 'left' });
        out.push({ text: sep, align: 'left' });
      } else if (secId === 'rider' && !isKitchen && f.showRider && order.riderName) {
        out.push({ text: `Rider: ${order.riderName} (${order.riderPhone || ''})`, align: 'left' });
        out.push({ text: sep, align: 'left' });
      } else if (secId === 'footer') {
        if (f.showPostTotalNote && p.postTotalNote) out.push({ text: p.postTotalNote, align: 'center' });
        if (f.showUrduGreeting && p.urduGreeting) out.push({ text: p.urduGreeting, align: 'center', bold: true, urdu: true });
        if (f.showFooter && p.footerMessage) out.push({ text: p.footerMessage, align: 'center' });
      }
    };

    p.sectionOrder.forEach((s) => pushSec(s.id));
    return out;
  }

  function renderReceiptPreviewText(order, slipType = 'customer') {
    const w = state.settings.paperChars || 32;
    return buildCleanReceiptLines(order, slipType)
      .map((row) => (row.align === 'center' ? centerLine(row.text, w) : row.text))
      .join('\n');
  }

  function renderReceiptToPngDataUrl(order, slipType = 'customer') {
    const preset = PAPER_PRESETS[state.settings.paperWidthPreset] || PAPER_PRESETS['58'];
    const canvasW = preset.px;
    const rows = buildCleanReceiptLines(order, slipType);
    const baseFont = canvasW >= 500 ? 22 : 17;
    const lineH = Math.round(baseFont * 1.42);
    const padY = 24;
    const canvasH = padY * 2 + rows.length * lineH + 30;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';

    let y = padY;
    rows.forEach((r) => {
      const fSize = Math.round(baseFont * (r.size || 1));
      const family = r.urdu ? '"Noto Sans Arabic", Tahoma, sans-serif' : '"Courier New", Courier, monospace';
      ctx.font = `${r.bold ? 'bold ' : ''}${fSize}px ${family}`;
      if (r.align === 'center') {
        ctx.textAlign = 'center';
        ctx.fillText(r.text, canvasW / 2, y);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(r.text, 8, y);
      }
      y += lineH;
    });

    return canvas.toDataURL('image/png');
  }

  async function printViaRawBT(order, slipType = 'customer') {
    try {
      if (state.settings.printerEngine === 'browser_print') {
        const area = $('printOutputArea');
        area.innerHTML = `<pre style="font-family:monospace;font-size:12px;white-space:pre-wrap;">${esc(renderReceiptPreviewText(order, slipType))}</pre>`;
        setTimeout(() => window.print(), 120);
        showToast('Opened Browser Print Preview');
        return;
      }
      if (state.settings.printerEngine === 'rawbt_text') {
        const asciiOnly = renderReceiptPreviewText(order, slipType).replace(/[^\x20-\x7E\n]/g, ' ');
        const b64 = btoa(asciiOnly + '\n\n\n');
        window.location.href = 'rawbt:base64,' + b64;
        showToast('Sent Clean Text to RawBT');
        return;
      }
      const pngDataUrl = renderReceiptToPngDataUrl(order, slipType);
      window.location.href = 'rawbt:' + pngDataUrl;
      showToast('Sent Crisp Slip to RawBT');
    } catch (err) {
      showToast('Print error: ' + (err.message || 'Check RawBT connection'), true);
    }
  }

  async function handleOrderPrint(order, mode = 'both') {
    if (mode === 'both' && state.parchi.features.printKitchenFirst) {
      await printViaRawBT(order, 'kitchen');
      setTimeout(() => printViaRawBT(order, 'customer'), 1100);
    } else {
      await printViaRawBT(order, mode === 'kitchen' ? 'kitchen' : 'customer');
    }
  }

  function getSampleOrder() {
    return {
      id: 'DS-1945-102',
      orderNumber: 'DS-1945-102',
      orderType: 'delivery',
      channel: 'customer_web',
      timeStr: new Date().toLocaleString([], { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
      tableId: 'table_3',
      tableLabel: 'Table 3',
      guestCount: 4,
      customerName: 'Hamza Khan',
      customerPhone: '03001234567',
      deliveryAddress: 'House 14, Street 6, Gulshan M',
      note: 'Call on arrival at gate',
      deliveryFeePkr: toPkrInt(state.settings.defaultDeliveryFeePkr || 150),
      paymentMethod: 'Cash',
      paymentStatus: 'unpaid',
      riderName: 'Bilal Ahmad',
      riderPhone: '03119876543',
      items: [
        { itemId: 'sample1', name: 'Mutton Shanwari Karahi', variantName: 'Full', quantity: 1, unitPricePkr: 3600 },
        { itemId: 'sample2', name: 'Roghni Naan', quantity: 4, unitPricePkr: 90, notes: 'Send green chutney extra' }
      ]
    };
  }

  function getScannableQrHtml(url, size = 144) {
    const encoded = encodeURIComponent(url);
    return `<img src="https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=4&data=${encoded}" width="${size}" height="${size}" alt="Table QR" style="display:block;border-radius:8px;background:#fff;" loading="lazy" />`;
  }

  // ---------------- 4 FOOD DEPARTMENTS ANALYTICS ----------------
  function computeDepartmentBreakdown() {
    const summary = {
      tandoor: { qty: 0, sales: 0, items: {}, history: [] },
      bbq: { qty: 0, sales: 0, items: {}, history: [] },
      fast_food: { qty: 0, sales: 0, items: {}, history: [] },
      pakistani: { qty: 0, sales: 0, items: {}, history: [] }
    };

    const menuLookup = new Map();
    state.menuItems.forEach((m) => menuLookup.set(String(m.name || '').toLowerCase(), m));

    state.orders.forEach((o) => {
      if (o.status === 'cancelled') return;
      if (!isWithinFilter(o.createdAt, state.sectionDateFilter)) return;

      o.items.forEach((it) => {
        const meta = menuLookup.get(String(it.name || '').toLowerCase());
        const dept = classifyFoodSection(it.name, meta?.categoryName || '', meta?.department || '');
        const bucket = summary[dept];
        if (!bucket) return;
        bucket.qty += it.quantity;
        bucket.sales += it.lineTotalPkr;

        const itemKey = it.variantName ? `${it.name} (${it.variantName})` : it.name;
        if (!bucket.items[itemKey]) bucket.items[itemKey] = { qty: 0, sales: 0 };
        bucket.items[itemKey].qty += it.quantity;
        bucket.items[itemKey].sales += it.lineTotalPkr;

        bucket.history.push({
          orderNumber: o.orderNumber,
          itemName: itemKey,
          qty: it.quantity,
          total: it.lineTotalPkr,
          target: o.tableLabel || o.customerName || 'Walk-in',
          time: o.createdAt ? new Date(o.createdAt).toLocaleString([], { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''
        });
      });
    });

    return summary;
  }

  // ---------------- ORDER, PAYMENT & COD SERVER MUTATIONS ----------------
  async function updateOrderStatusAdmin(orderId, nextStatus, reason = '') {
    const orderRef = doc(db, 'orders', orderId);
    const nowIso = new Date().toISOString();

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) throw new Error('Order not found');
      const current = normalizeOrder(snap.id, snap.data());
      if (!canTransitionOrder(current.status, nextStatus)) {
        throw new Error(`Invalid transition: ${current.status} -> ${nextStatus}`);
      }

      const patch = {
        status: nextStatus,
        updatedAt: serverTimestamp(),
        updatedByUid: state.user.uid,
        version: current.version + 1
      };
      if (nextStatus === 'preparing' && !current.acceptedAt) patch.acceptedAt = serverTimestamp();
      if (nextStatus === 'ready') patch.readyAt = serverTimestamp();
      if (nextStatus === 'dispatched') patch.dispatchedAt = serverTimestamp();
      if (nextStatus === 'delivered') patch.deliveredAt = serverTimestamp();
      if (nextStatus === 'completed') patch.completedAt = serverTimestamp();
      if (nextStatus === 'cancelled') {
        patch.cancelledAt = serverTimestamp();
        patch.cancelReason = reason;
      }

      tx.update(orderRef, patch);

      if (current.trackingToken) {
        const trackRef = doc(db, 'publicOrderTracking', current.trackingToken);
        const tSnap = await tx.get(trackRef);
        if (tSnap.exists()) {
          tx.update(trackRef, { status: nextStatus, updatedAt: serverTimestamp() });
        }
      }

      // Release table automatically if dine-in order completed or cancelled
      if ((nextStatus === 'completed' || nextStatus === 'cancelled') && current.tableId) {
        const tblRef = doc(db, 'tables', current.tableId);
        const tblSnap = await tx.get(tblRef);
        if (tblSnap.exists() && tblSnap.data().activeOrderId === orderId) {
          tx.update(tblRef, {
            status: 'available',
            activeOrderId: '',
            guestCount: 0,
            updatedAt: serverTimestamp(),
            version: (Number(tblSnap.data().version) || 1) + 1
          });
        }
      }
    });

    if (nextStatus === 'cancelled') {
      await logAudit({
        actionType: 'ORDER_CANCELLED',
        targetCollection: 'orders',
        targetId: orderId,
        summary: `Order cancelled (${reason || 'Admin action'})`,
        metadata: { reason, at: nowIso }
      });
    }
  }

  async function verifyOnlinePayment(orderId, approve, reason = '') {
    const orderRef = doc(db, 'orders', orderId);
    let orderNumber = orderId;
    let totalPkr = 0;

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) throw new Error('Order not found');
      const cur = normalizeOrder(snap.id, snap.data());
      orderNumber = cur.orderNumber;
      totalPkr = cur.totalPkr;

      if (approve) {
        tx.update(orderRef, {
          paymentStatus: 'paid',
          paymentVerificationStatus: 'verified',
          paidPkr: cur.totalPkr,
          balancePkr: 0,
          paymentVerifiedByUid: state.user.uid,
          paymentVerifiedAt: serverTimestamp(),
          updatedByUid: state.user.uid,
          updatedAt: serverTimestamp(),
          version: cur.version + 1
        });
        if (cur.trackingToken) {
          const trackRef = doc(db, 'publicOrderTracking', cur.trackingToken);
          const tSnap = await tx.get(trackRef);
          if (tSnap.exists()) tx.update(trackRef, { paymentStatus: 'paid', updatedAt: serverTimestamp() });
        }
      } else {
        tx.update(orderRef, {
          paymentStatus: 'unpaid',
          paymentVerificationStatus: 'rejected',
          paymentRejectReason: reason,
          paidPkr: 0,
          balancePkr: cur.totalPkr,
          updatedByUid: state.user.uid,
          updatedAt: serverTimestamp(),
          version: cur.version + 1
        });
      }
    });

    await logAudit({
      actionType: approve ? 'PAYMENT_VERIFIED' : 'PAYMENT_REJECTED',
      targetCollection: 'orders',
      targetId: orderId,
      amountPkr: approve ? totalPkr : 0,
      summary: approve
        ? `Verified online payment for Order #${orderNumber} (${fmtPkr(totalPkr)})`
        : `Rejected online payment proof for Order #${orderNumber}: ${reason}`
    });
  }

  async function issueOrderRefund(orderId, reason) {
    const orderRef = doc(db, 'orders', orderId);
    let orderNumber = orderId;
    let refundAmt = 0;

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists()) throw new Error('Order not found');
      const cur = normalizeOrder(snap.id, snap.data());
      orderNumber = cur.orderNumber;
      refundAmt = cur.paidPkr || cur.totalPkr;
      tx.update(orderRef, {
        paymentStatus: 'refunded',
        status: 'cancelled',
        refundReason: reason,
        refundedAt: serverTimestamp(),
        updatedByUid: state.user.uid,
        updatedAt: serverTimestamp(),
        version: cur.version + 1
      });
    });

    await logAudit({
      actionType: 'REFUND_ISSUED',
      targetCollection: 'orders',
      targetId: orderId,
      amountPkr: -refundAmt,
      summary: `Refund issued for Order #${orderNumber} (${fmtPkr(refundAmt)}): ${reason}`,
      metadata: { reason }
    });
  }

  async function verifyCodAssignment(assignId, receivedAmountPkr, notes = '') {
    const received = toPkrInt(receivedAmountPkr);
    const assignRef = doc(db, 'riderAssignments', assignId);
    let metaSummary = '';
    let discrepancy = 0;

    await runTransaction(db, async (tx) => {
      const aSnap = await tx.get(assignRef);
      if (!aSnap.exists()) throw new Error('Assignment not found');
      const a = normalizeAssignment(aSnap.id, aSnap.data());
      discrepancy = received - a.cashDuePkr;
      const handoverStatus = discrepancy === 0 ? 'received_by_counter' : 'discrepancy';
      metaSummary = `COD verified Order #${a.orderNumber}: received ${fmtPkr(received)} vs due ${fmtPkr(a.cashDuePkr)}`;

      tx.update(assignRef, {
        cashHandoverStatus: handoverStatus,
        counterReceivedByUid: state.user.uid,
        counterReceivedPkr: received,
        discrepancyPkr: discrepancy,
        notes,
        receivedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        version: a.version + 1
      });

      if (a.orderId) {
        const ordRef = doc(db, 'orders', a.orderId);
        const oSnap = await tx.get(ordRef);
        if (oSnap.exists()) {
          const o = normalizeOrder(oSnap.id, oSnap.data());
          const paid = Math.min(o.totalPkr, received);
          const balance = Math.max(0, o.totalPkr - paid);
          const paySt = derivePaymentStatusFromAmounts(o.totalPkr, paid);
          tx.update(ordRef, {
            status: paySt === 'paid' ? 'completed' : o.status,
            paymentStatus: paySt,
            paidPkr: paid,
            balancePkr: balance,
            cashHandoverStatus: handoverStatus,
            completedAt: paySt === 'paid' ? serverTimestamp() : (o.completedAt || null),
            updatedByUid: state.user.uid,
            updatedAt: serverTimestamp(),
            version: o.version + 1
          });
        }
      }
    });

    await logAudit({
      actionType: discrepancy === 0 ? 'COD_VERIFIED' : 'COD_DISCREPANCY',
      targetCollection: 'riderAssignments',
      targetId: assignId,
      amountPkr: received,
      summary: metaSummary,
      metadata: { discrepancyPkr: discrepancy, notes }
    });
  }

  // ---------------- PDF REPORT ----------------
  function generatePdfReport(title = 'Executive Financial & Operations Report') {
    const rangeOrders = state.orders.filter((o) => isWithinFilter(o.createdAt, state.reportRange));
    const rangeExp = state.expenses.filter((e) => isWithinFilter(e.createdAt, state.reportRange));
    const rangeAssign = state.assignments.filter((a) => isWithinFilter(a.assignedAt || a.updatedAt, state.reportRange));
    const rec = reconcileFinancialReport({
      orders: rangeOrders,
      expenses: rangeExp,
      assignments: rangeAssign,
      openingCashPkr: state.openingCashDrawer
    });
    const deptData = computeDepartmentBreakdown();

    const area = $('printOutputArea');
    area.innerHTML = `
      <div style="border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:12px;">
        <h2>${esc(state.settings.name)} (${esc(state.settings.urduName)})</h2>
        <p>${esc(state.settings.address)} | Tel: ${esc(state.settings.phone)} | Hours: ${esc(state.settings.openingHours)}</p>
        <p><strong>${esc(title)}</strong> (${esc(state.reportRange.toUpperCase())}) • Generated: ${new Date().toLocaleString()}</p>
      </div>
      <p><strong>Valid Orders:</strong> ${rec.totalOrders} (Cancelled: ${rec.cancelledOrders}) | <strong>Paid Sales:</strong> ${fmtPkr(rec.paidTotalPkr)} | <strong>Unpaid Balance:</strong> ${fmtPkr(rec.unpaidBalancePkr)} | <strong>Refunds:</strong> ${fmtPkr(rec.refundedPkr)} | <strong>Expenses:</strong> ${fmtPkr(rec.expensesPkr)} | <strong>Expected Cash Drawer:</strong> ${fmtPkr(rec.expectedCashDrawerPkr)}</p>
      <h3 style="margin-top:12px;">4 Food Departments Summary</h3>
      <table class="pdf-table">
        <thead><tr><th>Department</th><th>Total Items Sold</th><th>Total Sales</th></tr></thead>
        <tbody>
          ${FOOD_SECTIONS.map((sec) => `<tr><td>${esc(sec.label)}</td><td>${deptData[sec.id].qty}</td><td>${fmtPkr(deptData[sec.id].sales)}</td></tr>`).join('')}
        </tbody>
      </table>
      <h3 style="margin-top:14px;">Orders History (${rangeOrders.length})</h3>
      <table class="pdf-table">
        <thead><tr><th>Order #</th><th>Channel</th><th>Customer / Table</th><th>Payment</th><th>Status</th><th>Total</th><th>Paid</th></tr></thead>
        <tbody>
          ${rangeOrders.map((o) => `<tr><td>#${esc(o.orderNumber)}</td><td>${esc(o.channel)}</td><td>${esc(o.customerName || o.tableLabel || 'Walk-in')}</td><td>${esc(o.paymentMethod)} (${esc(o.paymentStatus)})</td><td>${esc(o.status.toUpperCase())}</td><td>${fmtPkr(o.totalPkr)}</td><td>${fmtPkr(o.paidPkr)}</td></tr>`).join('')}
        </tbody>
      </table>`;
    setTimeout(() => window.print(), 180);
  }

  // ---------------- SECURE SERVER-PROXY AI MANAGER (CONFIRMATION-GATED) ----------------
  async function askPersonalAiManager(userMsg) {
    if (!userMsg.trim() || state.aiLoading) return;
    state.aiChat.push({ role: 'user', text: userMsg });
    state.aiLoading = true;
    state.pendingAiAction = null;
    renderWorkspace();

    const dept = computeDepartmentBreakdown();
    const rec = reconcileFinancialReport({
      orders: state.orders.filter((o) => isWithinFilter(o.createdAt, 'today')),
      expenses: state.expenses.filter((e) => isWithinFilter(e.createdAt, 'today')),
      assignments: state.assignments,
      openingCashPkr: state.openingCashDrawer
    });
    const custSummary = state.orders.slice(0, 30).map((o, i) => `${i + 1}. ${o.customerName || 'Walk-in'} (${o.customerPhone || 'No phone'}) — ${fmtPkr(o.totalPkr)} [${o.status}]`).join('\n');
    const ridersStr = state.riders.map((r) => `${r.name} [${r.approvalStatus}, ${r.isOnline ? 'online' : 'offline'}]`).join(', ');
    const staffStr = state.waiters.map((w) => `${w.name} (${w.role || 'waiter'}) [${w.status || 'pending'}]`).join(', ');

    const contextSummary = `4 Food Sections (${state.sectionDateFilter}): Tandoor=${dept.tandoor.qty} (${fmtPkr(dept.tandoor.sales)}), BBQ=${dept.bbq.qty} (${fmtPkr(dept.bbq.sales)}), FastFood=${dept.fast_food.qty} (${fmtPkr(dept.fast_food.sales)}), Pakistani=${dept.pakistani.qty} (${fmtPkr(dept.pakistani.sales)}).
Today Reconciled: Orders=${rec.totalOrders}, Paid=${fmtPkr(rec.paidTotalPkr)}, Unpaid=${fmtPkr(rec.unpaidBalancePkr)}, Expenses=${fmtPkr(rec.expensesPkr)}, Drawer=${fmtPkr(rec.expectedCashDrawerPkr)}.
Riders: ${ridersStr || 'None'}. Staff: ${staffStr || 'None'}.`;

    let reply = '';
    let proposedAction = null;

    if (state.settings.aiBackendEndpoint && state.user) {
      try {
        const idToken = await state.user.getIdToken();
        const res = await fetch(state.settings.aiBackendEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`
          },
          body: JSON.stringify({
            data: {
              prompt: userMsg,
              contextSummary,
              model: state.settings.aiModel || 'gemini-2.5-flash'
            }
          })
        });
        if (!res.ok) throw new Error(`Backend HTTP ${res.status}`);
        const json = await res.json();
        const payload = json.result || json;
        reply = payload.replyText || 'No response from AI backend.';
        proposedAction = payload.proposedAction || null;
      } catch (err) {
        reply = `Protected AI backend unreachable (${err.message}). Using local operations analytics fallback.\n\n` + buildLocalAiReply(userMsg, dept, rec, custSummary);
        proposedAction = detectLocalProposedAction(userMsg);
      }
    } else {
      reply = buildLocalAiReply(userMsg, dept, rec, custSummary);
      proposedAction = detectLocalProposedAction(userMsg);
    }

    if (proposedAction) {
      if (proposedAction.type === 'GENERATE_PDF_REPORT') {
        generatePdfReport('AI Requested Daily Report');
        reply += '\n[PDF Print Window Opened]';
      } else {
        // NEVER auto-execute sensitive actions — queue for explicit Admin confirmation + audit log
        state.pendingAiAction = proposedAction;
        await logAudit({
          actionType: 'AI_ACTION_PROPOSED',
          targetCollection: 'ai',
          targetId: proposedAction.type,
          summary: `AI proposed ${proposedAction.type} for "${proposedAction.targetName}" — awaiting Admin confirmation`,
          metadata: { prompt: userMsg, proposedAction }
        });
        reply += `\n[Confirmation Required: Please approve or reject "${proposedAction.type}" below before execution.]`;
      }
    }

    state.aiChat.push({ role: 'bot', text: reply });
    state.aiLoading = false;
    renderWorkspace();
  }

  function buildLocalAiReply(userMsg, dept, rec, custSummary) {
    const q = userMsg.toLowerCase();
    if (q.includes('tandoor') || q.includes('bbq') || q.includes('bar') || q.includes('fast') || q.includes('pakistani') || q.includes('section')) {
      return `4 Food Sections Sales (${state.sectionDateFilter}):\n• Tandoor: ${dept.tandoor.qty} items (${fmtPkr(dept.tandoor.sales)})\n• Bar B Q: ${dept.bbq.qty} items (${fmtPkr(dept.bbq.sales)})\n• Fast Food: ${dept.fast_food.qty} items (${fmtPkr(dept.fast_food.sales)})\n• Pakistani Food: ${dept.pakistani.qty} items (${fmtPkr(dept.pakistani.sales)})`;
    }
    if (q.includes('pdf') || q.includes('report')) {
      return 'Daily reconciled PDF Report tayyar ki ja rahi hai.';
    }
    if (q.includes('suspend') || q.includes('unsuspend') || q.includes('approve')) {
      return 'Sensitive account action detect hua hai. Security policy ke mutabiq neeche Confirmation button par click kar ke confirm karein.';
    }
    if (q.includes('customer') || q.includes('naam') || q.includes('kitne')) {
      return `Total ${state.orders.length} orders record hue hain:\n${custSummary || 'Abhi koi order nahi'}`;
    }
    return `Live Reconciled Summary (Today):\n• Orders: ${rec.totalOrders} | Paid: ${fmtPkr(rec.paidTotalPkr)} | Unpaid: ${fmtPkr(rec.unpaidBalancePkr)}\n• Expenses: ${fmtPkr(rec.expensesPkr)} | Expected Drawer: ${fmtPkr(rec.expectedCashDrawerPkr)}\n• Tandoor: ${dept.tandoor.qty} | BBQ: ${dept.bbq.qty} | Fast Food: ${dept.fast_food.qty} | Pakistani: ${dept.pakistani.qty}\n(Protected Cloud Function endpoint configure kar ke full Gemini AI activate karein.)`;
  }

  function detectLocalProposedAction(userMsg) {
    const q = userMsg.toLowerCase();
    if (q.includes('pdf') || q.includes('report')) {
      return { type: 'GENERATE_PDF_REPORT', targetName: 'Executive Report', reason: 'Admin request' };
    }
    if (q.includes('suspend') || q.includes('unsuspend')) {
      const unsusp = q.includes('unsuspend') || q.includes('approve');
      const rider = state.riders.find((r) => r.name && q.includes(r.name.split(' ')[0].toLowerCase()));
      if (rider) {
        return {
          type: unsusp ? 'UNSUSPEND_RIDER' : 'SUSPEND_RIDER',
          targetName: rider.name,
          targetId: rider.id,
          reason: userMsg
        };
      }
      const staff = state.waiters.find((w) => w.name && q.includes(w.name.split(' ')[0].toLowerCase()));
      if (staff) {
        return {
          type: unsusp ? 'UNSUSPEND_STAFF' : 'SUSPEND_STAFF',
          targetName: staff.name,
          targetId: staff.id,
          reason: userMsg
        };
      }
    }
    return null;
  }

  async function executeConfirmedAiAction(action) {
    if (!action || !action.type) return;
    if (action.type === 'SUSPEND_RIDER' || action.type === 'UNSUSPEND_RIDER') {
      const next = action.type === 'SUSPEND_RIDER' ? 'suspended' : 'approved';
      const r = state.riders.find((x) => x.id === action.targetId || String(x.name || '').toLowerCase().includes(String(action.targetName || '').toLowerCase()));
      if (!r) throw new Error(`Rider "${action.targetName}" not found`);
      await updateDoc(doc(db, 'riders', r.id), {
        status: next,
        approvalStatus: next,
        updatedAt: serverTimestamp()
      });
      await logAudit({
        actionType: 'AI_ACTION_CONFIRMED',
        targetCollection: 'riders',
        targetId: r.id,
        summary: `Admin confirmed AI ${action.type}: ${r.name} -> ${next.toUpperCase()}`,
        metadata: { action }
      });
      state.aiChat.push({ role: 'bot', text: `Confirmed & Executed: Rider ${r.name} -> ${next.toUpperCase()} (Audit logged).` });
      return;
    }
    if (action.type === 'SUSPEND_STAFF' || action.type === 'UNSUSPEND_STAFF') {
      const next = action.type === 'SUSPEND_STAFF' ? 'suspended' : 'approved';
      const w = state.waiters.find((x) => x.id === action.targetId || String(x.name || '').toLowerCase().includes(String(action.targetName || '').toLowerCase()));
      if (!w) throw new Error(`Staff "${action.targetName}" not found`);
      await updateDoc(doc(db, 'waiters', w.id), {
        status: next,
        approvalStatus: next,
        updatedAt: serverTimestamp()
      });
      await logAudit({
        actionType: 'AI_ACTION_CONFIRMED',
        targetCollection: 'waiters',
        targetId: w.id,
        summary: `Admin confirmed AI ${action.type}: ${w.name} -> ${next.toUpperCase()}`,
        metadata: { action }
      });
      state.aiChat.push({ role: 'bot', text: `Confirmed & Executed: Staff ${w.name} -> ${next.toUpperCase()} (Audit logged).` });
    }
  }

  // ---------------- FIREBASE LIVE SYNC ----------------
  function stopListeners() {
    unsubs.forEach((fn) => { try { fn(); } catch (_) {} });
    unsubs = [];
  }

  function onSnapError(label) {
    return (err) => {
      console.error(`Firestore listener error (${label}):`, err);
      state.syncError = `${label}: ${err.message || 'Permission/network error'}`;
      updateSyncBanner();
    };
  }

  function markSyncedNow() {
    state.dataLoaded = true;
    state.lastSyncAt = Date.now();
    state.syncError = '';
    updateSyncBanner();
  }

  function startRealtimeListeners() {
    stopListeners();
    let initialLoaded = false;

    const uOrders = onSnapshot(query(collection(db, 'orders'), limit(400)), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push(normalizeOrder(d.id, d.data() || {})));
      arr.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

      if (initialLoaded && state.settings.autoPrintWebOrders) {
        arr.forEach((ord) => {
          if (ord.channel === 'customer_web' && ord.status === 'new' && !state.autoPrintedOrderIds.has(ord.id)) {
            state.autoPrintedOrderIds.add(ord.id);
            try { localStorage.setItem('dera_autoprinted_ids_v1', JSON.stringify([...state.autoPrintedOrderIds].slice(-200))); } catch (_) {}
            handleOrderPrint(ord, 'both');
          }
        });
      }
      initialLoaded = true;
      state.orders = arr;
      markSyncedNow();
      renderWorkspace();
    }, onSnapError('orders'));

    const uTables = onSnapshot(collection(db, 'tables'), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push(normalizeTable(d.id, d.data() || {})));
      arr.sort((a, b) => Number(String(a.id).replace(/\D/g, '') || 0) - Number(String(b.id).replace(/\D/g, '') || 0));
      state.tables = arr;
      markSyncedNow();
      renderWorkspace();
    }, onSnapError('tables'));

    const uMenu = onSnapshot(collection(db, 'menuItems'), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push({ id: d.id, ...(d.data() || {}) }));
      state.menuItems = arr;
      markSyncedNow();
      renderWorkspace();
    }, onSnapError('menuItems'));

    const uWaiters = onSnapshot(collection(db, 'waiters'), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push({ id: d.id, ...(d.data() || {}) }));
      state.waiters = arr;
      renderWorkspace();
    }, onSnapError('waiters'));

    const uRiders = onSnapshot(collection(db, 'riders'), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push(normalizeRider(d.id, d.data() || {})));
      state.riders = arr;
      renderWorkspace();
    }, onSnapError('riders'));

    const uAssign = onSnapshot(query(collection(db, 'riderAssignments'), limit(200)), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push(normalizeAssignment(d.id, d.data() || {})));
      arr.sort((a, b) => String(b.assignedAt || b.updatedAt || '').localeCompare(String(a.assignedAt || a.updatedAt || '')));
      state.assignments = arr;
      renderWorkspace();
    }, onSnapError('riderAssignments'));

    const uSos = onSnapshot(query(collection(db, 'riderSOS'), limit(50)), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push({ id: d.id, ...(d.data() || {}) }));
      arr.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      state.riderSos = arr;
      renderWorkspace();
    }, onSnapError('riderSOS'));

    const uAdmins = onSnapshot(collection(db, 'admins'), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push({ id: d.id, ...(d.data() || {}) }));
      state.adminsList = arr;
      renderWorkspace();
    }, onSnapError('admins'));

    const uExp = onSnapshot(query(collection(db, 'expenses'), limit(200)), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push({ id: d.id, ...(d.data() || {}) }));
      arr.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      state.expenses = arr;
      renderWorkspace();
    }, onSnapError('expenses'));

    const uAudit = onSnapshot(query(collection(db, 'auditEvents'), limit(150)), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push({ id: d.id, ...(d.data() || {}) }));
      arr.sort((a, b) => String(b.clientTimestamp || '').localeCompare(String(a.clientTimestamp || '')));
      state.auditEvents = arr;
      if (state.activeModule === 'audit') renderWorkspace();
    }, onSnapError('auditEvents'));

    const uSet = onSnapshot(doc(db, 'restaurantSettings', 'default'), (snap) => {
      if (snap.exists()) {
        const d = snap.data() || {};
        // Never adopt legacy deletePinCode into runtime UI
        const { deletePinCode: _ignored, ...safeSettings } = d;
        state.settings = { ...state.settings, ...safeSettings };
        updateHeaderBranding();
        renderWorkspace();
      }
    }, onSnapError('restaurantSettings'));

    const uUsers = onSnapshot(query(collection(db, 'users'), limit(300)), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push({ id: d.id, ...(d.data() || {}) }));
      state.usersList = arr;
      if (state.activeModule === 'accounts') renderWorkspace();
    }, onSnapError('users'));

    const uCustomers = onSnapshot(query(collection(db, 'customers'), limit(300)), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push({ id: d.id, ...(d.data() || {}) }));
      state.customersList = arr;
      if (state.activeModule === 'accounts') renderWorkspace();
    }, onSnapError('customers'));

    const uCustAddr = onSnapshot(query(collection(db, 'customerAddresses'), limit(300)), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push({ id: d.id, ...(d.data() || {}) }));
      state.customerAddresses = arr;
    }, onSnapError('customerAddresses'));

    const uLocSess = onSnapshot(query(collection(db, 'locationSharingSessions'), limit(150)), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push({ id: d.id, ...(d.data() || {}) }));
      state.locationSessions = arr;
      if (state.activeModule === 'accounts' || state.activeModule === 'riders') renderWorkspace();
    }, onSnapError('locationSharingSessions'));

    const uAcctAudit = onSnapshot(query(collection(db, 'accountAuditLogs'), limit(200)), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push({ id: d.id, ...(d.data() || {}) }));
      arr.sort((a, b) => String(b.clientTimestamp || '').localeCompare(String(a.clientTimestamp || '')));
      state.accountAuditLogs = arr;
      if (state.activeModule === 'audit' || state.activeModule === 'accounts') renderWorkspace();
    }, onSnapError('accountAuditLogs'));

    const uStaffAct = onSnapshot(query(collection(db, 'staffActivities'), limit(200)), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push({ id: d.id, ...(d.data() || {}) }));
      arr.sort((a, b) => String(b.clientTimestamp || '').localeCompare(String(a.clientTimestamp || '')));
      state.staffActivities = arr;
    }, onSnapError('staffActivities'));

    const uDeals = onSnapshot(query(collection(db, 'dailyDeals'), limit(100)), (snap) => {
      const arr = [];
      snap.forEach((d) => arr.push({ id: d.id, ...(d.data() || {}) }));
      state.dailyDeals = arr;
    }, onSnapError('dailyDeals'));

    unsubs.push(uOrders, uTables, uMenu, uWaiters, uRiders, uAssign, uSos, uAdmins, uExp, uAudit, uSet, uUsers, uCustomers, uCustAddr, uLocSess, uAcctAudit, uStaffAct, uDeals);
  }

  // ---------------- NAVIGATION ----------------
  function renderNavigation() {
    const openSosCount = state.riderSos.filter((s) => s.status !== 'resolved').length;
    const pendingCodCount = state.assignments.filter((a) => a.cashHandoverStatus === 'submitted_by_rider' || a.cashHandoverStatus === 'with_rider').length;
    const pendingPayCount = state.orders.filter((o) => o.paymentVerificationStatus === 'pending_review' && o.paymentStatus !== 'paid').length;

    $('sidebarNavList').innerHTML = NAV_MODULES.map((m) => {
      let badge = '';
      if (m.id === 'riders' && (openSosCount || pendingCodCount)) {
        badge = `<span class="badge ${openSosCount ? 'danger' : 'primary'}">${openSosCount ? `${openSosCount} SOS` : pendingCodCount}</span>`;
      } else if (m.id === 'orders' && pendingPayCount) {
        badge = `<span class="badge danger">${pendingPayCount} Pay</span>`;
      }
      return `
        <button type="button" class="nav-link ${state.activeModule === m.id ? 'active' : ''}" data-nav="${m.id}">
          <span class="nav-link-left">
            <svg class="ic-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${m.icon}</svg>
            <span>${esc(m.label)}</span>
          </span>
          ${badge}
        </button>`;
    }).join('');

    document.querySelectorAll('#bottomMobileNav .bnav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.nav === state.activeModule);
    });

    const cur = NAV_MODULES.find((m) => m.id === state.activeModule);
    $('pageTitle').textContent = cur ? cur.label : 'Dashboard';
  }

  // ---------------- RENDER WORKSPACE ----------------
  function renderWorkspace() {
    renderNavigation();
    const root = $('workspaceContainer');
    const mod = state.activeModule;
    const allCategories = [...new Set([...DEFAULT_CATEGORIES, ...state.customCategories, ...state.menuItems.map((m) => m.categoryName).filter(Boolean)])];

    if (!state.dataLoaded && state.user) {
      root.innerHTML = `<div class="card-3d empty-state">Loading live restaurant data from Firestore...</div>`;
      return;
    }

    // 1. OVERVIEW DASHBOARD
    if (mod === 'overview') {
      const rec = reconcileFinancialReport({
        orders: state.orders.filter((o) => isWithinFilter(o.createdAt, 'today')),
        expenses: state.expenses.filter((e) => isWithinFilter(e.createdAt, 'today')),
        assignments: state.assignments,
        openingCashPkr: state.openingCashDrawer
      });
      const dept = computeDepartmentBreakdown();
      const onlineRiders = state.riders.filter((r) => r.isOnline && r.approvalStatus === 'approved').length;
      const busyTables = state.tables.filter((t) => t.status === 'occupied').length;
      const openSos = state.riderSos.filter((s) => s.status !== 'resolved');
      const pendingProofs = state.orders.filter((o) => o.paymentVerificationStatus === 'pending_review' && o.paymentStatus !== 'paid');

      root.innerHTML = `
        ${openSos.length ? `
          <article class="card-3d" style="border:1.5px solid #ef4444;background:rgba(239,68,68,0.1);">
            <div class="card-head">
              <strong style="color:#ef4444;">ACTIVE RIDER SOS ALERTS (${openSos.length})</strong>
              <button type="button" class="btn-3d btn-danger-3d sm" data-nav="riders">Open Riders</button>
            </div>
            <p class="card-meta">${esc(openSos[0].riderName || 'Rider')}: ${esc(openSos[0].reason || 'Emergency')} ${openSos[0].note ? '— ' + esc(openSos[0].note) : ''}</p>
          </article>` : ''}

        <section class="kpi-grid">
          <button type="button" class="kpi-card-3d" data-nav="orders"><span class="kpi-lbl">Today Orders</span><strong>${rec.totalOrders}</strong><span class="kpi-sub">${pendingProofs.length} payment proofs pending</span></button>
          <button type="button" class="kpi-card-3d success" data-nav="zreport"><span class="kpi-lbl">Today Paid Sales</span><strong>${fmtPkr(rec.paidTotalPkr)}</strong><span class="kpi-sub">Unpaid: ${fmtPkr(rec.unpaidBalancePkr)}</span></button>
          <button type="button" class="kpi-card-3d" data-nav="riders"><span class="kpi-lbl">Online Riders</span><strong>${onlineRiders} / ${state.riders.length}</strong><span class="kpi-sub">COD with riders: ${fmtPkr(rec.codWithRiderPkr + rec.codSubmittedPkr)}</span></button>
          <button type="button" class="kpi-card-3d" data-nav="tables"><span class="kpi-lbl">Tables Occupied</span><strong>${busyTables} / ${state.tables.length}</strong><span class="kpi-sub">Dynamic Admin config</span></button>
        </section>

        <article class="card-3d border-primary">
          <div class="card-head">
            <h3 class="card-title">Food For Section — Department Sales</h3>
            <button type="button" class="btn-3d btn-primary-3d sm" data-nav="sections">Full History</button>
          </div>
          <div class="section-tabs-4">
            ${FOOD_SECTIONS.map((sec) => `
              <button type="button" class="sec-tab-3d" data-open-dept="${sec.id}">
                <span>${esc(sec.label)}</span>
                <strong>${dept[sec.id].qty} • ${fmtPkr(dept[sec.id].sales)}</strong>
              </button>`).join('')}
          </div>
        </article>

        <h3 class="card-title">Recent Live Orders</h3>
        <div class="grid-2">
          ${state.orders.slice(0, 8).map((o) => `
            <article class="card-3d">
              <div class="card-head">
                <strong>#${esc(o.orderNumber)} • ${esc(orderTypeDisplayLabel(o.orderType))}</strong>
                <span class="badge ${o.status === 'cancelled' ? 'danger' : o.status === 'completed' ? 'success' : 'primary'}">${esc(o.status.toUpperCase())}</span>
              </div>
              <p class="card-meta">${esc(o.customerName || o.tableLabel || 'Walk-in')} • <strong>${fmtPkr(o.totalPkr)}</strong> (${esc(o.paymentMethod)} • ${esc(o.paymentStatus.toUpperCase())})</p>
              <div class="action-bar-2" style="margin-bottom:0;">
                <button type="button" class="btn-3d btn-primary-3d sm" data-rawbt-print="${esc(o.id)}">Print RawBT</button>
                <button type="button" class="btn-3d btn-neutral-3d sm" data-inspect-order="${esc(o.id)}">Details</button>
              </div>
            </article>`).join('') || '<div class="card-3d empty-state">No live orders yet.</div>'}
        </div>
      `;
    }

    // 2. FOOD FOR SECTION
    else if (mod === 'sections') {
      const deptData = computeDepartmentBreakdown();
      const activeId = state.activeFoodSection;
      const activeMeta = FOOD_SECTIONS.find((s) => s.id === activeId) || FOOD_SECTIONS[0];
      const bucket = deptData[activeId];
      const itemBreakdown = Object.entries(bucket.items).sort((a, b) => b[1].qty - a[1].qty);

      root.innerHTML = `
        <div class="card-head">
          <h3 class="card-title">Food For Section</h3>
          <select id="selSectionRange" class="select-3d" style="max-width:160px;">
            <option value="today" ${state.sectionDateFilter === 'today' ? 'selected' : ''}>Today</option>
            <option value="7d" ${state.sectionDateFilter === '7d' ? 'selected' : ''}>Last 7 Days</option>
            <option value="month" ${state.sectionDateFilter === 'month' ? 'selected' : ''}>This Month</option>
            <option value="all" ${state.sectionDateFilter === 'all' ? 'selected' : ''}>All Time</option>
          </select>
        </div>

        <div class="section-tabs-4">
          ${FOOD_SECTIONS.map((sec) => `
            <button type="button" class="sec-tab-3d ${activeId === sec.id ? 'active' : ''}" data-select-dept="${sec.id}">
              <span>${esc(sec.label)}</span>
              <strong>${deptData[sec.id].qty} Sold</strong>
              <span>${fmtPkr(deptData[sec.id].sales)}</span>
            </button>`).join('')}
        </div>

        <article class="card-3d border-primary">
          <div class="card-head">
            <div>
              <h3 class="card-title">${esc(activeMeta.label)} — Sales Summary</h3>
              <p class="muted-sm">${esc(activeMeta.desc)}</p>
            </div>
            <div style="text-align:right;">
              <strong style="font-size:18px;">${fmtPkr(bucket.sales)}</strong>
              <div class="muted-sm">Sold: ${bucket.qty}</div>
            </div>
          </div>

          <div class="table-wrap" style="margin-top:8px;">
            <table class="data-table">
              <thead><tr><th>Item Name</th><th>Qty Sold</th><th>Sales</th></tr></thead>
              <tbody>
                ${itemBreakdown.length ? itemBreakdown.map(([name, info]) => `
                  <tr><td><strong>${esc(name)}</strong></td><td><strong>${info.qty}</strong></td><td>${fmtPkr(info.sales)}</td></tr>
                `).join('') : `<tr><td colspan="3" class="empty-state">No sales recorded in this section yet.</td></tr>`}
              </tbody>
            </table>
          </div>
        </article>

        <article class="card-3d">
          <h3 class="card-title" style="margin-bottom:8px;">${esc(activeMeta.label)} — Order History (${bucket.history.length})</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Order #</th><th>Item</th><th>Qty</th><th>Table / Customer</th><th>Amount</th><th>Time</th></tr></thead>
              <tbody>
                ${bucket.history.length ? bucket.history.map((h) => `
                  <tr>
                    <td><strong>#${esc(h.orderNumber)}</strong></td>
                    <td>${esc(h.itemName)}</td>
                    <td><strong>${h.qty}x</strong></td>
                    <td>${esc(h.target)}</td>
                    <td>${fmtPkr(h.total)}</td>
                    <td>${esc(h.time)}</td>
                  </tr>`).join('') : `<tr><td colspan="6" class="empty-state">No order history found.</td></tr>`}
              </tbody>
            </table>
          </div>
        </article>
      `;
    }

    // 3. LIVE ORDERS (FULL MANAGEMENT + PAYMENT PROOF REVIEW + VOID/REFUND)
    else if (mod === 'orders') {
      const q = state.orderSearch.trim().toLowerCase();
      const filtered = state.orders.filter((o) => {
        if (state.orderStatusFilter !== 'all' && o.status !== state.orderStatusFilter) return false;
        if (!q) return true;
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          o.tableLabel.toLowerCase().includes(q)
        );
      });

      root.innerHTML = `
        <div class="card-head" style="flex-wrap:wrap;gap:8px;">
          <div style="display:flex;gap:8px;flex:1;min-width:220px;">
            <input type="search" id="inpOrderSearch" class="input-3d" placeholder="Search order #, customer, phone, table..." value="${esc(state.orderSearch)}" />
            <select id="selOrderStatus" class="select-3d" style="max-width:155px;">
              <option value="all" ${state.orderStatusFilter === 'all' ? 'selected' : ''}>All Statuses</option>
              ${['new', 'preparing', 'ready', 'dispatched', 'delivered', 'completed', 'cancelled'].map((st) => `
                <option value="${st}" ${state.orderStatusFilter === st ? 'selected' : ''}>${st.toUpperCase()}</option>`).join('')}
            </select>
          </div>
          <button type="button" id="btnExportPdfTop" class="btn-3d btn-primary-3d sm">Export PDF</button>
        </div>

        <div class="grid-2">
          ${filtered.map((o) => {
            const needsPayReview = o.paymentVerificationStatus === 'pending_review' && o.paymentStatus !== 'paid' && o.status !== 'cancelled';
            return `
            <article class="card-3d ${needsPayReview ? 'border-primary' : ''}">
              <div class="card-head">
                <strong>#${esc(o.orderNumber)} • ${esc(orderTypeDisplayLabel(o.orderType))} (${esc(o.channel)})</strong>
                <span class="badge ${o.status === 'cancelled' ? 'danger' : o.status === 'completed' ? 'success' : 'primary'}">${esc(o.status.toUpperCase())}</span>
              </div>
              <p class="card-meta">
                ${esc(o.customerName || o.tableLabel || 'Walk-in')} ${o.customerPhone ? '• ' + esc(o.customerPhone) : ''}<br/>
                <strong>Total: ${fmtPkr(o.totalPkr)}</strong> • Paid: ${fmtPkr(o.paidPkr)} • Balance: ${fmtPkr(o.balancePkr)}<br/>
                Pay: <strong>${esc(o.paymentMethod)} (${esc(o.paymentStatus.toUpperCase())})</strong> ${o.transactionId ? `• TID: <code>${esc(o.transactionId)}</code>` : ''}
              </p>

              ${needsPayReview ? `
                <div style="padding:8px;border-radius:10px;background:rgba(249,115,22,0.12);margin-bottom:8px;">
                  <strong style="font-size:12px;">Online Payment Proof Pending Review</strong>
                  ${o.paymentProofDataUrl ? `<div style="margin-top:6px;"><img src="${esc(o.paymentProofDataUrl)}" alt="Payment Proof" style="max-height:110px;border-radius:8px;" /></div>` : ''}
                  <div class="action-bar-2" style="margin:6px 0 0;">
                    <button type="button" class="btn-3d btn-success-3d sm" data-verify-pay="${esc(o.id)}">Approve Paid</button>
                    <button type="button" class="btn-3d btn-danger-3d sm" data-reject-pay="${esc(o.id)}">Reject Proof</button>
                  </div>
                </div>` : ''}

              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                ${o.status === 'new' ? `<button type="button" class="btn-3d btn-warning-3d sm" data-ord-status="${esc(o.id)}" data-next-st="preparing">Accept</button>` : ''}
                ${o.status === 'preparing' ? `<button type="button" class="btn-3d btn-success-3d sm" data-ord-status="${esc(o.id)}" data-next-st="ready">Ready</button>` : ''}
                ${(o.status === 'ready' || o.status === 'delivered') ? `<button type="button" class="btn-3d btn-success-3d sm" data-ord-status="${esc(o.id)}" data-next-st="completed">Complete</button>` : ''}
                <button type="button" class="btn-3d btn-primary-3d sm" data-rawbt-print="${esc(o.id)}">Print</button>
                <button type="button" class="btn-3d btn-neutral-3d sm" data-inspect-order="${esc(o.id)}">Details</button>
                ${o.status !== 'cancelled' && o.status !== 'completed' ? `<button type="button" class="btn-3d btn-danger-3d sm" data-void-order="${esc(o.id)}">Cancel/Void</button>` : ''}
                ${o.paymentStatus === 'paid' && o.status !== 'cancelled' ? `<button type="button" class="btn-3d btn-danger-3d sm" data-refund-order="${esc(o.id)}">Refund</button>` : ''}
              </div>
            </article>`;
          }).join('') || '<div class="card-3d empty-state">No matching orders found.</div>'}
        </div>
      `;
    }

    // 4. KITCHEN KDS BOARD
    else if (mod === 'kitchen') {
      const kdsNew = state.orders.filter((o) => o.status === 'new');
      const kdsPrep = state.orders.filter((o) => o.status === 'preparing');
      const kdsReady = state.orders.filter((o) => o.status === 'ready');

      const renderCol = (title, list, nextSt, nextLabel, badgeCls) => `
        <article class="card-3d">
          <div class="card-head">
            <h3 class="card-title">${esc(title)}</h3>
            <span class="badge ${badgeCls}">${list.length}</span>
          </div>
          ${list.map((o) => `
            <div style="padding:10px;border-radius:12px;background:var(--bg-elevated);margin-bottom:8px;">
              <div class="card-head">
                <strong>#${esc(o.orderNumber)} • ${esc(o.tableLabel || orderTypeDisplayLabel(o.orderType))}</strong>
                <span class="muted-sm">${esc(o.timeStr)}</span>
              </div>
              <ul style="margin:6px 0 8px 16px;padding:0;font-size:13px;">
                ${o.items.map((it) => `<li><strong>${it.quantity}×</strong> ${esc(it.name)}${it.variantName ? ' (' + esc(it.variantName) + ')' : ''}${it.notes ? ` — <em>${esc(it.notes)}</em>` : ''}</li>`).join('')}
              </ul>
              ${o.note ? `<p class="muted-sm" style="color:#f59e0b;margin-bottom:6px;">Note: ${esc(o.note)}</p>` : ''}
              <div class="action-bar-2" style="margin-bottom:0;">
                <button type="button" class="btn-3d btn-neutral-3d sm" data-rawbt-kitchen="${esc(o.id)}">Kitchen Slip</button>
                ${nextSt ? `<button type="button" class="btn-3d btn-success-3d sm" data-ord-status="${esc(o.id)}" data-next-st="${nextSt}">${esc(nextLabel)}</button>` : ''}
              </div>
            </div>`).join('') || '<p class="muted-sm">No tickets in this stage.</p>'}
        </article>`;

      root.innerHTML = `
        <div class="grid-3">
          ${renderCol('New Tickets', kdsNew, 'preparing', 'Start Cooking', 'danger')}
          ${renderCol('Preparing', kdsPrep, 'ready', 'Mark Ready', 'primary')}
          ${renderCol('Ready for Pickup / Serve', kdsReady, 'completed', 'Complete', 'success')}
        </div>`;
    }

    // 5. RIDERS, LIVE GPS, SOS & COD HANDOVER VERIFICATION
    else if (mod === 'riders') {
      const openSos = state.riderSos.filter((s) => s.status !== 'resolved');
      const codPending = state.assignments.filter((a) => ['with_rider', 'submitted_by_rider'].includes(a.cashHandoverStatus));

      root.innerHTML = `
        ${openSos.length ? `
          <article class="card-3d" style="border:1.5px solid #ef4444;">
            <h3 class="card-title" style="color:#ef4444;margin-bottom:8px;">Open Rider Emergency SOS (${openSos.length})</h3>
            ${openSos.map((s) => `
              <div class="order-row-item">
                <div>
                  <strong>${esc(s.riderName || 'Rider')} (${esc(s.riderPhone || '')})</strong> — <span class="badge danger">${esc(s.reason || 'SOS')}</span>
                  <div class="muted-sm">${esc(s.note || '')} ${s.lat && s.lng ? `• <a href="https://maps.google.com/?q=${s.lat},${s.lng}" target="_blank" rel="noopener">Open GPS Map</a>` : ''}</div>
                </div>
                <button type="button" class="btn-3d btn-success-3d sm" data-resolve-sos="${esc(s.id)}">Resolve</button>
              </div>`).join('')}
          </article>` : ''}

        <article class="card-3d border-primary">
          <h3 class="card-title" style="margin-bottom:8px;">COD Cash Handover Verification (${codPending.length})</h3>
          ${codPending.length ? codPending.map((a) => `
            <div style="padding:10px;border-radius:12px;background:var(--bg-elevated);margin-bottom:8px;">
              <div class="card-head">
                <strong>Order #${esc(a.orderNumber)} • ${esc(a.riderName || 'Rider')}</strong>
                <span class="badge ${a.cashHandoverStatus === 'submitted_by_rider' ? 'success' : 'primary'}">${esc(a.cashHandoverStatus.toUpperCase())}</span>
              </div>
              <p class="card-meta">Due: <strong>${fmtPkr(a.cashDuePkr)}</strong> • Rider Collected: <strong>${fmtPkr(a.cashCollectedPkr || a.cashDuePkr)}</strong></p>
              <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                <input type="number" class="input-3d" style="max-width:140px;" id="codRecv_${esc(a.id)}" value="${a.cashCollectedPkr || a.cashDuePkr}" min="0" />
                <button type="button" class="btn-3d btn-success-3d sm" data-verify-cod="${esc(a.id)}">Verify Cash Received</button>
              </div>
            </div>`).join('') : '<p class="muted-sm">No pending COD handovers from riders.</p>'}
        </article>

        <article class="card-3d">
          <h3 class="card-title" style="margin-bottom:8px;">Riders Fleet &amp; Live GPS (${state.riders.length})</h3>
          <div class="grid-2">
            ${state.riders.map((r) => `
              <div class="order-row-item" style="flex-direction:column;align-items:stretch;gap:6px;">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong>${esc(r.name)} (${esc(r.phone || 'No phone')})</strong>
                  <span class="badge ${r.isOnline ? 'success' : 'danger'}">${r.isOnline ? 'ONLINE' : 'OFFLINE'}</span>
                </div>
                <div class="muted-sm">
                  Approval: <strong>${esc(r.approvalStatus.toUpperCase())}</strong> • Bike: ${esc(r.bike || 'N/A')}
                  ${r.lastSeenAt ? `• Seen ${esc(formatAgeShort(Date.now() - new Date(r.lastSeenAt).getTime()))}` : ''}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${r.lastLat !== null && r.lastLng !== null ? `<a href="https://maps.google.com/?q=${r.lastLat},${r.lastLng}" target="_blank" rel="noopener" class="btn-3d btn-primary-3d sm">View GPS</a>` : '<span class="muted-sm">No GPS fix yet</span>'}
                  <button type="button" class="btn-3d ${r.approvalStatus === 'approved' ? 'btn-warning-3d' : 'btn-success-3d'} sm" data-rbac-toggle="${esc(r.id)}" data-rbac-col="riders" data-rbac-cur="${esc(r.approvalStatus)}">${r.approvalStatus === 'approved' ? 'Suspend' : 'Approve'}</button>
                </div>
              </div>`).join('') || '<p class="muted-sm">No riders registered yet.</p>'}
          </div>
        </article>
      `;
    }

    // 6. PARCHI LAYOUT & RAWBT
    else if (mod === 'parchi') {
      const p = state.parchi;
      const f = p.features;
      const previewText = renderReceiptPreviewText(getSampleOrder(), state.previewSlipType);

      const featureList = [
        ['printKitchenFirst', 'Print Kitchen Parchi First'],
        ['showHeader', 'Restaurant Name & Header'],
        ['showAddress', 'Restaurant Address'],
        ['showPhone', 'Restaurant Phone Number'],
        ['showOrderNumber', 'Order Number'],
        ['showOrderType', 'Order Type (Dine/Delivery)'],
        ['showSource', 'Source (Web / POS / WA)'],
        ['showDateTime', 'Exact Date & Time'],
        ['showTableGuests', 'Table # & Guest Count'],
        ['showCustomerName', 'Customer Name'],
        ['showCustomerPhone', 'Customer Phone'],
        ['showDeliveryAddress', 'Delivery Address & Note'],
        ['showDishNotes', 'Dish Cooking Notes'],
        ['showModifiers', 'Dish Modifiers / Add-ons'],
        ['showCustomerPrices', 'Prices on Customer Parchi'],
        ['showKitchenPrices', 'Prices on Kitchen Parchi'],
        ['showBreakdown', 'Delivery/Discount Breakdown'],
        ['showPayment', 'Payment Method & Status'],
        ['showRider', 'Assigned Rider Name/Phone'],
        ['showTopBanner', 'Top Banner Line'],
        ['showPreItemsNote', 'Pre-Items Note'],
        ['showPostTotalNote', 'Post-Total Note'],
        ['showUrduGreeting', 'Urdu Greeting Line'],
        ['showFooter', 'Bottom Footer Message']
      ];

      root.innerHTML = `
        <div class="action-bar-2">
          <button type="button" id="btnResetParchi" class="btn-3d btn-neutral-3d">Reset Default</button>
          <button type="button" id="btnSaveParchi" class="btn-3d btn-primary-3d">Save Parchi Layout</button>
        </div>

        <article class="card-3d">
          <h3 class="card-title" style="margin-bottom:10px;">1. Custom Headings, Phone &amp; Notes</h3>
          <div class="form-grid cols-2">
            <div><label class="field-lbl">Header Title (Top)</label><input type="text" id="pHeaderTitle" class="input-3d" value="${esc(p.headerTitle)}" /></div>
            <div><label class="field-lbl">Header Subtitle</label><input type="text" id="pHeaderSub" class="input-3d" value="${esc(p.headerSubtitle)}" /></div>
            <div><label class="field-lbl">Parchi Phone Override</label><input type="text" id="pPhoneOver" class="input-3d" value="${esc(p.phoneOverride)}" placeholder="Uses Restaurant Phone" /></div>
            <div><label class="field-lbl">Kitchen Parchi Heading</label><input type="text" id="pKitchenHead" class="input-3d" value="${esc(p.kitchenHeading)}" /></div>
            <div><label class="field-lbl">Top Banner Line</label><input type="text" id="pTopBanner" class="input-3d" value="${esc(p.topBanner)}" /></div>
            <div><label class="field-lbl">Pre-Items Note</label><input type="text" id="pPreNote" class="input-3d" value="${esc(p.preItemsNote)}" /></div>
            <div><label class="field-lbl">Post-Total Note</label><input type="text" id="pPostNote" class="input-3d" value="${esc(p.postTotalNote)}" /></div>
            <div><label class="field-lbl">Urdu Greeting Line</label><input type="text" id="pUrduGreet" class="input-3d" dir="rtl" value="${esc(p.urduGreeting)}" /></div>
          </div>
        </article>

        <article class="card-3d">
          <h3 class="card-title" style="margin-bottom:10px;">2. Features to Show / Hide on Parchi</h3>
          <div class="grid-2">
            ${featureList.map(([key, label]) => `
              <label class="toggle-row">
                <span>${esc(label)}</span>
                <input type="checkbox" data-pfeat="${key}" ${f[key] ? 'checked' : ''} />
              </label>`).join('')}
          </div>
        </article>

        <article class="card-3d">
          <h3 class="card-title" style="margin-bottom:10px;">3. Section Placement Order</h3>
          ${p.sectionOrder.map((sec, idx) => `
            <div class="order-row-item">
              <span>${idx + 1}. ${esc(sec.label.replace(/^\d+\.\s*/, ''))}</span>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn-3d btn-neutral-3d sm" data-sec-move="-1" data-sec-idx="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="btn-3d btn-neutral-3d sm" data-sec-move="1" data-sec-idx="${idx}" ${idx === p.sectionOrder.length - 1 ? 'disabled' : ''}>↓</button>
              </div>
            </div>`).join('')}
        </article>

        <article class="card-3d border-primary">
          <div class="card-head">
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn-3d ${state.previewSlipType === 'customer' ? 'btn-primary-3d' : 'btn-neutral-3d'} sm" data-prev-slip="customer">Customer Parchi</button>
              <button type="button" class="btn-3d ${state.previewSlipType === 'kitchen' ? 'btn-primary-3d' : 'btn-neutral-3d'} sm" data-prev-slip="kitchen">Kitchen Parchi</button>
            </div>
            <button type="button" id="btnParchiTestPrint" class="btn-3d btn-success-3d sm">Test Print</button>
          </div>
          <div class="receipt-preview-paper">${esc(previewText)}</div>
        </article>
      `;
    }

    // 7. SETTINGS (NO HARDCODED DELETE PIN, NO BROWSER GEMINI KEY)
    else if (mod === 'settings') {
      const s = state.settings;
      root.innerHTML = `
        <article class="card-3d">
          <h3 class="card-title" style="margin-bottom:10px;">Restaurant Profile, Timings, Delivery &amp; Printer</h3>
          <div class="form-grid cols-2">
            <div><label class="field-lbl">Restaurant Name</label><input type="text" id="setRestName" class="input-3d" value="${esc(s.name)}" /></div>
            <div><label class="field-lbl">Urdu Brand Name</label><input type="text" id="setUrduName" class="input-3d" dir="rtl" value="${esc(s.urduName)}" /></div>
            <div><label class="field-lbl">Official Restaurant WhatsApp</label><input type="tel" id="setWhatsapp" class="input-3d" value="${esc(s.officialWhatsApp)}" /></div>
            <div><label class="field-lbl">Restaurant Phone Number</label><input type="tel" id="setPhone" class="input-3d" value="${esc(s.phone)}" /></div>
            <div><label class="field-lbl">Address</label><input type="text" id="setAddress" class="input-3d" value="${esc(s.address)}" /></div>
            <div><label class="field-lbl">Opening Hours (Customer Site)</label><input type="text" id="setOpenHours" class="input-3d" value="${esc(s.openingHours)}" /></div>
            <div><label class="field-lbl">Opening Time</label><input type="time" id="setOpenTime" class="input-3d" value="${esc(s.openingTime)}" /></div>
            <div><label class="field-lbl">Closing Time</label><input type="time" id="setCloseTime" class="input-3d" value="${esc(s.closingTime)}" /></div>
            <div><label class="field-lbl">Default Delivery Fee (PKR)</label><input type="number" id="setDelivFee" class="input-3d" value="${esc(s.defaultDeliveryFeePkr)}" min="0" /></div>
            <div><label class="field-lbl">Tax %</label><input type="number" id="setTaxPct" class="input-3d" value="${esc(s.taxPercent)}" min="0" max="50" /></div>
            <div>
              <label class="field-lbl">Thermal Paper Width</label>
              <select id="setPaperWidth" class="select-3d">
                <option value="58" ${s.paperWidthPreset === '58' ? 'selected' : ''}>Standard Small Slip (58mm)</option>
                <option value="80" ${s.paperWidthPreset === '80' ? 'selected' : ''}>Standard Wide Slip (80mm)</option>
              </select>
            </div>
            <div>
              <label class="field-lbl">Print Engine</label>
              <select id="setPrinterEngine" class="select-3d">
                <option value="rawbt_image" ${s.printerEngine === 'rawbt_image' ? 'selected' : ''}>RawBT Crisp Graphic Slip (Urdu + English)</option>
                <option value="rawbt_text" ${s.printerEngine === 'rawbt_text' ? 'selected' : ''}>RawBT Fast ASCII Text</option>
                <option value="browser_print" ${s.printerEngine === 'browser_print' ? 'selected' : ''}>System Browser Print</option>
              </select>
            </div>
            <div><label class="field-lbl">EasyPaisa Number</label><input type="tel" id="setEasyNum" class="input-3d" value="${esc(s.easypaisaNumber)}" /></div>
            <div><label class="field-lbl">EasyPaisa Account Title</label><input type="text" id="setEasyTitle" class="input-3d" value="${esc(s.easypaisaTitle)}" /></div>
            <div><label class="field-lbl">JazzCash Number</label><input type="tel" id="setJazzNum" class="input-3d" value="${esc(s.jazzcashNumber)}" /></div>
            <div><label class="field-lbl">JazzCash Account Title</label><input type="text" id="setJazzTitle" class="input-3d" value="${esc(s.jazzcashTitle)}" /></div>
            <div><label class="field-lbl">Daily Closing Time</label><input type="time" id="setDailyClose" class="input-3d" value="${esc(s.dailyClosingTime)}" /></div>
          </div>

          <div style="margin-top:10px;">
            <label class="toggle-row">
              <span>Auto-Print Incoming Web Orders via RawBT</span>
              <input type="checkbox" id="chkAutoPrintWeb" ${s.autoPrintWebOrders ? 'checked' : ''} />
            </label>
          </div>

          <button type="button" id="btnSaveAllSettings" class="btn-3d btn-primary-3d full-w" style="margin-top:10px;">Save All Settings (Audit Logged)</button>
        </article>

        <article class="card-3d">
          <h3 class="card-title" style="margin-bottom:6px;">Protected AI Backend Configuration</h3>
          <p class="muted-sm" style="margin-bottom:10px;">Security Policy: Gemini API keys are NEVER stored in browser code or localStorage. Configure your deployed Cloud Function endpoint (backed by Firebase Secret Manager) below.</p>
          <div class="form-grid cols-2">
            <div><label class="field-lbl">AI Cloud Function URL</label><input type="url" id="setAiEndpoint" class="input-3d" value="${esc(s.aiBackendEndpoint)}" placeholder="https://us-central1-...cloudfunctions.net/aiOperationsManager" /></div>
            <div>
              <label class="field-lbl">AI Model</label>
              <select id="setGeminiModel" class="select-3d">
                <option value="gemini-2.5-flash" ${s.aiModel === 'gemini-2.5-flash' ? 'selected' : ''}>gemini-2.5-flash</option>
                <option value="gemini-2.5-pro" ${s.aiModel === 'gemini-2.5-pro' ? 'selected' : ''}>gemini-2.5-pro</option>
              </select>
            </div>
          </div>
          <button type="button" id="btnSaveGeminiConfig" class="btn-3d btn-primary-3d" style="margin-top:10px;">Save AI Backend Config</button>
        </article>
      `;
    }

    // 8. STAFF & ACCESS (RBAC WITH GRANULAR PERMISSIONS)
    else if (mod === 'permissions') {
      const allRbac = [
        ...state.adminsList.map((a) => ({ uid: a.id, email: a.email || '', name: a.name || 'Admin', role: a.role || 'Owner', col: 'admins', status: a.active ? 'approved' : 'suspended', permissions: {} })),
        ...state.waiters.map((w) => ({ uid: w.id, email: w.email || '', name: w.name || 'Staff', role: w.role || 'waiter', col: 'waiters', status: w.approvalStatus || w.status || 'pending', permissions: w.permissions || {} })),
        ...state.riders.map((r) => ({ uid: r.id, email: r.email || '', name: r.name || 'Rider', role: 'rider', col: 'riders', status: r.approvalStatus || 'pending', permissions: {} }))
      ];
      root.innerHTML = `
        <article class="card-3d">
          <h3 class="card-title" style="margin-bottom:10px;">Grant New App Access</h3>
          <div class="form-grid cols-2" style="margin-bottom:10px;">
            <input type="text" id="rbacUid" class="input-3d" placeholder="Firebase Auth UID *" />
            <input type="email" id="rbacEmail" class="input-3d" placeholder="Google Email" />
            <input type="text" id="rbacName" class="input-3d" placeholder="Display Name *" />
            <select id="rbacRole" class="select-3d">
              <option value="counter">Counter / Cashier</option>
              <option value="waiter">Waiter</option>
              <option value="rider">Rider</option>
              <option value="admin">Admin Manager</option>
            </select>
          </div>
          <div class="grid-2" style="margin-bottom:10px;">
            <label class="toggle-row"><span>Allow Waiter Table Settlement</span><input type="checkbox" id="rbacCanSettle" /></label>
            <label class="toggle-row"><span>Allow Waiter Table Release</span><input type="checkbox" id="rbacCanRelease" /></label>
          </div>
          <button type="button" id="btnAddRbacAccount" class="btn-3d btn-success-3d full-w">Grant / Update Account Access</button>
        </article>

        <article class="card-3d">
          <h3 class="card-title" style="margin-bottom:10px;">Registered Staff &amp; Rider Accounts (${allRbac.length})</h3>
          ${allRbac.map((u) => `
            <div class="order-row-item" style="flex-wrap:wrap;gap:8px;">
              <div>
                <strong>${esc(u.name)}</strong> • <span class="badge primary">${esc(u.role)}</span>
                <div class="muted-sm">${esc(u.email)} (${esc(u.status)}) ${u.col === 'waiters' && u.role === 'waiter' ? `• Settle: ${u.permissions.canSettleTable ? 'Yes' : 'No'} • Release: ${u.permissions.canReleaseTable ? 'Yes' : 'No'}` : ''}</div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${u.col === 'waiters' && u.role === 'waiter' ? `<button type="button" class="btn-3d btn-neutral-3d sm" data-toggle-wperm="${esc(u.uid)}" data-cur-settle="${u.permissions.canSettleTable ? '1' : '0'}">${u.permissions.canSettleTable ? 'Revoke Settle' : 'Allow Settle'}</button>` : ''}
                <button type="button" class="btn-3d ${u.status === 'approved' ? 'btn-warning-3d' : 'btn-success-3d'} sm" data-rbac-toggle="${esc(u.uid)}" data-rbac-col="${u.col}" data-rbac-cur="${esc(u.status)}">
                  ${u.status === 'approved' ? 'Suspend' : 'Approve'}
                </button>
                <button type="button" class="btn-3d btn-danger-3d sm" data-rbac-del="${esc(u.uid)}" data-rbac-col="${u.col}">Remove</button>
              </div>
            </div>`).join('') || '<div class="empty-state">No staff or rider accounts found.</div>'}
        </article>
      `;
    }

    // 9. MENU, DEALS, CATEGORIES & VARIANTS
    else if (mod === 'menu') {
      const q = state.menuSearch.toLowerCase();
      const items = state.menuItems.filter((it) => {
        const okCat = state.menuCatFilter === 'All' || it.categoryName === state.menuCatFilter;
        return okCat && (!q || String(it.name).toLowerCase().includes(q));
      });
      const editingItem = state.editingMenuId ? state.menuItems.find((x) => x.id === state.editingMenuId) : null;

      root.innerHTML = `
        <article class="card-3d border-primary">
          <div class="card-head">
            <h3 class="card-title">${editingItem ? `Edit Item: ${esc(editingItem.name)}` : 'Add Menu Item, Deal or Category'}</h3>
            ${editingItem ? `<button type="button" id="btnCancelEditMenu" class="btn-3d btn-neutral-3d sm">Cancel</button>` : ''}
          </div>

          <div style="display:flex;gap:8px;margin-bottom:10px;">
            <input type="text" id="inpNewCategory" class="input-3d" placeholder="New Category Name..." />
            <button type="button" id="btnAddNewCategory" class="btn-3d btn-neutral-3d sm" style="flex-shrink:0;">+ Category</button>
          </div>

          <div class="form-grid cols-2">
            <div>
              <label class="field-lbl">Category ("Deals" for Deals)</label>
              <select id="newMenuCat" class="select-3d">
                ${allCategories.map((c) => `<option value="${esc(c)}" ${(editingItem?.categoryName || '') === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="field-lbl">Food Section</label>
              <select id="newMenuDept" class="select-3d">
                <option value="auto">Auto-Detect</option>
                <option value="tandoor" ${editingItem?.department === 'tandoor' ? 'selected' : ''}>Tandoor</option>
                <option value="bbq" ${editingItem?.department === 'bbq' ? 'selected' : ''}>Bar B Q</option>
                <option value="fast_food" ${editingItem?.department === 'fast_food' ? 'selected' : ''}>Fast Food</option>
                <option value="pakistani" ${editingItem?.department === 'pakistani' ? 'selected' : ''}>Pakistani Food</option>
              </select>
            </div>
            <div><label class="field-lbl">Item / Deal Name *</label><input type="text" id="newMenuName" class="input-3d" value="${esc(editingItem?.name || '')}" /></div>
            <div><label class="field-lbl">Base / Full Price (PKR) *</label><input type="number" id="newMenuPrice" class="input-3d" value="${esc(editingItem?.pricePkr || '')}" min="1" /></div>
            <div><label class="field-lbl">Description</label><input type="text" id="newMenuDesc" class="input-3d" value="${esc(editingItem?.description || '')}" /></div>
            <div><label class="field-lbl">Product Image</label><input type="file" id="newMenuImgFile" class="input-3d" accept="image/*" /></div>
          </div>

          <div style="margin-top:10px;padding:10px;border-radius:12px;background:var(--bg-elevated);">
            <div class="card-head">
              <span class="field-lbl" style="margin:0;">Variants (Full, Half, Normal, Large)</span>
              <button type="button" id="btnAddVarRow" class="btn-3d btn-neutral-3d sm">+ Variant</button>
            </div>
            ${state.draftVariants.map((v, idx) => `
              <div class="variant-row">
                <input type="text" class="input-3d" data-vname="${idx}" placeholder="Variant (Full / Half)" value="${esc(v.name)}" />
                <input type="number" class="input-3d" data-vprice="${idx}" placeholder="Price PKR" value="${esc(v.pricePkr)}" min="1" />
                <button type="button" class="btn-3d btn-danger-3d sm" data-vdel="${idx}">X</button>
              </div>`).join('')}
          </div>

          <button type="button" id="btnSaveMenuItem" class="btn-3d btn-success-3d full-w" style="margin-top:10px;">
            ${editingItem ? 'Update Menu Item' : 'Save Item / Deal to Live Menu'}
          </button>
        </article>

        <div class="form-grid cols-2" style="margin-bottom:10px;">
          <input type="search" id="inpMenuSearch" class="input-3d" placeholder="Filter live menu items..." value="${esc(state.menuSearch)}" />
          <select id="selMenuCatFilter" class="select-3d">
            <option value="All">All Categories (${state.menuItems.length})</option>
            ${allCategories.map((c) => `<option value="${esc(c)}" ${state.menuCatFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
        </div>

        <div class="grid-2">
          ${items.map((it) => `
            <article class="card-3d">
              <div style="display:flex;gap:10px;align-items:center;">
                ${it.imageUrl ? `<img src="${esc(it.imageUrl)}" class="menu-thumb" alt="" loading="lazy" />` : ''}
                <div style="flex:1;">
                  <div class="card-head"><strong>${esc(it.name)}</strong><span class="badge ${it.available === false ? 'danger' : 'success'}">${fmtPkr(it.pricePkr)}</span></div>
                  <p class="card-meta">${esc(it.categoryName)} ${Array.isArray(it.variants) && it.variants.length ? `• Variants: ${it.variants.map((v) => `${esc(v.name)} (${fmtPkr(v.pricePkr)})`).join(', ')}` : ''}</p>
                </div>
              </div>
              <div style="display:flex;gap:8px;margin-top:8px;">
                <button type="button" class="btn-3d btn-primary-3d sm" data-edit-menu="${esc(it.id)}">Edit</button>
                <button type="button" class="btn-3d btn-neutral-3d sm" data-tog-avail="${esc(it.id)}">${it.available === false ? 'Enable' : 'Out of Stock'}</button>
                <button type="button" class="btn-3d btn-danger-3d sm" data-del-menu="${esc(it.id)}">Remove</button>
              </div>
            </article>`).join('') || '<div class="card-3d empty-state">No menu items match your filter.</div>'}
        </div>
      `;
    }

    // 10. DINING TABLES & SCANNABLE QR CODES
    else if (mod === 'tables') {
      const baseUrl = (state.settings.customerWebsiteUrl || DEFAULT_CUSTOMER_WEBSITE_URL).replace(/\/+$/, '') + '/';
      root.innerHTML = `
        <article class="card-3d">
          <div class="card-head">
            <h3 class="card-title">Dining Tables (${state.tables.length}) — Dynamic Master Config</h3>
            <button type="button" id="btnSeedTables" class="btn-3d btn-neutral-3d sm">Seed Hall &amp; 2nd Floor</button>
          </div>
          <div class="form-grid cols-3" style="margin-bottom:12px;">
            <select id="newTblZone" class="select-3d">
              <option value="Hall">Hall</option>
              <option value="2nd Floor">2nd Floor</option>
              <option value="VIP Family">VIP Family</option>
            </select>
            <input type="text" id="newTblNum" class="input-3d" placeholder="Table # or Name" />
            <div style="display:flex;gap:6px;">
              <input type="number" id="newTblSeats" class="input-3d" value="4" min="1" max="20" />
              <button type="button" id="btnAddDiningTable" class="btn-3d btn-primary-3d">+</button>
            </div>
          </div>

          <div class="grid-2">
            ${state.tables.map((t) => `
              <div class="order-row-item">
                <div>
                  <strong>${esc(t.label)}</strong> • ${esc(t.zone)} (${t.capacity}s)
                  <span class="badge ${t.status === 'occupied' ? 'danger' : 'success'}" style="margin-left:6px;">${esc(t.status.toUpperCase())}</span>
                </div>
                <div style="display:flex;gap:6px;">
                  ${t.status === 'occupied' ? `<button type="button" class="btn-3d btn-warning-3d sm" data-release-table="${esc(t.id)}">Release</button>` : ''}
                  <button type="button" class="btn-3d btn-danger-3d sm" data-del-table="${esc(t.id)}">Remove</button>
                </div>
              </div>`).join('') || '<p class="muted-sm">No tables configured yet.</p>'}
          </div>
        </article>

        <article class="card-3d border-primary">
          <div class="card-head">
            <h3 class="card-title">Table QR Codes (Auto-Selects Dine-In &amp; Table #)</h3>
            <button type="button" id="btnPrintAllQr" class="btn-3d btn-primary-3d sm">Print All QRs (${state.tables.length})</button>
          </div>

          <div class="form-grid cols-2" style="margin:10px 0;">
            <input type="url" id="inpCustSiteUrl" class="input-3d" value="${esc(baseUrl)}" />
            <button type="button" id="btnSaveSiteUrl" class="btn-3d btn-primary-3d">Save Website URL</button>
          </div>

          <div class="grid-3" style="margin-top:12px;">
            ${state.tables.map((t) => {
              const qrUrl = `${baseUrl}?tableId=${encodeURIComponent(t.id)}&orderType=dine_in`;
              return `
                <div class="qr-card-3d">
                  <strong>${esc(t.label)}</strong>
                  <span class="muted-sm">${esc(t.zone)} • ${t.capacity} seats</span>
                  <div class="qr-img-frame">${getScannableQrHtml(qrUrl, 136)}</div>
                  <div class="action-bar-2" style="width:100%;margin-bottom:0;">
                    <button type="button" class="btn-3d btn-neutral-3d sm" data-copy-qr="${esc(qrUrl)}">Copy</button>
                    <button type="button" class="btn-3d btn-primary-3d sm" data-print-single-qr="${esc(t.id)}">Print</button>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </article>
      `;
    }

    // 11. DAILY / MONTHLY Z-REPORT & FINANCIAL RECONCILIATION
    else if (mod === 'zreport') {
      const rangeOrders = state.orders.filter((o) => isWithinFilter(o.createdAt, state.reportRange));
      const rangeExp = state.expenses.filter((e) => isWithinFilter(e.createdAt, state.reportRange));
      const rangeAssign = state.assignments.filter((a) => isWithinFilter(a.assignedAt || a.updatedAt, state.reportRange));
      const rec = reconcileFinancialReport({
        orders: rangeOrders,
        expenses: rangeExp,
        assignments: rangeAssign,
        openingCashPkr: state.openingCashDrawer
      });

      root.innerHTML = `
        <article class="card-3d border-primary">
          <div class="card-head" style="flex-wrap:wrap;gap:8px;">
            <h3 class="card-title">Financial Reconciliation &amp; Z-Report</h3>
            <div style="display:flex;gap:8px;">
              <select id="selReportRange" class="select-3d" style="max-width:140px;">
                <option value="today" ${state.reportRange === 'today' ? 'selected' : ''}>Today</option>
                <option value="7d" ${state.reportRange === '7d' ? 'selected' : ''}>Last 7 Days</option>
                <option value="month" ${state.reportRange === 'month' ? 'selected' : ''}>This Month</option>
                <option value="all" ${state.reportRange === 'all' ? 'selected' : ''}>All Time</option>
              </select>
              <button type="button" id="btnPrintZReportPdf" class="btn-3d btn-primary-3d sm">Export PDF</button>
            </div>
          </div>

          <div class="form-grid cols-2" style="margin:10px 0;">
            <input type="number" id="inpOpeningCash" class="input-3d" value="${state.openingCashDrawer}" min="0" />
            <button type="button" id="btnUpdateOpeningCash" class="btn-3d btn-neutral-3d">Update Opening Float</button>
          </div>

          <div class="kpi-grid">
            <div class="kpi-card-3d"><span class="kpi-lbl">Gross Sales (${rec.totalOrders} ord)</span><strong>${fmtPkr(rec.grossSalesPkr)}</strong><span class="kpi-sub">Discounts: -${fmtPkr(rec.discountsPkr)} • Deliv: +${fmtPkr(rec.deliveryFeesPkr)}</span></div>
            <div class="kpi-card-3d success"><span class="kpi-lbl">Verified Cash Paid</span><strong>${fmtPkr(rec.cashPaidPkr)}</strong><span class="kpi-sub">Digital Paid: ${fmtPkr(rec.digitalPaidPkr)}</span></div>
            <div class="kpi-card-3d warn"><span class="kpi-lbl">Expenses &amp; Refunds</span><strong>-${fmtPkr(rec.expensesPkr + rec.refundedPkr)}</strong><span class="kpi-sub">Exp: ${fmtPkr(rec.expensesPkr)} • Ref: ${fmtPkr(rec.refundedPkr)}</span></div>
            <div class="kpi-card-3d success"><span class="kpi-lbl">Expected Cash Drawer</span><strong>${fmtPkr(rec.expectedCashDrawerPkr)}</strong><span class="kpi-sub">Unpaid Bal: ${fmtPkr(rec.unpaidBalancePkr)}</span></div>
          </div>

          <p class="card-meta" style="margin-top:10px;">
            COD Custody: With Rider <strong>${fmtPkr(rec.codWithRiderPkr)}</strong> • Submitted <strong>${fmtPkr(rec.codSubmittedPkr)}</strong> • Counter Received <strong>${fmtPkr(rec.codReceivedByCounterPkr)}</strong> • Discrepancy <strong>${rec.codDiscrepancyPkr >= 0 ? '+' : ''}${rec.codDiscrepancyPkr} PKR</strong>
          </p>
        </article>

        <article class="card-3d">
          <h3 class="card-title" style="margin-bottom:8px;">Record Cash Expense</h3>
          <div class="form-grid cols-3" style="margin-bottom:10px;">
            <input type="text" id="expTitle" class="input-3d" placeholder="Expense reason (e.g. Meat, Gas, Vegetables)" />
            <input type="number" id="expAmount" class="input-3d" placeholder="Amount PKR" min="1" />
            <button type="button" id="btnAddExpense" class="btn-3d btn-warning-3d">Record Expense</button>
          </div>
          ${rangeExp.slice(0, 15).map((e) => `
            <div class="order-row-item">
              <span><strong>${esc(e.title || e.reason || 'Expense')}</strong></span>
              <span class="badge danger">-${fmtPkr(e.amountPkr)}</span>
            </div>`).join('') || '<p class="muted-sm">No expenses recorded in this period.</p>'}
        </article>
      `;
    }

    // 12. PERSONAL AI MANAGER (WITH MANDATORY CONFIRMATION CARD)
    else if (mod === 'ai') {
      root.innerHTML = `
        <article class="card-3d border-primary">
          <div class="card-head">
            <h3 class="card-title">Personal AI Operations Manager</h3>
            <span class="badge primary">${state.settings.aiBackendEndpoint ? 'SERVER PROXY' : 'LOCAL ANALYTICS'}</span>
          </div>
          <div class="ai-chips">
            <button type="button" class="chip-btn" data-ai-cmd="Aaj Tandoor par kitni rotis sale huin aur Bar B Q kitna sale hua?">Tandoor &amp; BBQ Sales</button>
            <button type="button" class="chip-btn" data-ai-cmd="Aaj kitne customers aaye hain aur unke kya naam hain?">Today's Customers</button>
            <button type="button" class="chip-btn" data-ai-cmd="Aaj ki daily report PDF bana kar do">Generate PDF Report</button>
            <button type="button" class="chip-btn" data-ai-cmd="Usman Rider ka account suspend kar do">Propose Suspend Rider</button>
          </div>
          <div class="ai-log">
            ${state.aiChat.map((m) => `<div class="ai-bubble ${m.role}">${esc(m.text)}</div>`).join('')}
            ${state.aiLoading ? '<div class="ai-bubble bot">Processing request...</div>' : ''}
          </div>
          ${state.pendingAiAction ? `
            <div style="margin-top:10px;padding:12px;border-radius:12px;border:1.5px solid #f59e0b;background:rgba(245,158,11,0.12);">
              <strong>Confirmation Required for AI Proposed Action</strong>
              <p class="card-meta" style="margin:4px 0 8px;">Action: <code>${esc(state.pendingAiAction.type)}</code> • Target: <strong>${esc(state.pendingAiAction.targetName)}</strong></p>
              <div class="action-bar-2" style="margin-bottom:0;">
                <button type="button" id="btnConfirmAiAction" class="btn-3d btn-danger-3d sm">Approve &amp; Execute (Audit Logged)</button>
                <button type="button" id="btnRejectAiAction" class="btn-3d btn-neutral-3d sm">Reject</button>
              </div>
            </div>` : ''}
          <div style="display:flex;gap:8px;margin-top:10px;">
            <input type="text" id="inpAiCmd" class="input-3d" placeholder="Ask anything or propose a command..." />
            <button type="button" id="btnRunAiCmd" class="btn-3d btn-primary-3d">Send</button>
          </div>
        </article>
      `;
    }

    // 13. ECOSYSTEM ACCOUNT MANAGEMENT (PART 4)
    else if (mod === 'accounts') {
      const allAccounts = buildUnifiedAccountsList();
      const q = state.accountSearch.trim().toLowerCase();
      const counts = {
        all: allAccounts.length,
        customer: allAccounts.filter((a) => a.role === 'customer').length,
        counter: allAccounts.filter((a) => a.role === 'counter').length,
        waiter: allAccounts.filter((a) => a.role === 'waiter').length,
        rider: allAccounts.filter((a) => a.role === 'rider').length,
        admin: allAccounts.filter((a) => a.role === 'admin').length
      };
      const blockedCount = allAccounts.filter((a) => a.blocked || a.status === 'blocked' || a.status === 'suspended').length;
      const activeLocSessions = state.locationSessions.filter((s) => s.isActive);

      const filtered = allAccounts.filter((a) => {
        if (state.accountCategory !== 'all' && a.role !== state.accountCategory) return false;
        if (!q) return true;
        return (
          String(a.name || '').toLowerCase().includes(q) ||
          String(a.phone || '').toLowerCase().includes(q) ||
          String(a.email || '').toLowerCase().includes(q) ||
          String(a.uid || '').toLowerCase().includes(q) ||
          String(a.role || '').toLowerCase().includes(q)
        );
      });

      const catTabs = [
        ['all', `All (${counts.all})`],
        ['customer', `Customers (${counts.customer})`],
        ['counter', `Counter (${counts.counter})`],
        ['waiter', `Waiters (${counts.waiter})`],
        ['rider', `Riders (${counts.rider})`],
        ['admin', `Admins (${counts.admin})`]
      ];

      root.innerHTML = `
        <div class="kpi-grid-4">
          <article class="kpi-card-3d"><span class="kpi-label">Total Accounts</span><strong class="kpi-val">${counts.all}</strong><span class="kpi-sub">${counts.customer} Customers • ${counts.rider + counts.waiter + counts.counter} Staff</span></article>
          <article class="kpi-card-3d"><span class="kpi-label">Online Staff / Riders</span><strong class="kpi-val">${allAccounts.filter((a) => a.isOnline).length}</strong><span class="kpi-sub">Active duty right now</span></article>
          <article class="kpi-card-3d"><span class="kpi-label">Active Live GPS</span><strong class="kpi-val">${activeLocSessions.length}</strong><span class="kpi-sub">Permission-active sharing</span></article>
          <article class="kpi-card-3d"><span class="kpi-label">Blocked / Suspended</span><strong class="kpi-val" style="color:var(--danger);">${blockedCount}</strong><span class="kpi-sub">Enforced via Firestore Rules</span></article>
        </div>

        <article class="card-3d" style="margin-top:12px;">
          <div class="card-head" style="flex-wrap:wrap;gap:8px;">
            <h3 class="card-title">Ecosystem Account Directory (${filtered.length})</h3>
            <input type="search" id="acctSearchInput" class="input-3d" style="max-width:260px;" placeholder="Search name, phone, email, UID..." value="${esc(state.accountSearch)}" />
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0;">
            ${catTabs.map(([id, label]) => `<button type="button" class="btn-3d ${state.accountCategory === id ? 'btn-primary-3d' : 'btn-neutral-3d'}" data-acct-cat="${id}">${label}</button>`).join('')}
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Contact</th>
                  <th>Role</th>
                  <th>Status & Presence</th>
                  <th>Activity</th>
                  <th>Controls</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.length ? filtered.map((a) => {
                  const stBadge = a.blocked || a.status === 'blocked'
                    ? '<span class="badge danger">BLOCKED</span>'
                    : (a.status === 'suspended' ? '<span class="badge warning">SUSPENDED</span>'
                      : (a.status === 'deleted' ? '<span class="badge danger">DELETED</span>'
                        : (a.status === 'pending' ? '<span class="badge warning">PENDING</span>' : '<span class="badge success">ACTIVE</span>')));
                  const gpsBadge = a.liveLocationSession ? ' <span class="badge primary">LIVE GPS</span>' : '';
                  const onlineBadge = a.isOnline ? ' <span class="badge success">ONLINE</span>' : '';
                  const createdStr = a.createdAt ? new Date(a.createdAt).toLocaleDateString() : '—';
                  const lastStr = a.lastActivityAt ? new Date(a.lastActivityAt).toLocaleDateString() : '—';
                  return `
                    <tr>
                      <td>
                        <div style="display:flex;align-items:center;gap:8px;">
                          ${a.photoUrl ? `<img src="${esc(a.photoUrl)}" alt="" style="width:28px;height:28px;border-radius:999px;object-fit:cover;" />` : `<span class="badge primary" style="width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;border-radius:999px;">${esc((a.name || 'U')[0].toUpperCase())}</span>`}
                          <div>
                            <strong>${esc(a.name)}</strong>
                            <div style="font-size:11px;color:var(--text-muted);">${esc(a.uid.slice(0, 14))}${a.uid.length > 14 ? '…' : ''}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div>${esc(a.phone || '—')}</div>
                        <div style="font-size:11px;color:var(--text-muted);">${esc(a.email || '—')}</div>
                      </td>
                      <td><span class="badge primary">${esc(a.role.toUpperCase())}</span></td>
                      <td>${stBadge}${onlineBadge}${gpsBadge}</td>
                      <td>
                        <div style="font-size:11px;">Created: ${esc(createdStr)}</div>
                        <div style="font-size:11px;color:var(--text-muted);">Last: ${esc(lastStr)}${a.role === 'customer' ? ` • ${a.completedOrdersCount} orders` : ''}</div>
                      </td>
                      <td>
                        <button type="button" class="btn-3d btn-primary-3d" data-open-account="${esc(a.uid)}">Details & Controls</button>
                      </td>
                    </tr>`;
                }).join('') : '<tr><td colspan="6" class="empty-state">No accounts match this filter.</td></tr>'}
              </tbody>
            </table>
          </div>
        </article>

        <article class="card-3d" style="margin-top:12px;">
          <div class="card-head">
            <h3 class="card-title">Authorized Live Location Sharing (${activeLocSessions.length})</h3>
            <span class="badge primary">AUDIT-LOGGED ACCESS</span>
          </div>
          <div class="table-wrap" style="margin-top:8px;">
            <table class="data-table">
              <thead><tr><th>User</th><th>Role</th><th>Coordinates</th><th>Assigned Order</th><th>Action</th></tr></thead>
              <tbody>
                ${activeLocSessions.length ? activeLocSessions.map((s) => `
                  <tr>
                    <td><strong>${esc(s.ownerName || s.ownerUid)}</strong></td>
                    <td><span class="badge primary">${esc(String(s.ownerRole || 'customer').toUpperCase())}</span></td>
                    <td>${Number(s.lat || 0).toFixed(5)}, ${Number(s.lng || 0).toFixed(5)}</td>
                    <td>${esc(s.assignedOrderId || 'General Delivery')}</td>
                    <td>
                      <button type="button" class="btn-3d btn-neutral-3d" data-view-live-loc="${esc(s.ownerUid)}" data-lat="${esc(String(s.lat || ''))}" data-lng="${esc(String(s.lng || ''))}">Open Map (Audit)</button>
                    </td>
                  </tr>`).join('') : '<tr><td colspan="5" class="empty-state">No active live location sharing sessions right now.</td></tr>'}
              </tbody>
            </table>
          </div>
        </article>
      `;
    }

    // 14. IMMUTABLE AUDIT LOG VIEWER (ACCOUNT + OPERATIONAL)
    else if (mod === 'audit') {
      root.innerHTML = `
        <article class="card-3d">
          <div class="card-head">
            <h3 class="card-title">Account Security Audit Log (${state.accountAuditLogs.length})</h3>
            <span class="badge danger">IMMUTABLE</span>
          </div>
          <div class="table-wrap" style="margin-top:8px;">
            <table class="data-table">
              <thead><tr><th>Time</th><th>Action</th><th>Admin</th><th>Target UID</th><th>Reason / Summary</th></tr></thead>
              <tbody>
                ${state.accountAuditLogs.length ? state.accountAuditLogs.map((ev) => `
                  <tr>
                    <td>${esc(ev.clientTimestamp ? new Date(ev.clientTimestamp).toLocaleString() : '')}</td>
                    <td><span class="badge danger">${esc(ev.action)}</span></td>
                    <td>${esc(ev.adminName || ev.adminUid)}</td>
                    <td><code>${esc(String(ev.targetUid || '').slice(0, 14))}</code></td>
                    <td>${esc(ev.reason ? `${ev.summary} — Reason: ${ev.reason}` : ev.summary)}</td>
                  </tr>`).join('') : '<tr><td colspan="5" class="empty-state">No account audit entries recorded yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </article>

        <article class="card-3d" style="margin-top:12px;">
          <div class="card-head">
            <h3 class="card-title">Operational Audit Log (${state.auditEvents.length})</h3>
            <span class="badge success">APPEND-ONLY</span>
          </div>
          <div class="table-wrap" style="margin-top:8px;">
            <table class="data-table">
              <thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Summary</th></tr></thead>
              <tbody>
                ${state.auditEvents.length ? state.auditEvents.map((ev) => `
                  <tr>
                    <td>${esc(ev.clientTimestamp ? new Date(ev.clientTimestamp).toLocaleString() : '')}</td>
                    <td><span class="badge primary">${esc(ev.actionType)}</span></td>
                    <td>${esc(ev.actorName || ev.actorUid)} (${esc(ev.actorRole || '')})</td>
                    <td>${esc(ev.summary)}</td>
                  </tr>`).join('') : '<tr><td colspan="4" class="empty-state">No audit events recorded yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </article>
      `;
    }
  }

  function openAccountDetailsDrawer(uid) {
    const allAccounts = buildUnifiedAccountsList();
    const acct = allAccounts.find((a) => a.uid === uid);
    if (!acct) { showToast('Account not found', true); return; }
    state.selectedAccountUid = uid;

    const phoneKey = normalizePhoneKey(acct.phone);
    const savedAddrs = state.customerAddresses.filter((ad) => ad.customerUid === uid);
    const custOrders = state.orders.filter((o) =>
      (o.customerUid && o.customerUid === uid) || (phoneKey && normalizePhoneKey(o.customerPhone) === phoneKey)
    ).slice(0, 12);
    const riderDeliveries = state.assignments.filter((a) => a.riderId === uid).slice(0, 12);
    const waiterOrders = state.orders.filter((o) => o.createdByUid === uid || (o.serverName && o.serverName.toLowerCase() === String(acct.name || '').toLowerCase())).slice(0, 12);
    const staffLogs = state.staffActivities.filter((s) => s.actorUid === uid).slice(0, 12);
    const acctAudits = state.accountAuditLogs.filter((l) => l.targetUid === uid).slice(0, 10);

    $('drawerTitle').textContent = `${acct.name} (${acct.role.toUpperCase()})`;
    $('drawerSub').textContent = `UID: ${acct.uid} • Status: ${acct.blocked ? 'BLOCKED' : acct.status.toUpperCase()}`;
    $('drawerBody').innerHTML = `
      <div style="display:grid;gap:10px;">
        <div class="card-3d" style="padding:10px;">
          <div style="font-size:12px;font-weight:800;margin-bottom:6px;">Profile & Permitted Field Editor</div>
          <div style="display:grid;gap:6px;">
            <input type="text" id="acctEditName" class="input-3d" placeholder="Display Name" value="${esc(acct.name)}" />
            <input type="tel" id="acctEditPhone" class="input-3d" placeholder="Phone Number" value="${esc(acct.phone)}" />
            <div style="font-size:11px;color:var(--text-muted);">Email: ${esc(acct.email || 'Not linked')} • Created: ${esc(acct.createdAt ? new Date(acct.createdAt).toLocaleString() : '—')}</div>
            <label style="font-size:11px;font-weight:700;">Authorized Role</label>
            <select id="acctEditRole" class="input-3d">
              ${['customer', 'waiter', 'counter', 'rider', 'admin'].map((r) => `<option value="${r}" ${acct.role === r ? 'selected' : ''}>${r.toUpperCase()}</option>`).join('')}
            </select>
            <button type="button" class="btn-3d btn-primary-3d" data-acct-save="${esc(acct.uid)}">Save Profile & Role (Audit Logged)</button>
          </div>
        </div>

        <div class="card-3d" style="padding:10px;">
          <div style="font-size:12px;font-weight:800;margin-bottom:6px;">Account Access & Security Controls</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${acct.blocked
              ? `<button type="button" class="btn-3d btn-primary-3d" data-acct-action="unblock" data-acct-uid="${esc(acct.uid)}">Unblock Account</button>`
              : `<button type="button" class="btn-3d btn-danger-3d" data-acct-action="block" data-acct-uid="${esc(acct.uid)}">Block Account</button>`}
            ${acct.status === 'suspended'
              ? `<button type="button" class="btn-3d btn-primary-3d" data-acct-action="reactivate" data-acct-uid="${esc(acct.uid)}">Reactivate</button>`
              : `<button type="button" class="btn-3d btn-neutral-3d" data-acct-action="suspend" data-acct-uid="${esc(acct.uid)}">Suspend</button>`}
            <button type="button" class="btn-3d btn-danger-3d" data-acct-action="delete" data-acct-uid="${esc(acct.uid)}">Delete App Account</button>
          </div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:6px;">
            Note: Blocking enforces backend denial via Firestore Rules. Deleting removes only the Dera Shanwari app account and anonymizes PII — it NEVER deletes the user's Google Account.
          </div>
        </div>

        ${acct.liveLocationSession ? `
          <div class="card-3d" style="padding:10px;border-color:rgba(16,185,129,0.4);">
            <div style="font-size:12px;font-weight:800;color:#10b981;">Active Live Location Sharing</div>
            <div style="font-size:11px;">Coords: ${Number(acct.liveLocationSession.lat || 0).toFixed(5)}, ${Number(acct.liveLocationSession.lng || 0).toFixed(5)}</div>
            <button type="button" class="btn-3d btn-neutral-3d" style="margin-top:6px;" data-view-live-loc="${esc(acct.uid)}" data-lat="${esc(String(acct.liveLocationSession.lat || ''))}" data-lng="${esc(String(acct.liveLocationSession.lng || ''))}">View Location on Map (Audit Logged)</button>
          </div>` : ''}

        ${savedAddrs.length ? `
          <div class="card-3d" style="padding:10px;">
            <div style="font-size:12px;font-weight:800;margin-bottom:4px;">Saved Addresses (${savedAddrs.length})</div>
            ${savedAddrs.map((ad) => `<div style="font-size:11px;padding:3px 0;"><strong>${esc(ad.label || 'Address')}</strong>${ad.isDefault ? ' (Default)' : ''}: ${esc(ad.addressLine)}</div>`).join('')}
          </div>` : ''}

        ${acct.role === 'customer' ? `
          <div class="card-3d" style="padding:10px;">
            <div style="font-size:12px;font-weight:800;margin-bottom:4px;">Customer Orders (${acct.completedOrdersCount} Completed)</div>
            ${custOrders.length ? custOrders.map((o) => `<div style="font-size:11px;padding:3px 0;border-bottom:1px solid var(--border);">#${esc(o.orderNumber)} • ${esc(o.status.toUpperCase())} • ${fmtPkr(o.totalPkr)} • ${esc(o.createdAt ? new Date(o.createdAt).toLocaleDateString() : '')}</div>`).join('') : '<div style="font-size:11px;color:var(--text-muted);">No orders linked yet.</div>'}
          </div>` : ''}

        ${acct.role === 'rider' ? `
          <div class="card-3d" style="padding:10px;">
            <div style="font-size:12px;font-weight:800;margin-bottom:4px;">Rider Delivery History (${riderDeliveries.length})</div>
            ${riderDeliveries.length ? riderDeliveries.map((a) => `<div style="font-size:11px;padding:3px 0;border-bottom:1px solid var(--border);">#${esc(a.orderNumber)} • ${esc(a.status.toUpperCase())} • COD: ${fmtPkr(a.cashCollectedPkr || a.cashDuePkr)} (${esc(a.cashHandoverStatus)})</div>`).join('') : '<div style="font-size:11px;color:var(--text-muted);">No deliveries yet.</div>'}
          </div>` : ''}

        ${(acct.role === 'waiter' || acct.role === 'counter') ? `
          <div class="card-3d" style="padding:10px;">
            <div style="font-size:12px;font-weight:800;margin-bottom:4px;">${acct.role === 'counter' ? 'Counter Transactions' : 'Waiter Table Orders'} (${waiterOrders.length})</div>
            ${waiterOrders.length ? waiterOrders.map((o) => `<div style="font-size:11px;padding:3px 0;border-bottom:1px solid var(--border);">#${esc(o.orderNumber)} • ${esc(o.tableLabel || o.orderType)} • ${fmtPkr(o.totalPkr)} • ${esc(o.paymentStatus)}</div>`).join('') : '<div style="font-size:11px;color:var(--text-muted);">No recent orders found.</div>'}
          </div>` : ''}

        ${(staffLogs.length || acctAudits.length) ? `
          <div class="card-3d" style="padding:10px;">
            <div style="font-size:12px;font-weight:800;margin-bottom:4px;">Recent Activity & Audit History</div>
            ${acctAudits.map((l) => `<div style="font-size:11px;padding:2px 0;">[AUDIT] <strong>${esc(l.action)}</strong> — ${esc(l.summary)}${l.reason ? ` (${esc(l.reason)})` : ''}</div>`).join('')}
            ${staffLogs.map((s) => `<div style="font-size:11px;padding:2px 0;">[ACT] ${esc(s.actionType || s.action || '')} — ${esc(s.summary || '')}</div>`).join('')}
          </div>` : ''}
      </div>
    `;
    $('detailDrawerBackdrop').classList.remove('hidden');
  }

  // ---------------- IMAGE COMPRESSION ----------------
  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onerror = () => reject(new Error('Failed to read image file'));
      r.onload = (ev) => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file'));
        img.onload = () => {
          const c = document.createElement('canvas');
          const sc = Math.min(1, 480 / img.width);
          c.width = Math.round(img.width * sc);
          c.height = Math.round(img.height * sc);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.78));
        };
        img.src = ev.target.result;
      };
      r.readAsDataURL(file);
    });
  }

  // ---------------- EVENTS ----------------
  function bindEvents() {
    window.addEventListener('online', updateSyncBanner);
    window.addEventListener('offline', updateSyncBanner);
    setInterval(updateSyncBanner, 30000);

    $('btnOpenSidebar').addEventListener('click', () => { $('sidebarDrawer').classList.add('open'); $('sidebarBackdrop').classList.remove('hidden'); });
    const closeSide = () => { $('sidebarDrawer').classList.remove('open'); $('sidebarBackdrop').classList.add('hidden'); };
    $('btnCloseSidebar').addEventListener('click', closeSide);
    $('sidebarBackdrop').addEventListener('click', closeSide);

    document.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-nav]');
      if (nav) { state.activeModule = nav.dataset.nav; closeSide(); renderWorkspace(); }
    });

    $('btnTopRawBtTest').addEventListener('click', () => printViaRawBT(getSampleOrder(), 'customer'));
    $('btnJumpAi').addEventListener('click', () => { state.activeModule = 'ai'; renderWorkspace(); });
    $('btnToggleTheme').addEventListener('click', () => {
      const isDark = document.documentElement.classList.toggle('dark');
      document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    });
    $('btnCloseDrawer').addEventListener('click', () => $('detailDrawerBackdrop').classList.add('hidden'));

    // Order & Account Detail Drawer button listener
    $('drawerBody').addEventListener('click', async (e) => {
      const pBoth = e.target.closest('[data-rawbt-print]');
      if (pBoth) {
        const o = state.orders.find((x) => x.id === pBoth.dataset.rawbtPrint);
        if (o) handleOrderPrint(o, 'both');
        return;
      }
      const pKit = e.target.closest('[data-rawbt-kitchen]');
      if (pKit) {
        const o = state.orders.find((x) => x.id === pKit.dataset.rawbtKitchen);
        if (o) printViaRawBT(o, 'kitchen');
        return;
      }

      const viewLoc = e.target.closest('[data-view-live-loc]');
      if (viewLoc) {
        const targetUid = viewLoc.dataset.viewLiveLoc;
        const lat = viewLoc.dataset.lat;
        const lng = viewLoc.dataset.lng;
        await logAccountAudit({
          targetUid,
          action: 'LOCATION_ACCESS_VIEWED',
          reason: 'Authorized Admin operational live location check',
          summary: `Admin viewed active live location of ${targetUid}`
        });
        window.open(`https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`, '_blank', 'noopener,noreferrer');
        showToast('Live location opened & access audit-logged');
        return;
      }

      const saveAcctBtn = e.target.closest('[data-acct-save]');
      if (saveAcctBtn) {
        const uid = saveAcctBtn.dataset.acctSave;
        const allAccounts = buildUnifiedAccountsList();
        const prev = allAccounts.find((a) => a.uid === uid);
        const name = $('acctEditName')?.value.trim() || prev?.name || '';
        const phone = $('acctEditPhone')?.value.trim() || '';
        const nextRole = $('acctEditRole')?.value || prev?.role || 'customer';
        if (!name) { showToast('Display Name is required', true); return; }
        await withActionLock(`acct_save_${uid}`, saveAcctBtn, async () => {
          try {
            const phoneKey = normalizePhoneKey(phone);
            await setDoc(doc(db, 'users', uid), {
              uid, displayName: name, name, phone, phoneKey, role: nextRole, updatedAt: serverTimestamp()
            }, { merge: true });
            if (nextRole === 'customer') {
              await setDoc(doc(db, 'customers', uid), {
                uid, displayName: name, name, phone, phoneKey, updatedAt: serverTimestamp()
              }, { merge: true });
            } else if (nextRole === 'admin') {
              await setDoc(doc(db, 'admins', uid), { id: uid, uid, name, phone, role: 'admin', active: true, updatedAt: serverTimestamp() }, { merge: true });
            } else if (nextRole === 'rider') {
              await setDoc(doc(db, 'riders', uid), { id: uid, uid, name, phone, role: 'rider', status: 'approved', approvalStatus: 'approved', updatedAt: serverTimestamp() }, { merge: true });
            } else if (nextRole === 'waiter' || nextRole === 'counter') {
              await setDoc(doc(db, 'waiters', uid), {
                id: uid, uid, name, phone, role: nextRole, status: 'approved', approvalStatus: 'approved',
                permissions: { canSettleTable: nextRole === 'counter', canReleaseTable: nextRole === 'counter' },
                updatedAt: serverTimestamp()
              }, { merge: true });
            }
            await logAccountAudit({
              targetUid: uid,
              action: prev && prev.role !== nextRole ? 'PERMISSION_CHANGED' : 'PROFILE_UPDATED',
              before: prev ? { name: prev.name, phone: prev.phone, role: prev.role } : null,
              after: { name, phone, role: nextRole },
              summary: `Updated account ${uid}: ${name} (${nextRole})`
            });
            showToast('Account profile & role updated & audit-logged');
            openAccountDetailsDrawer(uid);
          } catch (err) {
            showToast('Account update failed: ' + err.message, true);
          }
        });
        return;
      }

      const actBtn = e.target.closest('[data-acct-action]');
      if (actBtn) {
        const uid = actBtn.dataset.acctUid;
        const action = actBtn.dataset.acctAction;
        const allAccounts = buildUnifiedAccountsList();
        const acct = allAccounts.find((a) => a.uid === uid);
        if (!acct) return;

        const isDelete = action === 'delete';
        const isBlock = action === 'block';
        const isSuspend = action === 'suspend';
        const conf = await showConfirmDialog({
          title: isDelete ? 'Delete Dera Shanwari App Account'
            : (isBlock ? 'Block Account (Backend Enforced)'
              : (isSuspend ? 'Suspend Account' : (action === 'unblock' ? 'Unblock Account' : 'Reactivate Account'))),
          message: isDelete
            ? `Permanently delete the Dera Shanwari application account for ${acct.name} (${uid})? Personal profile data will be anonymized and live location sessions stopped while legally required financial/order records remain preserved in anonymized form. IMPORTANT: This deletes ONLY the Dera Shanwari app account — it does NOT delete the user's Google Account.`
            : `Confirm "${action.toUpperCase()}" on ${acct.name} (${acct.role.toUpperCase()} • ${uid})?`,
          confirmLabel: isDelete ? 'Delete App Account' : action.toUpperCase(),
          danger: isDelete || isBlock || isSuspend,
          requireReason: isDelete || isBlock || isSuspend
        });
        if (!conf.confirmed) return;

        await withActionLock(`acct_${action}_${uid}`, actBtn, async () => {
          try {
            const stopLoc = async () => {
              await setDoc(doc(db, 'locationSharingSessions', uid), { isActive: false, stoppedAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
              await setDoc(doc(db, 'locationSharingSessions', `rider_${uid}`), { isActive: false, stoppedAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
            };

            if (action === 'block' || action === 'suspend') {
              const blockedFlag = action === 'block';
              const nextSt = blockedFlag ? 'blocked' : 'suspended';
              await setDoc(doc(db, 'users', uid), { uid, blocked: blockedFlag, status: nextSt, blockedReason: conf.reason || '', updatedAt: serverTimestamp() }, { merge: true });
              if (acct.role === 'customer') await setDoc(doc(db, 'customers', uid), { blocked: blockedFlag, status: nextSt, updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
              if (acct.role === 'rider') await setDoc(doc(db, 'riders', uid), { blocked: blockedFlag, status: nextSt, approvalStatus: nextSt, isOnline: false, updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
              if (acct.role === 'waiter' || acct.role === 'counter') await setDoc(doc(db, 'waiters', uid), { blocked: blockedFlag, status: nextSt, approvalStatus: nextSt, updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
              if (acct.role === 'admin' && uid !== state.user.uid) await setDoc(doc(db, 'admins', uid), { blocked: blockedFlag, active: false, updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
              await stopLoc();
              await logAccountAudit({
                targetUid: uid,
                action: blockedFlag ? 'ACCOUNT_BLOCKED' : 'ACCOUNT_SUSPENDED',
                reason: conf.reason || '',
                before: { status: acct.status, blocked: acct.blocked },
                after: { status: nextSt, blocked: blockedFlag },
                summary: `${blockedFlag ? 'Blocked' : 'Suspended'} ${acct.name} (${acct.role})`
              });
              showToast(`Account ${nextSt.toUpperCase()} (enforced in backend)`);
            } else if (action === 'unblock' || action === 'reactivate') {
              await setDoc(doc(db, 'users', uid), { uid, blocked: false, status: 'active', blockedReason: '', updatedAt: serverTimestamp() }, { merge: true });
              if (acct.role === 'customer') await setDoc(doc(db, 'customers', uid), { blocked: false, status: 'active', updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
              if (acct.role === 'rider') await setDoc(doc(db, 'riders', uid), { blocked: false, status: 'approved', approvalStatus: 'approved', updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
              if (acct.role === 'waiter' || acct.role === 'counter') await setDoc(doc(db, 'waiters', uid), { blocked: false, status: 'approved', approvalStatus: 'approved', updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
              if (acct.role === 'admin') await setDoc(doc(db, 'admins', uid), { blocked: false, active: true, updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
              await logAccountAudit({
                targetUid: uid,
                action: action === 'unblock' ? 'ACCOUNT_UNBLOCKED' : 'ACCOUNT_REACTIVATED',
                reason: conf.reason || '',
                before: { status: acct.status, blocked: acct.blocked },
                after: { status: 'active', blocked: false },
                summary: `${action === 'unblock' ? 'Unblocked' : 'Reactivated'} ${acct.name} (${acct.role})`
              });
              showToast('Account reactivated & audit-logged');
            } else if (action === 'delete') {
              await setDoc(doc(db, 'users', uid), {
                uid, displayName: 'Deleted User', name: 'Deleted User', phone: '', phoneKey: '', email: '', photoUrl: '',
                blocked: true, status: 'deleted', deletedAt: serverTimestamp(), updatedAt: serverTimestamp()
              }, { merge: true });
              await setDoc(doc(db, 'customers', uid), {
                uid, displayName: 'Deleted Customer', name: 'Deleted Customer', phone: '', phoneKey: '', email: '', photoUrl: '',
                defaultAddress: '', blocked: true, status: 'deleted', liveLocationSharingEnabled: false, deletedAt: serverTimestamp(), updatedAt: serverTimestamp()
              }, { merge: true }).catch(() => {});
              if (acct.role === 'rider') await setDoc(doc(db, 'riders', uid), { blocked: true, status: 'deleted', approvalStatus: 'rejected', isOnline: false, updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
              if (acct.role === 'waiter' || acct.role === 'counter') await setDoc(doc(db, 'waiters', uid), { blocked: true, status: 'deleted', approvalStatus: 'rejected', updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
              await stopLoc();
              await logAccountAudit({
                targetUid: uid,
                action: 'ACCOUNT_DELETED',
                reason: conf.reason || '',
                before: { name: acct.name, role: acct.role, status: acct.status },
                after: { status: 'deleted', anonymized: true, googleAccountAffected: false },
                summary: `Deleted Dera Shanwari app account ${uid} (PII anonymized; Google account unaffected)`
              });
              showToast('Dera Shanwari app account deleted & anonymized (Google Account unaffected)');
              $('detailDrawerBackdrop').classList.add('hidden');
            }
            renderWorkspace();
            if (action !== 'delete') openAccountDetailsDrawer(uid);
          } catch (err) {
            showToast('Account action failed: ' + err.message, true);
          }
        });
      }
    });

    $('workspaceContainer').addEventListener('change', async (e) => {
      const t = e.target;
      if (t.id === 'selSectionRange') { state.sectionDateFilter = t.value; renderWorkspace(); }
      if (t.id === 'selReportRange') { state.reportRange = t.value; renderWorkspace(); }
      if (t.id === 'selOrderStatus') { state.orderStatusFilter = t.value; renderWorkspace(); }
      if (t.id === 'selMenuCatFilter') { state.menuCatFilter = t.value; renderWorkspace(); }
      if (t.dataset.pfeat) { state.parchi.features[t.dataset.pfeat] = t.checked; renderWorkspace(); }
      if (t.id === 'newMenuImgFile' && t.files && t.files[0]) {
        try {
          state.draftImageDataUrl = await compressImage(t.files[0]);
          showToast('Product Image Ready');
        } catch (err) {
          showToast(err.message, true);
        }
      }
    });

    $('workspaceContainer').addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'inpOrderSearch') { state.orderSearch = t.value; renderWorkspace(); return; }
      if (t.id === 'inpMenuSearch') { state.menuSearch = t.value; renderWorkspace(); return; }
      if (t.id === 'acctSearchInput') { state.accountSearch = t.value; renderWorkspace(); return; }
      if (t.id === 'pHeaderTitle') state.parchi.headerTitle = t.value;
      if (t.id === 'pHeaderSub') state.parchi.headerSubtitle = t.value;
      if (t.id === 'pPhoneOver') state.parchi.phoneOverride = t.value;
      if (t.id === 'pKitchenHead') state.parchi.kitchenHeading = t.value;
      if (t.id === 'pTopBanner') state.parchi.topBanner = t.value;
      if (t.id === 'pPreNote') state.parchi.preItemsNote = t.value;
      if (t.id === 'pPostNote') state.parchi.postTotalNote = t.value;
      if (t.id === 'pUrduGreet') state.parchi.urduGreeting = t.value;
      if (t.dataset.vname !== undefined) state.draftVariants[Number(t.dataset.vname)].name = t.value;
      if (t.dataset.vprice !== undefined) state.draftVariants[Number(t.dataset.vprice)].pricePkr = t.value;
    });

    $('workspaceContainer').addEventListener('keydown', (e) => {
      if (e.target.id === 'inpAiCmd' && e.key === 'Enter') {
        const q = e.target.value.trim();
        e.target.value = '';
        askPersonalAiManager(q);
      }
    });

    $('workspaceContainer').addEventListener('click', async (e) => {
      const t = e.target;

      const acctCat = t.closest('[data-acct-cat]');
      if (acctCat) { state.accountCategory = acctCat.dataset.acctCat; renderWorkspace(); return; }
      const openAcct = t.closest('[data-open-account]');
      if (openAcct) { openAccountDetailsDrawer(openAcct.dataset.openAccount); return; }
      const wsViewLoc = t.closest('[data-view-live-loc]');
      if (wsViewLoc) {
        const targetUid = wsViewLoc.dataset.viewLiveLoc;
        await logAccountAudit({
          targetUid,
          action: 'LOCATION_ACCESS_VIEWED',
          reason: 'Authorized Admin operational live location check',
          summary: `Admin viewed active live location of ${targetUid}`
        });
        window.open(`https://www.google.com/maps?q=${encodeURIComponent(`${wsViewLoc.dataset.lat},${wsViewLoc.dataset.lng}`)}`, '_blank', 'noopener,noreferrer');
        showToast('Live location opened & access audit-logged');
        return;
      }

      const openDept = t.closest('[data-open-dept]');
      if (openDept) { state.activeFoodSection = openDept.dataset.openDept; state.activeModule = 'sections'; renderWorkspace(); return; }
      const selDept = t.closest('[data-select-dept]');
      if (selDept) { state.activeFoodSection = selDept.dataset.selectDept; renderWorkspace(); return; }

      const pBoth = t.closest('[data-rawbt-print]');
      if (pBoth) { const o = state.orders.find((x) => x.id === pBoth.dataset.rawbtPrint); if (o) handleOrderPrint(o, 'both'); return; }
      const pKit = t.closest('[data-rawbt-kitchen]');
      if (pKit) { const o = state.orders.find((x) => x.id === pKit.dataset.rawbtKitchen); if (o) printViaRawBT(o, 'kitchen'); return; }

      const ordStBtn = t.closest('[data-ord-status]');
      if (ordStBtn) {
        const oid = ordStBtn.dataset.ordStatus;
        const nextSt = ordStBtn.dataset.nextSt;
        await withActionLock(`ord_${oid}_${nextSt}`, ordStBtn, async () => {
          try {
            await updateOrderStatusAdmin(oid, nextSt);
            showToast(`Order updated -> ${nextSt.toUpperCase()}`);
          } catch (err) {
            showToast('Update failed: ' + err.message, true);
          }
        });
        return;
      }

      const voidBtn = t.closest('[data-void-order]');
      if (voidBtn) {
        const oid = voidBtn.dataset.voidOrder;
        const conf = await showConfirmDialog({
          title: 'Cancel / Void Order',
          message: 'Cancelling an order cannot be undone and will be logged in the immutable Audit Log.',
          confirmLabel: 'Void Order',
          danger: true,
          requireReason: true
        });
        if (!conf.confirmed) return;
        await withActionLock(`void_${oid}`, voidBtn, async () => {
          try {
            await updateOrderStatusAdmin(oid, 'cancelled', conf.reason);
            showToast('Order Cancelled & Logged');
          } catch (err) {
            showToast('Void failed: ' + err.message, true);
          }
        });
        return;
      }

      const refBtn = t.closest('[data-refund-order]');
      if (refBtn) {
        const oid = refBtn.dataset.refundOrder;
        const conf = await showConfirmDialog({
          title: 'Issue Full Refund',
          message: 'This will mark the order refunded & cancelled and deduct from financial reconciliation.',
          confirmLabel: 'Confirm Refund',
          danger: true,
          requireReason: true
        });
        if (!conf.confirmed) return;
        await withActionLock(`ref_${oid}`, refBtn, async () => {
          try {
            await issueOrderRefund(oid, conf.reason);
            showToast('Refund Recorded & Audit Logged');
          } catch (err) {
            showToast('Refund failed: ' + err.message, true);
          }
        });
        return;
      }

      const verPay = t.closest('[data-verify-pay]');
      if (verPay) {
        const oid = verPay.dataset.verifyPay;
        const conf = await showConfirmDialog({
          title: 'Approve Online Payment',
          message: 'Confirm you have verified the EasyPaisa/JazzCash transaction in your account.',
          confirmLabel: 'Mark Paid'
        });
        if (!conf.confirmed) return;
        await withActionLock(`pay_${oid}`, verPay, async () => {
          try {
            await verifyOnlinePayment(oid, true);
            showToast('Payment Verified & Marked PAID');
          } catch (err) {
            showToast('Verification failed: ' + err.message, true);
          }
        });
        return;
      }

      const rejPay = t.closest('[data-reject-pay]');
      if (rejPay) {
        const oid = rejPay.dataset.rejectPay;
        const conf = await showConfirmDialog({
          title: 'Reject Payment Proof',
          message: 'Order will remain UNPAID until valid payment is received.',
          confirmLabel: 'Reject Proof',
          danger: true,
          requireReason: true
        });
        if (!conf.confirmed) return;
        await withActionLock(`rejpay_${oid}`, rejPay, async () => {
          try {
            await verifyOnlinePayment(oid, false, conf.reason);
            showToast('Payment Proof Rejected & Logged');
          } catch (err) {
            showToast('Action failed: ' + err.message, true);
          }
        });
        return;
      }

      const verCod = t.closest('[data-verify-cod]');
      if (verCod) {
        const aid = verCod.dataset.verifyCod;
        const inp = $(`codRecv_${aid}`);
        const amt = toPkrInt(inp ? inp.value : 0);
        const conf = await showConfirmDialog({
          title: 'Verify COD Cash Handover',
          message: `Confirm physical receipt of ${fmtPkr(amt)} cash from Rider.`,
          confirmLabel: 'Confirm Receipt'
        });
        if (!conf.confirmed) return;
        await withActionLock(`cod_${aid}`, verCod, async () => {
          try {
            await verifyCodAssignment(aid, amt);
            showToast(`COD ${fmtPkr(amt)} Verified & Audit Logged`);
          } catch (err) {
            showToast('COD verification failed: ' + err.message, true);
          }
        });
        return;
      }

      const resSos = t.closest('[data-resolve-sos]');
      if (resSos) {
        const sid = resSos.dataset.resolveSos;
        try {
          await updateDoc(doc(db, 'riderSOS', sid), { status: 'resolved', resolvedByUid: state.user.uid, resolvedAt: serverTimestamp() });
          showToast('SOS Alert Resolved');
        } catch (err) {
          showToast('Failed to resolve SOS: ' + err.message, true);
        }
        return;
      }

      if (t.id === 'btnAddExpense') {
        const title = $('expTitle').value.trim();
        const amountPkr = toPkrInt($('expAmount').value);
        if (!title || amountPkr <= 0) { showToast('Enter expense description and PKR amount', true); return; }
        await withActionLock('add_exp', t, async () => {
          try {
            const expId = `exp_${Date.now()}`;
            await setDoc(doc(db, 'expenses', expId), {
              id: expId,
              title,
              amountPkr,
              recordedByUid: state.user.uid,
              createdAt: new Date().toISOString(),
              serverCreatedAt: serverTimestamp()
            });
            await logAudit({
              actionType: 'EXPENSE_RECORDED',
              targetCollection: 'expenses',
              targetId: expId,
              amountPkr: -amountPkr,
              summary: `Expense recorded: ${title} (${fmtPkr(amountPkr)})`
            });
            $('expTitle').value = '';
            $('expAmount').value = '';
            showToast('Expense Recorded & Audit Logged');
          } catch (err) {
            showToast('Expense save failed: ' + err.message, true);
          }
        });
        return;
      }

      const aiChip = t.closest('[data-ai-cmd]');
      if (aiChip) { askPersonalAiManager(aiChip.dataset.aiCmd); return; }
      if (t.id === 'btnRunAiCmd') {
        const q = $('inpAiCmd').value.trim();
        $('inpAiCmd').value = '';
        askPersonalAiManager(q);
        return;
      }
      if (t.id === 'btnConfirmAiAction' && state.pendingAiAction) {
        const act = state.pendingAiAction;
        await withActionLock('ai_confirm', t, async () => {
          try {
            await executeConfirmedAiAction(act);
            state.pendingAiAction = null;
            renderWorkspace();
            showToast('AI Action Executed & Audit Logged');
          } catch (err) {
            showToast('AI execution failed: ' + err.message, true);
          }
        });
        return;
      }
      if (t.id === 'btnRejectAiAction' && state.pendingAiAction) {
        const act = state.pendingAiAction;
        state.pendingAiAction = null;
        await logAudit({
          actionType: 'AI_ACTION_REJECTED',
          targetCollection: 'ai',
          targetId: act.type,
          summary: `Admin rejected AI proposed ${act.type} (${act.targetName})`
        });
        state.aiChat.push({ role: 'bot', text: `Action rejected by Admin (${act.type}). No changes applied.` });
        renderWorkspace();
        return;
      }

      // Parchi handlers
      const prevSlip = t.closest('[data-prev-slip]');
      if (prevSlip) { state.previewSlipType = prevSlip.dataset.prevSlip; renderWorkspace(); return; }
      const moveSec = t.closest('[data-sec-move]');
      if (moveSec) {
        const idx = Number(moveSec.dataset.secIdx), dir = Number(moveSec.dataset.secMove);
        const arr = state.parchi.sectionOrder;
        if (arr[idx + dir]) { [arr[idx], arr[idx + dir]] = [arr[idx + dir], arr[idx]]; renderWorkspace(); }
        return;
      }
      if (t.id === 'btnParchiTestPrint') { printViaRawBT(getSampleOrder(), state.previewSlipType); return; }
      if (t.id === 'btnResetParchi') { state.parchi = structuredClone(DEFAULT_PARCHI); renderWorkspace(); showToast('Parchi Layout Reset'); return; }
      if (t.id === 'btnSaveParchi') {
        await withActionLock('save_parchi', t, async () => {
          try {
            localStorage.setItem('dera_parchi_layout_v1', JSON.stringify(state.parchi));
            await setDoc(doc(db, 'restaurantSettings', 'parchiLayout'), { ...state.parchi, updatedAt: serverTimestamp() }, { merge: true });
            showToast('Parchi Layout Saved!');
          } catch (err) {
            showToast('Failed to save parchi: ' + err.message, true);
          }
        });
        return;
      }

      // Tables handlers
      if (t.id === 'btnSeedTables') {
        const conf = await showConfirmDialog({
          title: 'Seed Default 10 Dining Tables',
          message: 'Adds Table 1–10 (Hall & 2nd Floor) using merge without deleting existing tables.',
          confirmLabel: 'Seed Tables'
        });
        if (!conf.confirmed) return;
        await withActionLock('seed_tables', t, async () => {
          try {
            const seeded = Array.from({ length: 10 }, (_, i) => ({
              id: `table_${i + 1}`, tableId: `table_${i + 1}`, code: `T${i + 1}`,
              label: `Table ${i + 1}`, name: `Table ${i + 1}`,
              zone: i < 6 ? 'Hall' : '2nd Floor',
              capacity: i === 4 || i === 5 ? 6 : 4, seats: i === 4 || i === 5 ? 6 : 4,
              isActive: true, status: 'available', updatedAt: serverTimestamp()
            }));
            for (const tb of seeded) await setDoc(doc(db, 'tables', tb.id), tb, { merge: true });
            showToast('10 Dining Tables Synced!');
          } catch (err) {
            showToast('Seed failed: ' + err.message, true);
          }
        });
        return;
      }
      if (t.id === 'btnAddDiningTable') {
        const num = $('newTblNum').value.trim();
        if (!num) { showToast('Enter table number or name', true); return; }
        const id = 'table_' + num.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        const cap = Math.max(1, Math.min(30, Number($('newTblSeats').value) || 4));
        const label = /^table/i.test(num) ? num : `Table ${num}`;
        const tb = {
          id, tableId: id, label, name: label,
          code: /^\d+$/.test(num) ? `T${num}` : num.toUpperCase().slice(0, 6),
          zone: $('newTblZone').value, capacity: cap, seats: cap,
          isActive: true, status: 'available', version: 1, updatedAt: serverTimestamp()
        };
        try {
          await setDoc(doc(db, 'tables', id), tb, { merge: true });
          showToast(`${tb.label} Added!`);
        } catch (err) {
          showToast('Failed to add table: ' + err.message, true);
        }
        return;
      }
      const relTbl = t.closest('[data-release-table]');
      if (relTbl) {
        const tid = relTbl.dataset.releaseTable;
        const conf = await showConfirmDialog({
          title: 'Force Release Table',
          message: `Mark table "${tid}" available? This action is recorded in the Audit Log.`,
          confirmLabel: 'Release Table',
          danger: true,
          requireReason: true
        });
        if (!conf.confirmed) return;
        try {
          await updateDoc(doc(db, 'tables', tid), { status: 'available', activeOrderId: '', guestCount: 0, updatedAt: serverTimestamp() });
          await logAudit({ actionType: 'TABLE_RELEASED', targetCollection: 'tables', targetId: tid, summary: `Admin force-released table ${tid}: ${conf.reason}` });
          showToast('Table Released');
        } catch (err) {
          showToast('Release failed: ' + err.message, true);
        }
        return;
      }
      const delTbl = t.closest('[data-del-table]');
      if (delTbl) {
        const tid = delTbl.dataset.delTable;
        const conf = await showConfirmDialog({
          title: 'Remove Table',
          message: `Remove dining table "${tid}"?`,
          confirmLabel: 'Remove',
          danger: true
        });
        if (!conf.confirmed) return;
        try {
          await deleteDoc(doc(db, 'tables', tid));
          showToast('Table Removed');
        } catch (err) {
          showToast('Remove failed: ' + err.message, true);
        }
        return;
      }
      if (t.id === 'btnSaveSiteUrl') {
        state.settings.customerWebsiteUrl = $('inpCustSiteUrl').value.trim() || DEFAULT_CUSTOMER_WEBSITE_URL;
        try {
          await setDoc(doc(db, 'restaurantSettings', 'default'), { customerWebsiteUrl: state.settings.customerWebsiteUrl, updatedAt: serverTimestamp() }, { merge: true });
          renderWorkspace();
          showToast('Website URL Saved!');
        } catch (err) {
          showToast('Failed: ' + err.message, true);
        }
        return;
      }
      const copyQr = t.closest('[data-copy-qr]');
      if (copyQr) { navigator.clipboard?.writeText(copyQr.dataset.copyQr); showToast('Table QR Link Copied!'); return; }
      const prSingleQr = t.closest('[data-print-single-qr]');
      if (prSingleQr) {
        const tb = state.tables.find((x) => x.id === prSingleQr.dataset.printSingleQr);
        const baseUrl = (state.settings.customerWebsiteUrl || DEFAULT_CUSTOMER_WEBSITE_URL).replace(/\/+$/, '') + '/';
        if (!tb) return;
        const url = `${baseUrl}?tableId=${encodeURIComponent(tb.id)}&orderType=dine_in`;
        const area = $('printOutputArea');
        area.innerHTML = `<div style="text-align:center;padding:24px;border:2px solid #000;max-width:320px;margin:20px auto;"><h2>${esc(state.settings.name)}</h2><h3>${esc(tb.label)} (${esc(tb.zone)})</h3><div style="margin:14px auto;display:inline-block;">${getScannableQrHtml(url, 210)}</div><p><strong>Scan Camera to Order (Dine-In)</strong></p></div>`;
        setTimeout(() => window.print(), 300);
        return;
      }
      if (t.id === 'btnPrintAllQr') {
        const baseUrl = (state.settings.customerWebsiteUrl || DEFAULT_CUSTOMER_WEBSITE_URL).replace(/\/+$/, '') + '/';
        const area = $('printOutputArea');
        area.innerHTML = `<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:16px;">${state.tables.map((tb) => {
          const url = `${baseUrl}?tableId=${encodeURIComponent(tb.id)}&orderType=dine_in`;
          return `<div style="text-align:center;padding:14px;border:1px solid #000;"><strong>${esc(state.settings.name)}</strong><h4>${esc(tb.label)} • ${esc(tb.zone)}</h4><div style="margin:8px auto;display:inline-block;">${getScannableQrHtml(url, 150)}</div><small>Scan to Order (Dine-In)</small></div>`;
        }).join('')}</div>`;
        setTimeout(() => window.print(), 400);
        return;
      }

      // Menu handlers
      if (t.id === 'btnAddNewCategory') {
        const catName = $('inpNewCategory').value.trim();
        if (!catName) return;
        if (!state.customCategories.includes(catName)) {
          state.customCategories.push(catName);
          localStorage.setItem('dera_custom_cats_v1', JSON.stringify(state.customCategories));
        }
        renderWorkspace();
        showToast(`Category "${catName}" Added!`);
        return;
      }
      if (t.id === 'btnAddVarRow') { state.draftVariants.push({ name: '', pricePkr: '' }); renderWorkspace(); return; }
      const vdel = t.closest('[data-vdel]');
      if (vdel) { state.draftVariants.splice(Number(vdel.dataset.vdel), 1); renderWorkspace(); return; }
      const editMenuBtn = t.closest('[data-edit-menu]');
      if (editMenuBtn) {
        const item = state.menuItems.find((x) => x.id === editMenuBtn.dataset.editMenu);
        if (!item) return;
        state.editingMenuId = item.id;
        state.draftImageDataUrl = item.imageUrl || '';
        state.draftVariants = Array.isArray(item.variants) && item.variants.length
          ? item.variants.map((v) => ({ name: v.name, pricePkr: v.pricePkr }))
          : [{ name: 'Full', pricePkr: '' }, { name: 'Half', pricePkr: '' }];
        renderWorkspace();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (t.id === 'btnCancelEditMenu') {
        state.editingMenuId = null;
        state.draftImageDataUrl = '';
        state.draftVariants = [{ name: 'Full', pricePkr: '' }, { name: 'Half', pricePkr: '' }];
        renderWorkspace();
        return;
      }
      if (t.id === 'btnSaveMenuItem') {
        const cat = $('newMenuCat').value;
        const name = $('newMenuName').value.trim();
        const dept = $('newMenuDept').value === 'auto' ? classifyFoodSection(name, cat) : $('newMenuDept').value;
        const price = toPkrInt($('newMenuPrice').value);
        if (!name || price <= 0) { showToast('Name aur valid Price (PKR) likhein', true); return; }
        await withActionLock('save_menu', t, async () => {
          try {
            const vars = state.draftVariants
              .filter((v) => v.name.trim() && toPkrInt(v.pricePkr) > 0)
              .map((v, i) => {
                const slug = v.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
                const vid = `var_${slug || i}_${i}`;
                return { variantId: vid, id: vid, name: v.name.trim(), pricePkr: toPkrInt(v.pricePkr), available: true };
              });
            const targetId = state.editingMenuId || ('item_' + Date.now());
            const item = {
              id: targetId, categoryName: cat, department: dept, kitchenStation: dept, name,
              description: $('newMenuDesc').value.trim(),
              pricePkr: price, imageUrl: state.draftImageDataUrl || '',
              variants: vars, available: true, onlineVisible: true, schemaVersion: SCHEMA_VERSION,
              updatedAt: serverTimestamp()
            };
            await setDoc(doc(db, 'menuItems', targetId), item, { merge: true });
            state.editingMenuId = null;
            state.draftImageDataUrl = '';
            state.draftVariants = [{ name: 'Full', pricePkr: '' }, { name: 'Half', pricePkr: '' }];
            renderWorkspace();
            showToast(`${name} Saved to Live Menu!`);
          } catch (err) {
            showToast('Menu save failed: ' + err.message, true);
          }
        });
        return;
      }
      const togAvail = t.closest('[data-tog-avail]');
      if (togAvail) {
        const it = state.menuItems.find((x) => x.id === togAvail.dataset.togAvail);
        if (it) {
          try { await updateDoc(doc(db, 'menuItems', it.id), { available: it.available === false, updatedAt: serverTimestamp() }); }
          catch (err) { showToast('Update failed: ' + err.message, true); }
        }
        return;
      }
      const delMenu = t.closest('[data-del-menu]');
      if (delMenu) {
        const conf = await showConfirmDialog({ title: 'Remove Menu Item', message: 'Remove this item from the live menu?', confirmLabel: 'Remove', danger: true });
        if (!conf.confirmed) return;
        try { await deleteDoc(doc(db, 'menuItems', delMenu.dataset.delMenu)); showToast('Item Removed'); }
        catch (err) { showToast('Delete failed: ' + err.message, true); }
        return;
      }

      // Z-Report & Settings handlers
      if (t.id === 'btnUpdateOpeningCash') {
        state.openingCashDrawer = toPkrInt($('inpOpeningCash').value);
        localStorage.setItem('dera_opening_cash_v1', String(state.openingCashDrawer));
        renderWorkspace();
        showToast('Opening Cash Updated');
        return;
      }
      if (t.id === 'btnPrintZReportPdf') { generatePdfReport('Daily / Monthly Reconciled Z-Report'); return; }
      if (t.id === 'btnExportPdfTop') { generatePdfReport('Operations Report'); return; }

      if (t.id === 'btnSaveAllSettings') {
        await withActionLock('save_settings', t, async () => {
          try {
            const pKey = $('setPaperWidth').value;
            const openT = $('setOpenTime').value || '12:00';
            const closeT = $('setCloseTime').value || '02:00';
            const payload = {
              id: 'default',
              name: $('setRestName').value.trim() || 'Dera Shanwari',
              urduName: $('setUrduName').value.trim() || 'دیرہ شنواری',
              officialWhatsApp: $('setWhatsapp').value.trim(),
              phone: $('setPhone').value.trim(),
              address: $('setAddress').value.trim(),
              openingTime: openT,
              closingTime: closeT,
              openingHours: $('setOpenHours').value.trim() || `${formatTime12h(openT)} - ${formatTime12h(closeT)}`,
              defaultDeliveryFeePkr: toPkrInt($('setDelivFee').value),
              taxPercent: Math.max(0, Math.min(50, Number($('setTaxPct').value) || 0)),
              paperWidthPreset: pKey,
              paperMm: PAPER_PRESETS[pKey].mm,
              paperChars: PAPER_PRESETS[pKey].chars,
              printerEngine: $('setPrinterEngine').value,
              easypaisaNumber: $('setEasyNum').value.trim(),
              easypaisaTitle: $('setEasyTitle').value.trim(),
              jazzcashNumber: $('setJazzNum').value.trim(),
              jazzcashTitle: $('setJazzTitle').value.trim(),
              dailyClosingTime: $('setDailyClose').value || '02:30',
              autoPrintWebOrders: $('chkAutoPrintWeb').checked,
              updatedAt: serverTimestamp()
            };
            state.settings = { ...state.settings, ...payload };
            localStorage.setItem('dera_admin_paper_preset', pKey);
            localStorage.setItem('dera_admin_paper_mm', String(payload.paperMm));
            localStorage.setItem('dera_admin_paper_chars', String(payload.paperChars));
            localStorage.setItem('dera_admin_printer_engine', payload.printerEngine);
            updateHeaderBranding();
            await setDoc(doc(db, 'restaurantSettings', 'default'), payload, { merge: true });
            await logAudit({ actionType: 'SETTINGS_UPDATED', targetCollection: 'restaurantSettings', targetId: 'default', summary: 'Restaurant settings updated' });
            renderWorkspace();
            showToast('Settings Saved & Audit Logged!');
          } catch (err) {
            showToast('Failed to save settings: ' + err.message, true);
          }
        });
        return;
      }

      if (t.id === 'btnSaveGeminiConfig') {
        state.settings.aiBackendEndpoint = $('setAiEndpoint').value.trim();
        state.settings.aiModel = $('setGeminiModel').value;
        localStorage.setItem('dera_ai_backend_url_v2', state.settings.aiBackendEndpoint);
        localStorage.setItem('dera_gemini_model_v1', state.settings.aiModel);
        showToast('Protected AI Backend Endpoint Saved!');
        return;
      }

      // RBAC handlers
      if (t.id === 'btnAddRbacAccount') {
        const uid = $('rbacUid').value.trim();
        const email = $('rbacEmail').value.trim();
        const name = $('rbacName').value.trim();
        const role = $('rbacRole').value;
        if (!uid || !name) { showToast('Firebase Auth UID aur Display Name dono lazmi hain', true); return; }
        const permissions = role === 'waiter'
          ? { canSettleTable: false, canReleaseTable: false }
          : (role === 'counter' ? { canSettleTable: true, canReleaseTable: true } : {});
        await withActionLock('rbac_add', t, async () => {
          try {
            const col = role === 'admin' ? 'admins' : role === 'rider' ? 'riders' : 'waiters';
            const docData = role === 'admin'
              ? { id: uid, uid, email, name, role: 'admin', active: true, blocked: false, updatedAt: serverTimestamp() }
              : { id: uid, uid, email, name, role, status: 'approved', approvalStatus: 'approved', blocked: false, permissions, updatedAt: serverTimestamp() };
            await setDoc(doc(db, col, uid), docData, { merge: true });
            await setDoc(doc(db, 'users', uid), { uid, email, name, displayName: name, role, status: 'active', blocked: false, permissions, updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
            await logAccountAudit({ targetUid: uid, action: 'ACCOUNT_CREATED', summary: `Granted ${role} access to ${name} (${uid})`, after: docData });
            showToast(`${name} Access Granted & Audit Logged!`);
          } catch (err) {
            showToast('Failed to grant role: ' + err.message, true);
          }
        });
        return;
      }

      const wPermBtn = t.closest('[data-toggle-wperm]');
      if (wPermBtn) {
        showToast('Policy enforced: Only Counter/Admin can release occupied tables. Promote to Counter in Accounts to grant table release.', true);
        return;
      }

      const rbacTog = t.closest('[data-rbac-toggle]');
      if (rbacTog) {
        const uid = rbacTog.dataset.rbacToggle, col = rbacTog.dataset.rbacCol, cur = rbacTog.dataset.rbacCur;
        const nextApproved = cur !== 'approved';
        const conf = await showConfirmDialog({
          title: nextApproved ? 'Approve Account' : 'Suspend Account',
          message: `${nextApproved ? 'Approve' : 'Suspend'} account ${uid} in ${col}?`,
          confirmLabel: nextApproved ? 'Approve' : 'Suspend',
          danger: !nextApproved
        });
        if (!conf.confirmed) return;
        try {
          if (col === 'admins') await updateDoc(doc(db, 'admins', uid), { active: nextApproved, updatedAt: serverTimestamp() });
          else await updateDoc(doc(db, col, uid), { status: nextApproved ? 'approved' : 'suspended', approvalStatus: nextApproved ? 'approved' : 'suspended', updatedAt: serverTimestamp() });
          await logAudit({ actionType: nextApproved ? 'ROLE_UPDATED' : 'ROLE_REVOKED', targetCollection: col, targetId: uid, summary: `${col}/${uid} -> ${nextApproved ? 'approved' : 'suspended'}` });
          showToast(nextApproved ? 'Account Approved' : 'Account Suspended');
        } catch (err) {
          showToast('Update failed: ' + err.message, true);
        }
        return;
      }

      const rbacDel = t.closest('[data-rbac-del]');
      if (rbacDel) {
        const uid = rbacDel.dataset.rbacDel, col = rbacDel.dataset.rbacCol;
        const conf = await showConfirmDialog({
          title: 'Remove Staff/Rider Access',
          message: `Permanently remove ${col}/${uid} access document?`,
          confirmLabel: 'Remove',
          danger: true,
          requireReason: true
        });
        if (!conf.confirmed) return;
        try {
          await deleteDoc(doc(db, col, uid));
          await logAudit({ actionType: 'ROLE_REVOKED', targetCollection: col, targetId: uid, summary: `Removed ${col}/${uid}: ${conf.reason}` });
          showToast('Account Removed & Audit Logged');
        } catch (err) {
          showToast('Remove failed: ' + err.message, true);
        }
        return;
      }

      const insp = t.closest('[data-inspect-order]');
      if (insp) {
        const o = state.orders.find((x) => x.id === insp.dataset.inspectOrder);
        if (!o) return;
        $('drawerTitle').textContent = `Order #${o.orderNumber}`;
        $('drawerSub').textContent = `${o.channel} • ${orderTypeDisplayLabel(o.orderType)} • ${o.status.toUpperCase()}`;
        $('drawerBody').innerHTML = `
          <div class="receipt-preview-paper">${esc(renderReceiptPreviewText(o, 'customer'))}</div>
          <div class="action-bar-2" style="margin-top:10px;">
            <button type="button" class="btn-3d btn-primary-3d" data-rawbt-print="${esc(o.id)}">Print Both (RawBT)</button>
            <button type="button" class="btn-3d btn-neutral-3d" data-rawbt-kitchen="${esc(o.id)}">Kitchen Parchi</button>
          </div>`;
        $('detailDrawerBackdrop').classList.remove('hidden');
      }
    });

    $('btnGoogleLogin').addEventListener('click', async () => {
      $('authErrorBox').classList.add('hidden');
      const provider = new GoogleAuthProvider();
      try { await signInWithPopup(auth, provider); }
      catch (err) {
        if (err && (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment')) {
          signInWithRedirect(auth, provider).catch((e) => {
            $('authErrorBox').textContent = e.message || 'Sign-in redirect failed';
            $('authErrorBox').classList.remove('hidden');
          });
        } else {
          $('authErrorBox').textContent = err.message || 'Google Sign-In failed';
          $('authErrorBox').classList.remove('hidden');
        }
      }
    });

    $('btnSignOut').addEventListener('click', async () => {
      stopListeners();
      try { await signOut(auth); } catch (_) {}
      $('appShell').classList.add('hidden');
      $('authGateOverlay').classList.remove('hidden');
    });
  }

  function initAuth() {
    getRedirectResult(auth).catch((err) => {
      if (err) {
        $('authErrorBox').textContent = err.message || 'Redirect auth error';
        $('authErrorBox').classList.remove('hidden');
      }
    });
    onAuthStateChanged(auth, async (user) => {
      state.user = user || null;
      if (!user) {
        stopListeners();
        state.adminProfile = null;
        $('appShell').classList.add('hidden');
        $('authGateOverlay').classList.remove('hidden');
        return;
      }
      try {
        const snap = await getDoc(doc(db, 'admins', user.uid));
        if (snap.exists() && snap.data().active === true) {
          state.adminProfile = snap.data();
          $('sidebarUserName').textContent = snap.data().name || user.displayName || user.email;
          $('authGateOverlay').classList.add('hidden');
          $('appShell').classList.remove('hidden');
          startRealtimeListeners();
        } else {
          $('authErrorBox').textContent = 'Access Denied: Your Google account is not an allowlisted active Admin.';
          $('authErrorBox').classList.remove('hidden');
          await signOut(auth);
        }
      } catch (err) {
        $('authErrorBox').textContent = 'Verification failed: ' + (err.message || 'Permission error');
        $('authErrorBox').classList.remove('hidden');
      }
    });
  }

  function init() {
    updateHeaderBranding();
    updateSyncBanner();
    bindEvents();
    connectFirebaseAsync().then((ok) => {
      if (ok) initAuth();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
