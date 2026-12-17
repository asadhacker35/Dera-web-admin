import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { EcosystemData, LanguageCode, PrintJobDoc, WaiterDoc } from '../types/restaurant';
import {
  computeWaiterStats,
  formatPkr,
  formatRelativeTime,
  getSourceApp,
  isDeviceFreshOnline,
} from '../utils/monitoring';
import { t } from '../i18n/copy';

interface OperationsViewProps {
  data: EcosystemData;
  lang: LanguageCode;
  initialTab?: 'waiter' | 'counter';
  onUpdateWaiterStatus: (waiter: WaiterDoc, status: 'approved' | 'suspended') => void;
  onRetryPrintJob: (job: PrintJobDoc) => void;
}

export const OperationsView: React.FC<OperationsViewProps> = ({
  data,
  lang,
  initialTab = 'waiter',
  onUpdateWaiterStatus,
  onRetryPrintJob,
}) => {
  const [tab, setTab] = useState<'waiter' | 'counter'>(initialTab);

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const waiterStats = useMemo(() => computeWaiterStats(data), [data]);
  const pendingWaiters = data.waiters.filter((w) => w.status === 'pending');
  const counterDevices = data.devices.filter((d) => d.appRole === 'counter');
  const counterOrders = data.orders.filter((o) => getSourceApp(o.channel) === 'counter');
  const floorMap = new Map(data.floors.map((f) => [f.id, f.name]));

  return (
    <div className="space-y-6">
      {/* Sub-view switcher: Waiter vs Counter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg border border-slate-200 dark:border-slate-700/70">
          <button
            type="button"
            onClick={() => setTab('waiter')}
            className={`px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              tab === 'waiter'
                ? 'bg-white dark:bg-[#111827] text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t(lang, `Waiter Work & Tables (${waiterStats.length})`, `ویٹر کا کام اور ٹیبلز (${waiterStats.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setTab('counter')}
            className={`px-4 py-2 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              tab === 'counter'
                ? 'bg-white dark:bg-[#111827] text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t(
              lang,
              `Counter POS & Prints (${counterDevices.length} ${counterDevices.length === 1 ? 'device' : 'devices'})`,
              `کاؤنٹر ایپ اور پرنٹنگ (${counterDevices.length})`,
            )}
          </button>
        </div>
      </div>

      {tab === 'waiter' ? (
        <div className="space-y-6">
          {/* Pending Waiter Approvals (only when needed) */}
          {pendingWaiters.length > 0 && (
            <section className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 rounded-xl p-4 space-y-3">
              <div className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                {t(
                  lang,
                  `${pendingWaiters.length} waiter ${pendingWaiters.length === 1 ? 'registration' : 'registrations'} waiting for approval`,
                  `${pendingWaiters.length} نئے ویٹر کی منظوری باقی ہے`,
                )}
              </div>
              <div className="divide-y divide-amber-200 dark:divide-amber-800/60">
                {pendingWaiters.map((w) => (
                  <div key={w.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <span className="font-semibold text-slate-950 dark:text-white">{w.name}</span>
                      <span className="text-xs text-slate-600 dark:text-slate-400 ms-2">
                        {w.email || w.phone || 'Waiter App'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdateWaiterStatus(w, 'approved')}
                        className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        {t(lang, `Approve ${w.name}`, `${w.name} منظور کریں`)}
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateWaiterStatus(w, 'suspended')}
                        className="h-8 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {t(lang, 'Suspend', 'معطل')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Per-Waiter Performance Table */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
                {t(lang, 'Per-Waiter Work Monitor', 'ہر ویٹر کی کارکردگی')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t(lang, 'Live table assignments, orders taken today, and sales handled by each waiter.', 'ہر ویٹر کے مصروف ٹیبلز، آج کے آرڈرز اور سیلز۔')}
              </p>
            </div>
            {waiterStats.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {t(lang, 'No waiter activity recorded yet.', 'ابھی کسی ویٹر کا ریکارڈ نہیں ہے۔')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 text-start font-medium">{t(lang, 'Waiter', 'ویٹر')}</th>
                      <th className="py-3 px-4 text-start font-medium">{t(lang, 'Status', 'اسٹیٹس')}</th>
                      <th className="py-3 px-4 text-end font-medium">{t(lang, 'Active Tables', 'مصروف ٹیبلز')}</th>
                      <th className="py-3 px-4 text-end font-medium">{t(lang, 'Orders Today', 'آج کے آرڈرز')}</th>
                      <th className="py-3 px-4 text-end font-medium">{t(lang, 'Sales Today', 'آج کی سیلز')}</th>
                      <th className="py-3 px-4 text-end font-medium">{t(lang, 'Last Active', 'آخری سرگرمی')}</th>
                      <th className="py-3 px-4 text-end font-medium">{t(lang, 'Control', 'کنٹرول')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {waiterStats.map((row) => {
                      const docMatch = data.waiters.find(
                        (w) =>
                          (w.email && w.email.toLowerCase() === row.email.toLowerCase()) ||
                          w.name.toLowerCase() === row.name.toLowerCase(),
                      );
                      return (
                        <tr key={row.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-950 dark:text-white">{row.name}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {row.email || row.phone || 'Waiter App'}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`text-xs font-semibold capitalize ${
                                row.status === 'approved' || row.status === 'active'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : row.status === 'pending'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-end font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {row.activeTables}
                          </td>
                          <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-900 dark:text-slate-100">
                            {row.ordersToday}
                          </td>
                          <td className="py-3 px-4 text-end font-mono tabular-nums font-semibold text-slate-950 dark:text-white">
                            {formatPkr(row.salesTodayPkr)}
                          </td>
                          <td className="py-3 px-4 text-end text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {formatRelativeTime(row.lastSeenMs, Date.now(), lang)}
                          </td>
                          <td className="py-3 px-4 text-end whitespace-nowrap">
                            {docMatch ? (
                              docMatch.status === 'approved' ? (
                                <button
                                  type="button"
                                  onClick={() => onUpdateWaiterStatus(docMatch, 'suspended')}
                                  className="text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                                >
                                  {t(lang, 'Suspend', 'معطل کریں')}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onUpdateWaiterStatus(docMatch, 'approved')}
                                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                                >
                                  {t(lang, 'Approve', 'منظور کریں')}
                                </button>
                              )
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Dining Floor & Tables Grid */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
                {t(lang, 'Dining Floor & Table Map', 'ڈائننگ ہال اور ٹیبلز')}
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {data.tables.filter((x) => x.status === 'occupied').length}/{data.tables.length}{' '}
                {t(lang, 'occupied', 'مصروف')}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 border-t-0">
              {data.tables.map((table) => {
                const occ = table.status === 'occupied';
                const res = table.status === 'reserved';
                return (
                  <div
                    key={table.id}
                    className="p-4 border-b border-e border-slate-100 dark:border-slate-800 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-sm text-slate-950 dark:text-white">
                        {table.number}
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          occ
                            ? 'text-amber-700 dark:text-amber-400'
                            : res
                              ? 'text-blue-700 dark:text-blue-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {occ ? t(lang, 'Occupied', 'مصروف') : res ? t(lang, 'Reserved', 'بک') : t(lang, 'Free', 'خالی')}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {floorMap.get(table.floorId) || 'Hall'} · {table.seats} {t(lang, 'seats', 'نشستیں')}
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-300 truncate">
                      {table.serverName ? `${table.serverName}${table.guestCount ? ` · ${table.guestCount}p` : ''}` : '—'}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Connected Counter POS Devices */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
                {t(lang, 'Counter POS Terminals & Activity', 'کاؤنٹر ایپ ڈیوائسز اور کام')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t(
                  lang,
                  `Live sync status from connected Counter devices · ${counterOrders.length} POS orders today · ${data.heldSales.length} held bills`,
                  `منسلک کاؤنٹر ڈیوائسز کا لائیو اسٹیٹس · ${counterOrders.length} کاؤنٹر آرڈرز آج · ${data.heldSales.length} ہولڈ بل`,
                )}
              </p>
            </div>

            {counterDevices.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {t(lang, 'No active Counter device heartbeats reported yet.', 'ابھی کوئی کاؤنٹر ڈیوائس آن لائن نہیں ہے۔')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 text-start font-medium">{t(lang, 'Device', 'ڈیوائس')}</th>
                      <th className="py-3 px-4 text-start font-medium">{t(lang, 'Signed-in Staff', 'کیشیئر / سٹاف')}</th>
                      <th className="py-3 px-4 text-start font-medium">{t(lang, 'Sync State', 'کنکشن')}</th>
                      <th className="py-3 px-4 text-end font-medium">{t(lang, 'Pending Queue', 'پینڈنگ')}</th>
                      <th className="py-3 px-4 text-end font-medium">{t(lang, 'Last Heartbeat', 'آخری سنک')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {counterDevices.map((dev) => {
                      const online = isDeviceFreshOnline(dev);
                      return (
                        <tr key={dev.id}>
                          <td className="py-3 px-4 font-mono font-semibold text-slate-950 dark:text-white">
                            {dev.deviceId}
                            {dev.appVersion && (
                              <span className="text-xs font-sans font-normal text-slate-500 ms-2">
                                v{dev.appVersion}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {dev.userName || 'Counter Staff'}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">{dev.userEmail || '—'}</div>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-xs font-semibold ${
                                online ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {online ? t(lang, 'Online · Synced', 'آن لائن · کنیکٹڈ') : t(lang, 'Offline', 'آف لائن')}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-800 dark:text-slate-200">
                            {dev.pendingOpsCount ?? 0}
                          </td>
                          <td className="py-3 px-4 text-end text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {formatRelativeTime(dev.lastSeenAt || dev.lastSyncedAt, Date.now(), lang)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Thermal Print Queue & KOT Logs */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
                  {t(lang, 'Receipt & Kitchen Print Queue', 'رسید اور کچن پرنٹ لاگز')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t(lang, 'Monitor 58mm/80mm thermal jobs from Counter & Waiter apps and retry failed tickets.', 'کاؤنٹر اور کچن پرنٹر کا اسٹیٹس اور ناکام پرنٹس دوبارہ بھیجیں۔')}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {data.printJobs.length} {t(lang, 'jobs', 'پرنٹس')}
              </span>
            </div>

            {data.printJobs.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {t(lang, 'No print jobs logged yet.', 'ابھی کوئی پرنٹ جاب ریکارڈ نہیں ہے۔')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 text-start font-medium">{t(lang, 'Order', 'آرڈر')}</th>
                      <th className="py-3 px-4 text-start font-medium">{t(lang, 'Ticket & Printer', 'پرنٹر')}</th>
                      <th className="py-3 px-4 text-start font-medium">{t(lang, 'Requested By', 'بھیجنے والا')}</th>
                      <th className="py-3 px-4 text-start font-medium">{t(lang, 'Status', 'حالت')}</th>
                      <th className="py-3 px-4 text-end font-medium">{t(lang, 'Action', 'ایکشن')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.printJobs.map((job) => (
                      <tr key={job.id}>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-950 dark:text-white whitespace-nowrap">
                          {job.orderNumber || job.orderId}
                          <div className="text-[11px] font-sans font-normal text-slate-500">
                            {formatRelativeTime(job.createdAt, Date.now(), lang)}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100 capitalize">
                            {job.jobType.replace(/_/g, ' ')} · {job.paperWidth}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {job.printerTarget || 'Default Printer'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          {job.requestedByName || 'Staff'}
                          {job.requestedByRole && (
                            <span className="text-xs text-slate-500 ms-1">({job.requestedByRole})</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-xs font-semibold capitalize ${
                              job.status === 'printed'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : job.status === 'failed'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {job.status.replace(/_/g, ' ')}
                          </span>
                          {job.lastError && (
                            <div className="text-xs text-rose-600 dark:text-rose-400 mt-0.5 max-w-xs">
                              {job.lastError}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          {job.status === 'failed' ? (
                            <button
                              type="button"
                              onClick={() => onRetryPrintJob(job)}
                              className="h-8 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>{t(lang, 'Retry Print', 'دوبارہ پرنٹ')}</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
