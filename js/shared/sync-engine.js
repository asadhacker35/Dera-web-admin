/* =========================================================
   DERA SHANWARI — REAL-TIME SYNC ENGINE & LOCAL SANDBOX STORE
   Fixes all multi-collection sync issues:
   - Per-collection health tracking (one healthy stream never hides
     errors from other streams)
   - Integrated DurableOfflineQueue with idempotency keys,
     reconcile-before-retry, and automatic flush on reconnect
   - Cross-schema Location Session compatibility adapter
   - Cross-tab BroadcastChannel + localStorage live sync for
     Local Operational Mode (zero risk to old Firebase data)
   ========================================================= */

import { DurableOfflineQueue } from './offline-queue.js';
import {
  SCHEMA_VERSION,
  normalizeOrder,
  normalizeTable,
  normalizeRider,
  normalizeAssignment,
  normalizeDailyDeal,
  normalizeLocationSession,
  toPkrInt,
  generateIdempotencyKey
} from './schema.js';

export const LOCAL_STORE_KEY = 'dera_shanwari_local_ecosystem_v2';
export const SYNC_BROADCAST_CHANNEL = 'dera_shanwari_sync_v2';

/**
 * Classifies Firestore/network errors into permanent vs transient retryable states.
 */
export function classifySyncError(err) {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || err || 'Unknown sync error');
  const lower = msg.toLowerCase();

  if (code === 'permission-denied' || lower.includes('missing or insufficient permissions')) {
    return { kind: 'permission', permanent: true, code: 'permission-denied', message: msg };
  }
  if (code === 'resource-exhausted' || lower.includes('quota exceeded')) {
    return { kind: 'quota', permanent: false, code: 'resource-exhausted', message: msg };
  }
  if (code === 'failed-precondition' || lower.includes('requires an index')) {
    return { kind: 'index', permanent: true, code: 'failed-precondition', message: msg };
  }
  if (
    code === 'unavailable' ||
    lower.includes('offline') ||
    lower.includes('network') ||
    lower.includes('failed to fetch') ||
    lower.includes('deadline-exceeded')
  ) {
    return { kind: 'network', permanent: false, code: code || 'unavailable', message: msg };
  }
  return { kind: 'unknown', permanent: false, code: code || 'unknown', message: msg };
}

/**
 * Cross-app compatible normalizer for `locationSharingSessions`.
 * Bridges `active`/`isActive`, `uid`/`ownerUid`, `displayName`/`ownerName`,
 * `role`/`ownerRole`, and `orderId`/`assignedOrderId`.
 */
export function normalizeLocationSessionCompat(id, raw = {}) {
  const base = normalizeLocationSession(id, {
    ...raw,
    uid: raw.uid ?? raw.ownerUid ?? '',
    role: raw.role ?? raw.ownerRole ?? 'customer',
    displayName: raw.displayName ?? raw.ownerName ?? '',
    orderId: raw.orderId ?? raw.assignedOrderId ?? '',
    active: raw.active !== undefined ? Boolean(raw.active) : Boolean(raw.isActive)
  });
  return {
    ...base,
    // Keep legacy aliases populated so every consumer reads consistent values
    isActive: base.active,
    ownerUid: base.uid,
    ownerName: base.displayName,
    ownerRole: base.role,
    assignedOrderId: base.orderId
  };
}

/**
 * Multi-collection Sync Coordinator with DurableOfflineQueue integration.
 * Prevents single-stream errors from being masked by other streams.
 */
export class SyncCoordinator {
  constructor({
    appId = 'dera_admin',
    collections = [],
    executor = null,
    reconciler = null,
    onStateChange = null,
    queueStore = null,
    isOnlineFn = null
  } = {}) {
    this.collections = new Map();
    collections.forEach((name) => {
      this.collections.set(name, {
        name,
        status: 'connecting', // connecting | synced | error
        error: '',
        errorKind: '',
        lastSyncAt: 0
      });
    });

    this.onStateChange = onStateChange;
    this.isOnlineFn = isOnlineFn || (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
    this.lastSyncAt = 0;
    this.queueStats = {
      total: 0,
      pendingCount: 0,
      failedCount: 0,
      syncedCount: 0,
      oldestPendingMs: 0,
      entries: []
    };

    this.queue = new DurableOfflineQueue({
      appId,
      store: queueStore || null,
      executor,
      reconciler,
      onChange: (stats) => {
        this.queueStats = stats;
        this._emit();
      }
    });
  }

  registerCollection(name) {
    if (!this.collections.has(name)) {
      this.collections.set(name, {
        name,
        status: 'connecting',
        error: '',
        errorKind: '',
        lastSyncAt: 0
      });
    }
  }

  reportSynced(name, now = Date.now()) {
    this.registerCollection(name);
    const entry = this.collections.get(name);
    entry.status = 'synced';
    entry.error = '';
    entry.errorKind = '';
    entry.lastSyncAt = now;
    this.lastSyncAt = Math.max(this.lastSyncAt, now);
    this._emit();
  }

  reportError(name, err) {
    this.registerCollection(name);
    const info = classifySyncError(err);
    const entry = this.collections.get(name);
    entry.status = 'error';
    entry.error = info.message;
    entry.errorKind = info.kind;
    this._emit();
    return info;
  }

  resetConnecting() {
    for (const entry of this.collections.values()) {
      if (entry.status === 'error') {
        entry.status = 'connecting';
        entry.error = '';
        entry.errorKind = '';
      }
    }
    this._emit();
  }

  async enqueueAndSync({ idempotencyKey, type, entityId = '', payload = {} }) {
    const key = idempotencyKey || generateIdempotencyKey(type || 'mut');
    const record = await this.queue.enqueue({
      idempotencyKey: key,
      type,
      entityId,
      payload,
      initialStatus: this.isOnlineFn() ? 'pending_sync' : 'local_only'
    });
    if (this.isOnlineFn() && this.queue.executor) {
      await this.queue.flush({ force: false });
    }
    return record;
  }

  async flushNow({ force = true } = {}) {
    if (!this.isOnlineFn()) {
      this._emit();
      return { processed: 0, synced: 0, failed: 0 };
    }
    return this.queue.flush({ force });
  }

  async retryEntry(idempotencyKey) {
    return this.queue.retryEntry(idempotencyKey);
  }

  async dismissEntry(idempotencyKey) {
    return this.queue.dismissEntry(idempotencyKey);
  }

  getSummary(now = Date.now()) {
    const online = this.isOnlineFn();
    const list = [...this.collections.values()];
    const totalCount = list.length;
    const syncedCount = list.filter((c) => c.status === 'synced').length;
    const failedCollections = list.filter((c) => c.status === 'error');
    const connectingCount = list.filter((c) => c.status === 'connecting').length;
    const staleMs = this.lastSyncAt ? Math.max(0, now - this.lastSyncAt) : 0;

    let overallStatus = 'synced';
    if (!online) {
      overallStatus = 'offline';
    } else if (failedCollections.length > 0 && syncedCount === 0) {
      overallStatus = 'error';
    } else if (failedCollections.length > 0 || this.queueStats.failedCount > 0) {
      overallStatus = 'degraded';
    } else if (this.queueStats.pendingCount > 0) {
      overallStatus = 'syncing';
    } else if (totalCount > 0 && syncedCount === 0 && connectingCount > 0) {
      overallStatus = 'connecting';
    }

    return {
      online,
      overallStatus,
      totalCount,
      syncedCount,
      connectingCount,
      failedCollections,
      lastSyncAt: this.lastSyncAt,
      staleMs,
      pendingWrites: this.queueStats.pendingCount,
      failedWrites: this.queueStats.failedCount,
      queueEntries: this.queueStats.entries
    };
  }

  _emit() {
    if (typeof this.onStateChange === 'function') {
      try {
        this.onStateChange(this.getSummary());
      } catch (_) {}
    }
  }
}

/**
 * Builds deterministic realistic seed data for Dera Shanwari Restaurant
 * used in Local Operational Mode (never touches production Firebase).
 */
export function createSeedRestaurantData(nowInput = Date.now()) {
  const now = Number(nowInput);
  const ago = (mins) => new Date(now - mins * 60000).toISOString();

  const menuItems = [
    {
      id: 'item_mutton_karahi',
      name: 'Mutton Shanwari Karahi',
      categoryName: 'Mutton Karahi',
      department: 'pakistani',
      kitchenStation: 'pakistani',
      description: 'Traditional Peshawari salted mutton karahi cooked in fresh tomatoes & green chilies',
      pricePkr: 3600,
      variants: [
        { variantId: 'var_full', id: 'var_full', name: 'Full (1 kg)', pricePkr: 3600, available: true, isDefault: true },
        { variantId: 'var_half', id: 'var_half', name: 'Half (500 g)', pricePkr: 1900, available: true }
      ],
      available: true,
      onlineVisible: true,
      schemaVersion: SCHEMA_VERSION
    },
    {
      id: 'item_chicken_karahi',
      name: 'Chicken Shanwari Karahi',
      categoryName: 'Chicken Karahi',
      department: 'pakistani',
      kitchenStation: 'pakistani',
      description: 'Charcoal-finished chicken karahi with ginger juliennes',
      pricePkr: 2100,
      variants: [
        { variantId: 'var_full', id: 'var_full', name: 'Full (1 kg)', pricePkr: 2100, available: true, isDefault: true },
        { variantId: 'var_half', id: 'var_half', name: 'Half (500 g)', pricePkr: 1150, available: true }
      ],
      available: true,
      onlineVisible: true,
      schemaVersion: SCHEMA_VERSION
    },
    {
      id: 'item_roghni_naan',
      name: 'Roghni Naan',
      categoryName: 'Naan-Roti',
      department: 'tandoor',
      kitchenStation: 'tandoor',
      description: 'Sesame-glazed clay oven naan brushed with desi ghee',
      pricePkr: 90,
      variants: [],
      available: true,
      onlineVisible: true,
      schemaVersion: SCHEMA_VERSION
    },
    {
      id: 'item_sada_roti',
      name: 'Tandoori Roti',
      categoryName: 'Naan-Roti',
      department: 'tandoor',
      kitchenStation: 'tandoor',
      description: 'Fresh whole-wheat clay tandoor roti',
      pricePkr: 35,
      variants: [],
      available: true,
      onlineVisible: true,
      schemaVersion: SCHEMA_VERSION
    },
    {
      id: 'item_malai_boti',
      name: 'Chicken Malai Boti',
      categoryName: 'Bar B Q',
      department: 'bbq',
      kitchenStation: 'bbq',
      description: 'Cream-marinated boneless chicken skewers grilled over live charcoal',
      pricePkr: 950,
      variants: [
        { variantId: 'var_full', id: 'var_full', name: 'Full (10 pcs)', pricePkr: 950, available: true, isDefault: true },
        { variantId: 'var_half', id: 'var_half', name: 'Half (5 pcs)', pricePkr: 520, available: true }
      ],
      available: true,
      onlineVisible: true,
      schemaVersion: SCHEMA_VERSION
    },
    {
      id: 'item_seekh_kabab',
      name: 'Beef Seekh Kabab (4 pcs)',
      categoryName: 'Bar B Q',
      department: 'bbq',
      kitchenStation: 'bbq',
      description: 'Spiced minced beef skewers served with mint raita',
      pricePkr: 680,
      variants: [],
      available: true,
      onlineVisible: true,
      schemaVersion: SCHEMA_VERSION
    },
    {
      id: 'item_zinger_burger',
      name: 'Crispy Zinger Burger',
      categoryName: 'Burgers',
      department: 'fast_food',
      kitchenStation: 'fast_food',
      description: 'Crunchy thigh fillet, cheddar slice, garlic mayo & fries',
      pricePkr: 550,
      variants: [],
      available: true,
      onlineVisible: true,
      schemaVersion: SCHEMA_VERSION
    },
    {
      id: 'item_crown_pizza',
      name: 'Dera Special Crown Crust Pizza',
      categoryName: 'Special Pizza',
      department: 'fast_food',
      kitchenStation: 'fast_food',
      description: 'Tikka chunks, seekh kabab stuffed crust, olives & mozzarella',
      pricePkr: 1650,
      variants: [
        { variantId: 'var_med', id: 'var_med', name: 'Medium (10")', pricePkr: 1150, available: true },
        { variantId: 'var_lrg', id: 'var_lrg', name: 'Large (13")', pricePkr: 1650, available: true, isDefault: true }
      ],
      available: true,
      onlineVisible: true,
      schemaVersion: SCHEMA_VERSION
    },
    {
      id: 'item_fresh_lime',
      name: 'Mint Margarita',
      categoryName: 'Drinks',
      department: 'fast_food',
      kitchenStation: 'fast_food',
      description: 'Chilled crushed mint & fresh lime cooler',
      pricePkr: 220,
      variants: [],
      available: true,
      onlineVisible: true,
      schemaVersion: SCHEMA_VERSION
    }
  ];

  const dailyDeals = [
    normalizeDailyDeal('deal_family_karahi', {
      title: 'Family Shanwari Karahi Feast',
      description: '1 kg Chicken Shanwari Karahi + 4 Roghni Naan + 1.5L Cold Drink + Mint Raita',
      portionDetails: 'Serves 4-5 Guests',
      originalPricePkr: 2780,
      dealPricePkr: 2350,
      isActive: true,
      onlineAvailable: true,
      availableStock: 25,
      createdAt: ago(180),
      updatedAt: ago(60)
    }),
    normalizeDailyDeal('deal_bbq_night', {
      title: 'Charcoal BBQ Platter',
      description: 'Half Malai Boti + 4 Beef Seekh Kabab + 2 Roghni Naan + Salad',
      portionDetails: 'Serves 2-3 Guests',
      originalPricePkr: 1500,
      dealPricePkr: 1290,
      isActive: true,
      onlineAvailable: true,
      availableStock: 18,
      createdAt: ago(120),
      updatedAt: ago(45)
    })
  ];

  const tables = Array.from({ length: 10 }, (_, i) => {
    const id = `table_${i + 1}`;
    const isT2 = i === 1;
    const isT5 = i === 4;
    return normalizeTable(id, {
      id,
      tableId: id,
      code: `T${i + 1}`,
      label: `Table ${i + 1}`,
      zone: i < 6 ? 'Hall' : i < 8 ? '2nd Floor' : 'VIP Family',
      capacity: i >= 8 ? 8 : i === 4 || i === 5 ? 6 : 4,
      isActive: true,
      status: isT2 ? 'occupied' : isT5 ? 'reserved' : 'available',
      activeOrderId: isT2 ? 'ord_ds_1001' : '',
      guestCount: isT2 ? 4 : 0,
      occupiedAt: isT2 ? ago(18) : '',
      updatedAt: ago(10)
    });
  });

  const orders = [
    normalizeOrder('ord_ds_1001', {
      orderNumber: 'DS-1001',
      channel: 'waiter_app',
      orderType: 'dine_in',
      status: 'preparing',
      paymentStatus: 'unpaid',
      paymentMethod: 'Cash',
      tableId: 'table_2',
      tableLabel: 'Table 2',
      guestCount: 4,
      customerName: 'Table 2 — Family Dine-In',
      serverName: 'Bilal Waiter',
      items: [
        { itemId: 'item_mutton_karahi', name: 'Mutton Shanwari Karahi', variantId: 'var_full', variantName: 'Full (1 kg)', unitPricePkr: 3600, quantity: 1 },
        { itemId: 'item_roghni_naan', name: 'Roghni Naan', unitPricePkr: 90, quantity: 4, notes: 'Fresh & crisp' },
        { itemId: 'item_fresh_lime', name: 'Mint Margarita', unitPricePkr: 220, quantity: 2 }
      ],
      subtotalPkr: 4400,
      totalPkr: 4400,
      paidPkr: 0,
      balancePkr: 4400,
      createdAt: ago(18),
      updatedAt: ago(12),
      schemaVersion: SCHEMA_VERSION
    }),
    normalizeOrder('ord_ds_1002', {
      orderNumber: 'DS-1002',
      channel: 'customer_web',
      orderType: 'delivery',
      status: 'new',
      paymentStatus: 'unpaid',
      paymentMethod: 'JazzCash',
      paymentVerificationStatus: 'pending_review',
      transactionId: 'JC-982341077',
      customerName: 'Ayesha Tariq',
      customerPhone: '0301-4455821',
      deliveryAddress: 'House 19, Street 4, Model Town, Mandi Bahauddin',
      note: 'Ring bell at main gate',
      items: [
        { itemId: 'item_crown_pizza', name: 'Dera Special Crown Crust Pizza', variantId: 'var_lrg', variantName: 'Large (13")', unitPricePkr: 1650, quantity: 1 },
        { itemId: 'item_zinger_burger', name: 'Crispy Zinger Burger', unitPricePkr: 550, quantity: 2 }
      ],
      subtotalPkr: 2750,
      deliveryFeePkr: 50,
      totalPkr: 2800,
      paidPkr: 0,
      balancePkr: 2800,
      createdAt: ago(6),
      updatedAt: ago(6),
      schemaVersion: SCHEMA_VERSION
    }),
    normalizeOrder('ord_ds_1003', {
      orderNumber: 'DS-1003',
      channel: 'counter_pos',
      orderType: 'takeaway',
      status: 'ready',
      paymentStatus: 'paid',
      paymentMethod: 'Cash',
      customerName: 'Kamran Raza',
      customerPhone: '0345-8821900',
      items: [
        { itemId: 'item_malai_boti', name: 'Chicken Malai Boti', variantId: 'var_full', variantName: 'Full (10 pcs)', unitPricePkr: 950, quantity: 1 },
        { itemId: 'item_seekh_kabab', name: 'Beef Seekh Kabab (4 pcs)', unitPricePkr: 680, quantity: 1 },
        { itemId: 'item_sada_roti', name: 'Tandoori Roti', unitPricePkr: 35, quantity: 4 }
      ],
      subtotalPkr: 1770,
      totalPkr: 1770,
      paidPkr: 1770,
      balancePkr: 0,
      createdAt: ago(28),
      updatedAt: ago(4),
      schemaVersion: SCHEMA_VERSION
    }),
    normalizeOrder('ord_ds_1004', {
      orderNumber: 'DS-1004',
      channel: 'whatsapp',
      orderType: 'delivery',
      status: 'delivered',
      paymentStatus: 'unpaid',
      paymentMethod: 'Cash',
      cashHandoverStatus: 'submitted_by_rider',
      customerName: 'Usman Farooq',
      customerPhone: '0321-7765120',
      deliveryAddress: 'Shop 8, Main Bazar Seeray',
      riderId: 'rider_usman_01',
      riderName: 'Usman Ali',
      riderPhone: '0312-6654321',
      items: [
        { itemId: 'item_chicken_karahi', name: 'Chicken Shanwari Karahi', variantId: 'var_full', variantName: 'Full (1 kg)', unitPricePkr: 2100, quantity: 1 },
        { itemId: 'item_roghni_naan', name: 'Roghni Naan', unitPricePkr: 90, quantity: 5 }
      ],
      subtotalPkr: 2550,
      deliveryFeePkr: 50,
      totalPkr: 2600,
      paidPkr: 0,
      balancePkr: 2600,
      createdAt: ago(55),
      updatedAt: ago(9),
      schemaVersion: SCHEMA_VERSION
    })
  ];

  const riders = [
    normalizeRider('rider_usman_01', {
      uid: 'rider_usman_01',
      name: 'Usman Ali',
      phone: '0312-6654321',
      email: 'usman.rider@derashanwari.pk',
      bike: 'Honda CD-70 (MBD-4421)',
      approvalStatus: 'approved',
      isOnline: true,
      dutyStatus: 'available',
      lastLat: 32.5861,
      lastLng: 73.4917,
      lastSeenAt: ago(2),
      createdAt: ago(14400)
    }),
    normalizeRider('rider_hamza_02', {
      uid: 'rider_hamza_02',
      name: 'Hamza Shah',
      phone: '0305-9911420',
      email: 'hamza.rider@derashanwari.pk',
      bike: 'Honda CG-125 (MBD-9182)',
      approvalStatus: 'approved',
      isOnline: true,
      dutyStatus: 'available',
      lastLat: 32.5892,
      lastLng: 73.4964,
      lastSeenAt: ago(5),
      createdAt: ago(10080)
    })
  ];

  const assignments = [
    normalizeAssignment('asgn_1004', {
      orderId: 'ord_ds_1004',
      orderNumber: 'DS-1004',
      riderId: 'rider_usman_01',
      riderName: 'Usman Ali',
      riderPhone: '0312-6654321',
      customerName: 'Usman Farooq',
      customerPhone: '0321-7765120',
      deliveryAddress: 'Shop 8, Main Bazar Seeray',
      paymentMethod: 'Cash',
      paymentStatus: 'unpaid',
      totalPkr: 2600,
      cashDuePkr: 2600,
      cashCollectedPkr: 2600,
      status: 'delivered',
      cashHandoverStatus: 'submitted_by_rider',
      assignedAt: ago(45),
      deliveredAt: ago(10),
      submittedAt: ago(9),
      updatedAt: ago(9)
    })
  ];

  const waiters = [
    {
      id: 'staff_counter_01',
      uid: 'staff_counter_01',
      name: 'Saad Counter',
      email: 'counter@derashanwari.pk',
      phone: '0343-1100221',
      role: 'counter',
      status: 'approved',
      approvalStatus: 'approved',
      isOnline: true,
      shift: 'Morning / Evening (12 PM - 10 PM)',
      permissions: { canSettleTable: true, canReleaseTable: true },
      createdAt: ago(20000),
      updatedAt: ago(3)
    },
    {
      id: 'staff_waiter_01',
      uid: 'staff_waiter_01',
      name: 'Bilal Waiter',
      email: 'bilal.waiter@derashanwari.pk',
      phone: '0308-2211445',
      role: 'waiter',
      status: 'approved',
      approvalStatus: 'approved',
      isOnline: true,
      shift: 'Evening (04 PM - 02 AM)',
      permissions: { canSettleTable: false, canReleaseTable: false },
      createdAt: ago(15000),
      updatedAt: ago(4)
    }
  ];

  const adminsList = [
    {
      id: 'owner_local_admin',
      uid: 'owner_local_admin',
      name: 'Dera Shanwari Owner',
      email: 'derashanwarirestaurantfastfood@gmail.com',
      phone: '0343-0100786',
      role: 'owner',
      active: true,
      blocked: false,
      createdAt: ago(43200),
      updatedAt: ago(1)
    }
  ];

  const inventory = [
    { id: 'inv_mutton', name: 'Fresh Mutton (Bakray ka Gosht)', category: 'Meat', unit: 'kg', stockQty: 24, reorderLevel: 10, unitCostPkr: 2100, wastageQty: 0, updatedAt: ago(90) },
    { id: 'inv_chicken', name: 'Broiler Chicken Dressed', category: 'Meat', unit: 'kg', stockQty: 38, reorderLevel: 15, unitCostPkr: 620, wastageQty: 1, updatedAt: ago(90) },
    { id: 'inv_flour', name: 'Fine Maida & Chakki Atta', category: 'Tandoor', unit: 'kg', stockQty: 65, reorderLevel: 25, unitCostPkr: 145, wastageQty: 0, updatedAt: ago(120) },
    { id: 'inv_oil', name: 'Cooking Oil / Ghee', category: 'Kitchen', unit: 'L', stockQty: 14, reorderLevel: 18, unitCostPkr: 540, wastageQty: 0, updatedAt: ago(60) },
    { id: 'inv_cheese', name: 'Mozzarella Pizza Cheese', category: 'Fast Food', unit: 'kg', stockQty: 6, reorderLevel: 8, unitCostPkr: 1850, wastageQty: 0, updatedAt: ago(45) }
  ];

  const expenses = [
    { id: 'exp_seed_1', title: 'Fresh Tomatoes, Ginger & Green Chilies (Mandi)', amountPkr: 3400, recordedByUid: 'owner_local_admin', createdAt: ago(150) },
    { id: 'exp_seed_2', title: 'Tandoor Coal & Gas Cylinder Refill', amountPkr: 4800, recordedByUid: 'owner_local_admin', createdAt: ago(110) }
  ];

  const auditEvents = [
    {
      id: 'aud_seed_1',
      actionType: 'SETTINGS_UPDATED',
      actorUid: 'owner_local_admin',
      actorName: 'Dera Shanwari Owner',
      actorRole: 'owner',
      targetCollection: 'restaurantSettings',
      targetId: 'default',
      summary: 'Initialized Dera Shanwari operational terminal & sync engine',
      clientTimestamp: ago(30)
    }
  ];

  return {
    orders,
    menuItems,
    dailyDeals,
    tables,
    waiters,
    riders,
    assignments,
    riderSos: [],
    adminsList,
    expenses,
    inventory,
    auditEvents,
    accountAuditLogs: [],
    usersList: [],
    customersList: [
      {
        id: 'cust_03014455821',
        uid: 'cust_03014455821',
        displayName: 'Ayesha Tariq',
        phone: '0301-4455821',
        defaultAddress: 'House 19, Street 4, Model Town, Mandi Bahauddin',
        totalCompletedOrders: 3,
        status: 'active',
        createdAt: ago(4320),
        lastOrderAt: ago(6)
      },
      {
        id: 'cust_03217765120',
        uid: 'cust_03217765120',
        displayName: 'Usman Farooq',
        phone: '0321-7765120',
        defaultAddress: 'Shop 8, Main Bazar Seeray',
        totalCompletedOrders: 5,
        status: 'active',
        createdAt: ago(7200),
        lastOrderAt: ago(55)
      }
    ],
    customerAddresses: [],
    locationSessions: [
      normalizeLocationSessionCompat('loc_rider_usman', {
        uid: 'rider_usman_01',
        displayName: 'Usman Ali',
        role: 'rider',
        orderId: 'ord_ds_1004',
        active: true,
        lat: 32.5861,
        lng: 73.4917,
        updatedAt: ago(2)
      })
    ],
    staffActivities: []
  };
}

export function loadLocalStore(storage = null) {
  const storeApi = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (storeApi) {
    try {
      const raw = storeApi.getItem(LOCAL_STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.orders) && Array.isArray(parsed.menuItems)) {
          return parsed;
        }
      }
    } catch (_) {}
  }
  const seed = createSeedRestaurantData();
  saveLocalStore(seed, storeApi);
  return seed;
}

export function saveLocalStore(snapshot, storage = null) {
  const storeApi = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!storeApi) return false;
  try {
    storeApi.setItem(LOCAL_STORE_KEY, JSON.stringify(snapshot));
    return true;
  } catch (_) {
    return false;
  }
}

export function computeNextOrderNumber(orders = []) {
  let maxNum = 1000;
  for (const o of orders) {
    const m = String(o?.orderNumber || '').match(/(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `DS-${maxNum + 1}`;
}

export function applyInventoryDelta(items = [], itemId, deltaQty = 0, wastageDelta = 0) {
  return items.map((it) => {
    if (it.id !== itemId) return it;
    const nextStock = Math.max(0, Number(it.stockQty || 0) + Number(deltaQty || 0) - Math.max(0, Number(wastageDelta || 0)));
    const nextWaste = Math.max(0, Number(it.wastageQty || 0) + Math.max(0, Number(wastageDelta || 0)));
    return {
      ...it,
      stockQty: Math.round(nextStock * 100) / 100,
      wastageQty: Math.round(nextWaste * 100) / 100,
      updatedAt: new Date().toISOString()
    };
  });
}

export function buildOrderSummaryLine(items = []) {
  return (Array.isArray(items) ? items : [])
    .map((it) => `${it.quantity}x ${it.name}${it.variantName ? ` (${it.variantName})` : ''}`)
    .join(', ');
}

export function formatMoneyShort(amountPkr) {
  return `Rs ${toPkrInt(amountPkr).toLocaleString('en-PK')}`;
}
