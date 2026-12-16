import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeOrderTotals,
  canTransitionOrder,
  reconcileFinancialReport,
  normalizeOrder
} from '../js/shared/schema.js';
import { DurableOfflineQueue } from '../js/shared/offline-queue.js';
import {
  SyncCoordinator,
  normalizeLocationSessionCompat,
  computeNextOrderNumber,
  applyInventoryDelta,
  createSeedRestaurantData
} from '../js/shared/sync-engine.js';
import {
  DEFAULT_PARCHI,
  renderReceiptPreviewText,
  PrintQueueManager
} from '../js/shared/printer.js';
import { renderOfflineQrSvg } from '../js/shared/qr.js';

function createMemoryQueueStore() {
  const map = new Map();
  return {
    async get(key) { return map.get(key) || null; },
    async getAll() { return [...map.values()]; },
    async put(rec) { map.set(rec.idempotencyKey, { ...rec }); },
    async delete(key) { map.delete(key); }
  };
}

test('schema: computeOrderTotals preserves variant prices and calculates tax/delivery/discount cleanly', () => {
  const res = computeOrderTotals({
    items: [
      { itemId: 'm1', name: 'Mutton Karahi', variantId: 'half', variantName: 'Half', unitPricePkr: 1900, quantity: 2 },
      { itemId: 'm2', name: 'Roghni Naan', unitPricePkr: 90, quantity: 4 }
    ],
    deliveryFeePkr: 100,
    discountPkr: 160,
    taxPercent: 0
  });
  assert.equal(res.subtotalPkr, 4160);
  assert.equal(res.totalPkr, 4100);
  assert.equal(res.items[0].variantName, 'Half');
  assert.equal(res.items[0].lineTotalPkr, 3800);
});

test('schema: canTransitionOrder enforces valid order lifecycle transitions', () => {
  assert.equal(canTransitionOrder('new', 'preparing'), true);
  assert.equal(canTransitionOrder('preparing', 'ready'), true);
  assert.equal(canTransitionOrder('ready', 'completed'), true);
  assert.equal(canTransitionOrder('completed', 'new'), false);
  assert.equal(canTransitionOrder('cancelled', 'preparing'), false);
});

test('schema: reconcileFinancialReport separates paid cash/digital, COD custody, and expected cash drawer', () => {
  const orders = [
    normalizeOrder('o1', { status: 'completed', paymentStatus: 'paid', paymentMethod: 'Cash', totalPkr: 2000, paidPkr: 2000 }),
    normalizeOrder('o2', { status: 'completed', paymentStatus: 'paid', paymentMethod: 'JazzCash', totalPkr: 1500, paidPkr: 1500 }),
    normalizeOrder('o3', { status: 'delivered', paymentStatus: 'unpaid', paymentMethod: 'Cash', totalPkr: 1200, paidPkr: 0 })
  ];
  const assignments = [
    { orderId: 'o3', cashDuePkr: 1200, cashCollectedPkr: 1200, cashHandoverStatus: 'submitted_by_rider' }
  ];
  const expenses = [{ amountPkr: 500 }];
  const rec = reconcileFinancialReport({ orders, expenses, assignments, openingCashPkr: 10000 });

  assert.equal(rec.paidTotalPkr, 3500);
  assert.equal(rec.cashPaidPkr, 2000);
  assert.equal(rec.digitalPaidPkr, 1500);
  assert.equal(rec.unpaidBalancePkr, 1200);
  assert.equal(rec.codSubmittedPkr, 1200);
  assert.equal(rec.expectedCashDrawerPkr, 11500);
  assert.equal(rec.netOperatingCashPkr, 3000);
});

test('sync-engine: SyncCoordinator isolates per-collection errors so healthy streams never mask failures', () => {
  const coord = new SyncCoordinator({
    collections: ['orders', 'tables', 'riderAssignments'],
    queueStore: createMemoryQueueStore(),
    isOnlineFn: () => true
  });
  coord.reportError('riderAssignments', { code: 'permission-denied', message: 'Missing or insufficient permissions' });
  coord.reportSynced('orders');
  coord.reportSynced('tables');

  const summary = coord.getSummary();
  assert.equal(summary.overallStatus, 'degraded');
  assert.equal(summary.syncedCount, 2);
  assert.equal(summary.failedCollections.length, 1);
  assert.equal(summary.failedCollections[0].name, 'riderAssignments');
  assert.equal(summary.failedCollections[0].errorKind, 'permission');
});

test('sync-engine: DurableOfflineQueue queues offline writes, prevents duplicates, and flushes cleanly on reconnect', async () => {
  let online = false;
  const executed = [];
  const coord = new SyncCoordinator({
    collections: ['orders'],
    queueStore: createMemoryQueueStore(),
    isOnlineFn: () => online,
    executor: async (entry) => {
      if (!online) throw new Error('offline');
      executed.push(entry.idempotencyKey);
    }
  });

  await coord.enqueueAndSync({ idempotencyKey: 'ord_key_1', type: 'CREATE_ORDER', entityId: 'o1', payload: { totalPkr: 900 } });
  // Duplicate idempotency key must not duplicate write
  await coord.enqueueAndSync({ idempotencyKey: 'ord_key_1', type: 'CREATE_ORDER', entityId: 'o1', payload: { totalPkr: 900 } });

  assert.equal(coord.getSummary().overallStatus, 'offline');
  assert.equal(coord.getSummary().pendingWrites, 1);
  assert.equal(executed.length, 0);

  online = true;
  const res = await coord.flushNow({ force: true });
  assert.equal(res.synced, 1);
  assert.equal(executed.length, 1);
  assert.equal(coord.getSummary().pendingWrites, 0);
});

test('offline-queue: reconcile-before-retry marks already-written server mutations synced without duplicating', async () => {
  let execCalls = 0;
  const q = new DurableOfflineQueue({
    store: createMemoryQueueStore(),
    reconciler: async (entry) => entry.idempotencyKey === 'already_on_server',
    executor: async () => {
      execCalls += 1;
      throw new Error('deadline-exceeded');
    }
  });
  await q.enqueue({ idempotencyKey: 'already_on_server', type: 'CREATE_ORDER', payload: {} });
  // Attempt 1 times out after server actually committed
  const first = await q.flush({ force: true });
  assert.equal(first.synced, 0);
  assert.equal(execCalls, 1);
  // Attempt 2 reconciles before retrying and skips duplicate execution
  const second = await q.flush({ force: true });
  assert.equal(second.synced, 1);
  assert.equal(execCalls, 1);
});

test('sync-engine: normalizeLocationSessionCompat bridges legacy ownerUid/isActive and canonical uid/active fields', () => {
  const fromLegacy = normalizeLocationSessionCompat('loc1', {
    ownerUid: 'rider_1',
    ownerName: 'Usman Ali',
    ownerRole: 'rider',
    assignedOrderId: 'ord_99',
    isActive: true,
    lat: 32.58,
    lng: 73.49
  });
  assert.equal(fromLegacy.active, true);
  assert.equal(fromLegacy.isActive, true);
  assert.equal(fromLegacy.uid, 'rider_1');
  assert.equal(fromLegacy.ownerUid, 'rider_1');
  assert.equal(fromLegacy.displayName, 'Usman Ali');
  assert.equal(fromLegacy.orderId, 'ord_99');
});

test('sync-engine: computeNextOrderNumber and applyInventoryDelta compute exact transitions', () => {
  const seed = createSeedRestaurantData();
  assert.equal(computeNextOrderNumber(seed.orders), 'DS-1005');

  const updated = applyInventoryDelta(seed.inventory, 'inv_mutton', -4, 1);
  const mutton = updated.find((i) => i.id === 'inv_mutton');
  assert.equal(mutton.stockQty, 19);
  assert.equal(mutton.wastageQty, 1);
});

test('printer & qr: 58mm/80mm thermal formatter, PrintQueueManager retry, and deterministic offline SVG QR', () => {
  const order = createSeedRestaurantData().orders[0];
  const txt58 = renderReceiptPreviewText(order, DEFAULT_PARCHI, { paperChars: 32, restaurantName: 'Dera Shanwari' }, 'customer');
  const txtKot = renderReceiptPreviewText(order, DEFAULT_PARCHI, { paperChars: 42, restaurantName: 'Dera Shanwari' }, 'kitchen');
  assert.match(txt58, /DS-1001/);
  assert.match(txt58, /TOTAL/);
  assert.match(txtKot, /KITCHEN TOKEN/);

  const pq = new PrintQueueManager();
  const job = pq.enqueue({ order, parchi: DEFAULT_PARCHI, settings: { paperChars: 32 }, slipType: 'customer' });
  pq.markFailed(job.id, 'Paper out');
  assert.equal(pq.getAll()[0].status, 'failed');
  pq.markPrinted(job.id);
  assert.equal(pq.getAll()[0].status, 'printed');
  assert.equal(pq.getAll()[0].attempts, 2);

  const svgA = renderOfflineQrSvg('https://derashanwari.pk/?table=table_1', { size: 120 });
  const svgB = renderOfflineQrSvg('https://derashanwari.pk/?table=table_1', 120);
  assert.equal(svgA, svgB);
  assert.equal(svgA.includes('NaN'), false);
  assert.match(svgA, /^<svg /);
  assert.match(svgA, /<rect /);
});
