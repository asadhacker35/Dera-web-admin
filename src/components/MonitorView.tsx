import React from 'react';
import { ArrowRight, Bike, Globe, Monitor, Utensils } from 'lucide-react';
import type {
  AppSection,
  EcosystemData,
  LanguageCode,
  OrderDoc,
} from '../types/restaurant';
import type { EcosystemSummary, OrderPipelineStage, SourceAppKey } from '../utils/monitoring';
import { formatPkr, formatRelativeTime, getSourceApp } from '../utils/monitoring';
import { FIREBASE_META } from '../firebase/client';
import { t } from '../i18n/copy';

interface MonitorViewProps {
  data: EcosystemData;
  summary: EcosystemSummary;
  lang: LanguageCode;
  isDemoMode: boolean;
  onNavigate: (
    section: AppSection,
    filter?: { source?: SourceAppKey | 'all'; stage?: OrderPipelineStage | 'all'; operationsTab?: 'waiter' | 'counter' },
  ) => void;
  onInspectOrder: (order: OrderDoc) => void;
}

const plural = (count: number, singular: string, pluralWord: string) =>
  `${count} ${count === 1 ? singular : pluralWord}`;

export const MonitorView: React.FC<MonitorViewProps> = ({
  data,
  summary,
  lang,
  isDemoMode,
  onNavigate,
  onInspectOrder,
}) => {
  const { connectedApps } = summary;
  const recentOrders = data.orders.slice(0, 8);
  const floorMap = new Map(data.floors.map((f) => [f.id, f.name]));

  const appCards = [
    {
      key: 'counter' as const,
      icon: Monitor,
      title: t(lang, 'Counter / POS App', 'کاؤنٹر / پی او ایس ایپ'),
      subtitle: t(lang, 'Billing, takeaway & thermal print', 'بلنگ، ٹیک اوے اور پرنٹنگ'),
      statusText:
        connectedApps.counter.onlineDevices > 0
          ? t(
              lang,
              `${plural(connectedApps.counter.onlineDevices, 'device', 'devices')} live`,
              `${connectedApps.counter.onlineDevices} ڈیوائس لائیو`,
            )
          : t(lang, 'Connected · Standby', 'کنیکٹڈ · سٹینڈ بائی'),
      isLive: connectedApps.counter.onlineDevices > 0,
      orders: connectedApps.counter.ordersToday,
      sales: connectedApps.counter.salesTodayPkr,
      detail:
        connectedApps.counter.pendingAttention > 0
          ? t(
              lang,
              plural(connectedApps.counter.pendingAttention, 'print/hold alert', 'print/hold alerts'),
              `پرنٹ/ہولڈ الرٹ: ${connectedApps.counter.pendingAttention}`,
            )
          : t(
              lang,
              `${connectedApps.counter.totalRegistered} staff registered`,
              `رجسٹرڈ سٹاف: ${connectedApps.counter.totalRegistered}`,
            ),
      lastSeen: connectedApps.counter.lastActivityMs,
      actionLabel: t(lang, 'Inspect Counter', 'کاؤنٹر دیکھیں'),
      onClick: () => onNavigate('operations', { operationsTab: 'counter' }),
    },
    {
      key: 'waiter' as const,
      icon: Utensils,
      title: t(lang, 'Waiter App', 'ویٹر ایپ'),
      subtitle: t(lang, 'Dining tables & dine-in orders', 'ٹیبل سروس اور ڈائن ان آرڈرز'),
      statusText:
        connectedApps.waiter.onlineDevices > 0
          ? t(
              lang,
              `${plural(connectedApps.waiter.onlineDevices, 'waiter', 'waiters')} live`,
              `${connectedApps.waiter.onlineDevices} ویٹر لائیو`,
            )
          : t(
              lang,
              `${plural(connectedApps.waiter.totalRegistered, 'waiter', 'waiters')} connected`,
              `${connectedApps.waiter.totalRegistered} ویٹرز کنیکٹڈ`,
            ),
      isLive: connectedApps.waiter.onlineDevices > 0,
      orders: connectedApps.waiter.ordersToday,
      sales: connectedApps.waiter.salesTodayPkr,
      detail: t(
        lang,
        `${summary.occupiedTables}/${summary.totalTables} tables occupied`,
        `مصروف ٹیبلز: ${summary.occupiedTables}/${summary.totalTables}`,
      ),
      lastSeen: connectedApps.waiter.lastActivityMs,
      actionLabel: t(lang, 'Inspect Waiters', 'ویٹرز دیکھیں'),
      onClick: () => onNavigate('operations', { operationsTab: 'waiter' }),
    },
    {
      key: 'customer_web' as const,
      icon: Globe,
      title: t(lang, 'Customer Website', 'کسٹمر ویب سائٹ'),
      subtitle: t(lang, 'Online orders, QR tables & WhatsApp', 'آن لائن اور واٹس ایپ آرڈرز'),
      statusText: t(lang, 'Connected · Live sync', 'کنیکٹڈ · لائیو سنک'),
      isLive: true,
      orders: connectedApps.customer_web.ordersToday,
      sales: connectedApps.customer_web.salesTodayPkr,
      detail:
        summary.pendingPaymentVerifications > 0
          ? t(
              lang,
              `${plural(summary.pendingPaymentVerifications, 'payment proof', 'payment proofs')} pending`,
              `پیمنٹ پروف باقی: ${summary.pendingPaymentVerifications}`,
            )
          : t(
              lang,
              `${plural(connectedApps.customer_web.totalRegistered, 'customer profile', 'customer profiles')}`,
              `کسٹمر پروفائلز: ${connectedApps.customer_web.totalRegistered}`,
            ),
      lastSeen: connectedApps.customer_web.lastActivityMs,
      actionLabel: t(lang, 'View Web Orders', 'ویب آرڈرز دیکھیں'),
      onClick: () => onNavigate('orders', { source: 'customer_web', stage: 'all' }),
    },
    {
      key: 'rider' as const,
      icon: Bike,
      title: t(lang, 'Rider Delivery App', 'رائیڈر ڈیلیوری ایپ'),
      subtitle: t(lang, 'Live delivery dispatch & COD cash', 'ڈیلیوری اور کیش سیٹلمنٹ'),
      statusText:
        connectedApps.rider.onlineDevices > 0
          ? t(
              lang,
              `${plural(connectedApps.rider.onlineDevices, 'rider', 'riders')} online`,
              `${connectedApps.rider.onlineDevices} رائیڈر آن لائن`,
            )
          : t(
              lang,
              `${plural(connectedApps.rider.totalRegistered, 'rider', 'riders')} linked`,
              `${connectedApps.rider.totalRegistered} رائیڈرز منسلک`,
            ),
      isLive: connectedApps.rider.onlineDevices > 0,
      orders: connectedApps.rider.ordersToday,
      sales: connectedApps.rider.salesTodayPkr,
      detail: t(lang, `COD held: ${formatPkr(summary.codHeldPkr)}`, `کیش باقی: ${formatPkr(summary.codHeldPkr)}`),
      lastSeen: connectedApps.rider.lastActivityMs,
      actionLabel: t(lang, 'Inspect Riders', 'رائیڈرز دیکھیں'),
      onClick: () => onNavigate('riders'),
    },
  ];

  const pipelineStages: { key: OrderPipelineStage; label: string; count: number }[] = [
    { key: 'new', label: t(lang, 'New', 'نئے'), count: summary.pipeline.new },
    { key: 'preparing', label: t(lang, 'Preparing', 'تیاری'), count: summary.pipeline.preparing },
    { key: 'ready', label: t(lang, 'Ready', 'تیار'), count: summary.pipeline.ready },
    { key: 'delivery', label: t(lang, 'Delivery', 'ڈیلیوری'), count: summary.pipeline.delivery },
    { key: 'completed', label: t(lang, 'Completed', 'مکمل'), count: summary.pipeline.completed },
  ];

  return (
    <div className="space-y-6">
      {/* Connected Ecosystem Hub */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
              {t(lang, 'Connected Restaurant Ecosystem', 'منسلک ریسٹورنٹ ایپس (لائیو کنکشن)')}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {t(
                lang,
                `All 4 apps share one live Firebase database (${FIREBASE_META.projectId}). Every order, table update, account, and payment syncs here automatically.`,
                `چاروں ایپس ایک ہی فائربیس ڈیٹابیس (${FIREBASE_META.projectId}) سے جڑی ہیں۔ ہر آرڈر، ویٹر، کاؤنٹر اور اکاؤنٹ کا ڈیٹا یہاں لائیو نظر آتا ہے۔`,
              )}
            </p>
          </div>
          <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
            {isDemoMode
              ? t(lang, 'Preview Sync · 4/4 Apps', 'پریویو سنک · 4/4 ایپس')
              : t(lang, 'Live Firestore · 4/4 Apps Linked', 'لائیو فائربیس · 4/4 ایپس منسلک')}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 rtl:sm:divide-x-reverse">
          {appCards.map((app) => {
            const Icon = app.icon;
            return (
              <div key={app.key} className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                      <h3 className="font-display font-semibold text-sm text-slate-950 dark:text-white truncate">
                        {app.title}
                      </h3>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{app.subtitle}</p>
                  <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {app.statusText}
                    <span className="text-slate-400 dark:text-slate-500 mx-1.5">·</span>
                    <span className="text-slate-500 dark:text-slate-400 font-normal">
                      {formatRelativeTime(app.lastSeen, Date.now(), lang)}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-lg font-bold font-mono tabular-nums text-slate-950 dark:text-white">
                      <span dir="ltr" className="inline-block">{formatPkr(app.sales)}</span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {t(lang, `${plural(app.orders, 'order', 'orders')} today`, `آج ${app.orders} آرڈرز`)} · {app.detail}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={app.onClick}
                  className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 w-fit cursor-pointer"
                >
                  <span>{app.actionLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Today's Financial & Operational Metrics (Flat 1px divided strip) */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 rtl:sm:divide-x-reverse">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(lang, "Today's Total Sales", 'آج کی کل سیلز')}
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-950 dark:text-white">
            <span dir="ltr" className="inline-block">{formatPkr(summary.salesTodayPkr)}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {t(
              lang,
              `${summary.ordersTodayCount} active/completed · ${summary.cancelledTodayCount} cancelled`,
              `آرڈرز: ${summary.ordersTodayCount} · منسوخ: ${summary.cancelledTodayCount}`,
            )}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(lang, 'Cash vs Online', 'کیش بمقابلہ آن لائن')}
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-950 dark:text-white">
            <span dir="ltr" className="inline-block">{formatPkr(summary.cashSalesPkr)}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {t(lang, 'EasyPaisa / JazzCash:', 'ایزی پیسہ / جیز کیش:')}{' '}
            <span dir="ltr" className="inline-block font-semibold text-slate-800 dark:text-slate-200">
              {formatPkr(summary.digitalSalesPkr)}
            </span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(lang, 'Net After Expenses', 'اخراجات کے بعد خالص')}
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            <span dir="ltr" className="inline-block">{formatPkr(summary.netAfterExpensesPkr)}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {t(lang, 'Expenses today:', 'آج کے اخراجات:')}{' '}
            <span dir="ltr" className="inline-block">{formatPkr(summary.expensesTodayPkr)}</span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(lang, 'Rider COD Held', 'رائیڈر کیش باقی')}
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            <span dir="ltr" className="inline-block">{formatPkr(summary.codHeldPkr)}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {t(
              lang,
              `${plural(summary.pendingPaymentVerifications, 'proof', 'proofs')} · ${plural(summary.failedPrintJobs, 'print error', 'print errors')} · ${summary.lowStockCount} low stock`,
              `پروف: ${summary.pendingPaymentVerifications} · پرنٹ ایرر: ${summary.failedPrintJobs} · کم سٹاک: ${summary.lowStockCount}`,
            )}
          </div>
        </div>
      </section>

      {/* 5-Stage Pipeline Strip */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <h2 className="font-display font-semibold text-sm text-slate-950 dark:text-white">
            {t(lang, 'Live Order Pipeline (Today)', 'لائیو آرڈر اسٹیجز (آج)')}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('orders', { source: 'all', stage: 'all' })}
            className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
          >
            {t(lang, 'Open All Orders', 'تمام آرڈرز کھولیں')}
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 rtl:sm:divide-x-reverse">
          {pipelineStages.map((stage) => (
            <button
              key={stage.key}
              type="button"
              onClick={() => onNavigate('orders', { source: 'all', stage: stage.key })}
              className="p-4 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
            >
              <div className="text-xs text-slate-500 dark:text-slate-400">{stage.label}</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-950 dark:text-white">
                {stage.count}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Live Floor + Recent Orders Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Dining Floor */}
        <section className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-semibold text-sm text-slate-950 dark:text-white">
                {t(lang, 'Live Tables (Waiter & Counter)', 'لائیو ٹیبل اسٹیٹس')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {summary.occupiedTables} {t(lang, 'occupied', 'مصروف')} ·{' '}
                {Math.max(0, summary.totalTables - summary.occupiedTables)} {t(lang, 'free', 'خالی')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('operations')}
              className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              {t(lang, 'Details', 'تفصیل')}
            </button>
          </div>

          {data.tables.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {t(lang, 'No dining tables configured in Firestore yet.', 'ابھی کوئی ٹیبل ریکارڈ نہیں ہے۔')}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.tables.slice(0, 8).map((table) => {
                const isOccupied = table.status === 'occupied';
                const isReserved = table.status === 'reserved';
                return (
                  <div
                    key={table.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {table.number}
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ms-2">
                          {floorMap.get(table.floorId) || 'Hall'} · {table.seats} {t(lang, 'seats', 'نشستیں')}
                        </span>
                      </div>
                      {table.serverName && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {t(lang, 'Waiter:', 'ویٹر:')} {table.serverName}
                          {table.guestCount ? ` · ${table.guestCount} guests` : ''}
                        </div>
                      )}
                    </div>
                    <span
                      className={`text-xs font-semibold whitespace-nowrap ${
                        isOccupied
                          ? 'text-amber-700 dark:text-amber-400'
                          : isReserved
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {isOccupied
                        ? t(lang, 'Occupied', 'مصروف')
                        : isReserved
                          ? t(lang, 'Reserved', 'بک')
                          : t(lang, 'Free', 'خالی')}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Latest Orders Stream */}
        <section className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-semibold text-sm text-slate-950 dark:text-white">
                {t(lang, 'Latest Orders Across All Apps', 'تمام ایپس کے تازہ آرڈرز')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(lang, 'Click any order row to inspect items or verify payment.', 'کسی بھی آرڈر پر کلک کر کے تفصیل یا پیمنٹ چیک کریں۔')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders', { source: 'all', stage: 'all' })}
              className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              {t(lang, `All (${data.orders.length})`, `سب (${data.orders.length})`)}
            </button>
          </div>

          {recentOrders.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {t(lang, 'No orders recorded in this cycle yet.', 'اس شفٹ میں ابھی کوئی آرڈر نہیں آیا۔')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4 text-start font-medium">{t(lang, 'Order', 'آرڈر')}</th>
                    <th className="py-2.5 px-4 text-start font-medium">{t(lang, 'App / Source', 'ایپ')}</th>
                    <th className="py-2.5 px-4 text-start font-medium">{t(lang, 'Customer / Table', 'کسٹمر / ٹیبل')}</th>
                    <th className="py-2.5 px-4 text-start font-medium">{t(lang, 'Status', 'حالت')}</th>
                    <th className="py-2.5 px-4 text-end font-medium">{t(lang, 'Total', 'کل رقم')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentOrders.map((order) => {
                    const src = getSourceApp(order.channel);
                    const srcLabel =
                      src === 'counter'
                        ? 'Counter'
                        : src === 'waiter'
                          ? 'Waiter'
                          : src === 'customer_web'
                            ? 'Website'
                            : 'WhatsApp';
                    return (
                      <tr
                        key={order.id}
                        onClick={() => onInspectOrder(order)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-slate-950 dark:text-white whitespace-nowrap">
                          {order.orderNumber}
                          <div className="text-[11px] font-sans font-normal text-slate-500 dark:text-slate-400">
                            {formatRelativeTime(order.createdAt, Date.now(), lang)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {srcLabel}
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                            {order.orderType.replace('_', ' ')}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          <div className="truncate max-w-[180px] font-medium">
                            {order.tableLabel || order.customerName || 'Walk-in'}
                          </div>
                          {order.serverName && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {order.serverName}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold capitalize ${
                              order.status === 'completed'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : order.status === 'cancelled'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : order.paymentVerificationStatus === 'pending_verification'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-blue-700 dark:text-blue-400'
                            }`}
                          >
                            {order.paymentVerificationStatus === 'pending_verification'
                              ? t(lang, 'Verify Proof', 'پروف چیک کریں')
                              : order.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-end font-mono tabular-nums font-semibold text-slate-950 dark:text-white whitespace-nowrap">
                          {formatPkr(order.totalPkr)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
