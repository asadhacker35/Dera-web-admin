import React, { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import type { LanguageCode, OrderDoc, OrderStatus } from '../types/restaurant';
import type { OrderPipelineStage, SourceAppKey } from '../utils/monitoring';
import { formatPkr, formatRelativeTime, getOrderStage, getSourceApp } from '../utils/monitoring';
import { t } from '../i18n/copy';

interface OrdersViewProps {
  orders: OrderDoc[];
  lang: LanguageCode;
  initialSource?: SourceAppKey | 'all';
  initialStage?: OrderPipelineStage | 'all';
  selectedOrder: OrderDoc | null;
  onSelectOrder: (order: OrderDoc | null) => void;
  onVerifyPayment: (order: OrderDoc, decision: 'verified' | 'rejected', reason?: string) => void;
  onUpdateStatus: (order: OrderDoc, nextStatus: OrderStatus) => void;
}

const SOURCE_OPTIONS: { id: SourceAppKey | 'all'; en: string; ur: string }[] = [
  { id: 'all', en: 'All Apps', ur: 'تمام ایپس' },
  { id: 'counter', en: 'Counter POS', ur: 'کاؤنٹر' },
  { id: 'waiter', en: 'Waiter App', ur: 'ویٹر' },
  { id: 'customer_web', en: 'Website', ur: 'ویب سائٹ' },
  { id: 'whatsapp', en: 'WhatsApp', ur: 'واٹس ایپ' },
];

const STAGE_OPTIONS: { id: OrderPipelineStage | 'all' | 'pending_proof'; en: string; ur: string }[] = [
  { id: 'all', en: 'All Stages', ur: 'تمام' },
  { id: 'pending_proof', en: 'Pending Proof', ur: 'پیمنٹ پروف' },
  { id: 'new', en: 'New', ur: 'نئے' },
  { id: 'preparing', en: 'Preparing', ur: 'تیاری' },
  { id: 'ready', en: 'Ready', ur: 'تیار' },
  { id: 'delivery', en: 'Delivery', ur: 'ڈیلیوری' },
  { id: 'completed', en: 'Completed', ur: 'مکمل' },
  { id: 'cancelled', en: 'Cancelled', ur: 'منسوخ' },
];

export const OrdersView: React.FC<OrdersViewProps> = ({
  orders,
  lang,
  initialSource = 'all',
  initialStage = 'all',
  selectedOrder,
  onSelectOrder,
  onVerifyPayment,
  onUpdateStatus,
}) => {
  const [sourceFilter, setSourceFilter] = useState<SourceAppKey | 'all'>(initialSource);
  const [stageFilter, setStageFilter] = useState<OrderPipelineStage | 'all' | 'pending_proof'>(initialStage);
  const [queryText, setQueryText] = useState('');
  const [rejectNote, setRejectNote] = useState('');

  React.useEffect(() => {
    setSourceFilter(initialSource);
  }, [initialSource]);

  React.useEffect(() => {
    setStageFilter(initialStage);
  }, [initialStage]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return orders.filter((order) => {
      if (sourceFilter !== 'all' && getSourceApp(order.channel) !== sourceFilter) return false;
      if (stageFilter === 'pending_proof') {
        if (order.paymentVerificationStatus !== 'pending_verification') return false;
      } else if (stageFilter !== 'all' && getOrderStage(order) !== stageFilter) {
        return false;
      }
      if (!q) return true;
      return (
        order.orderNumber.toLowerCase().includes(q) ||
        (order.customerName || '').toLowerCase().includes(q) ||
        (order.customerPhone || '').toLowerCase().includes(q) ||
        (order.tableLabel || '').toLowerCase().includes(q) ||
        (order.serverName || '').toLowerCase().includes(q) ||
        (order.transactionId || '').toLowerCase().includes(q)
      );
    });
  }, [orders, sourceFilter, stageFilter, queryText]);

  const activeOrder = selectedOrder
    ? orders.find((o) => o.id === selectedOrder.id) || selectedOrder
    : null;

  return (
    <div className="space-y-4">
      {/* Unified Filter Bar */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg w-fit">
            {SOURCE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSourceFilter(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  sourceFilter === opt.id
                    ? 'bg-white dark:bg-[#111827] text-slate-950 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {lang === 'ur' ? opt.ur : opt.en}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={t(lang, 'Search order #, phone, table, TRX...', 'آرڈر نمبر، فون، ٹیبل تلاش کریں...')}
              aria-label="Search orders"
              className="w-full h-9 ps-9 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          {STAGE_OPTIONS.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStageFilter(st.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                stageFilter === st.id
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {lang === 'ur' ? st.ur : st.en}
            </button>
          ))}
          <span className="ms-auto text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {filtered.length} {t(lang, 'orders shown', 'آرڈرز')}
          </span>
        </div>
      </section>

      {/* Orders Table + Inspector Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section
          className={`${
            activeOrder ? 'xl:col-span-8' : 'xl:col-span-12'
          } bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden`}
        >
          {filtered.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {t(lang, 'No matching orders found', 'کوئی آرڈر نہیں ملا')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(lang, 'Clear filters to view all orders from Counter, Waiter, Website, and WhatsApp.', 'تمام آرڈرز دیکھنے کے لیے فلٹر صاف کریں۔')}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-3 text-start font-medium">{t(lang, 'Order', 'آرڈر')}</th>
                    <th className="py-3 px-3 text-start font-medium">{t(lang, 'Source App', 'ایپ')}</th>
                    <th className="py-3 px-3 text-start font-medium">{t(lang, 'Customer / Table', 'کسٹمر / ٹیبل')}</th>
                    {!activeOrder && (
                      <th className="py-3 px-3 text-start font-medium">{t(lang, 'Payment', 'پیمنٹ')}</th>
                    )}
                    <th className="py-3 px-3 text-start font-medium">{t(lang, 'Status', 'حالت')}</th>
                    <th className="py-3 px-3 text-end font-medium">{t(lang, 'Total', 'رقم')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((order) => {
                    const selected = activeOrder?.id === order.id;
                    const src = getSourceApp(order.channel);
                    const needsProof = order.paymentVerificationStatus === 'pending_verification';
                    return (
                      <tr
                        key={order.id}
                        onClick={() => onSelectOrder(order)}
                        className={`cursor-pointer transition-colors ${
                          selected
                            ? 'bg-blue-50/70 dark:bg-blue-950/40'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="py-3 px-3 font-mono font-semibold text-slate-950 dark:text-white whitespace-nowrap">
                          <span dir="ltr" className="inline-block">{order.orderNumber}</span>
                          <div className="text-[11px] font-sans font-normal text-slate-500 dark:text-slate-400">
                            {formatRelativeTime(order.createdAt, Date.now(), lang)}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                          {src === 'counter'
                            ? 'Counter POS'
                            : src === 'waiter'
                              ? 'Waiter App'
                              : src === 'customer_web'
                                ? 'Website'
                                : 'WhatsApp'}
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                            {order.orderType.replace('_', ' ')}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                          <div className="font-medium truncate max-w-[160px]">
                            {order.tableLabel || order.customerName || 'Walk-in'}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                            {order.serverName || order.customerPhone || order.riderName || '—'}
                          </div>
                        </td>
                        {!activeOrder && (
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                              {order.paymentMethod || 'Cash'}
                            </div>
                            <div
                              className={`text-[11px] font-medium ${
                                needsProof
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : order.paymentStatus === 'paid'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {needsProof
                                ? t(lang, 'Needs verification', 'تصدیق باقی')
                                : order.paymentStatus || 'unpaid'}
                            </div>
                          </td>
                        )}
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold capitalize ${
                              order.status === 'completed'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : order.status === 'cancelled'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : needsProof
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-blue-700 dark:text-blue-400'
                            }`}
                          >
                            {needsProof ? t(lang, 'Verify Proof', 'پروف چیک کریں') : order.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-end whitespace-nowrap">
                          <div className="font-mono tabular-nums font-semibold text-slate-950 dark:text-white">
                            <span dir="ltr" className="inline-block">{formatPkr(order.totalPkr)}</span>
                          </div>
                          {activeOrder && (
                            <div
                              className={`text-[11px] font-medium ${
                                needsProof
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : order.paymentStatus === 'paid'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {order.paymentMethod || 'Cash'}
                            </div>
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

        {/* Order Detail Inspector */}
        {activeOrder && (
          <aside className="xl:col-span-4 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden sticky top-20">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-base text-slate-950 dark:text-white font-mono">
                  {activeOrder.orderNumber}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeOrder.channel.replace('_', ' ')} · {activeOrder.orderType.replace('_', ' ')} ·{' '}
                  {formatRelativeTime(activeOrder.createdAt, Date.now(), lang)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectOrder(null)}
                aria-label="Close order details"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
              {/* Customer / Table / Rider details */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">
                    {t(lang, 'Customer / Table', 'کسٹمر / ٹیبل')}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {activeOrder.tableLabel || activeOrder.customerName || 'Walk-in'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">
                    {t(lang, 'Phone / Staff', 'فون / سٹاف')}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {activeOrder.customerPhone || activeOrder.serverName || activeOrder.createdBy || '—'}
                  </span>
                </div>
                {activeOrder.deliveryAddress && (
                  <div className="col-span-2">
                    <span className="text-slate-500 dark:text-slate-400 block">
                      {t(lang, 'Delivery Address', 'ڈیلیوری پتہ')}
                    </span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {activeOrder.deliveryAddress}
                    </span>
                  </div>
                )}
                {activeOrder.riderName && (
                  <div className="col-span-2">
                    <span className="text-slate-500 dark:text-slate-400 block">
                      {t(lang, 'Assigned Rider', 'رائیڈر')}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {activeOrder.riderName} {activeOrder.riderPhone ? `· ${activeOrder.riderPhone}` : ''}
                    </span>
                  </div>
                )}
              </div>

              {/* Payment Proof Verification Section */}
              {activeOrder.paymentVerificationStatus === 'pending_verification' && (
                <div className="p-4 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30 space-y-3">
                  <div className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                    {t(
                      lang,
                      `Manual Payment Verification Required (${activeOrder.paymentMethod})`,
                      `پیمنٹ پروف کی تصدیق درکار ہے (${activeOrder.paymentMethod})`,
                    )}
                  </div>
                  <div className="text-xs font-mono text-slate-800 dark:text-slate-200">
                    TRX ID: <strong>{activeOrder.transactionId || 'Not provided'}</strong>
                  </div>
                  {activeOrder.paymentProofDataUrl && (
                    <img
                      src={activeOrder.paymentProofDataUrl}
                      alt="Payment proof screenshot"
                      referrerPolicy="no-referrer"
                      className="w-full max-h-48 object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  )}
                  <input
                    type="text"
                    value={rejectNote}
                    onChange={(e) => setRejectNote(e.target.value)}
                    placeholder={t(lang, 'Optional rejection reason...', 'مسترد کرنے کی وجہ (اختیاری)...')}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onVerifyPayment(activeOrder, 'verified')}
                      className="flex-1 h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{t(lang, 'Approve Payment', 'پیمنٹ منظور کریں')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onVerifyPayment(activeOrder, 'rejected', rejectNote);
                        setRejectNote('');
                      }}
                      className="h-9 px-3 rounded-lg border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-xs font-semibold cursor-pointer"
                    >
                      {t(lang, 'Reject', 'مسترد')}
                    </button>
                  </div>
                </div>
              )}

              {/* Items List */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t(lang, 'Order Items', 'آرڈر آئٹمز')}
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
                  {(activeOrder.items || []).map((item, idx) => (
                    <div key={`${item.name}-${idx}`} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {item.quantity}x {item.name}
                        </span>
                        {item.variantName && (
                          <span className="text-slate-500 dark:text-slate-400 ms-1">({item.variantName})</span>
                        )}
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                        {formatPkr(item.lineTotalPkr ?? item.unitPricePkr * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-1 text-sm font-bold text-slate-950 dark:text-white">
                  <span>{t(lang, 'Grand Total', 'کل رقم')}</span>
                  <span className="font-mono tabular-nums">{formatPkr(activeOrder.totalPkr)}</span>
                </div>
              </div>

              {/* Admin Status Control */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <label
                  htmlFor="order-status-select"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300 block"
                >
                  {t(lang, 'Admin Status Override', 'ایڈمن اسٹیٹس تبدیل کریں')}
                </label>
                <select
                  id="order-status-select"
                  value={activeOrder.status}
                  onChange={(e) => onUpdateStatus(activeOrder, e.target.value as OrderStatus)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-900 dark:text-slate-100"
                >
                  <option value="pending">Pending</option>
                  <option value="accepted">Accepted</option>
                  <option value="preparing">Preparing</option>
                  <option value="ready">Ready</option>
                  <option value="dispatched">Dispatched</option>
                  <option value="delivered">Delivered</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
