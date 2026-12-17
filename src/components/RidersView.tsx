import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import type {
  EcosystemData,
  LanguageCode,
  RiderAssignmentDoc,
  RiderDoc,
  RiderSosDoc,
} from '../types/restaurant';
import { formatPkr, formatRelativeTime } from '../utils/monitoring';
import { t } from '../i18n/copy';

interface RidersViewProps {
  data: EcosystemData;
  lang: LanguageCode;
  onUpdateRiderStatus: (rider: RiderDoc, status: 'approved' | 'suspended') => void;
  onConfirmCod: (assignment: RiderAssignmentDoc) => void;
  onResolveSos: (sos: RiderSosDoc) => void;
}

export const RidersView: React.FC<RidersViewProps> = ({
  data,
  lang,
  onUpdateRiderStatus,
  onConfirmCod,
  onResolveSos,
}) => {
  const openSos = data.riderSOS.filter((s) => s.status !== 'resolved');
  const codHeldTotal = data.riderAssignments
    .filter((a) => a.cashHandoverStatus === 'with_rider' || a.cashHandoverStatus === 'submitted_by_rider')
    .reduce((sum, a) => sum + (Number(a.collectedCashPkr ?? a.totalPkr) || 0), 0);

  return (
    <div className="space-y-6">
      {openSos.length > 0 && (
        <section className="bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200 font-semibold text-sm">
            <AlertTriangle className="w-4 h-4" />
            <span>{t(lang, `${openSos.length} Active Rider SOS Alert(s)`, `${openSos.length} ایمرجنسی رائیڈر الرٹ`)}</span>
          </div>
          <div className="divide-y divide-rose-200 dark:divide-rose-800">
            {openSos.map((sos) => (
              <div key={sos.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div>
                  <span className="font-semibold text-slate-950 dark:text-white">
                    {sos.riderName || sos.riderId}
                  </span>
                  <span className="text-xs text-rose-700 dark:text-rose-300 ms-2">{sos.reason}</span>
                  {sos.message && <p className="text-xs text-slate-600 dark:text-slate-300">{sos.message}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => onResolveSos(sos)}
                  className="h-8 px-3 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer"
                >
                  {t(lang, 'Mark Resolved', 'حل شدہ کریں')}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Delivery Assignments & COD Settlement */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
              {t(lang, 'Live Deliveries & COD Cash Settlement', 'لائیو ڈیلیوری اور رائیڈر کیش سیٹلمنٹ')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t(lang, 'Verify cash collected by riders before closing delivery orders.', 'رائیڈر سے کیش وصول کرنے کے بعد تصدیق کریں۔')}
            </p>
          </div>
          <div className="text-sm font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400">
            {t(lang, 'COD Held:', 'کیش باقی:')} {formatPkr(codHeldTotal)}
          </div>
        </div>

        {data.riderAssignments.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t(lang, 'No delivery assignments recorded yet.', 'ابھی کوئی ڈیلیوری ریکارڈ نہیں ہے۔')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 text-start font-medium">{t(lang, 'Order', 'آرڈر')}</th>
                  <th className="py-3 px-4 text-start font-medium">{t(lang, 'Rider', 'رائیڈر')}</th>
                  <th className="py-3 px-4 text-start font-medium">{t(lang, 'Customer & Address', 'کسٹمر اور پتہ')}</th>
                  <th className="py-3 px-4 text-start font-medium">{t(lang, 'Delivery Stage', 'اسٹیٹس')}</th>
                  <th className="py-3 px-4 text-end font-medium">{t(lang, 'COD Cash', 'کیش رقم')}</th>
                  <th className="py-3 px-4 text-end font-medium">{t(lang, 'Settlement', 'سیٹلمنٹ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.riderAssignments.map((job) => {
                  const canConfirm =
                    job.cashHandoverStatus === 'submitted_by_rider' || job.cashHandoverStatus === 'with_rider';
                  const settled = job.cashHandoverStatus === 'received_at_counter';
                  return (
                    <tr key={job.id}>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-950 dark:text-white whitespace-nowrap">
                        {job.orderNumber || job.orderId}
                        <div className="text-[11px] font-sans font-normal text-slate-500">
                          {formatRelativeTime(job.updatedAt, Date.now(), lang)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {job.riderName || job.riderId}
                        </div>
                        <div className="text-xs text-slate-500">{job.riderPhone || '—'}</div>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {job.customerName || 'Customer'}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {job.deliveryAddress || job.customerPhone || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 capitalize text-xs font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                        {job.status.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 px-4 text-end font-mono tabular-nums font-semibold text-slate-950 dark:text-white whitespace-nowrap">
                        {formatPkr(job.collectedCashPkr ?? job.totalPkr)}
                      </td>
                      <td className="py-3 px-4 text-end whitespace-nowrap">
                        {canConfirm ? (
                          <button
                            type="button"
                            onClick={() => onConfirmCod(job)}
                            className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{t(lang, 'Confirm Cash', 'کیش وصولی تصدیق')}</span>
                          </button>
                        ) : settled ? (
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            {t(lang, 'Received at Counter', 'وصول شدہ')}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                            {(job.cashHandoverStatus || 'pending').replace(/_/g, ' ')}
                          </span>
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

      {/* Riders Fleet Roster */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
            {t(lang, `Registered Riders (${data.riders.length})`, `رجسٹرڈ رائیڈرز (${data.riders.length})`)}
          </h2>
        </div>
        {data.riders.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t(lang, 'No riders registered yet.', 'ابھی کوئی رائیڈر رجسٹرڈ نہیں ہے۔')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 text-start font-medium">{t(lang, 'Rider', 'رائیڈر')}</th>
                  <th className="py-3 px-4 text-start font-medium">{t(lang, 'Vehicle', 'بائیک')}</th>
                  <th className="py-3 px-4 text-start font-medium">{t(lang, 'Availability', 'حالت')}</th>
                  <th className="py-3 px-4 text-end font-medium">{t(lang, 'Deliveries', 'ڈیلیوریز')}</th>
                  <th className="py-3 px-4 text-end font-medium">{t(lang, 'Account', 'اکاؤنٹ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.riders.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-950 dark:text-white">{r.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {r.phone || r.email || 'Rider App'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                      {r.vehicleType || 'Motorcycle'} {r.plateNumber ? `· ${r.plateNumber}` : ''}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          r.isOnline ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {r.isOnline ? t(lang, 'Online', 'آن لائن') : t(lang, 'Offline', 'آف لائن')}
                      </span>
                      <span className="text-xs text-slate-400 mx-1.5">·</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {formatRelativeTime(r.lastSeenAt, Date.now(), lang)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {r.totalDeliveries ?? 0}
                    </td>
                    <td className="py-3 px-4 text-end whitespace-nowrap">
                      {r.status === 'approved' ? (
                        <button
                          type="button"
                          onClick={() => onUpdateRiderStatus(r, 'suspended')}
                          className="text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                        >
                          {t(lang, 'Suspend', 'معطل')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onUpdateRiderStatus(r, 'approved')}
                          className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {t(lang, 'Approve', 'منظور کریں')}
                        </button>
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
  );
};
