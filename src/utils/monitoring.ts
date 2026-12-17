import type {
  DeviceSyncDoc,
  EcosystemData,
  OrderChannel,
  OrderDoc,
  RestaurantSettingsDoc,
} from '../types/restaurant';

export type OrderPipelineStage = 'new' | 'preparing' | 'ready' | 'delivery' | 'completed' | 'cancelled';
export type SourceAppKey = 'counter' | 'waiter' | 'customer_web' | 'whatsapp';

export interface ConnectedAppMetrics {
  key: 'counter' | 'waiter' | 'customer_web' | 'rider';
  onlineDevices: number;
  totalRegistered: number;
  ordersToday: number;
  salesTodayPkr: number;
  pendingAttention: number;
  lastActivityMs: number;
}

export interface WaiterPerformanceRow {
  key: string;
  name: string;
  email: string;
  phone: string;
  status: 'approved' | 'pending' | 'suspended' | 'active';
  activeTables: number;
  ordersToday: number;
  salesTodayPkr: number;
  lastSeenMs: number;
}

export interface DepartmentSalesRow {
  department: string;
  itemsSold: number;
  revenuePkr: number;
  sharePercent: number;
}

export interface EcosystemSummary {
  cycleStartMs: number;
  ordersTodayCount: number;
  cancelledTodayCount: number;
  salesTodayPkr: number;
  cashSalesPkr: number;
  digitalSalesPkr: number;
  expensesTodayPkr: number;
  netAfterExpensesPkr: number;
  codHeldPkr: number;
  pendingPaymentVerifications: number;
  failedPrintJobs: number;
  openSosCount: number;
  lowStockCount: number;
  occupiedTables: number;
  totalTables: number;
  pipeline: Record<'new' | 'preparing' | 'ready' | 'delivery' | 'completed', number>;
  connectedApps: {
    counter: ConnectedAppMetrics;
    waiter: ConnectedAppMetrics;
    customer_web: ConnectedAppMetrics;
    rider: ConnectedAppMetrics;
  };
}

export function toMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof value === 'object' && value !== null) {
    const maybe = value as { toDate?: () => Date; seconds?: number };
    if (typeof maybe.toDate === 'function') {
      const d = maybe.toDate();
      return d instanceof Date ? d.getTime() : 0;
    }
    if (typeof maybe.seconds === 'number') {
      return maybe.seconds * 1000;
    }
  }
  return 0;
}

export function formatPkr(amount: number | null | undefined): string {
  const safe = Number.isFinite(Number(amount)) ? Math.round(Number(amount)) : 0;
  return `Rs ${safe.toLocaleString('en-PK')}`;
}

export function formatRelativeTime(value: unknown, nowMs = Date.now(), lang: 'en' | 'ur' = 'en'): string {
  const ms = toMillis(value);
  if (!ms) return lang === 'ur' ? 'کوئی ریکارڈ نہیں' : 'No activity';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 60) return lang === 'ur' ? 'ابھی' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return lang === 'ur' ? `${diffMin} منٹ پہلے` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return lang === 'ur' ? `${diffHr} گھنٹے پہلے` : `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return lang === 'ur' ? `${diffDays} دن پہلے` : `${diffDays}d ago`;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const clean = normalizeEmail(email);
  return clean.length >= 5 && clean.length <= 200 && /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/.test(clean);
}

export function getSourceApp(channel: OrderChannel | string | undefined): SourceAppKey {
  if (channel === 'waiter_app') return 'waiter';
  if (channel === 'customer_web') return 'customer_web';
  if (channel === 'whatsapp' || channel === 'phone_call') return 'whatsapp';
  return 'counter';
}

export function getOrderStage(order: Pick<OrderDoc, 'status'>): OrderPipelineStage {
  switch (order.status) {
    case 'pending':
    case 'accepted':
      return 'new';
    case 'preparing':
      return 'preparing';
    case 'ready':
      return 'ready';
    case 'dispatched':
    case 'delivered':
      return 'delivery';
    case 'completed':
      return 'completed';
    case 'cancelled':
      return 'cancelled';
    default:
      return 'new';
  }
}

export function getBusinessDayStart(settings: Partial<RestaurantSettingsDoc>, nowMs = Date.now()): number {
  const lastClosed = toMillis(settings.lastDayClosedAt);
  const now = new Date(nowMs);
  const closingStr = settings.dailyClosingTime || '12:00';
  const [hourStr, minStr] = closingStr.split(':');
  const closeHour = Number.isFinite(Number(hourStr)) ? Number(hourStr) : 12;
  const closeMin = Number.isFinite(Number(minStr)) ? Number(minStr) : 0;

  const todayReset = new Date(now);
  todayReset.setHours(closeHour, closeMin, 0, 0);
  const scheduledStart =
    now.getTime() >= todayReset.getTime()
      ? todayReset.getTime()
      : todayReset.getTime() - 24 * 60 * 60 * 1000;

  if (lastClosed > scheduledStart && lastClosed <= nowMs) {
    return lastClosed;
  }
  return scheduledStart;
}

export function isDeviceFreshOnline(device: DeviceSyncDoc, nowMs = Date.now()): boolean {
  if (!device.isOnline) return false;
  const lastSeen = toMillis(device.lastSeenAt || device.lastSyncedAt);
  if (!lastSeen) return device.isOnline;
  // Consider active if heartbeat within 15 minutes
  return nowMs - lastSeen <= 15 * 60 * 1000;
}

export function isDigitalPayment(method?: string | null): boolean {
  const m = (method || '').toLowerCase();
  return m.includes('easypaisa') || m.includes('jazzcash') || m.includes('bank') || m.includes('card') || m.includes('online');
}

export function computeEcosystemSummary(data: EcosystemData, nowMs = Date.now()): EcosystemSummary {
  const cycleStartMs = getBusinessDayStart(data.settings, nowMs);
  const todayDateKey = new Date(nowMs).toISOString().slice(0, 10);

  const cycleOrders = data.orders.filter((o) => {
    const created = toMillis(o.createdAt);
    return created === 0 || created >= cycleStartMs;
  });

  const activeOrders = cycleOrders.filter((o) => o.status !== 'cancelled');
  const cancelledOrders = cycleOrders.filter((o) => o.status === 'cancelled');

  let salesTodayPkr = 0;
  let cashSalesPkr = 0;
  let digitalSalesPkr = 0;

  const pipeline: EcosystemSummary['pipeline'] = {
    new: 0,
    preparing: 0,
    ready: 0,
    delivery: 0,
    completed: 0,
  };

  let counterOrdersToday = 0;
  let counterSalesToday = 0;
  let counterLastMs = 0;

  let waiterOrdersToday = 0;
  let waiterSalesToday = 0;
  let waiterLastMs = 0;

  let webOrdersToday = 0;
  let webSalesToday = 0;
  let webLastMs = 0;

  let deliveryOrdersToday = 0;
  let deliverySalesToday = 0;
  let riderLastMs = 0;

  for (const order of activeOrders) {
    const amount = Number(order.totalPkr) || 0;
    salesTodayPkr += amount;
    if (isDigitalPayment(order.paymentMethod)) {
      digitalSalesPkr += amount;
    } else {
      cashSalesPkr += amount;
    }

    const stage = getOrderStage(order);
    if (stage !== 'cancelled') {
      pipeline[stage] += 1;
    }

    const createdMs = toMillis(order.updatedAt || order.createdAt);
    const src = getSourceApp(order.channel);
    if (src === 'counter') {
      counterOrdersToday += 1;
      counterSalesToday += amount;
      counterLastMs = Math.max(counterLastMs, createdMs);
    } else if (src === 'waiter') {
      waiterOrdersToday += 1;
      waiterSalesToday += amount;
      waiterLastMs = Math.max(waiterLastMs, createdMs);
    } else {
      webOrdersToday += 1;
      webSalesToday += amount;
      webLastMs = Math.max(webLastMs, createdMs);
    }

    if (order.orderType === 'delivery' || order.riderId) {
      deliveryOrdersToday += 1;
      deliverySalesToday += amount;
      riderLastMs = Math.max(riderLastMs, createdMs);
    }
  }

  const expensesTodayPkr = data.expenses
    .filter((e) => {
      const created = toMillis(e.createdAt);
      return e.dateKey === todayDateKey || (created > 0 && created >= cycleStartMs);
    })
    .reduce((sum, e) => sum + (Number(e.amountPkr) || 0), 0);

  const pendingPaymentVerifications = data.orders.filter(
    (o) => o.status !== 'cancelled' && o.paymentVerificationStatus === 'pending_verification',
  ).length;

  const failedPrintJobs = data.printJobs.filter((j) => j.status === 'failed').length;
  const openSosCount = data.riderSOS.filter((s) => s.status !== 'resolved').length;
  const lowStockCount = data.inventoryItems.filter(
    (item) => typeof item.minStock === 'number' && item.currentStock <= item.minStock,
  ).length;

  const codHeldPkr = data.riderAssignments
    .filter((a) => a.cashHandoverStatus === 'with_rider' || a.cashHandoverStatus === 'submitted_by_rider')
    .reduce((sum, a) => sum + (Number(a.collectedCashPkr ?? a.totalPkr) || 0), 0);

  const counterDevices = data.devices.filter((d) => d.appRole === 'counter');
  const counterOnline = counterDevices.filter((d) => isDeviceFreshOnline(d, nowMs)).length;
  for (const d of counterDevices) {
    counterLastMs = Math.max(counterLastMs, toMillis(d.lastSeenAt || d.lastSyncedAt));
  }

  const waiterDevices = data.devices.filter((d) => d.appRole === 'waiter');
  const waiterOnline = waiterDevices.filter((d) => isDeviceFreshOnline(d, nowMs)).length;
  for (const d of waiterDevices) {
    waiterLastMs = Math.max(waiterLastMs, toMillis(d.lastSeenAt || d.lastSyncedAt));
  }
  for (const w of data.waiters) {
    waiterLastMs = Math.max(waiterLastMs, toMillis(w.lastSeenAt || w.updatedAt));
  }

  const approvedWaiters = data.waiters.filter((w) => w.status === 'approved').length;
  const pendingWaiters = data.waiters.filter((w) => w.status === 'pending').length;

  const approvedRiders = data.riders.filter((r) => r.status === 'approved').length;
  const onlineRiders = data.riders.filter((r) => r.status === 'approved' && r.isOnline).length;
  const pendingCodHandovers = data.riderAssignments.filter(
    (a) => a.cashHandoverStatus === 'submitted_by_rider' || a.cashHandoverStatus === 'disputed',
  ).length;
  for (const r of data.riders) {
    riderLastMs = Math.max(riderLastMs, toMillis(r.lastSeenAt || r.updatedAt));
  }

  const counterAccounts = data.authorizedEmails.filter(
    (a) => a.role === 'counter' || a.role === 'cashier',
  ).length;

  const occupiedTables = data.tables.filter((t) => t.status === 'occupied').length;
  const totalTables = data.tables.length;

  return {
    cycleStartMs,
    ordersTodayCount: activeOrders.length,
    cancelledTodayCount: cancelledOrders.length,
    salesTodayPkr,
    cashSalesPkr,
    digitalSalesPkr,
    expensesTodayPkr,
    netAfterExpensesPkr: salesTodayPkr - expensesTodayPkr,
    codHeldPkr,
    pendingPaymentVerifications,
    failedPrintJobs,
    openSosCount,
    lowStockCount,
    occupiedTables,
    totalTables,
    pipeline,
    connectedApps: {
      counter: {
        key: 'counter',
        onlineDevices: counterOnline,
        totalRegistered: Math.max(counterDevices.length, counterAccounts),
        ordersToday: counterOrdersToday,
        salesTodayPkr: counterSalesToday,
        pendingAttention: failedPrintJobs + data.heldSales.length,
        lastActivityMs: counterLastMs,
      },
      waiter: {
        key: 'waiter',
        onlineDevices: waiterOnline,
        totalRegistered: Math.max(approvedWaiters, data.waiters.length),
        ordersToday: waiterOrdersToday,
        salesTodayPkr: waiterSalesToday,
        pendingAttention: pendingWaiters,
        lastActivityMs: waiterLastMs,
      },
      customer_web: {
        key: 'customer_web',
        onlineDevices: data.customers.filter((c) => c.websiteLoggedIn).length,
        totalRegistered: data.customers.length,
        ordersToday: webOrdersToday,
        salesTodayPkr: webSalesToday,
        pendingAttention: pendingPaymentVerifications,
        lastActivityMs: webLastMs,
      },
      rider: {
        key: 'rider',
        onlineDevices: onlineRiders,
        totalRegistered: Math.max(approvedRiders, data.riders.length),
        ordersToday: deliveryOrdersToday,
        salesTodayPkr: deliverySalesToday,
        pendingAttention: pendingCodHandovers + openSosCount,
        lastActivityMs: riderLastMs,
      },
    },
  };
}

export function computeWaiterStats(data: EcosystemData, nowMs = Date.now()): WaiterPerformanceRow[] {
  const cycleStartMs = getBusinessDayStart(data.settings, nowMs);
  const map = new Map<string, WaiterPerformanceRow>();

  for (const w of data.waiters) {
    const key = normalizeEmail(w.email || '') || w.name.trim().toLowerCase() || w.id;
    map.set(key, {
      key,
      name: w.name,
      email: w.email || '',
      phone: w.phone || '',
      status: w.status,
      activeTables: 0,
      ordersToday: 0,
      salesTodayPkr: 0,
      lastSeenMs: toMillis(w.lastSeenAt || w.updatedAt),
    });
  }

  for (const t of data.tables) {
    if (t.status === 'occupied' && t.serverName) {
      const targetName = t.serverName.trim().toLowerCase();
      let matched = [...map.values()].find(
        (r) => r.name.trim().toLowerCase() === targetName || r.email === targetName,
      );
      if (!matched) {
        matched = {
          key: targetName,
          name: t.serverName,
          email: '',
          phone: '',
          status: 'active',
          activeTables: 0,
          ordersToday: 0,
          salesTodayPkr: 0,
          lastSeenMs: toMillis(t.updatedAt),
        };
        map.set(targetName, matched);
      }
      matched.activeTables += 1;
    }
  }

  for (const order of data.orders) {
    if (order.status === 'cancelled') continue;
    const createdMs = toMillis(order.createdAt);
    if (createdMs > 0 && createdMs < cycleStartMs) continue;
    if (order.channel !== 'waiter_app' && !order.serverName) continue;

    const rawName = (order.serverName || order.createdBy || 'Waiter Staff').trim();
    const lookup = rawName.toLowerCase();
    let matched = [...map.values()].find(
      (r) => r.name.trim().toLowerCase() === lookup || r.email === lookup,
    );
    if (!matched) {
      matched = {
        key: lookup,
        name: rawName,
        email: rawName.includes('@') ? rawName : '',
        phone: '',
        status: 'active',
        activeTables: 0,
        ordersToday: 0,
        salesTodayPkr: 0,
        lastSeenMs: createdMs,
      };
      map.set(lookup, matched);
    }
    matched.ordersToday += 1;
    matched.salesTodayPkr += Number(order.totalPkr) || 0;
    matched.lastSeenMs = Math.max(matched.lastSeenMs, createdMs);
  }

  return [...map.values()].sort((a, b) => b.salesTodayPkr - a.salesTodayPkr || b.ordersToday - a.ordersToday);
}

export function computeDepartmentSales(orders: OrderDoc[], cycleStartMs: number): DepartmentSalesRow[] {
  const buckets = new Map<string, { itemsSold: number; revenuePkr: number }>();
  let totalRev = 0;

  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    const createdMs = toMillis(order.createdAt);
    if (createdMs > 0 && createdMs < cycleStartMs) continue;

    for (const item of order.items || []) {
      const dept = normalizeDepartmentName(item.department || item.prepStation || 'Pakistani Food');
      const qty = Number(item.quantity) || 1;
      const lineRev = Number(item.lineTotalPkr ?? item.unitPricePkr * qty) || 0;
      const prev = buckets.get(dept) || { itemsSold: 0, revenuePkr: 0 };
      prev.itemsSold += qty;
      prev.revenuePkr += lineRev;
      buckets.set(dept, prev);
      totalRev += lineRev;
    }
  }

  return [...buckets.entries()]
    .map(([department, val]) => ({
      department,
      itemsSold: val.itemsSold,
      revenuePkr: val.revenuePkr,
      sharePercent: totalRev > 0 ? Math.round((val.revenuePkr / totalRev) * 100) : 0,
    }))
    .sort((a, b) => b.revenuePkr - a.revenuePkr);
}

export function normalizeDepartmentName(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (s.includes('fast') || s.includes('burger') || s.includes('pizza') || s.includes('fries')) {
    return 'Fast Food';
  }
  if (s.includes('tandoor') || s.includes('roti') || s.includes('naan')) {
    return 'Tandoor';
  }
  if (s.includes('bbq') || s.includes('bar') || s.includes('grill') || s.includes('tikka') || s.includes('chai') || s.includes('drink')) {
    return 'Bar / BBQ';
  }
  return 'Pakistani Food';
}
