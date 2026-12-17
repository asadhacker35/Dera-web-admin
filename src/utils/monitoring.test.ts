import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDepartmentSales,
  computeEcosystemSummary,
  computeWaiterStats,
  formatPkr,
  getBusinessDayStart,
  getOrderStage,
  getSourceApp,
  isValidEmailAddress,
} from './monitoring';
import { createDemoEcosystemData } from '../data/demoData';

test('formatPkr formats Pakistani Rupees cleanly', () => {
  assert.equal(formatPkr(0), 'Rs 0');
  assert.equal(formatPkr(2450), 'Rs 2,450');
  assert.equal(formatPkr(undefined), 'Rs 0');
});

test('isValidEmailAddress matches Firestore email ID validation', () => {
  assert.equal(isValidEmailAddress('Manager@Dera.pk'), true);
  assert.equal(isValidEmailAddress('bad-email'), false);
  assert.equal(isValidEmailAddress('a@b'), false);
});

test('getSourceApp and getOrderStage classify channels and stages accurately', () => {
  assert.equal(getSourceApp('counter_app'), 'counter');
  assert.equal(getSourceApp('pos_walkin'), 'counter');
  assert.equal(getSourceApp('waiter_app'), 'waiter');
  assert.equal(getSourceApp('customer_web'), 'customer_web');
  assert.equal(getSourceApp('whatsapp'), 'whatsapp');

  assert.equal(getOrderStage({ status: 'pending' }), 'new');
  assert.equal(getOrderStage({ status: 'preparing' }), 'preparing');
  assert.equal(getOrderStage({ status: 'ready' }), 'ready');
  assert.equal(getOrderStage({ status: 'dispatched' }), 'delivery');
  assert.equal(getOrderStage({ status: 'completed' }), 'completed');
  assert.equal(getOrderStage({ status: 'cancelled' }), 'cancelled');
});

test('getBusinessDayStart respects lastDayClosedAt when newer than scheduled close', () => {
  const now = Date.parse('2026-12-17T15:00:00Z');
  const closedAt = '2026-12-17T14:00:00Z';
  const start = getBusinessDayStart({ dailyClosingTime: '12:00', lastDayClosedAt: closedAt }, now);
  assert.equal(start, Date.parse(closedAt));
});

test('computeEcosystemSummary aggregates connected apps, COD, pipeline, and net sales', () => {
  const now = Date.now();
  const data = createDemoEcosystemData(now);
  const summary = computeEcosystemSummary(data, now);

  assert.ok(summary.salesTodayPkr > 0);
  assert.equal(summary.netAfterExpensesPkr, summary.salesTodayPkr - summary.expensesTodayPkr);
  assert.ok(summary.connectedApps.counter.onlineDevices >= 1);
  assert.ok(summary.connectedApps.waiter.ordersToday >= 1);
  assert.ok(summary.connectedApps.customer_web.ordersToday >= 1);
  assert.ok(summary.connectedApps.rider.onlineDevices >= 1);
  assert.ok(summary.codHeldPkr > 0);
  assert.equal(summary.pendingPaymentVerifications, 1);
  assert.equal(summary.failedPrintJobs, 1);
});

test('computeWaiterStats and computeDepartmentSales produce deterministic rollups', () => {
  const now = Date.now();
  const data = createDemoEcosystemData(now);
  const waiters = computeWaiterStats(data, now);
  assert.ok(waiters.length >= 2);
  assert.ok(waiters[0].salesTodayPkr >= waiters[1].salesTodayPkr);

  const summary = computeEcosystemSummary(data, now);
  const depts = computeDepartmentSales(data.orders, summary.cycleStartMs);
  assert.ok(depts.length >= 3);
  const shareSum = depts.reduce((acc, d) => acc + d.sharePercent, 0);
  assert.ok(shareSum >= 98 && shareSum <= 102);
});
