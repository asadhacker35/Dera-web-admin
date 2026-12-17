import React, { useMemo, useState } from 'react';
import { Search, UserPlus } from 'lucide-react';
import type {
  AuthorizedEmailDoc,
  EcosystemData,
  LanguageCode,
  StaffRole,
} from '../types/restaurant';
import { formatPkr, formatRelativeTime } from '../utils/monitoring';
import { t } from '../i18n/copy';

interface AccountsViewProps {
  data: EcosystemData;
  lang: LanguageCode;
  onGrantStaff: (input: { email: string; name: string; role: StaffRole; notes?: string }) => Promise<boolean>;
  onToggleStaff: (account: AuthorizedEmailDoc) => void;
}

const ROLE_OPTIONS: { value: StaffRole; label: string }[] = [
  { value: 'counter', label: 'Counter / POS' },
  { value: 'waiter', label: 'Waiter' },
  { value: 'rider', label: 'Rider' },
  { value: 'kitchen', label: 'Kitchen' },
  { value: 'manager', label: 'Manager' },
  { value: 'cashier', label: 'Cashier' },
  { value: 'accountant', label: 'Accountant' },
];

export const AccountsView: React.FC<AccountsViewProps> = ({
  data,
  lang,
  onGrantStaff,
  onToggleStaff,
}) => {
  const [subTab, setSubTab] = useState<'staff' | 'customers' | 'attendance'>('staff');
  const [search, setSearch] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<StaffRole>('counter');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const q = search.trim().toLowerCase();

  const filteredAccounts = useMemo(() => {
    return data.authorizedEmails.filter(
      (a) =>
        !q ||
        a.name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.role.toLowerCase().includes(q),
    );
  }, [data.authorizedEmails, q]);

  const filteredCustomers = useMemo(() => {
    return data.customers.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.address || '').toLowerCase().includes(q),
    );
  }, [data.customers, q]);

  const handleGrantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const ok = await onGrantStaff({ email, name, role, notes });
    setSubmitting(false);
    if (ok) {
      setEmail('');
      setName('');
      setNotes('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg border border-slate-200 dark:border-slate-700/70 w-fit">
          <button
            type="button"
            onClick={() => setSubTab('staff')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              subTab === 'staff'
                ? 'bg-white dark:bg-[#111827] text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t(
              lang,
              `Staff & App Accounts (${data.authorizedEmails.length})`,
              `سٹاف اور ایپ اکاؤنٹس (${data.authorizedEmails.length})`,
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('customers')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              subTab === 'customers'
                ? 'bg-white dark:bg-[#111827] text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t(
              lang,
              `Customers & Khata (${data.customers.length})`,
              `کسٹمرز اور کھاتہ (${data.customers.length})`,
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('attendance')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              subTab === 'attendance'
                ? 'bg-white dark:bg-[#111827] text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t(
              lang,
              `Staff Shifts & Attendance (${data.staff.length})`,
              `حاضری اور شفٹس (${data.staff.length})`,
            )}
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(lang, 'Filter name, email, phone...', 'نام، ای میل یا فون تلاش کریں...')}
            aria-label="Search accounts"
            className="w-full h-9 ps-9 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
          />
        </div>
      </div>

      {subTab === 'staff' && (
        <div className="space-y-6">
          {/* Grant New Staff Account Form */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="font-display font-bold text-sm text-slate-950 dark:text-white mb-3">
              {t(lang, 'Authorize New Staff Account (Counter, Waiter, Rider, Manager)', 'نیا سٹاف اکاؤنٹ شامل کریں')}
            </h2>
            <form onSubmit={handleGrantSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-3">
                <label htmlFor="staff-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t(lang, 'Full Name', 'پورا نام')}
                </label>
                <input
                  id="staff-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Tariq Counter"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div className="sm:col-span-4">
                <label htmlFor="staff-email" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t(lang, 'Google / Gmail Address', 'جی میل ایڈریس')}
                </label>
                <input
                  id="staff-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="staff@gmail.com"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="staff-role" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t(lang, 'App Role', 'کردار (رول)')}
                </label>
                <select
                  id="staff-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as StaffRole)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-9 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{t(lang, 'Add Access', 'شامل کریں')}</span>
                </button>
              </div>
            </form>
          </section>

          {/* All Staff Accounts Table */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
                {t(lang, 'All Connected Staff Accounts', 'تمام منسلک سٹاف اکاؤنٹس')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t(lang, 'Single source of truth for Owner, Manager, Counter, Waiter, Kitchen, and Rider access.', 'تمام ایپس کے اکاؤنٹس، ان کا کردار اور آخری لاگ ان یہاں کنٹرول ہوتا ہے۔')}
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 text-start font-medium">{t(lang, 'Account Holder', 'نام اور ای میل')}</th>
                    <th className="py-3 px-4 text-start font-medium">{t(lang, 'Role / App', 'ایپ / رول')}</th>
                    <th className="py-3 px-4 text-start font-medium">{t(lang, 'Status', 'اسٹیٹس')}</th>
                    <th className="py-3 px-4 text-end font-medium">{t(lang, 'Last Activity', 'آخری سرگرمی')}</th>
                    <th className="py-3 px-4 text-end font-medium">{t(lang, 'Action', 'کنٹرول')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAccounts.map((acc) => (
                    <tr key={acc.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-950 dark:text-white">{acc.name}</div>
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{acc.email}</div>
                      </td>
                      <td className="py-3 px-4 capitalize font-medium text-slate-800 dark:text-slate-200">
                        {acc.role}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold capitalize ${
                            acc.active && acc.status === 'active'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {acc.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-end text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatRelativeTime(acc.lastActivityAt || acc.lastLoginAt || acc.updatedAt, Date.now(), lang)}
                      </td>
                      <td className="py-3 px-4 text-end whitespace-nowrap">
                        {acc.role !== 'owner' ? (
                          <button
                            type="button"
                            onClick={() => onToggleStaff(acc)}
                            className={`text-xs font-semibold hover:underline cursor-pointer ${
                              acc.active
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {acc.active ? t(lang, 'Suspend', 'معطل کریں') : t(lang, 'Activate', 'فعال کریں')}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">{t(lang, 'Protected', 'محفوظ')}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {subTab === 'customers' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
                {t(lang, 'Customer Accounts & Khata Balances', 'کسٹمر اکاؤنٹس اور کھاتہ بیلنس')}
              </h2>
              <span className="text-xs font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400">
                {t(lang, 'Total Khata:', 'کل کھاتہ:')}{' '}
                {formatPkr(data.customers.reduce((sum, c) => sum + (Number(c.khataBalancePkr) || 0), 0))}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 text-start font-medium">{t(lang, 'Customer', 'کسٹمر')}</th>
                    <th className="py-3 px-4 text-start font-medium">{t(lang, 'Source', 'ذریعہ')}</th>
                    <th className="py-3 px-4 text-end font-medium">{t(lang, 'Orders', 'آرڈرز')}</th>
                    <th className="py-3 px-4 text-end font-medium">{t(lang, 'Khata Due', 'کھاتہ بقایا')}</th>
                    <th className="py-3 px-4 text-end font-medium">{t(lang, 'Last Order', 'آخری آرڈر')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredCustomers.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-950 dark:text-white">{c.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {c.phone} {c.address ? `· ${c.address}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 capitalize">
                        {(c.source || 'pos').replace('_', ' ')}
                        {c.websiteLoggedIn ? ' · Logged in' : ''}
                      </td>
                      <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {c.totalOrders ?? 0}
                      </td>
                      <td className="py-3 px-4 text-end font-mono tabular-nums font-semibold">
                        <span
                          className={
                            (c.khataBalancePkr || 0) > 0
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {formatPkr(c.khataBalancePkr || 0)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-end text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatRelativeTime(c.lastOrderAt, Date.now(), lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {data.khataTransactions.length > 0 && (
            <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h3 className="font-display font-semibold text-sm text-slate-950 dark:text-white">
                  {t(lang, 'Recent Khata Transactions', 'تازہ کھاتہ لین دین')}
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.khataTransactions.slice(0, 10).map((tx) => (
                  <div key={tx.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{tx.customerName}</span>
                      <span className="text-slate-500 ms-2 capitalize">{tx.type.replace('_', ' ')}</span>
                      {tx.referenceNote && <span className="text-slate-500 ms-2">· {tx.referenceNote}</span>}
                    </div>
                    <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatPkr(tx.amountPkr)} · Bal {formatPkr(tx.balanceAfterPkr)}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {subTab === 'attendance' && (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
              {t(lang, 'Staff Roster & Today Attendance', 'سٹاف تفصیلات اور حاضری')}
            </h2>
          </div>
          {data.staff.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {t(lang, 'No staff roster entries recorded yet.', 'ابھی کوئی سٹاف ریکارڈ نہیں ہے۔')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4 text-start font-medium">{t(lang, 'Staff Member', 'سٹاف')}</th>
                    <th className="py-3 px-4 text-start font-medium">{t(lang, 'Shift', 'شفٹ')}</th>
                    <th className="py-3 px-4 text-end font-medium">{t(lang, 'Monthly Salary', 'تنخواہ')}</th>
                    <th className="py-3 px-4 text-end font-medium">{t(lang, 'Attendance', 'آج کی حاضری')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.staff.map((st) => {
                    const att = data.attendance.find((a) => a.staffId === st.id || a.staffName === st.name);
                    return (
                      <tr key={st.id}>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-950 dark:text-white">{st.name}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {st.role || 'Staff'} {st.phone ? `· ${st.phone}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">{st.shift || '—'}</td>
                        <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {formatPkr(st.salaryPkr || 0)}
                        </td>
                        <td className="py-3 px-4 text-end text-xs font-semibold capitalize">
                          <span
                            className={
                              att?.status === 'present'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {att ? `${att.status}${att.checkIn ? ` · ${att.checkIn}` : ''}` : 'Not marked'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
