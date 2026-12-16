/* =========================================================
   DERA SHANWARI RESTAURANT — OPERATIONAL TERMINAL (js/admin.js)
   Modular Controller: Dual-Mode Firebase / Local Operational Sync,
   Durable Offline Queue, Coalesced Focus-Preserving Render,
   Counter + Waiter POS, KDS, Rider Terminal, Thermal Print Queue
   ========================================================= */

import {
  DEFAULT_CUSTOMER_WEBSITE_URL,
  isOwnerBootstrapEmail
} from './shared/firebase-config.js';
import {
  initFirebaseBundle,
  testFirestoreConnection,
  OperationType,
  handleFirestoreError
} from './shared/firebase-sdk-loader.js';
import {
  SCHEMA_VERSION,
  normalizeOrder,
  normalizeTable,
  normalizeRider,
  normalizeAssignment,
  normalizeDailyDeal,
  computeOrderTotals,
  canTransitionOrder,
  reconcileFinancialReport,
  formatPkr,
  toPkrInt,
  buildAuditEvent,
  orderTypeDisplayLabel,
  generateIdempotencyKey
} from './shared/schema.js';
import {
  escapeHtml as esc,
  renderSyncBanner,
  normalizePhoneDigits
} from './shared/ui-helpers.js';
import {
  SyncCoordinator,
  SYNC_BROADCAST_CHANNEL,
  LOCAL_STORE_KEY,
  normalizeLocationSessionCompat,
  createSeedRestaurantData,
  loadLocalStore,
  saveLocalStore,
  computeNextOrderNumber,
  applyInventoryDelta
} from './shared/sync-engine.js';
import {
  PAPER_PRESETS,
  DEFAULT_PARCHI,
  mergeParchiConfig,
  renderReceiptPreviewText,
  PrintQueueManager
} from './shared/printer.js';
import { renderOfflineQrSvg } from './shared/qr.js';
import { t } from './shared/i18n.js';
import {
  FOOD_SECTIONS,
  renderOverviewView,
  renderPosView,
  renderSectionsView,
  renderOrdersView,
  renderKitchenView,
  renderRidersView,
  renderRiderTerminalView
} from './views/ops-views.js';
import {
  renderInventoryView,
  renderMenuView,
  renderTablesView,
  renderParchiView,
  renderZReportView,
  renderAccountsView,
  renderPermissionsView,
  renderAiView,
  renderAuditView,
  renderSettingsView
} from './views/mgmt-views.js';

const DEFAULT_SETTINGS = {
  restaurantName: 'Dera Shanwari Restaurant',
  urduName: 'دیرہ شنواری ریسٹورنٹ',
  phone: '0343-0100786',
  address: 'Main Phalia Road, Seeray, Mandi Bahauddin',
  businessHours: '12:00 PM - 02:00 AM',
  defaultDeliveryFeePkr: 50,
  taxPercent: 0,
  paperWidthPreset: '58',
  paperChars: 32,
  printerEngine: 'browser_print',
  autoPrintWebOrders: false,
  customerAppUrl: DEFAULT_CUSTOMER_WEBSITE_URL,
  jazzCashNumber: '0300-0100786',
  easyPaisaNumber: '0345-0100786'
};

const NAV_ITEMS = [
  { id: 'overview', icon: 'grid' },
  { id: 'pos', icon: 'pos' },
  { id: 'orders', icon: 'receipt' },
  { id: 'kitchen', icon: 'kds' },
  { id: 'sections', icon: 'layers' },
  { id: 'riders', icon: 'bike' },
  { id: 'rider_app', icon: 'mobile' },
  { id: 'tables', icon: 'table' },
  { id: 'menu', icon: 'menu' },
  { id: 'inventory', icon: 'box' },
  { id: 'parchi', icon: 'print' },
  { id: 'zreport', icon: 'chart' },
  { id: 'accounts', icon: 'users' },
  { id: 'permissions', icon: 'shield' },
  { id: 'ai', icon: 'spark' },
  { id: 'audit', icon: 'log' },
  { id: 'settings', icon: 'cog' }
];

const TRACKED_COLLECTIONS = [
  'orders', 'tables', 'menuItems', 'dailyDeals', 'waiters', 'riders',
  'riderAssignments', 'riderSosAlerts', 'admins', 'expenses', 'inventory',
  'auditEvents', 'customers', 'locationSharingSessions', 'restaurantSettings', 'parchiLayout'
];

// =========================================================
// APPLICATION STATE
// =========================================================
const state = {
  runtimeMode: 'idle', // idle | firebase | local
  user: null,
  adminDoc: null,
  activeView: 'overview',
  lang: localStorage.getItem('dera_lang') || 'en',
  theme: localStorage.getItem('dera_theme') || 'light',
  simulatedOffline: false,

  orders: [],
  menuItems: [],
  dailyDeals: [],
  tables: [],
  waiters: [],
  riders: [],
  assignments: [],
  riderSos: [],
  adminsList: [],
  expenses: [],
  inventory: [],
  auditEvents: [],
  accountAuditLogs: [],
  usersList: [],
  customersList: [],
  customerAddresses: [],
  locationSessions: [],
  staffActivities: [],

  settings: { ...DEFAULT_SETTINGS },
  parchi: mergeParchiConfig(DEFAULT_PARCHI),
  parchiPreviewMode: 'customer',
  printQueue: new PrintQueueManager(),

  orderSearch: '',
  orderStatusFilter: 'all',
  menuSearch: '',
  menuCatFilter: 'All',
  editingMenuId: null,
  activeFoodSection: 'pakistani',
  sectionDateFilter: 'today',
  reportDateFilter: 'today',
  openingCashDrawer: Number(localStorage.getItem('dera_opening_cash')) || 10000,
  kdsStationFilter: 'all',

  accountSearch: '',
  accountCategoryFilter: 'all',
  accountStatusFilter: 'all',

  pos: {
    role: 'counter',
    orderType: 'dine_in',
    search: '',
    category: 'All',
    tableId: '',
    guestCount: 2,
    customerName: '',
    customerPhone: '',
    deliveryAddress: '',
    paymentMethod: 'Cash',
    discountPkr: 0,
    transactionId: '',
    note: '',
    cart: []
  },

  riderTerminal: {
    selectedRiderId: '',
    nightMode: false
  },

  aiMessages: [
    {
      role: 'assistant',
      text: 'Salam! Hybrid Operations Assistant ready. Ask for today sales, unpaid orders, low-stock ingredients, or pending JazzCash/EasyPaisa proofs.'
    }
  ],
  pendingAiAction: null,

  drawerContext: null,
  knownOrderIds: new Set(),
  initialOrdersLoaded: false
};

let fb = null;
let unsubscribers = [];
let broadcastChannel = null;
let renderTimer = null;
let toastTimer = null;
let syncCoord = null;

// =========================================================
// HELPERS & FORMATTING
// =========================================================
const $ = (id) => document.getElementById(id);

function fmtPkr(v) {
  return formatPkr(v);
}

function fmtDateTime(val) {
  if (!val) return '—';
  const d = typeof val?.toDate === 'function' ? val.toDate() : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('en-PK', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function showToast(msg, isError = false) {
  const el = $('toastBanner');
  if (!el) return;
  el.textContent = msg;
  el.style.background = isError ? 'var(--danger)' : '#0f172a';
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function isWithinFilter(isoOrDate, range) {
  if (range === 'all') return true;
  if (!isoOrDate) return true;
  const d = typeof isoOrDate?.toDate === 'function' ? isoOrDate.toDate() : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return true;
  const now = new Date();
  if (range === 'today') {
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  }
  const diffDays = (now.getTime() - d.getTime()) / 86400000;
  if (range === '7d') return diffDays <= 7;
  if (range === 'month') return diffDays <= 31;
  return true;
}

function classifyFoodSection(name = '', category = '') {
  const s = `${name} ${category}`.toLowerCase();
  if (/naan|roti|kulcha|paratha|tandoor/.test(s)) return 'tandoor';
  if (/tikka|kabab|boti|bbq|bar b q|malai|grill|sajji/.test(s)) return 'bbq';
  if (/pizza|burger|zinger|shawarma|fries|broast|pasta|drink|lime|margarita|cola|fast/.test(s)) return 'fast_food';
  return 'pakistani';
}

function computeDepartmentBreakdown() {
  const buckets = {
    tandoor: { qty: 0, sales: 0, items: {}, history: [] },
    bbq: { qty: 0, sales: 0, items: {}, history: [] },
    fast_food: { qty: 0, sales: 0, items: {}, history: [] },
    pakistani: { qty: 0, sales: 0, items: {}, history: [] }
  };

  state.orders.forEach((o) => {
    if (o.status === 'cancelled') return;
    if (!isWithinFilter(o.createdAt, state.sectionDateFilter)) return;
    o.items.forEach((it) => {
      const menuMatch = state.menuItems.find((m) => m.id === it.itemId);
      const sec = menuMatch?.department || classifyFoodSection(it.name, menuMatch?.categoryName || '');
      const b = buckets[sec] || buckets.pakistani;
      const lineTotal = toPkrInt(it.lineTotalPkr || it.unitPricePkr * it.quantity);
      b.qty += Number(it.quantity) || 1;
      b.sales += lineTotal;
      if (!b.items[it.name]) b.items[it.name] = { qty: 0, sales: 0 };
      b.items[it.name].qty += Number(it.quantity) || 1;
      b.items[it.name].sales += lineTotal;
      b.history.push({
        orderNumber: o.orderNumber,
        itemName: it.name + (it.variantName ? ` (${it.variantName})` : ''),
        qty: it.quantity,
        target: o.tableLabel || o.customerName || 'Walk-in',
        total: lineTotal,
        time: fmtDateTime(o.createdAt)
      });
    });
  });

  return buckets;
}

function buildUnifiedAccountsDirectory() {
  const map = new Map();
  const add = (key, rec) => {
    const prev = map.get(key) || { key, id: rec.id, name: 'Unnamed', role: 'customer', category: 'customer', email: '', phone: '', status: 'active', orderCount: 0, sourceCollection: '' };
    map.set(key, { ...prev, ...rec });
  };

  state.adminsList.forEach((a) => add(`admin_${a.id}`, {
    id: a.id, name: a.name || a.email || 'Admin', role: a.role || 'admin', category: 'admin',
    email: a.email || '', phone: a.phone || '', status: a.blocked ? 'blocked' : 'active', sourceCollection: 'admins'
  }));
  state.waiters.forEach((w) => add(`staff_${w.id}`, {
    id: w.id, name: w.name || w.email || 'Staff', role: w.role || 'waiter', category: 'staff',
    email: w.email || '', phone: w.phone || '', status: (w.approvalStatus || w.status) === 'approved' ? 'active' : (w.approvalStatus === 'pending' ? 'pending' : 'blocked'), sourceCollection: 'waiters'
  }));
  state.riders.forEach((r) => add(`rider_${r.id}`, {
    id: r.id, name: r.name || 'Rider', role: 'rider', category: 'rider',
    email: r.email || '', phone: r.phone || '', status: r.approvalStatus === 'approved' ? 'active' : (r.approvalStatus === 'pending' ? 'pending' : 'blocked'), sourceCollection: 'riders'
  }));
  state.customersList.forEach((c) => add(`cust_${c.id}`, {
    id: c.id, name: c.displayName || c.name || 'Customer', role: 'customer', category: 'customer',
    email: c.email || '', phone: c.phone || '', status: c.status || 'active', orderCount: c.totalCompletedOrders || 0, sourceCollection: 'customers'
  }));

  // Also count orders per customer phone
  for (const acc of map.values()) {
    if (acc.category === 'customer' && acc.phone) {
      const digits = normalizePhoneDigits(acc.phone);
      const count = state.orders.filter((o) => normalizePhoneDigits(o.customerPhone) === digits).length;
      if (count > acc.orderCount) acc.orderCount = count;
    }
  }
  return [...map.values()];
}

function getSampleOrder() {
  return state.orders[0] || normalizeOrder('sample_1001', {
    orderNumber: 'DS-1001',
    orderType: 'dine_in',
    channel: 'counter_pos',
    tableLabel: 'Table 2',
    guestCount: 4,
    customerName: 'Sample Guest',
    customerPhone: '0300-1234567',
    paymentMethod: 'Cash',
    paymentStatus: 'paid',
    items: [
      { itemId: 'i1', name: 'Mutton Shanwari Karahi', variantName: 'Full (1 kg)', unitPricePkr: 3600, quantity: 1 },
      { itemId: 'i2', name: 'Roghni Naan', unitPricePkr: 90, quantity: 4 }
    ],
    subtotalPkr: 3960,
    totalPkr: 3960
  });
}

// =========================================================
// SYNC COORDINATOR & DURABLE MUTATION EXECUTOR
// =========================================================
function persistLocalStateAndBroadcast() {
  if (state.runtimeMode !== 'local') return;
  const snap = {
    orders: state.orders,
    menuItems: state.menuItems,
    dailyDeals: state.dailyDeals,
    tables: state.tables,
    waiters: state.waiters,
    riders: state.riders,
    assignments: state.assignments,
    riderSos: state.riderSos,
    adminsList: state.adminsList,
    expenses: state.expenses,
    inventory: state.inventory,
    auditEvents: state.auditEvents,
    accountAuditLogs: state.accountAuditLogs,
    usersList: state.usersList,
    customersList: state.customersList,
    customerAddresses: state.customerAddresses,
    locationSessions: state.locationSessions,
    staffActivities: state.staffActivities,
    settings: state.settings,
    parchi: state.parchi
  };
  saveLocalStore(snap);
  if (broadcastChannel) {
    try { broadcastChannel.postMessage({ type: 'SYNC_SNAPSHOT', at: Date.now() }); } catch (_) {}
  }
}

function hydrateFromLocalSnapshot(snap) {
  state.orders = (snap.orders || []).map((o) => normalizeOrder(o.id, o));
  state.menuItems = snap.menuItems || [];
  state.dailyDeals = (snap.dailyDeals || []).map((d) => normalizeDailyDeal(d.id, d));
  state.tables = (snap.tables || []).map((tb) => normalizeTable(tb.id, tb));
  state.waiters = snap.waiters || [];
  state.riders = (snap.riders || []).map((r) => normalizeRider(r.id, r));
  state.assignments = (snap.assignments || []).map((a) => normalizeAssignment(a.id, a));
  state.riderSos = snap.riderSos || [];
  state.adminsList = snap.adminsList || [];
  state.expenses = snap.expenses || [];
  state.inventory = snap.inventory || [];
  state.auditEvents = snap.auditEvents || [];
  state.accountAuditLogs = snap.accountAuditLogs || [];
  state.usersList = snap.usersList || [];
  state.customersList = snap.customersList || [];
  state.customerAddresses = snap.customerAddresses || [];
  state.locationSessions = (snap.locationSessions || []).map((l) => normalizeLocationSessionCompat(l.id, l));
  state.staffActivities = snap.staffActivities || [];
  if (snap.settings) state.settings = { ...DEFAULT_SETTINGS, ...snap.settings };
  if (snap.parchi) state.parchi = mergeParchiConfig(snap.parchi);
}

function addLocalAudit(actionType, targetCollection, targetId, summary) {
  const ev = buildAuditEvent({
    actionType,
    actorUid: state.user?.uid || 'owner_local_admin',
    actorName: state.adminDoc?.name || state.user?.displayName || 'Admin',
    actorRole: state.adminDoc?.role || 'owner',
    targetCollection,
    targetId,
    summary
  });
  state.auditEvents.unshift({ id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, ...ev });
  if (state.auditEvents.length > 200) state.auditEvents.length = 200;
}

async function applyMutationLocally(entry) {
  const { type, entityId, payload } = entry;
  const nowIso = new Date().toISOString();

  switch (type) {
    case 'CREATE_ORDER': {
      const existing = state.orders.find((o) => o.id === entityId || (payload.idempotencyKey && o.idempotencyKey === payload.idempotencyKey));
      if (!existing) {
        const order = normalizeOrder(entityId, { ...payload, createdAt: payload.createdAt || nowIso, updatedAt: nowIso });
        state.orders.unshift(order);
        if (order.tableId) {
          state.tables = state.tables.map((tb) => tb.id === order.tableId
            ? normalizeTable(tb.id, { ...tb, status: 'occupied', activeOrderId: order.id, guestCount: order.guestCount, occupiedAt: nowIso, updatedAt: nowIso })
            : tb);
        }
        addLocalAudit('ORDER_CREATED', 'orders', order.id, `Created ${order.orderNumber} (${order.orderType}) Rs ${order.totalPkr}`);
      }
      break;
    }
    case 'UPDATE_ORDER': {
      state.orders = state.orders.map((o) => o.id === entityId ? normalizeOrder(o.id, { ...o, ...payload, updatedAt: nowIso }) : o);
      if (payload._releaseTableId) {
        state.tables = state.tables.map((tb) => tb.id === payload._releaseTableId
          ? normalizeTable(tb.id, { ...tb, status: 'available', activeOrderId: '', guestCount: 0, updatedAt: nowIso })
          : tb);
      }
      if (payload._auditSummary) {
        addLocalAudit(payload._auditAction || 'ORDER_UPDATED', 'orders', entityId, payload._auditSummary);
      }
      break;
    }
    case 'ASSIGN_RIDER': {
      const { orderId, rider, assignmentId } = payload;
      const ord = state.orders.find((o) => o.id === orderId);
      if (!ord) break;
      const cashDue = ord.paymentMethod === 'Cash' && ord.paymentStatus !== 'paid' ? ord.balancePkr : 0;
      const asgn = normalizeAssignment(assignmentId, {
        orderId: ord.id,
        orderNumber: ord.orderNumber,
        riderId: rider.id,
        riderName: rider.name,
        riderPhone: rider.phone || '',
        customerName: ord.customerName,
        customerPhone: ord.customerPhone,
        deliveryAddress: ord.deliveryAddress,
        paymentMethod: ord.paymentMethod,
        paymentStatus: ord.paymentStatus,
        totalPkr: ord.totalPkr,
        cashDuePkr: cashDue,
        status: 'assigned',
        cashHandoverStatus: cashDue > 0 ? 'pending' : 'not_applicable',
        assignedAt: nowIso,
        updatedAt: nowIso
      });
      state.assignments = [asgn, ...state.assignments.filter((a) => a.id !== assignmentId && a.orderId !== orderId)];
      state.orders = state.orders.map((o) => o.id === orderId
        ? normalizeOrder(o.id, { ...o, status: 'dispatched', riderId: rider.id, riderName: rider.name, riderPhone: rider.phone || '', updatedAt: nowIso })
        : o);
      addLocalAudit('RIDER_ASSIGNED', 'riderAssignments', assignmentId, `Assigned ${rider.name} to #${ord.orderNumber}`);
      break;
    }
    case 'RIDER_STEP': {
      const { step } = payload;
      const asgn = state.assignments.find((a) => a.id === entityId);
      if (!asgn) break;
      const delivered = step === 'delivered';
      const nextCashStatus = delivered && asgn.cashDuePkr > 0 ? 'with_rider' : asgn.cashHandoverStatus;
      const nextCollected = delivered && asgn.cashDuePkr > 0 ? asgn.cashDuePkr : asgn.cashCollectedPkr;
      state.assignments = state.assignments.map((a) => a.id === entityId
        ? normalizeAssignment(a.id, { ...a, status: step, cashCollectedPkr: nextCollected, cashHandoverStatus: nextCashStatus, deliveredAt: delivered ? nowIso : a.deliveredAt, updatedAt: nowIso })
        : a);
      if (delivered) {
        state.orders = state.orders.map((o) => o.id === asgn.orderId
          ? normalizeOrder(o.id, { ...o, status: 'delivered', cashHandoverStatus: nextCashStatus, updatedAt: nowIso })
          : o);
      }
      addLocalAudit('DELIVERY_STATUS_UPDATED', 'riderAssignments', entityId, `Rider updated #${asgn.orderNumber} to ${step}`);
      break;
    }
    case 'RIDER_SUBMIT_COD': {
      const asgn = state.assignments.find((a) => a.id === entityId);
      if (!asgn) break;
      state.assignments = state.assignments.map((a) => a.id === entityId
        ? normalizeAssignment(a.id, { ...a, cashHandoverStatus: 'submitted_by_rider', submittedAt: nowIso, updatedAt: nowIso })
        : a);
      state.orders = state.orders.map((o) => o.id === asgn.orderId
        ? normalizeOrder(o.id, { ...o, cashHandoverStatus: 'submitted_by_rider', updatedAt: nowIso })
        : o);
      addLocalAudit('COD_SUBMITTED', 'riderAssignments', entityId, `Rider submitted COD Rs ${asgn.cashCollectedPkr || asgn.cashDuePkr} for #${asgn.orderNumber}`);
      break;
    }
    case 'VERIFY_COD': {
      const { receivedPkr } = payload;
      const asgn = state.assignments.find((a) => a.id === entityId);
      if (!asgn) break;
      state.assignments = state.assignments.map((a) => a.id === entityId
        ? normalizeAssignment(a.id, { ...a, counterReceivedPkr: receivedPkr, cashHandoverStatus: 'received_by_counter', receivedAt: nowIso, updatedAt: nowIso })
        : a);
      state.orders = state.orders.map((o) => o.id === asgn.orderId
        ? normalizeOrder(o.id, { ...o, paymentStatus: 'paid', paidPkr: receivedPkr, balancePkr: 0, status: 'completed', cashHandoverStatus: 'received_by_counter', updatedAt: nowIso })
        : o);
      addLocalAudit('COD_VERIFIED', 'riderAssignments', entityId, `Verified COD Rs ${receivedPkr} for #${asgn.orderNumber}`);
      break;
    }
    case 'RIDER_SOS': {
      state.riderSos.unshift({ id: entityId, ...payload, status: 'open', createdAt: nowIso });
      addLocalAudit('RIDER_SOS_TRIGGERED', 'riderSosAlerts', entityId, `Emergency SOS from ${payload.riderName}`);
      break;
    }
    case 'RESOLVE_SOS': {
      state.riderSos = state.riderSos.map((s) => s.id === entityId ? { ...s, status: 'resolved', resolvedAt: nowIso } : s);
      addLocalAudit('RIDER_SOS_RESOLVED', 'riderSosAlerts', entityId, 'Resolved rider SOS alert');
      break;
    }
    case 'RIDER_DUTY': {
      state.riders = state.riders.map((r) => r.id === entityId ? normalizeRider(r.id, { ...r, isOnline: payload.isOnline, updatedAt: nowIso }) : r);
      break;
    }
    case 'SAVE_MENU': {
      const idx = state.menuItems.findIndex((m) => m.id === entityId);
      const docObj = { id: entityId, ...payload, updatedAt: nowIso };
      if (idx >= 0) state.menuItems[idx] = docObj;
      else state.menuItems.unshift(docObj);
      addLocalAudit('MENU_UPDATED', 'menuItems', entityId, `Saved dish ${payload.name} (Rs ${payload.pricePkr})`);
      break;
    }
    case 'DELETE_MENU': {
      state.menuItems = state.menuItems.filter((m) => m.id !== entityId);
      addLocalAudit('MENU_DELETED', 'menuItems', entityId, 'Deleted menu item');
      break;
    }
    case 'SAVE_DEAL': {
      const deal = normalizeDailyDeal(entityId, { ...payload, updatedAt: nowIso });
      const idx = state.dailyDeals.findIndex((d) => d.id === entityId);
      if (idx >= 0) state.dailyDeals[idx] = deal;
      else state.dailyDeals.unshift(deal);
      addLocalAudit('DEAL_UPDATED', 'dailyDeals', entityId, `Saved daily deal ${deal.title}`);
      break;
    }
    case 'DELETE_DEAL': {
      state.dailyDeals = state.dailyDeals.filter((d) => d.id !== entityId);
      break;
    }
    case 'SAVE_TABLE': {
      const tb = normalizeTable(entityId, { ...payload, updatedAt: nowIso });
      const idx = state.tables.findIndex((x) => x.id === entityId);
      if (idx >= 0) state.tables[idx] = tb;
      else state.tables.push(tb);
      break;
    }
    case 'DELETE_TABLE': {
      state.tables = state.tables.filter((x) => x.id !== entityId);
      break;
    }
    case 'SAVE_INVENTORY': {
      if (payload._delta !== undefined || payload._waste !== undefined) {
        state.inventory = applyInventoryDelta(state.inventory, entityId, payload._delta || 0, payload._waste || 0);
        addLocalAudit('INVENTORY_ADJUSTED', 'inventory', entityId, `Adjusted stock (${payload._delta || 0} delta, ${payload._waste || 0} waste)`);
      } else {
        state.inventory.unshift({ id: entityId, ...payload, updatedAt: nowIso });
        addLocalAudit('INVENTORY_ADDED', 'inventory', entityId, `Added stock item ${payload.name}`);
      }
      break;
    }
    case 'ADD_EXPENSE': {
      state.expenses.unshift({ id: entityId, ...payload, createdAt: nowIso });
      addLocalAudit('EXPENSE_LOGGED', 'expenses', entityId, `Logged expense ${payload.title} (Rs ${payload.amountPkr})`);
      break;
    }
    case 'SAVE_STAFF': {
      const col = payload._col;
      const rec = { id: entityId, ...payload.data, updatedAt: nowIso };
      if (col === 'riders') {
        const norm = normalizeRider(entityId, rec);
        state.riders = [norm, ...state.riders.filter((r) => r.id !== entityId)];
      } else if (col === 'admins') {
        state.adminsList = [rec, ...state.adminsList.filter((a) => a.id !== entityId)];
      } else {
        state.waiters = [rec, ...state.waiters.filter((w) => w.id !== entityId)];
      }
      addLocalAudit('RBAC_UPDATED', col, entityId, `Updated staff access for ${rec.name || rec.email || entityId}`);
      break;
    }
    case 'SAVE_SETTINGS': {
      state.settings = { ...state.settings, ...payload };
      addLocalAudit('SETTINGS_UPDATED', 'restaurantSettings', 'default', 'Updated restaurant & printer settings');
      break;
    }
    case 'SAVE_PARCHI': {
      state.parchi = mergeParchiConfig(payload);
      addLocalAudit('PARCHI_UPDATED', 'restaurantSettings', 'parchiLayout', 'Saved thermal parchi layout');
      break;
    }
    default:
      break;
  }

  persistLocalStateAndBroadcast();
  syncCoord?.reportSynced('orders');
}

async function applyMutationToFirestore(entry) {
  if (!fb?.db || !fb?.fs) throw new Error('Firestore not initialized');
  const { doc, setDoc, updateDoc, deleteDoc, addDoc, collection, serverTimestamp } = fb.fs;
  const db = fb.db;
  const { type, entityId, payload } = entry;

  const logAuditFs = async (actionType, targetCollection, targetId, summary) => {
    try {
      const ev = buildAuditEvent({
        actionType,
        actorUid: state.user?.uid || '',
        actorName: state.adminDoc?.name || state.user?.displayName || 'Admin',
        actorRole: state.adminDoc?.role || 'owner',
        targetCollection,
        targetId,
        summary
      });
      await addDoc(collection(db, 'auditEvents'), { ...ev, createdAt: serverTimestamp() });
    } catch (_) {}
  };

  try {
    switch (type) {
      case 'CREATE_ORDER': {
        await setDoc(doc(db, 'orders', entityId), { ...payload, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        if (payload.tableId) {
          await updateDoc(doc(db, 'tables', payload.tableId), {
            status: 'occupied', activeOrderId: entityId, guestCount: payload.guestCount || 2, updatedAt: serverTimestamp()
          });
        }
        await logAuditFs('ORDER_CREATED', 'orders', entityId, `Created ${payload.orderNumber}`);
        break;
      }
      case 'UPDATE_ORDER': {
        const clean = { ...payload };
        const relTable = clean._releaseTableId;
        const summary = clean._auditSummary;
        const action = clean._auditAction;
        delete clean._releaseTableId;
        delete clean._auditSummary;
        delete clean._auditAction;
        await updateDoc(doc(db, 'orders', entityId), { ...clean, updatedAt: serverTimestamp() });
        if (relTable) {
          await updateDoc(doc(db, 'tables', relTable), { status: 'available', activeOrderId: '', guestCount: 0, updatedAt: serverTimestamp() });
        }
        if (summary) await logAuditFs(action || 'ORDER_UPDATED', 'orders', entityId, summary);
        break;
      }
      case 'ASSIGN_RIDER': {
        const { orderId, rider, assignmentId } = payload;
        const ord = state.orders.find((o) => o.id === orderId);
        const cashDue = ord && ord.paymentMethod === 'Cash' && ord.paymentStatus !== 'paid' ? ord.balancePkr : 0;
        await setDoc(doc(db, 'riderAssignments', assignmentId), {
          orderId, orderNumber: ord?.orderNumber || '', riderId: rider.id, riderName: rider.name,
          riderPhone: rider.phone || '', customerName: ord?.customerName || '', customerPhone: ord?.customerPhone || '',
          deliveryAddress: ord?.deliveryAddress || '', paymentMethod: ord?.paymentMethod || 'Cash',
          paymentStatus: ord?.paymentStatus || 'unpaid', totalPkr: ord?.totalPkr || 0, cashDuePkr: cashDue,
          status: 'assigned', cashHandoverStatus: cashDue > 0 ? 'pending' : 'not_applicable',
          assignedAt: serverTimestamp(), updatedAt: serverTimestamp()
        }, { merge: true });
        await updateDoc(doc(db, 'orders', orderId), {
          status: 'dispatched', riderId: rider.id, riderName: rider.name, riderPhone: rider.phone || '', updatedAt: serverTimestamp()
        });
        await logAuditFs('RIDER_ASSIGNED', 'riderAssignments', assignmentId, `Assigned ${rider.name}`);
        break;
      }
      case 'RIDER_STEP': {
        const asgn = state.assignments.find((a) => a.id === entityId);
        const delivered = payload.step === 'delivered';
        const nextCash = delivered && asgn?.cashDuePkr > 0 ? 'with_rider' : (asgn?.cashHandoverStatus || 'pending');
        await updateDoc(doc(db, 'riderAssignments', entityId), {
          status: payload.step,
          ...(delivered ? { cashCollectedPkr: asgn?.cashDuePkr || 0, cashHandoverStatus: nextCash, deliveredAt: serverTimestamp() } : {}),
          updatedAt: serverTimestamp()
        });
        if (delivered && asgn?.orderId) {
          await updateDoc(doc(db, 'orders', asgn.orderId), { status: 'delivered', cashHandoverStatus: nextCash, updatedAt: serverTimestamp() });
        }
        break;
      }
      case 'RIDER_SUBMIT_COD': {
        const asgn = state.assignments.find((a) => a.id === entityId);
        await updateDoc(doc(db, 'riderAssignments', entityId), { cashHandoverStatus: 'submitted_by_rider', submittedAt: serverTimestamp(), updatedAt: serverTimestamp() });
        if (asgn?.orderId) await updateDoc(doc(db, 'orders', asgn.orderId), { cashHandoverStatus: 'submitted_by_rider', updatedAt: serverTimestamp() });
        break;
      }
      case 'VERIFY_COD': {
        const asgn = state.assignments.find((a) => a.id === entityId);
        await updateDoc(doc(db, 'riderAssignments', entityId), {
          counterReceivedPkr: payload.receivedPkr, cashHandoverStatus: 'received_by_counter', receivedAt: serverTimestamp(), updatedAt: serverTimestamp()
        });
        if (asgn?.orderId) {
          await updateDoc(doc(db, 'orders', asgn.orderId), {
            paymentStatus: 'paid', paidPkr: payload.receivedPkr, balancePkr: 0, status: 'completed',
            cashHandoverStatus: 'received_by_counter', updatedAt: serverTimestamp()
          });
        }
        await logAuditFs('COD_VERIFIED', 'riderAssignments', entityId, `Verified COD Rs ${payload.receivedPkr}`);
        break;
      }
      case 'RIDER_SOS':
        await setDoc(doc(db, 'riderSosAlerts', entityId), { ...payload, status: 'open', createdAt: serverTimestamp() });
        break;
      case 'RESOLVE_SOS':
        await updateDoc(doc(db, 'riderSosAlerts', entityId), { status: 'resolved', resolvedAt: serverTimestamp() });
        break;
      case 'RIDER_DUTY':
        await updateDoc(doc(db, 'riders', entityId), { isOnline: payload.isOnline, updatedAt: serverTimestamp() });
        break;
      case 'SAVE_MENU':
        await setDoc(doc(db, 'menuItems', entityId), { ...payload, updatedAt: serverTimestamp() }, { merge: true });
        break;
      case 'DELETE_MENU':
        await deleteDoc(doc(db, 'menuItems', entityId));
        break;
      case 'SAVE_DEAL':
        await setDoc(doc(db, 'dailyDeals', entityId), { ...payload, updatedAt: serverTimestamp() }, { merge: true });
        break;
      case 'DELETE_DEAL':
        await deleteDoc(doc(db, 'dailyDeals', entityId));
        break;
      case 'SAVE_TABLE':
        await setDoc(doc(db, 'tables', entityId), { ...payload, updatedAt: serverTimestamp() }, { merge: true });
        break;
      case 'DELETE_TABLE':
        await deleteDoc(doc(db, 'tables', entityId));
        break;
      case 'SAVE_INVENTORY': {
        if (payload._delta !== undefined || payload._waste !== undefined) {
          const updated = applyInventoryDelta(state.inventory, entityId, payload._delta || 0, payload._waste || 0).find((x) => x.id === entityId);
          if (updated) await setDoc(doc(db, 'inventory', entityId), { ...updated, updatedAt: serverTimestamp() }, { merge: true });
        } else {
          await setDoc(doc(db, 'inventory', entityId), { ...payload, updatedAt: serverTimestamp() }, { merge: true });
        }
        break;
      }
      case 'ADD_EXPENSE':
        await setDoc(doc(db, 'expenses', entityId), { ...payload, createdAt: serverTimestamp() });
        break;
      case 'SAVE_STAFF':
        await setDoc(doc(db, payload._col, entityId), { ...payload.data, updatedAt: serverTimestamp() }, { merge: true });
        break;
      case 'SAVE_SETTINGS':
        await setDoc(doc(db, 'restaurantSettings', 'default'), { ...payload, updatedAt: serverTimestamp() }, { merge: true });
        break;
      case 'SAVE_PARCHI':
        await setDoc(doc(db, 'restaurantSettings', 'parchiLayout'), { ...payload, updatedAt: serverTimestamp() }, { merge: true });
        break;
      default:
        break;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${type}/${entityId}`, fb.auth);
    throw err;
  }
}

function initSyncCoordinator() {
  syncCoord = new SyncCoordinator({
    appId: 'dera_shanwari_admin',
    collections: TRACKED_COLLECTIONS,
    isOnlineFn: () => !state.simulatedOffline && navigator.onLine !== false,
    executor: async (entry) => {
      if (state.simulatedOffline || navigator.onLine === false) {
        throw new Error('offline');
      }
      if (state.runtimeMode === 'firebase') {
        await applyMutationToFirestore(entry);
      } else {
        await applyMutationLocally(entry);
      }
    },
    onStateChange: () => {
      updateSyncIndicators();
    }
  });
}

async function dispatchMutation(type, entityId, payload, idempotencyKey = '') {
  const key = idempotencyKey || generateIdempotencyKey(`${type.toLowerCase()}_${entityId || 'x'}`);
  await syncCoord.enqueueAndSync({ idempotencyKey: key, type, entityId, payload });
  updateSyncIndicators();
  scheduleRender();
}

// =========================================================
// SYNC BANNER & DRAWER
// =========================================================
function updateSyncIndicators() {
  if (!syncCoord) return;
  const summary = syncCoord.getSummary();
  const dot = $('syncIndicatorDot');
  const txt = $('syncStatusText');
  const banner = $('syncStatusBanner');

  const modeLabel = state.runtimeMode === 'firebase' ? 'Firebase' : 'Local Sync';
  if (dot) {
    dot.className = `sync-dot ${!summary.online ? 'offline' : (summary.overallStatus === 'degraded' || summary.overallStatus === 'error' ? 'degraded' : 'online')}`;
  }
  if (txt) {
    if (!summary.online) {
      txt.textContent = summary.pendingWrites ? `Offline (${summary.pendingWrites} queued)` : t(state.lang, 'offlineMode');
    } else if (summary.pendingWrites > 0) {
      txt.textContent = `Syncing (${summary.pendingWrites})...`;
    } else if (summary.failedCollections.length > 0) {
      txt.textContent = `${modeLabel} · ${summary.failedCollections.length} stream warning`;
    } else {
      txt.textContent = `${modeLabel} · ${t(state.lang, 'synced')}`;
    }
  }

  if (banner) {
    const syncStateForUi = !summary.online ? 'offline'
      : summary.overallStatus === 'error' ? 'error'
      : summary.failedCollections.length > 0 ? 'error'
      : summary.pendingWrites > 0 ? 'syncing'
      : 'online';
    const errText = summary.failedCollections.length
      ? `Stream error on ${summary.failedCollections.map((c) => c.name).join(', ')}: ${summary.failedCollections[0].error}`
      : '';
    renderSyncBanner(banner, {
      state: syncStateForUi,
      pendingCount: summary.pendingWrites,
      failedCount: summary.failedWrites,
      errorMessage: errText,
      onRetry: async () => {
        if (state.simulatedOffline) {
          state.simulatedOffline = false;
          showToast('Connection restored — flushing offline queue...');
        }
        await syncCoord.flushNow({ force: true });
        if (state.runtimeMode === 'firebase' && summary.failedCollections.length) {
          startFirebaseListeners();
        }
        updateSyncIndicators();
        scheduleRender();
      }
    });
  }
}

function openSyncDrawer() {
  if (!syncCoord) return;
  const summary = syncCoord.getSummary();
  state.drawerContext = { type: 'sync' };
  $('drawerTitle').textContent = 'Sync Health & Offline Queue';
  $('drawerSub').textContent = `${state.runtimeMode === 'firebase' ? 'Live Firebase Firestore' : 'Local Operational Storage + Cross-Tab BroadcastChannel'}`;

  const entries = summary.queueEntries || [];
  const collections = [...syncCoord.collections.values()];

  $('drawerBody').innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
      <button type="button" id="btnDrawerFlushQueue" class="btn-3d btn-primary-3d sm">Sync / Flush Now</button>
      <button type="button" id="btnToggleSimOffline" class="btn-3d ${state.simulatedOffline ? 'btn-success-3d' : 'btn-warning-3d'} sm">
        ${state.simulatedOffline ? 'Restore Connection (Go Online)' : 'Simulate Offline Mode'}
      </button>
    </div>

    <article class="card-3d" style="margin-bottom:12px;">
      <h4 class="card-title" style="margin-bottom:8px;">Offline Write Queue (${summary.pendingWrites} pending · ${summary.failedWrites} failed)</h4>
      ${entries.length ? entries.slice(0, 12).map((e) => `
        <div class="order-row-item">
          <div>
            <strong>${esc(e.type)}</strong> · <span class="mono">${esc(e.entityId || e.idempotencyKey.slice(0, 12))}</span>
            <div class="muted-sm">Status: ${esc(e.status)} · Attempts: ${e.attemptCount ?? 0}${e.lastError ? ` · ${esc(e.lastError)}` : ''}</div>
          </div>
          <div style="display:flex;gap:4px;">
            ${e.status !== 'synced' ? `<button type="button" class="btn-3d btn-primary-3d sm" data-q-retry="${esc(e.idempotencyKey)}">Retry</button>` : ''}
            ${e.status !== 'synced' ? `<button type="button" class="btn-3d btn-danger-3d sm" data-q-dismiss="${esc(e.idempotencyKey)}">Drop</button>` : ''}
          </div>
        </div>`).join('') : '<p class="muted-sm">All writes flushed. Zero pending offline mutations.</p>'}
    </article>

    <article class="card-3d">
      <h4 class="card-title" style="margin-bottom:8px;">Collection Streams (${summary.syncedCount}/${summary.totalCount} Healthy)</h4>
      ${collections.map((c) => `
        <div class="order-row-item">
          <span class="mono">${esc(c.name)}</span>
          <span class="badge ${c.status === 'synced' ? 'success' : c.status === 'error' ? 'danger' : 'warning'}">${esc(c.status.toUpperCase())}</span>
        </div>`).join('')}
    </article>
  `;

  $('detailDrawerBackdrop').classList.remove('hidden');

  $('btnDrawerFlushQueue')?.addEventListener('click', async () => {
    if (state.simulatedOffline) state.simulatedOffline = false;
    const res = await syncCoord.flushNow({ force: true });
    showToast(`Sync complete (${res.synced} synced, ${res.failed} failed)`);
    openSyncDrawer();
    scheduleRender();
  });
  $('btnToggleSimOffline')?.addEventListener('click', async () => {
    state.simulatedOffline = !state.simulatedOffline;
    if (!state.simulatedOffline) {
      await syncCoord.flushNow({ force: true });
      showToast('Back online — queued writes synced');
    } else {
      showToast('Offline simulation active — new edits will queue safely');
    }
    updateSyncIndicators();
    openSyncDrawer();
    scheduleRender();
  });
  $('drawerBody').querySelectorAll('[data-q-retry]').forEach((b) => b.addEventListener('click', async () => {
    state.simulatedOffline = false;
    await syncCoord.retryEntry(b.dataset.qRetry);
    openSyncDrawer();
    scheduleRender();
  }));
  $('drawerBody').querySelectorAll('[data-q-dismiss]').forEach((b) => b.addEventListener('click', async () => {
    await syncCoord.dismissEntry(b.dataset.qDismiss);
    openSyncDrawer();
  }));
}

// =========================================================
// PRINTING ENGINE (NON-BLOCKING & QUEUED WITH RETRY)
// =========================================================
function isAndroidDevice() {
  return /android/i.test(navigator.userAgent || '');
}

function printViaEngine(order, slipType = 'customer', simulateFailure = false) {
  const job = state.printQueue.enqueue({
    order,
    parchi: state.parchi,
    settings: state.settings,
    slipType,
    engine: state.settings.printerEngine
  });

  if (simulateFailure) {
    state.printQueue.markFailed(job.id, 'Simulated thermal printer paper-out / timeout');
    showToast(`Print job failed for #${job.orderNumber} — use Retry in Print Queue`, true);
    scheduleRender();
    return job;
  }

  return executePrintJob(job);
}

function executePrintJob(job) {
  const area = $('printOutputArea');
  if (job.engine.startsWith('rawbt') && isAndroidDevice()) {
    try {
      const b64 = btoa(unescape(encodeURIComponent(job.previewText + '\n\n\n')));
      window.location.href = `rawbt:base64,${b64}`;
      state.printQueue.markPrinted(job.id);
      showToast(`Sent #${job.orderNumber} (${job.slipType}) to Android RawBT`);
      scheduleRender();
      return job;
    } catch (err) {
      state.printQueue.markFailed(job.id, err.message);
      showToast(`RawBT error: ${err.message}`, true);
      scheduleRender();
      return job;
    }
  }

  if (area) {
    area.innerHTML = `<pre style="font-family:'JetBrains Mono',monospace;font-size:11px;line-height:1.35;white-space:pre-wrap;">${esc(job.previewText)}</pre>`;
  }
  state.printQueue.markPrinted(job.id);
  showToast(`Queued & formatted #${job.orderNumber} (${job.slipType.toUpperCase()}) for ${state.settings.paperWidthPreset}mm thermal print`);
  scheduleRender();
  return job;
}

function printTableQrs(tablesList) {
  const baseUrl = String(state.settings.customerAppUrl || '').replace(/\/+$/, '') || 'https://derashanwari.pk';
  const area = $('printOutputArea');
  if (area) {
    area.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:14px;">
        ${tablesList.map((tb) => `
          <div style="border:1px solid #000;padding:12px;text-align:center;">
            <h3>${esc(state.settings.restaurantName)}</h3>
            <p><strong>${esc(tb.label)}</strong> (${esc(tb.zone)})</p>
            ${renderOfflineQrSvg(`${baseUrl}/?table=${encodeURIComponent(tb.id)}&mode=dine_in`, { size: 150 })}
            <p style="font-size:11px;">Scan for Dine-In Digital Menu</p>
          </div>`).join('')}
      </div>`;
  }
  showToast(`Formatted ${tablesList.length} Table QR card(s) for print`);
}

function exportZReportPrint() {
  const filteredOrders = state.orders.filter((o) => isWithinFilter(o.createdAt, state.reportDateFilter));
  const filteredExpenses = state.expenses.filter((e) => isWithinFilter(e.createdAt, state.reportDateFilter));
  const rec = reconcileFinancialReport({
    orders: filteredOrders,
    expenses: filteredExpenses,
    assignments: state.assignments,
    openingCashPkr: state.openingCashDrawer
  });
  const area = $('printOutputArea');
  if (area) {
    area.innerHTML = `
      <div style="font-family:sans-serif;padding:12px;">
        <h2>${esc(state.settings.restaurantName)} — Z-Report (${esc(state.reportDateFilter.toUpperCase())})</h2>
        <p>Generated: ${new Date().toLocaleString('en-PK')}</p>
        <p>Total Orders: ${rec.totalOrders} | Paid Sales: ${fmtPkr(rec.paidTotalPkr)} | Unpaid: ${fmtPkr(rec.unpaidBalancePkr)}</p>
        <p>Cash: ${fmtPkr(rec.cashPaidPkr)} | Digital: ${fmtPkr(rec.digitalPaidPkr)} | Expenses: ${fmtPkr(rec.expensesPkr)}</p>
        <p><strong>Expected Cash Drawer: ${fmtPkr(rec.expectedCashDrawerPkr)} | Net Operating Cash: ${fmtPkr(rec.netOperatingCashPkr)}</strong></p>
      </div>`;
  }
  showToast('Z-Report formatted for PDF / Print export');
}

// =========================================================
// FIREBASE LIVE LISTENERS (BOUNDED & PER-COLLECTION HEALTH)
// =========================================================
function stopListeners() {
  unsubscribers.forEach((fn) => { try { fn(); } catch (_) {} });
  unsubscribers = [];
}

function startFirebaseListeners() {
  stopListeners();
  if (!fb?.db || !fb?.fs) return;
  const { collection, doc, query, orderBy, limit, onSnapshot } = fb.fs;
  const db = fb.db;
  syncCoord.resetConnecting();

  const listenCol = (name, qRef, onData) => {
    const unsub = onSnapshot(qRef, (snap) => {
      try {
        onData(snap);
        syncCoord.reportSynced(name);
        scheduleRender();
      } catch (err) {
        syncCoord.reportError(name, err);
      }
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, name, fb.auth);
      syncCoord.reportError(name, err);
    });
    unsubscribers.push(unsub);
  };

  listenCol('orders', query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(200)), (snap) => {
    const list = snap.docs.map((d) => normalizeOrder(d.id, d.data()));
    if (state.initialOrdersLoaded && state.settings.autoPrintWebOrders) {
      list.forEach((o) => {
        if (!state.knownOrderIds.has(o.id) && o.channel === 'customer_web') {
          printViaEngine(o, 'kitchen');
        }
      });
    }
    list.forEach((o) => state.knownOrderIds.add(o.id));
    state.initialOrdersLoaded = true;
    state.orders = list;
  });

  listenCol('tables', query(collection(db, 'tables'), limit(100)), (snap) => {
    state.tables = snap.docs.map((d) => normalizeTable(d.id, d.data()));
  });
  listenCol('menuItems', query(collection(db, 'menuItems'), limit(300)), (snap) => {
    state.menuItems = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  });
  listenCol('dailyDeals', query(collection(db, 'dailyDeals'), limit(50)), (snap) => {
    state.dailyDeals = snap.docs.map((d) => normalizeDailyDeal(d.id, d.data()));
  });
  listenCol('waiters', query(collection(db, 'waiters'), limit(100)), (snap) => {
    state.waiters = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  });
  listenCol('riders', query(collection(db, 'riders'), limit(100)), (snap) => {
    state.riders = snap.docs.map((d) => normalizeRider(d.id, d.data()));
  });
  listenCol('riderAssignments', query(collection(db, 'riderAssignments'), orderBy('updatedAt', 'desc'), limit(150)), (snap) => {
    state.assignments = snap.docs.map((d) => normalizeAssignment(d.id, d.data()));
  });
  listenCol('riderSosAlerts', query(collection(db, 'riderSosAlerts'), orderBy('createdAt', 'desc'), limit(40)), (snap) => {
    state.riderSos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  });
  listenCol('admins', query(collection(db, 'admins'), limit(50)), (snap) => {
    state.adminsList = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  });
  listenCol('expenses', query(collection(db, 'expenses'), orderBy('createdAt', 'desc'), limit(150)), (snap) => {
    state.expenses = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  });
  listenCol('inventory', query(collection(db, 'inventory'), limit(150)), (snap) => {
    state.inventory = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  });
  listenCol('auditEvents', query(collection(db, 'auditEvents'), orderBy('clientTimestamp', 'desc'), limit(150)), (snap) => {
    state.auditEvents = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  });
  listenCol('customers', query(collection(db, 'customers'), limit(200)), (snap) => {
    state.customersList = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  });
  listenCol('locationSharingSessions', query(collection(db, 'locationSharingSessions'), limit(60)), (snap) => {
    state.locationSessions = snap.docs.map((d) => normalizeLocationSessionCompat(d.id, d.data()));
  });

  // Restaurant Settings & Parchi Layout (fixed: both subscribed in real time!)
  listenCol('restaurantSettings', doc(db, 'restaurantSettings', 'default'), (snap) => {
    if (snap.exists()) {
      state.settings = { ...DEFAULT_SETTINGS, ...snap.data() };
      const hoursEl = $('storeHoursText');
      if (hoursEl) hoursEl.textContent = state.settings.businessHours;
    }
  });
  listenCol('parchiLayout', doc(db, 'restaurantSettings', 'parchiLayout'), (snap) => {
    if (snap.exists()) {
      state.parchi = mergeParchiConfig(snap.data());
    }
  });
}

// =========================================================
// SHELL ENTRY: LOCAL MODE VS FIREBASE MODE
// =========================================================
function enterWorkspaceShell(userObj, adminObj, mode) {
  state.runtimeMode = mode;
  state.user = userObj;
  state.adminDoc = adminObj;

  $('authGateOverlay').classList.add('hidden');
  $('appShell').classList.remove('hidden');
  $('sidebarUserName').textContent = adminObj?.name || userObj?.displayName || 'Dera Owner';
  $('sidebarUserRole').textContent = mode === 'firebase'
    ? `${(adminObj?.role || 'owner').toUpperCase()} · Live Firebase`
    : 'OWNER · Local Operational Mode';
  $('storeHoursText').textContent = state.settings.businessHours;

  renderSidebarNav();
  updateSyncIndicators();
  renderWorkspaceNow();
}

function startLocalOperationalMode() {
  stopListeners();
  const snap = loadLocalStore();
  hydrateFromLocalSnapshot(snap);
  TRACKED_COLLECTIONS.forEach((c) => syncCoord.reportSynced(c));

  if (!broadcastChannel && typeof BroadcastChannel !== 'undefined') {
    broadcastChannel = new BroadcastChannel(SYNC_BROADCAST_CHANNEL);
    broadcastChannel.onmessage = (ev) => {
      if (ev.data?.type === 'SYNC_SNAPSHOT') {
        hydrateFromLocalSnapshot(loadLocalStore());
        syncCoord.reportSynced('orders');
        scheduleRender();
      }
    };
  }

  enterWorkspaceShell(
    { uid: 'owner_local_admin', email: 'derashanwarirestaurantfastfood@gmail.com', displayName: 'Dera Shanwari Owner' },
    { name: 'Dera Shanwari Owner', role: 'owner' },
    'local'
  );
  showToast('Local Operational Terminal ready — all changes persist & sync across tabs');
}

// =========================================================
// NAVIGATION, THEME & BILINGUAL LANGUAGE
// =========================================================
function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('dera_theme', theme);
}

function applyLanguage(lang) {
  state.lang = lang === 'ur' ? 'ur' : 'en';
  localStorage.setItem('dera_lang', state.lang);
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ur' ? 'rtl' : 'ltr';
  const lbl = $('langToggleLabel');
  if (lbl) lbl.textContent = state.lang === 'ur' ? 'EN' : 'اردو';
  const brand = $('sidebarBrandTitle');
  if (brand) brand.textContent = t(state.lang, 'brand');
  const brandUr = $('sidebarBrandUrdu');
  if (brandUr) brandUr.textContent = t(state.lang, 'brandUrdu');
  const outLbl = $('btnSignOutLabel');
  if (outLbl) outLbl.textContent = t(state.lang, 'signOut');
  renderSidebarNav();
  updateSyncIndicators();
  renderWorkspaceNow();
}

function getBadgeCountForNav(id) {
  if (id === 'orders') return state.orders.filter((o) => o.status === 'new' || o.paymentVerificationStatus === 'pending_review').length;
  if (id === 'kitchen') return state.orders.filter((o) => o.status === 'new' || o.status === 'preparing').length;
  if (id === 'riders') return state.assignments.filter((a) => a.cashHandoverStatus === 'submitted_by_rider').length + state.riderSos.filter((s) => s.status !== 'resolved').length;
  if (id === 'inventory') return state.inventory.filter((it) => Number(it.stockQty) <= Number(it.reorderLevel)).length;
  return 0;
}

function renderSidebarNav() {
  const nav = $('sidebarNavList');
  if (!nav) return;
  nav.innerHTML = NAV_ITEMS.map((item) => {
    const count = getBadgeCountForNav(item.id);
    return `
      <button type="button" class="nav-link ${state.activeView === item.id ? 'active' : ''}" data-nav="${item.id}">
        <span class="nav-link-left"><span>${esc(t(state.lang, `nav_${item.id}`))}</span></span>
        ${count > 0 ? `<span class="nav-count">${count}</span>` : ''}
      </button>`;
  }).join('');

  nav.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.nav));
  });

  document.querySelectorAll('#bottomMobileNav [data-nav]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === state.activeView);
  });

  const titleEl = $('pageTitle');
  if (titleEl) titleEl.textContent = t(state.lang, `nav_${state.activeView}`);
}

function switchView(viewId) {
  state.activeView = viewId;
  $('sidebarDrawer')?.classList.remove('open');
  $('sidebarBackdrop')?.classList.add('hidden');
  renderSidebarNav();
  renderWorkspaceNow();
}

// =========================================================
// COALESCED FOCUS-PRESERVING RENDERER
// =========================================================
function scheduleRender() {
  if (renderTimer) return;
  renderTimer = setTimeout(() => {
    renderTimer = null;
    renderSidebarNav();
    renderWorkspaceNow();
  }, 60);
}

function renderWorkspaceNow() {
  const root = $('workspaceContainer');
  if (!root || state.runtimeMode === 'idle') return;

  // Capture focus + caret position before DOM rebuild (fixes focus-loss bug while searching)
  const activeEl = document.activeElement;
  const focusId = activeEl && root.contains(activeEl) && activeEl.id ? activeEl.id : null;
  const selStart = focusId && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;
  const selEnd = focusId && typeof activeEl.selectionEnd === 'number' ? activeEl.selectionEnd : null;

  const helpers = {
    fmtPkr,
    fmtDateTime,
    isWithinFilter,
    classifyFoodSection,
    computeDepartmentBreakdown,
    buildUnifiedAccountsDirectory,
    sampleOrder: getSampleOrder()
  };

  let html = '';
  switch (state.activeView) {
    case 'overview': html = renderOverviewView(state, helpers); break;
    case 'pos': html = renderPosView(state, helpers); break;
    case 'sections': html = renderSectionsView(state, helpers); break;
    case 'orders': html = renderOrdersView(state, helpers); break;
    case 'kitchen': html = renderKitchenView(state, helpers); break;
    case 'riders': html = renderRidersView(state, helpers); break;
    case 'rider_app': html = renderRiderTerminalView(state, helpers); break;
    case 'inventory': html = renderInventoryView(state, helpers); break;
    case 'menu': html = renderMenuView(state, helpers); break;
    case 'tables': html = renderTablesView(state); break;
    case 'parchi': html = renderParchiView(state, helpers); break;
    case 'zreport': html = renderZReportView(state, helpers); break;
    case 'accounts': html = renderAccountsView(state, helpers); break;
    case 'permissions': html = renderPermissionsView(state); break;
    case 'ai': html = renderAiView(state); break;
    case 'audit': html = renderAuditView(state, helpers); break;
    case 'settings': html = renderSettingsView(state); break;
    default: html = renderOverviewView(state, helpers); break;
  }

  root.innerHTML = html;
  bindWorkspaceEvents(root);

  // Restore input focus & cursor position cleanly
  if (focusId) {
    const restored = document.getElementById(focusId);
    if (restored && typeof restored.focus === 'function') {
      restored.focus();
      if (selStart !== null && typeof restored.setSelectionRange === 'function') {
        try { restored.setSelectionRange(selStart, selEnd ?? selStart); } catch (_) {}
      }
    }
  }
}

// =========================================================
// ORDER & ACCOUNT INSPECTION DRAWERS
// =========================================================
function openOrderDrawer(orderId) {
  const o = state.orders.find((x) => x.id === orderId);
  if (!o) return;
  state.drawerContext = { type: 'order', id: orderId };
  $('drawerTitle').textContent = `Order #${o.orderNumber}`;
  $('drawerSub').textContent = `${orderTypeDisplayLabel(o.orderType)} · ${o.channel} · ${fmtDateTime(o.createdAt)}`;
  const preview = renderReceiptPreviewText(o, state.parchi, state.settings, 'customer');

  $('drawerBody').innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      <button type="button" id="btnDrwPrintCust" class="btn-3d btn-primary-3d sm">Print Customer Bill</button>
      <button type="button" id="btnDrwPrintKot" class="btn-3d btn-neutral-3d sm">Print Kitchen KOT</button>
      ${o.paymentStatus !== 'paid' && o.status !== 'cancelled' ? `<button type="button" id="btnDrwMarkPaid" class="btn-3d btn-success-3d sm">Mark Paid</button>` : ''}
    </div>
    <article class="card-3d" style="margin-bottom:12px;">
      <p class="card-meta" style="margin-bottom:0;">
        Customer: <strong>${esc(o.customerName || o.tableLabel || 'Walk-in')}</strong> ${o.customerPhone ? `(${esc(o.customerPhone)})` : ''}<br/>
        ${o.deliveryAddress ? `Address: ${esc(o.deliveryAddress)}<br/>` : ''}
        Status: <strong>${esc(o.status.toUpperCase())}</strong> · Payment: <strong>${esc(o.paymentMethod)} (${esc(o.paymentStatus.toUpperCase())})</strong><br/>
        Total: <strong>${fmtPkr(o.totalPkr)}</strong> · Paid: ${fmtPkr(o.paidPkr)} · Balance: ${fmtPkr(o.balancePkr)}
      </p>
    </article>
    <pre class="receipt-preview-paper">${esc(preview)}</pre>
  `;
  $('detailDrawerBackdrop').classList.remove('hidden');

  $('btnDrwPrintCust')?.addEventListener('click', () => printViaEngine(o, 'customer'));
  $('btnDrwPrintKot')?.addEventListener('click', () => printViaEngine(o, 'kitchen'));
  $('btnDrwMarkPaid')?.addEventListener('click', async () => {
    await dispatchMutation('UPDATE_ORDER', o.id, {
      paymentStatus: 'paid',
      paymentVerificationStatus: 'verified',
      paidPkr: o.totalPkr,
      balancePkr: 0,
      _auditAction: 'PAYMENT_MARKED_PAID',
      _auditSummary: `Marked #${o.orderNumber} paid (${fmtPkr(o.totalPkr)})`
    });
    showToast(`Order #${o.orderNumber} marked Paid`);
    openOrderDrawer(o.id);
  });
}

function openAccountDrawer(accountKey) {
  const acc = buildUnifiedAccountsDirectory().find((a) => a.key === accountKey);
  if (!acc) return;
  state.drawerContext = { type: 'account', id: accountKey };
  $('drawerTitle').textContent = acc.name;
  $('drawerSub').textContent = `${acc.role.toUpperCase()} · ${acc.sourceCollection}`;

  const digits = normalizePhoneDigits(acc.phone);
  const relatedOrders = digits ? state.orders.filter((o) => normalizePhoneDigits(o.customerPhone) === digits) : [];

  $('drawerBody').innerHTML = `
    <article class="card-3d" style="margin-bottom:12px;">
      <p class="card-meta" style="margin-bottom:0;">
        ID: <code>${esc(acc.id)}</code><br/>
        Phone: <strong>${esc(acc.phone || '—')}</strong><br/>
        Email: <strong>${esc(acc.email || '—')}</strong><br/>
        Status: <span class="badge ${acc.status === 'blocked' ? 'danger' : 'success'}">${esc(acc.status.toUpperCase())}</span>
      </p>
    </article>
    <article class="card-3d">
      <h4 class="card-title" style="margin-bottom:8px;">Order History (${relatedOrders.length})</h4>
      ${relatedOrders.slice(0, 10).map((o) => `
        <div class="order-row-item">
          <span><strong>#${esc(o.orderNumber)}</strong> · ${esc(o.status.toUpperCase())}</span>
          <strong class="mono">${fmtPkr(o.totalPkr)}</strong>
        </div>`).join('') || '<p class="muted-sm">No linked orders found.</p>'}
    </article>
  `;
  $('detailDrawerBackdrop').classList.remove('hidden');
}

// =========================================================
// WORKSPACE EVENT BINDING (ALL MODULES)
// =========================================================
function bindWorkspaceEvents(root) {
  // Global nav shortcuts inside workspace
  root.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => switchView(el.dataset.nav));
  });
  root.querySelectorAll('[data-open-dept]').forEach((el) => {
    el.addEventListener('click', () => {
      state.activeFoodSection = el.dataset.openDept;
      switchView('sections');
    });
  });
  root.querySelectorAll('[data-select-dept]').forEach((el) => {
    el.addEventListener('click', () => {
      state.activeFoodSection = el.dataset.selectDept;
      renderWorkspaceNow();
    });
  });
  root.querySelector('#selSectionRange')?.addEventListener('change', (e) => {
    state.sectionDateFilter = e.target.value;
    renderWorkspaceNow();
  });

  // ---- POS EVENTS ----
  root.querySelectorAll('[data-pos-role]').forEach((b) => b.addEventListener('click', () => {
    state.pos.role = b.dataset.posRole;
    if (state.pos.role === 'waiter') state.pos.orderType = 'dine_in';
    renderWorkspaceNow();
  }));
  root.querySelectorAll('[data-pos-type]').forEach((b) => b.addEventListener('click', () => {
    state.pos.orderType = b.dataset.posType;
    renderWorkspaceNow();
  }));
  root.querySelector('#inpPosSearch')?.addEventListener('input', (e) => { state.pos.search = e.target.value; renderWorkspaceNow(); });
  root.querySelector('#selPosCategory')?.addEventListener('change', (e) => { state.pos.category = e.target.value; renderWorkspaceNow(); });
  root.querySelector('#selPosTable')?.addEventListener('change', (e) => { state.pos.tableId = e.target.value; });
  root.querySelector('#inpPosGuests')?.addEventListener('input', (e) => { state.pos.guestCount = Math.max(1, Number(e.target.value) || 1); });
  root.querySelector('#inpPosCustName')?.addEventListener('input', (e) => { state.pos.customerName = e.target.value; });
  root.querySelector('#inpPosCustPhone')?.addEventListener('input', (e) => { state.pos.customerPhone = e.target.value; });
  root.querySelector('#inpPosAddress')?.addEventListener('input', (e) => { state.pos.deliveryAddress = e.target.value; });
  root.querySelector('#selPosPayMethod')?.addEventListener('change', (e) => { state.pos.paymentMethod = e.target.value; renderWorkspaceNow(); });
  root.querySelector('#inpPosDiscount')?.addEventListener('input', (e) => { state.pos.discountPkr = Math.max(0, Number(e.target.value) || 0); renderWorkspaceNow(); });
  root.querySelector('#inpPosTrxId')?.addEventListener('input', (e) => { state.pos.transactionId = e.target.value; });
  root.querySelector('#inpPosNote')?.addEventListener('input', (e) => { state.pos.note = e.target.value; });

  root.querySelectorAll('[data-pos-add-item]').forEach((b) => b.addEventListener('click', () => {
    const item = state.menuItems.find((m) => m.id === b.dataset.posAddItem);
    if (!item) return;
    const varKey = b.dataset.posVar || '';
    const v = varKey && Array.isArray(item.variants)
      ? item.variants.find((x) => (x.variantId || x.id || x.name) === varKey)
      : null;
    const unitPrice = toPkrInt(v ? v.pricePkr : item.pricePkr);
    const existing = state.pos.cart.find((c) => c.itemId === item.id && (c.variantId || '') === (v?.variantId || v?.id || ''));
    if (existing) {
      existing.quantity += 1;
    } else {
      state.pos.cart.push({
        itemId: item.id,
        name: item.name,
        categoryName: item.categoryName || '',
        variantId: v?.variantId || v?.id || '',
        variantName: v?.name || '',
        unitPricePkr: unitPrice,
        quantity: 1
      });
    }
    renderWorkspaceNow();
  }));

  root.querySelectorAll('[data-pos-add-deal]').forEach((b) => b.addEventListener('click', () => {
    const deal = state.dailyDeals.find((d) => d.id === b.dataset.posAddDeal);
    if (!deal) return;
    const existing = state.pos.cart.find((c) => c.itemId === deal.id);
    if (existing) existing.quantity += 1;
    else state.pos.cart.push({ itemId: deal.id, name: `DEAL: ${deal.title}`, categoryName: 'Deals', variantId: '', variantName: deal.portionDetails || '', unitPricePkr: deal.dealPricePkr, quantity: 1 });
    renderWorkspaceNow();
  }));

  root.querySelectorAll('[data-pos-qty-dec]').forEach((b) => b.addEventListener('click', () => {
    const idx = Number(b.dataset.posQtyDec);
    if (!state.pos.cart[idx]) return;
    state.pos.cart[idx].quantity -= 1;
    if (state.pos.cart[idx].quantity <= 0) state.pos.cart.splice(idx, 1);
    renderWorkspaceNow();
  }));
  root.querySelectorAll('[data-pos-qty-inc]').forEach((b) => b.addEventListener('click', () => {
    const idx = Number(b.dataset.posQtyInc);
    if (!state.pos.cart[idx]) return;
    state.pos.cart[idx].quantity += 1;
    renderWorkspaceNow();
  }));
  root.querySelector('#btnPosClearCart')?.addEventListener('click', () => {
    state.pos.cart = [];
    renderWorkspaceNow();
  });

  root.querySelector('#btnSubmitPosOrder')?.addEventListener('click', async () => {
    const pos = state.pos;
    if (!pos.cart.length) return;
    const isWaiter = pos.role === 'waiter';
    const orderType = isWaiter ? 'dine_in' : pos.orderType;
    if (orderType === 'dine_in' && !pos.tableId) {
      showToast('Please select a Dining Table for Dine-In order', true);
      return;
    }
    if (orderType === 'delivery' && !pos.deliveryAddress.trim()) {
      showToast('Delivery address is required', true);
      return;
    }
    const isManualDigital = !isWaiter && (pos.paymentMethod === 'JazzCash' || pos.paymentMethod === 'EasyPaisa');
    const tableObj = state.tables.find((tb) => tb.id === pos.tableId) || null;
    const deliveryFee = orderType === 'delivery' ? toPkrInt(state.settings.defaultDeliveryFeePkr) : 0;
    const totals = computeOrderTotals({
      items: pos.cart,
      deliveryFeePkr: deliveryFee,
      discountPkr: isWaiter ? 0 : toPkrInt(pos.discountPkr),
      taxPercent: Number(state.settings.taxPercent) || 0
    });
    const orderNumber = computeNextOrderNumber(state.orders);
    const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const idempotencyKey = generateIdempotencyKey('pos_order');
    const instantPaid = !isWaiter && orderType === 'takeaway' && pos.paymentMethod === 'Cash';

    await dispatchMutation('CREATE_ORDER', orderId, {
      idempotencyKey,
      orderNumber,
      channel: isWaiter ? 'waiter_app' : 'counter_pos',
      orderType,
      status: 'new',
      paymentMethod: isWaiter ? 'Cash' : pos.paymentMethod,
      paymentStatus: instantPaid ? 'paid' : 'unpaid',
      paymentVerificationStatus: isManualDigital ? 'pending_review' : (instantPaid ? 'verified' : 'not_required'),
      transactionId: isManualDigital ? pos.transactionId.trim() : '',
      tableId: tableObj?.id || '',
      tableLabel: tableObj?.label || '',
      guestCount: orderType === 'dine_in' ? pos.guestCount : 1,
      customerName: pos.customerName.trim() || (tableObj ? `${tableObj.label} Dine-In` : 'Walk-In Guest'),
      customerPhone: pos.customerPhone.trim(),
      deliveryAddress: orderType === 'delivery' ? pos.deliveryAddress.trim() : '',
      note: pos.note.trim(),
      items: totals.items,
      subtotalPkr: totals.subtotalPkr,
      deliveryFeePkr: totals.deliveryFeePkr,
      discountPkr: totals.discountPkr,
      taxPkr: totals.taxPkr,
      totalPkr: totals.totalPkr,
      paidPkr: instantPaid ? totals.totalPkr : 0,
      balancePkr: instantPaid ? 0 : totals.totalPkr,
      schemaVersion: SCHEMA_VERSION
    }, idempotencyKey);

    state.pos.cart = [];
    state.pos.customerName = '';
    state.pos.customerPhone = '';
    state.pos.deliveryAddress = '';
    state.pos.transactionId = '';
    state.pos.note = '';
    state.pos.discountPkr = 0;
    showToast(`Order #${orderNumber} synced to Live Orders & KDS${isManualDigital ? ' (Payment proof pending Admin approval)' : ''}`);
    renderWorkspaceNow();
  });

  // ---- LIVE ORDERS & KDS EVENTS ----
  root.querySelector('#inpOrderSearch')?.addEventListener('input', (e) => { state.orderSearch = e.target.value; renderWorkspaceNow(); });
  root.querySelector('#selOrderStatus')?.addEventListener('change', (e) => { state.orderStatusFilter = e.target.value; renderWorkspaceNow(); });
  root.querySelector('#btnExportPdfTop')?.addEventListener('click', exportZReportPrint);

  root.querySelectorAll('[data-kds-station]').forEach((b) => b.addEventListener('click', () => {
    state.kdsStationFilter = b.dataset.kdsStation;
    renderWorkspaceNow();
  }));

  root.querySelectorAll('[data-ord-status]').forEach((b) => b.addEventListener('click', async () => {
    const ord = state.orders.find((o) => o.id === b.dataset.ordStatus);
    const next = b.dataset.nextSt;
    if (!ord || !next) return;
    if (!canTransitionOrder(ord.status, next) && next !== 'completed') {
      showToast(`Cannot move #${ord.orderNumber} from ${ord.status} to ${next}`, true);
      return;
    }
    const releaseTable = next === 'completed' && ord.tableId ? ord.tableId : '';
    await dispatchMutation('UPDATE_ORDER', ord.id, {
      status: next,
      ...(releaseTable ? { _releaseTableId: releaseTable } : {}),
      _auditAction: 'ORDER_STATUS_CHANGED',
      _auditSummary: `Order #${ord.orderNumber} moved ${ord.status} -> ${next}`
    });
    showToast(`Order #${ord.orderNumber} -> ${next.toUpperCase()}`);
  }));

  root.querySelectorAll('[data-settle-cash]').forEach((b) => b.addEventListener('click', async () => {
    const ord = state.orders.find((o) => o.id === b.dataset.settleCash);
    if (!ord) return;
    await dispatchMutation('UPDATE_ORDER', ord.id, {
      paymentStatus: 'paid',
      paidPkr: ord.totalPkr,
      balancePkr: 0,
      status: 'completed',
      _releaseTableId: ord.tableId || '',
      _auditAction: 'TABLE_SETTLED',
      _auditSummary: `Settled cash ${fmtPkr(ord.totalPkr)} for #${ord.orderNumber}`
    });
    showToast(`Settled #${ord.orderNumber} (${fmtPkr(ord.totalPkr)}) & released table`);
  }));

  root.querySelectorAll('[data-verify-pay]').forEach((b) => b.addEventListener('click', async () => {
    const ord = state.orders.find((o) => o.id === b.dataset.verifyPay);
    if (!ord) return;
    await dispatchMutation('UPDATE_ORDER', ord.id, {
      paymentStatus: 'paid',
      paymentVerificationStatus: 'verified',
      paidPkr: ord.totalPkr,
      balancePkr: 0,
      _auditAction: 'PAYMENT_PROOF_APPROVED',
      _auditSummary: `Approved ${ord.paymentMethod} TRX ${ord.transactionId || 'proof'} for #${ord.orderNumber}`
    });
    showToast(`Approved ${ord.paymentMethod} payment for #${ord.orderNumber}`);
  }));

  root.querySelectorAll('[data-reject-pay]').forEach((b) => b.addEventListener('click', async () => {
    const ord = state.orders.find((o) => o.id === b.dataset.rejectPay);
    if (!ord) return;
    await dispatchMutation('UPDATE_ORDER', ord.id, {
      paymentVerificationStatus: 'rejected',
      _auditAction: 'PAYMENT_PROOF_REJECTED',
      _auditSummary: `Rejected ${ord.paymentMethod} proof for #${ord.orderNumber}`
    });
    showToast(`Rejected payment proof for #${ord.orderNumber}`, true);
  }));

  root.querySelectorAll('[data-assign-rider]').forEach((b) => b.addEventListener('click', async () => {
    const orderId = b.dataset.assignRider;
    const sel = document.getElementById(`assignRiderSel_${orderId}`);
    const riderId = sel?.value || '';
    const rider = state.riders.find((r) => r.id === riderId);
    if (!rider) { showToast('Select an approved rider first', true); return; }
    await dispatchMutation('ASSIGN_RIDER', orderId, {
      orderId,
      rider,
      assignmentId: `asgn_${orderId}`
    }, `assign_${orderId}_${rider.id}`);
    showToast(`Dispatched to ${rider.name}`);
  }));

  root.querySelectorAll('[data-void-order]').forEach((b) => b.addEventListener('click', async () => {
    const ord = state.orders.find((o) => o.id === b.dataset.voidOrder);
    if (!ord) return;
    await dispatchMutation('UPDATE_ORDER', ord.id, {
      status: 'cancelled',
      _releaseTableId: ord.tableId || '',
      _auditAction: 'ORDER_VOIDED',
      _auditSummary: `Voided order #${ord.orderNumber}`
    });
    showToast(`Order #${ord.orderNumber} voided`);
  }));

  root.querySelectorAll('[data-refund-order]').forEach((b) => b.addEventListener('click', async () => {
    const ord = state.orders.find((o) => o.id === b.dataset.refundOrder);
    if (!ord) return;
    await dispatchMutation('UPDATE_ORDER', ord.id, {
      status: 'cancelled',
      paymentStatus: 'refunded',
      refundedPkr: ord.paidPkr || ord.totalPkr,
      _releaseTableId: ord.tableId || '',
      _auditAction: 'ORDER_REFUNDED',
      _auditSummary: `Refunded ${fmtPkr(ord.paidPkr || ord.totalPkr)} for #${ord.orderNumber}`
    });
    showToast(`Refunded order #${ord.orderNumber}`);
  }));

  root.querySelectorAll('[data-rawbt-print]').forEach((b) => b.addEventListener('click', () => {
    const ord = state.orders.find((o) => o.id === b.dataset.rawbtPrint);
    if (ord) printViaEngine(ord, 'customer');
  }));
  root.querySelectorAll('[data-rawbt-kitchen]').forEach((b) => b.addEventListener('click', () => {
    const ord = state.orders.find((o) => o.id === b.dataset.rawbtKitchen);
    if (ord) printViaEngine(ord, 'kitchen');
  }));
  root.querySelectorAll('[data-inspect-order]').forEach((b) => b.addEventListener('click', () => openOrderDrawer(b.dataset.inspectOrder)));
  root.querySelectorAll('[data-inspect-account]').forEach((b) => b.addEventListener('click', () => openAccountDrawer(b.dataset.inspectAccount)));

  // ---- RIDERS & RIDER TERMINAL ----
  root.querySelectorAll('[data-verify-cod]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.verifyCod;
    const inp = document.getElementById(`codRecv_${id}`);
    const receivedPkr = Math.max(0, toPkrInt(inp?.value || 0));
    await dispatchMutation('VERIFY_COD', id, { receivedPkr }, `verify_cod_${id}`);
    showToast(`Verified COD cash receipt (${fmtPkr(receivedPkr)})`);
  }));
  root.querySelectorAll('[data-resolve-sos]').forEach((b) => b.addEventListener('click', async () => {
    await dispatchMutation('RESOLVE_SOS', b.dataset.resolveSos, {});
    showToast('Rider SOS marked resolved');
  }));
  root.querySelector('#selRiderTerminalProfile')?.addEventListener('change', (e) => {
    state.riderTerminal.selectedRiderId = e.target.value;
    renderWorkspaceNow();
  });
  root.querySelector('#btnToggleRiderNight')?.addEventListener('click', () => {
    state.riderTerminal.nightMode = !state.riderTerminal.nightMode;
    renderWorkspaceNow();
  });
  root.querySelectorAll('[data-rider-duty]').forEach((b) => b.addEventListener('click', async () => {
    const r = state.riders.find((x) => x.id === b.dataset.riderDuty);
    if (!r) return;
    await dispatchMutation('RIDER_DUTY', r.id, { isOnline: !r.isOnline });
    showToast(`${r.name} is now ${!r.isOnline ? 'ON DUTY' : 'OFFLINE'}`);
  }));
  root.querySelectorAll('[data-rider-sos]').forEach((b) => b.addEventListener('click', async () => {
    const r = state.riders.find((x) => x.id === b.dataset.riderSos);
    if (!r) return;
    await dispatchMutation('RIDER_SOS', `sos_${Date.now()}`, {
      riderId: r.id, riderName: r.name, riderPhone: r.phone || '',
      reason: 'Emergency Assistance Requested', note: 'Triggered from Rider Terminal',
      lat: r.lastLat || 32.5861, lng: r.lastLng || 73.4917
    });
    showToast(`SOS alert broadcast for ${r.name}`, true);
  }));
  root.querySelectorAll('[data-rider-step]').forEach((b) => b.addEventListener('click', async () => {
    await dispatchMutation('RIDER_STEP', b.dataset.riderStep, { step: b.dataset.step });
    showToast(`Delivery status updated -> ${b.dataset.step.replace('_', ' ').toUpperCase()}`);
  }));
  root.querySelectorAll('[data-rider-submit-cod]').forEach((b) => b.addEventListener('click', async () => {
    await dispatchMutation('RIDER_SUBMIT_COD', b.dataset.riderSubmitCod, {}, `submit_cod_${b.dataset.riderSubmitCod}`);
    showToast('COD submitted — Counter Admin can now verify cash handover');
  }));

  // ---- INVENTORY ----
  root.querySelector('#formAddInventory')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('inpInvName')?.value.trim();
    if (!name) return;
    await dispatchMutation('SAVE_INVENTORY', `inv_${Date.now()}`, {
      name,
      category: $('selInvCat')?.value || 'Kitchen',
      unit: $('inpInvUnit')?.value.trim() || 'kg',
      stockQty: Number($('inpInvQty')?.value) || 0,
      reorderLevel: Number($('inpInvReorder')?.value) || 5,
      unitCostPkr: toPkrInt($('inpInvCost')?.value || 0),
      wastageQty: 0
    });
    showToast(`Added ${name} to inventory`);
  });
  root.querySelectorAll('[data-inv-adj]').forEach((b) => b.addEventListener('click', async () => {
    await dispatchMutation('SAVE_INVENTORY', b.dataset.invAdj, { _delta: Number(b.dataset.invDelta) || 0 });
    showToast('Stock level updated');
  }));
  root.querySelectorAll('[data-inv-waste]').forEach((b) => b.addEventListener('click', async () => {
    await dispatchMutation('SAVE_INVENTORY', b.dataset.invWaste, { _waste: 1 });
    showToast('Logged 1 unit kitchen wastage');
  }));

  // ---- MENU & DEALS ----
  root.querySelector('#inpMenuSearch')?.addEventListener('input', (e) => { state.menuSearch = e.target.value; renderWorkspaceNow(); });
  root.querySelector('#selMenuCatFilter')?.addEventListener('change', (e) => { state.menuCatFilter = e.target.value; renderWorkspaceNow(); });
  root.querySelector('#btnCancelMenuEdit')?.addEventListener('click', () => { state.editingMenuId = null; renderWorkspaceNow(); });
  root.querySelector('#btnAddVariantRow')?.addEventListener('click', () => {
    const c = $('variantsContainer');
    if (!c) return;
    const row = document.createElement('div');
    row.className = 'variant-row-edit';
    row.style.cssText = 'display:flex;gap:6px;';
    row.innerHTML = `<input type="text" class="input-3d var-name" placeholder="Half / Full / Large" /><input type="number" class="input-3d var-price" placeholder="Price" min="0" style="max-width:120px;" /><button type="button" class="btn-3d btn-danger-3d sm btn-rm-var">X</button>`;
    row.querySelector('.btn-rm-var').addEventListener('click', () => row.remove());
    c.appendChild(row);
  });
  root.querySelectorAll('.btn-rm-var').forEach((b) => b.addEventListener('click', () => b.closest('.variant-row-edit')?.remove()));
  root.querySelector('#formMenuCrud')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('inpMenuName')?.value.trim();
    if (!name) return;
    const variants = [...root.querySelectorAll('.variant-row-edit')].map((r, i) => ({
      variantId: `var_${i + 1}`,
      id: `var_${i + 1}`,
      name: r.querySelector('.var-name')?.value.trim() || '',
      pricePkr: toPkrInt(r.querySelector('.var-price')?.value || 0),
      available: true
    })).filter((v) => v.name);

    let imageDataUrl = $('inpMenuExistingImg')?.value || '';
    const file = $('inpMenuFile')?.files?.[0];
    if (file) {
      imageDataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve(imageDataUrl);
        reader.readAsDataURL(file);
      });
    }
    const id = state.editingMenuId || `item_${Date.now()}`;
    await dispatchMutation('SAVE_MENU', id, {
      name,
      categoryName: $('selMenuCat')?.value || 'Pakistani Food',
      department: $('selMenuDept')?.value || 'pakistani',
      kitchenStation: $('selMenuDept')?.value || 'pakistani',
      pricePkr: toPkrInt($('inpMenuPrice')?.value || 0),
      description: $('inpMenuDesc')?.value.trim() || '',
      imageDataUrl,
      variants,
      available: Boolean($('chkMenuAvail')?.checked),
      onlineVisible: true,
      schemaVersion: SCHEMA_VERSION
    });
    state.editingMenuId = null;
    showToast(`Saved "${name}" across Admin, POS & Customer Menu`);
  });
  root.querySelectorAll('[data-edit-menu]').forEach((b) => b.addEventListener('click', () => { state.editingMenuId = b.dataset.editMenu; renderWorkspaceNow(); }));
  root.querySelectorAll('[data-toggle-menu]').forEach((b) => b.addEventListener('click', async () => {
    const it = state.menuItems.find((m) => m.id === b.dataset.toggleMenu);
    if (!it) return;
    const nextAvail = b.dataset.cur !== '1';
    await dispatchMutation('SAVE_MENU', it.id, { ...it, available: nextAvail });
    showToast(`${it.name} marked ${nextAvail ? 'Available' : 'Out of Stock'}`);
  }));
  root.querySelectorAll('[data-delete-menu]').forEach((b) => b.addEventListener('click', async () => {
    await dispatchMutation('DELETE_MENU', b.dataset.deleteMenu, {});
    showToast('Menu item deleted');
  }));

  root.querySelector('#formAddDeal')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('inpDealTitle')?.value.trim();
    if (!title) return;
    await dispatchMutation('SAVE_DEAL', `deal_${Date.now()}`, {
      title,
      description: $('inpDealDesc')?.value.trim() || '',
      originalPricePkr: toPkrInt($('inpDealOrig')?.value || 0),
      dealPricePkr: toPkrInt($('inpDealPrice')?.value || 0),
      isActive: true,
      onlineAvailable: true
    });
    showToast(`Published daily deal "${title}"`);
  });
  root.querySelectorAll('[data-toggle-deal]').forEach((b) => b.addEventListener('click', async () => {
    const d = state.dailyDeals.find((x) => x.id === b.dataset.toggleDeal);
    if (!d) return;
    await dispatchMutation('SAVE_DEAL', d.id, { ...d, isActive: b.dataset.cur !== '1' });
    showToast(`Deal "${d.title}" updated`);
  }));
  root.querySelectorAll('[data-delete-deal]').forEach((b) => b.addEventListener('click', async () => {
    await dispatchMutation('DELETE_DEAL', b.dataset.deleteDeal, {});
    showToast('Deal removed');
  }));

  // ---- TABLES & QR ----
  root.querySelector('#formAddTable')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const label = $('inpNewTableLabel')?.value.trim();
    if (!label) return;
    const id = `table_${Date.now()}`;
    await dispatchMutation('SAVE_TABLE', id, {
      id, tableId: id, code: label.replace(/\s+/g, '').slice(0, 6).toUpperCase(),
      label, zone: $('selNewTableZone')?.value || 'Hall', capacity: Number($('inpNewTableCap')?.value) || 4,
      status: 'available', isActive: true
    });
    showToast(`Added ${label}`);
  });
  root.querySelector('#btnSeed10Tables')?.addEventListener('click', async () => {
    for (let i = 1; i <= 10; i++) {
      const id = `table_${i}`;
      if (!state.tables.some((x) => x.id === id)) {
        await dispatchMutation('SAVE_TABLE', id, {
          id, tableId: id, code: `T${i}`, label: `Table ${i}`,
          zone: i <= 6 ? 'Hall' : i <= 8 ? '2nd Floor' : 'VIP Family',
          capacity: i >= 9 ? 8 : 4, status: 'available', isActive: true
        });
      }
    }
    showToast('10 dining tables ensured');
  });
  root.querySelector('#btnPrintAllQrs')?.addEventListener('click', () => printTableQrs(state.tables));
  root.querySelectorAll('[data-print-qr]').forEach((b) => b.addEventListener('click', () => {
    const tb = state.tables.find((x) => x.id === b.dataset.printQr);
    if (tb) printTableQrs([tb]);
  }));
  root.querySelectorAll('[data-release-table]').forEach((b) => b.addEventListener('click', async () => {
    const tb = state.tables.find((x) => x.id === b.dataset.releaseTable);
    if (!tb) return;
    await dispatchMutation('SAVE_TABLE', tb.id, { ...tb, status: 'available', activeOrderId: '', guestCount: 0 });
    showToast(`${tb.label} released`);
  }));
  root.querySelectorAll('[data-delete-table]').forEach((b) => b.addEventListener('click', async () => {
    await dispatchMutation('DELETE_TABLE', b.dataset.deleteTable, {});
    showToast('Table removed');
  }));

  // ---- PARCHI & PRINT QUEUE ----
  const syncParchiLivePreview = () => {
    const pre = $('parchiLivePreview');
    if (pre) pre.textContent = renderReceiptPreviewText(getSampleOrder(), state.parchi, state.settings, state.parchiPreviewMode);
  };
  [['pHeaderTitle', 'headerTitle'], ['pHeaderSubtitle', 'headerSubtitle'], ['pPhoneOverride', 'phoneOverride'],
   ['pKitchenHeading', 'kitchenHeading'], ['pTopBanner', 'topBanner'], ['pUrduGreeting', 'urduGreeting'],
   ['pFooterMessage', 'footerMessage']].forEach(([elId, key]) => {
    root.querySelector(`#${elId}`)?.addEventListener('input', (e) => {
      state.parchi[key] = e.target.value;
      syncParchiLivePreview();
    });
  });
  root.querySelectorAll('[data-parchi-toggle]').forEach((chk) => chk.addEventListener('change', () => {
    state.parchi.features[chk.dataset.parchiToggle] = chk.checked;
    syncParchiLivePreview();
  }));
  root.querySelectorAll('[data-sec-move]').forEach((b) => b.addEventListener('click', () => {
    const idx = Number(b.dataset.secMove);
    const dir = Number(b.dataset.dir);
    const target = idx + dir;
    if (target < 0 || target >= state.parchi.sectionOrder.length) return;
    const arr = [...state.parchi.sectionOrder];
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    state.parchi.sectionOrder = arr;
    renderWorkspaceNow();
  }));
  root.querySelectorAll('[data-preview-mode]').forEach((b) => b.addEventListener('click', () => {
    state.parchiPreviewMode = b.dataset.previewMode;
    renderWorkspaceNow();
  }));
  root.querySelector('#btnSaveParchi')?.addEventListener('click', async () => {
    await dispatchMutation('SAVE_PARCHI', 'parchiLayout', state.parchi);
    showToast('Parchi layout saved & synced');
  });
  root.querySelector('#btnResetParchi')?.addEventListener('click', () => {
    state.parchi = mergeParchiConfig(DEFAULT_PARCHI);
    renderWorkspaceNow();
    showToast('Reset to default parchi layout');
  });
  root.querySelector('#btnTestPrintSample')?.addEventListener('click', () => printViaEngine(getSampleOrder(), state.parchiPreviewMode));
  root.querySelector('#btnSimulatePrintFail')?.addEventListener('click', () => printViaEngine(getSampleOrder(), state.parchiPreviewMode, true));
  root.querySelectorAll('[data-retry-print]').forEach((b) => b.addEventListener('click', () => {
    const job = state.printQueue.getAll().find((j) => j.id === b.dataset.retryPrint);
    if (job) executePrintJob(job);
  }));

  // ---- Z-REPORT & EXPENSES ----
  root.querySelector('#selReportRange')?.addEventListener('change', (e) => { state.reportDateFilter = e.target.value; renderWorkspaceNow(); });
  root.querySelector('#btnExportZPdf')?.addEventListener('click', exportZReportPrint);
  root.querySelector('#btnSaveOpeningCash')?.addEventListener('click', () => {
    state.openingCashDrawer = Math.max(0, toPkrInt($('inpOpeningCash')?.value || 0));
    localStorage.setItem('dera_opening_cash', String(state.openingCashDrawer));
    showToast(`Opening float updated to ${fmtPkr(state.openingCashDrawer)}`);
    renderWorkspaceNow();
  });
  root.querySelector('#formAddExpense')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('inpExpTitle')?.value.trim();
    const amountPkr = toPkrInt($('inpExpAmount')?.value || 0);
    if (!title || amountPkr <= 0) return;
    await dispatchMutation('ADD_EXPENSE', `exp_${Date.now()}`, {
      title, amountPkr, recordedByUid: state.user?.uid || 'owner_local_admin'
    });
    showToast(`Logged expense: ${title} (${fmtPkr(amountPkr)})`);
  });

  // ---- ACCOUNTS & RBAC ----
  root.querySelector('#acctSearchInput')?.addEventListener('input', (e) => { state.accountSearch = e.target.value; renderWorkspaceNow(); });
  root.querySelector('#acctCatFilter')?.addEventListener('change', (e) => { state.accountCategoryFilter = e.target.value; renderWorkspaceNow(); });
  root.querySelector('#acctStatusFilter')?.addEventListener('change', (e) => { state.accountStatusFilter = e.target.value; renderWorkspaceNow(); });

  root.querySelector('#formAddStaff')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('inpStaffName')?.value.trim();
    const contact = $('inpStaffContact')?.value.trim();
    const role = $('selStaffRole')?.value || 'waiter';
    const shift = $('inpStaffShift')?.value.trim() || '';
    if (!name || !contact) return;
    const isEmail = contact.includes('@');
    const col = role === 'rider' ? 'riders' : role === 'admin' ? 'admins' : 'waiters';
    const id = `${role}_${Date.now()}`;
    await dispatchMutation('SAVE_STAFF', id, {
      _col: col,
      data: {
        uid: id, name, role,
        email: isEmail ? contact : '', phone: isEmail ? '' : contact,
        shift, bike: role === 'rider' ? shift : '',
        approvalStatus: 'approved', status: 'approved', active: true, blocked: false, isOnline: true
      }
    });
    showToast(`Added ${name} (${role.toUpperCase()})`);
  });

  root.querySelectorAll('[data-rbac-toggle]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.rbacToggle;
    const col = b.dataset.rbacCol;
    const nextStatus = b.dataset.rbacCur === 'approved' ? 'suspended' : 'approved';
    const list = col === 'riders' ? state.riders : col === 'admins' ? state.adminsList : state.waiters;
    const existing = list.find((x) => x.id === id) || { id };
    await dispatchMutation('SAVE_STAFF', id, {
      _col: col,
      data: { ...existing, approvalStatus: nextStatus, status: nextStatus, blocked: nextStatus !== 'approved', active: nextStatus === 'approved' }
    });
    showToast(`Access status updated -> ${nextStatus.toUpperCase()}`);
  }));

  // ---- HYBRID AI MANAGER ----
  const handleAiPrompt = (promptText) => {
    const q = promptText.trim();
    if (!q) return;
    state.aiMessages.push({ role: 'user', text: q });
    const lower = q.toLowerCase();

    const rec = reconcileFinancialReport({
      orders: state.orders.filter((o) => isWithinFilter(o.createdAt, 'today')),
      expenses: state.expenses.filter((e) => isWithinFilter(e.createdAt, 'today')),
      assignments: state.assignments,
      openingCashPkr: state.openingCashDrawer
    });

    if (/void|refund|delete|approve all|reset/.test(lower)) {
      state.pendingAiAction = {
        summary: `Sensitive action requested: "${q}". Per Dera Shanwari Hybrid AI policy, an authorized Admin must explicitly confirm before execution.`,
        run: async () => {
          addLocalAudit('AI_CONFIRMED_ACTION', 'ai', 'manager', `Admin confirmed AI review for: ${q}`);
          state.aiMessages.push({ role: 'assistant', text: 'Confirmation logged in Audit Log. Use the dedicated Orders / Riders control to complete individual financial approvals safely.' });
        }
      };
      state.aiMessages.push({ role: 'assistant', text: 'This involves a sensitive operational/financial action. Please confirm below to proceed.' });
    } else if (/stock|inventory|low/.test(lower)) {
      const lows = state.inventory.filter((it) => Number(it.stockQty) <= Number(it.reorderLevel));
      state.aiMessages.push({
        role: 'assistant',
        text: lows.length
          ? `Low-stock alert (${lows.length} items):\n` + lows.map((i) => `• ${i.name}: ${i.stockQty} ${i.unit} (reorder at ${i.reorderLevel} ${i.unit})`).join('\n')
          : 'All tracked kitchen and tandoor ingredients are above reorder levels.'
      });
    } else if (/proof|jazzcash|easypaisa/.test(lower)) {
      const proofs = state.orders.filter((o) => o.paymentVerificationStatus === 'pending_review' && o.paymentStatus !== 'paid');
      state.aiMessages.push({
        role: 'assistant',
        text: proofs.length
          ? `Pending manual payment proofs (${proofs.length}):\n` + proofs.map((o) => `• #${o.orderNumber} — ${o.paymentMethod} TRX ${o.transactionId || 'N/A'} (${fmtPkr(o.totalPkr)})`).join('\n')
          : 'No unverified JazzCash/EasyPaisa payment proofs pending.'
      });
    } else {
      state.aiMessages.push({
        role: 'assistant',
        text: `Today Operations Snapshot:\n• Orders: ${rec.totalOrders} (${state.orders.filter((o) => o.status === 'new' || o.status === 'preparing').length} active in KDS)\n• Verified Paid Sales: ${fmtPkr(rec.paidTotalPkr)} | Unpaid: ${fmtPkr(rec.unpaidBalancePkr)}\n• COD Pending with Riders: ${fmtPkr(rec.codWithRiderPkr + rec.codSubmittedPkr)}\n• Expected Cash Drawer: ${fmtPkr(rec.expectedCashDrawerPkr)}`
      });
    }
    renderWorkspaceNow();
  };

  root.querySelectorAll('[data-ai-prompt]').forEach((b) => b.addEventListener('click', () => handleAiPrompt(b.dataset.aiPrompt)));
  root.querySelector('#formAiQuery')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('inpAiPrompt');
    if (inp?.value) handleAiPrompt(inp.value);
  });
  root.querySelector('#btnConfirmAiAction')?.addEventListener('click', async () => {
    const act = state.pendingAiAction;
    state.pendingAiAction = null;
    if (act) await act.run();
    renderWorkspaceNow();
  });
  root.querySelector('#btnCancelAiAction')?.addEventListener('click', () => {
    state.pendingAiAction = null;
    renderWorkspaceNow();
  });

  // ---- SETTINGS ----
  root.querySelector('#formSettings')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const width = $('setPaperWidth')?.value === '80' ? '80' : '58';
    const nextSettings = {
      restaurantName: $('setName')?.value.trim() || DEFAULT_SETTINGS.restaurantName,
      urduName: $('setUrduName')?.value.trim() || DEFAULT_SETTINGS.urduName,
      phone: $('setPhone')?.value.trim() || DEFAULT_SETTINGS.phone,
      businessHours: $('setHours')?.value.trim() || DEFAULT_SETTINGS.businessHours,
      address: $('setAddress')?.value.trim() || DEFAULT_SETTINGS.address,
      defaultDeliveryFeePkr: toPkrInt($('setDeliveryFee')?.value || 0),
      taxPercent: Number($('setTaxPercent')?.value) || 0,
      paperWidthPreset: width,
      paperChars: PAPER_PRESETS[width].chars,
      printerEngine: $('setPrinterEngine')?.value || 'browser_print',
      jazzCashNumber: $('setJazzCash')?.value.trim() || '',
      easyPaisaNumber: $('setEasyPaisa')?.value.trim() || '',
      customerAppUrl: $('setCustUrl')?.value.trim() || DEFAULT_CUSTOMER_WEBSITE_URL,
      autoPrintWebOrders: Boolean($('setAutoPrint')?.checked)
    };
    await dispatchMutation('SAVE_SETTINGS', 'default', nextSettings);
    $('storeHoursText').textContent = nextSettings.businessHours;
    showToast('Settings saved & synced');
  });
  root.querySelector('#btnResetLocalDemo')?.addEventListener('click', () => {
    const fresh = createSeedRestaurantData();
    saveLocalStore(fresh);
    hydrateFromLocalSnapshot(fresh);
    showToast('Local operational data reset to fresh seed');
    renderWorkspaceNow();
  });
}

// =========================================================
// BOOTSTRAP & AUTHENTICATION
// =========================================================
function bindShellControls() {
  $('btnOpenSidebar')?.addEventListener('click', () => {
    $('sidebarDrawer')?.classList.add('open');
    $('sidebarBackdrop')?.classList.remove('hidden');
  });
  $('btnCloseSidebar')?.addEventListener('click', () => {
    $('sidebarDrawer')?.classList.remove('open');
    $('sidebarBackdrop')?.classList.add('hidden');
  });
  $('sidebarBackdrop')?.addEventListener('click', () => {
    $('sidebarDrawer')?.classList.remove('open');
    $('sidebarBackdrop')?.classList.add('hidden');
  });
  $('btnCloseDrawer')?.addEventListener('click', () => {
    $('detailDrawerBackdrop')?.classList.add('hidden');
    state.drawerContext = null;
  });
  $('detailDrawerBackdrop')?.addEventListener('click', (e) => {
    if (e.target === $('detailDrawerBackdrop')) {
      $('detailDrawerBackdrop').classList.add('hidden');
      state.drawerContext = null;
    }
  });
  $('btnOpenSyncDrawer')?.addEventListener('click', openSyncDrawer);
  $('btnToggleTheme')?.addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
  $('btnToggleLang')?.addEventListener('click', () => applyLanguage(state.lang === 'ur' ? 'en' : 'ur'));
  $('btnTopRawBtTest')?.addEventListener('click', () => printViaEngine(getSampleOrder(), 'customer'));
  $('btnQuickNewOrder')?.addEventListener('click', () => switchView('pos'));
  document.querySelectorAll('#bottomMobileNav [data-nav]').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.nav)));

  $('btnSignOut')?.addEventListener('click', async () => {
    stopListeners();
    if (state.runtimeMode === 'firebase' && fb?.auth && fb?.authApi) {
      try { await fb.authApi.signOut(fb.auth); } catch (_) {}
    }
    state.runtimeMode = 'idle';
    $('appShell').classList.add('hidden');
    $('authGateOverlay').classList.remove('hidden');
  });

  $('btnEnterLocalMode')?.addEventListener('click', startLocalOperationalMode);

  window.addEventListener('online', async () => {
    if (!state.simulatedOffline && syncCoord) {
      await syncCoord.flushNow({ force: true });
      if (state.runtimeMode === 'firebase') startFirebaseListeners();
      updateSyncIndicators();
    }
  });
  window.addEventListener('offline', () => updateSyncIndicators());
  window.addEventListener('storage', (ev) => {
    if (ev.key === LOCAL_STORE_KEY && state.runtimeMode === 'local') {
      hydrateFromLocalSnapshot(loadLocalStore());
      syncCoord.reportSynced('orders');
      scheduleRender();
    }
  });
}

async function boot() {
  applyTheme(state.theme);
  applyLanguage(state.lang);
  initSyncCoordinator();
  bindShellControls();

  const params = new URLSearchParams(window.location.search);
  const autoLocal = params.get('autostart') === '1' || params.get('mode') === 'local';

  fb = await initFirebaseBundle({ needAuth: true });
  const infoEl = $('authRuntimeInfo');
  const errEl = $('authErrorBox');

  if (fb.available && fb.runtime) {
    if (fb.runtime.source === 'applet_config') {
      infoEl.textContent = `Firebase ready: ${fb.runtime.config.projectId} (Live Firestore Sync)`;
    } else if (fb.runtime.useEmulator) {
      infoEl.textContent = `Firebase Emulator mode: ${fb.runtime.config.projectId}`;
    } else {
      infoEl.textContent = `New "Dera Restaurant" Firebase project not yet provisioned — Local Operational Terminal is ready now, or sign in with your authorized Admin Google account.`;
    }

    // Bind Google Sign-In
    $('btnGoogleLogin')?.addEventListener('click', async () => {
      errEl?.classList.add('hidden');
      try {
        const provider = new fb.authApi.GoogleAuthProvider();
        await fb.authApi.signInWithPopup(fb.auth, provider);
      } catch (err) {
        if (errEl) {
          errEl.textContent = `Google Sign-In failed: ${err.message || err}`;
          errEl.classList.remove('hidden');
        }
      }
    });

    // Listen to Firebase Auth state (only enters Firebase mode when signed in)
    fb.authApi.onAuthStateChanged(fb.auth, async (user) => {
      if (!user || state.runtimeMode === 'local') return;
      try {
        const conn = await testFirestoreConnection(fb.db, fb.fs);
        const { doc, getDoc, setDoc, serverTimestamp } = fb.fs;
        const adminRef = doc(fb.db, 'admins', user.uid);
        let snap = await getDoc(adminRef);

        // Fix: auto-bootstrap owner account on a fresh Firebase project
        if (!snap.exists() && isOwnerBootstrapEmail(user.email)) {
          await setDoc(adminRef, {
            uid: user.uid,
            name: user.displayName || 'Dera Shanwari Owner',
            email: user.email,
            role: 'owner',
            active: true,
            blocked: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
          snap = await getDoc(adminRef);
        }

        if (!snap.exists() || snap.data()?.blocked) {
          await fb.authApi.signOut(fb.auth);
          if (errEl) {
            errEl.textContent = 'Access denied: this Google account is not registered as an authorized Dera Shanwari Admin.';
            errEl.classList.remove('hidden');
          }
          return;
        }

        if (!conn.ok && conn.offline) {
          showToast('Firestore currently offline — serving cached data & queuing writes');
        }
        enterWorkspaceShell(user, snap.data(), 'firebase');
        startFirebaseListeners();
        await syncCoord.flushNow({ force: false });
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `admins/${user.uid}`, fb.auth);
        if (errEl) {
          errEl.textContent = `Firebase verification failed: ${err.message || err}. You can still open Local Operational Terminal below.`;
          errEl.classList.remove('hidden');
        }
      }
    });
  } else {
    infoEl.textContent = 'Offline / Firebase CDN unreachable — Local Operational Terminal is ready for full offline use.';
    const gBtn = $('btnGoogleLogin');
    if (gBtn) gBtn.disabled = true;
  }

  if (autoLocal) {
    startLocalOperationalMode();
  }
}

boot();
