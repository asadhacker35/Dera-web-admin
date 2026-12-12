import React, {useEffect, useMemo, useState} from 'react';
import {AlertTriangle, Bell, CheckCircle2, Clock, Printer, RefreshCw} from 'lucide-react';
import {useAdminData} from '../context/AdminDataContext';
import {downloadPrintBridgeScript} from '../lib/apiClient';
import {formatKarachiTime, toSafeDate} from '../lib/format';
import {checkLocalPrintBridge, formatReceiptText, sendToLocalPrintBridge, triggerSystemPrintWindow} from '../lib/printer';
import type {OrderRecord, PrintJob} from '../types';

export const KdsAndPrintView: React.FC = () => {
  const {user, orders, printJobs, settings, safeSetDoc, safeUpdateDoc, dismissKitchenAlarm, pushToast} = useAdminData();
  const [now, setNow] = useState(() => Date.now());
  const [bridgeStatus, setBridgeStatus] = useState<{checked: boolean; online: boolean; printer?: string; error?: string}>({
    checked: false,
    online: false,
  });

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const kitchenOrders = useMemo(
    () =>
      orders.filter((o) =>
        ['pending', 'accepted', 'preparing', 'ready'].includes(o.status),
      ),
    [orders],
  );

  const checkBridge = async () => {
    const res = await checkLocalPrintBridge(settings.localBridgeUrl);
    setBridgeStatus({checked: true, ...res});
  };

  const requestBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') {
      pushToast('warning', 'Browser notifications are not supported on this device.');
      return;
    }
    const perm = await Notification.requestPermission();
    pushToast(perm === 'granted' ? 'success' : 'warning', `Notification permission: ${perm}`);
  };

  const handleStartPreparing = async (order: OrderRecord) => {
    const nowIso = new Date().toISOString();
    await safeUpdateDoc('orders', order.id, {
      status: 'preparing',
      preparationStartedAt: order.preparationStartedAt || nowIso,
      preparationTargetMinutes: settings.prepTargetMinutes || 20,
      updatedAt: nowIso,
    });
    await safeSetDoc(`orders/${order.id}/events`, `evt_${Date.now()}`, {
      action: 'kds_start_preparing',
      fromStatus: order.status,
      toStatus: 'preparing',
      actorEmail: user?.email || 'kitchen',
      createdAt: nowIso,
    });
  };

  const handleMarkReady = async (order: OrderRecord) => {
    const nowIso = new Date().toISOString();
    await safeUpdateDoc('orders', order.id, {
      status: 'ready',
      readyAt: nowIso,
      updatedAt: nowIso,
    });
    dismissKitchenAlarm(order.id);
    await safeSetDoc(`orders/${order.id}/events`, `evt_${Date.now()}`, {
      action: 'kds_ready',
      fromStatus: order.status,
      toStatus: 'ready',
      actorEmail: user?.email || 'kitchen',
      createdAt: nowIso,
    });
    pushToast('success', `${order.orderNumber} marked Ready!`);
  };

  const handleReprintKitchenTicket = async (order: OrderRecord) => {
    const text = formatReceiptText(order, settings, 'kitchen_ticket', true);
    const jobId = `pj_${order.id}_kot_${Date.now()}`;
    const job: PrintJob = {
      id: jobId,
      idempotencyKey: `${order.id}:kot:${Date.now()}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      jobType: 'kitchen_ticket',
      paperWidth: settings.printerPaperWidth || '80mm',
      printerTarget: 'POS80 Printer USB',
      status: 'queued',
      isDuplicate: true,
      payloadText: text,
      attempts: 0,
      createdAt: new Date().toISOString(),
    };
    await safeSetDoc('printJobs', jobId, job as unknown as Record<string, unknown>);
    triggerSystemPrintWindow(text, settings.printerPaperWidth || '80mm', `${order.orderNumber}-KOT`);
  };

  const retryPrintJob = async (job: PrintJob) => {
    if (settings.localBridgeUrl) {
      const res = await sendToLocalPrintBridge(settings.localBridgeUrl, job.id, job.payloadText);
      if (res.ok) {
        await safeUpdateDoc('printJobs', job.id, {status: 'printed', attempts: job.attempts + 1});
        pushToast('success', `Printed ${job.orderNumber}.`);
        return;
      }
      await safeUpdateDoc('printJobs', job.id, {
        status: 'failed',
        attempts: job.attempts + 1,
        lastError: res.error || 'Bridge offline',
      });
    }
    triggerSystemPrintWindow(job.payloadText, job.paperWidth, job.orderNumber);
  };

  const targetMinutes = settings.prepTargetMinutes || 20;

  return (
    <div className="space-y-6">
      {/* Top KDS Controls & Browser Alarm Limitation Notice */}
      <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Clock className="w-4 h-4 text-cyan-300" />
            <span>Kitchen Queue ({kitchenOrders.length}) · {targetMinutes}-Min Target Timer</span>
          </h2>
          <p className="text-xs text-slate-400">
            Timers are calculated from server timestamp (preparationStartedAt) and survive page refreshes. Keep this tab active and unmuted for audible alarms.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={requestBrowserNotifications}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5 text-cyan-300" />
            <span>Enable Desktop Alerts</span>
          </button>
          <button
            type="button"
            onClick={checkBridge}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-cyan-300" />
            <span>
              {bridgeStatus.checked
                ? bridgeStatus.online
                  ? `Bridge Online (${bridgeStatus.printer})`
                  : 'Bridge Offline'
                : 'Check USB Print Bridge'}
            </span>
          </button>
        </div>
      </div>

      {/* Kitchen Cards Grid */}
      {kitchenOrders.length === 0 ? (
        <div className="glass-panel rounded-2xl py-14 text-center text-sm text-slate-400">
          Kitchen queue is clear. New orders from POS, WhatsApp, and Web appear here automatically.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {kitchenOrders.map((order) => {
            const startedDate = toSafeDate(order.preparationStartedAt);
            const startedMs = startedDate ? startedDate.getTime() : null;
            const elapsedSec = startedMs ? Math.max(0, Math.floor((now - startedMs) / 1000)) : 0;
            const targetSec = (order.preparationTargetMinutes || targetMinutes) * 60;
            const remainingSec = targetSec - elapsedSec;
            const isOverdue = order.status === 'preparing' && startedMs !== null && remainingSec <= 0;

            const fmtSec = (s: number) => {
              const abs = Math.abs(s);
              const mm = String(Math.floor(abs / 60)).padStart(2, '0');
              const ss = String(abs % 60).padStart(2, '0');
              return `${mm}:${ss}`;
            };

            return (
              <div
                key={order.id}
                className={`rounded-3xl p-5 flex flex-col justify-between gap-4 border ${
                  isOverdue
                    ? 'bg-rose-950/60 border-rose-500/70'
                    : order.status === 'ready'
                      ? 'bg-emerald-950/40 border-emerald-500/50'
                      : 'clay-card'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-lg font-bold font-mono text-white">{order.orderNumber}</div>
                      <div className="text-xs text-slate-400">
                        {order.orderType.toUpperCase()} {order.tableLabel ? `· ${order.tableLabel}` : ''} · {order.channel}
                      </div>
                    </div>
                    <div className="text-right">
                      {order.status === 'preparing' && startedMs ? (
                        <div className={`font-mono text-base font-bold tabular-nums ${isOverdue ? 'text-rose-300' : 'text-cyan-300'}`}>
                          {isOverdue ? `OVERDUE +${fmtSec(remainingSec)}` : `${fmtSec(remainingSec)} left`}
                        </div>
                      ) : (
                        <div className="text-xs font-bold uppercase text-amber-300">{order.status}</div>
                      )}
                      <div className="text-[11px] text-slate-500">Elapsed {fmtSec(elapsedSec)}</div>
                    </div>
                  </div>

                  {isOverdue && (
                    <div className="rounded-xl bg-rose-500/20 border border-rose-400/40 px-3 py-2 text-xs text-rose-100 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>Exceeded {targetMinutes}-minute target!</span>
                    </div>
                  )}

                  <div className="space-y-1.5 border-t border-slate-800/80 pt-3">
                    {order.items.map((li) => (
                      <div key={li.lineId} className="text-sm text-slate-100">
                        <span className="font-bold text-cyan-300">{li.quantity}x</span> {li.name}
                        {li.modifiers?.length ? (
                          <div className="text-xs text-cyan-200 ps-5">+ {li.modifiers.map((m) => m.name).join(', ')}</div>
                        ) : null}
                        {li.note && <div className="text-xs text-amber-300 ps-5">Note: {li.note}</div>}
                      </div>
                    ))}
                    {order.notes && <div className="text-xs text-amber-200 pt-1">Order note: {order.notes}</div>}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800/70">
                  {(order.status === 'pending' || order.status === 'accepted') && (
                    <button
                      type="button"
                      onClick={() => handleStartPreparing(order)}
                      className="flex-1 min-h-[44px] rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
                    >
                      Start Preparing (20m)
                    </button>
                  )}
                  {order.status === 'preparing' && (
                    <button
                      type="button"
                      onClick={() => handleMarkReady(order)}
                      className="flex-1 min-h-[44px] rounded-xl bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Mark Ready</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleReprintKitchenTicket(order)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                  >
                    Reprint KOT
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Print Queue & Retry Table */}
      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Thermal Print Queue &amp; Retry History</h3>
          <button
            type="button"
            onClick={downloadPrintBridgeScript}
            className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
          >
            Download Windows/PC Local Print Bridge (.mjs)
          </button>
        </div>
        {printJobs.length === 0 ? (
          <p className="text-xs text-slate-400">No print jobs queued yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-800">
                  <th className="py-2 pr-3">Order</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Width</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {printJobs.slice(0, 15).map((job) => (
                  <tr key={job.id}>
                    <td className="py-2 pr-3 font-mono text-white">{job.orderNumber}</td>
                    <td className="py-2 pr-3 text-slate-300">
                      {job.jobType} {job.isDuplicate ? '(DUPLICATE)' : ''}
                    </td>
                    <td className="py-2 pr-3 text-slate-300">{job.paperWidth}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={
                          job.status === 'printed'
                            ? 'text-emerald-400 font-semibold'
                            : job.status === 'failed'
                              ? 'text-rose-400 font-semibold'
                              : 'text-amber-300 font-semibold'
                        }
                      >
                        {job.status}
                      </span>
                      {job.lastError ? <span className="text-slate-500"> · {job.lastError}</span> : null}
                    </td>
                    <td className="py-2 pr-3 text-slate-400">{formatKarachiTime(job.createdAt)}</td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => retryPrintJob(job)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 text-cyan-300 font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Print / Retry</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
