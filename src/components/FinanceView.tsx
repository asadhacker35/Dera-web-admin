import React, { useMemo, useState } from 'react';
import { Plus, Save } from 'lucide-react';
import type { EcosystemData, LanguageCode, RestaurantSettingsDoc } from '../types/restaurant';
import type { EcosystemSummary } from '../utils/monitoring';
import { computeDepartmentSales, formatPkr } from '../utils/monitoring';
import { FIREBASE_META } from '../firebase/client';
import { t } from '../i18n/copy';

interface FinanceViewProps {
  data: EcosystemData;
  summary: EcosystemSummary;
  lang: LanguageCode;
  onAddExpense: (input: { title: string; category: string; amountPkr: number; notes?: string }) => Promise<boolean>;
  onSaveSettings: (patch: Partial<RestaurantSettingsDoc>) => Promise<boolean>;
}

export const FinanceView: React.FC<FinanceViewProps> = ({
  data,
  summary,
  lang,
  onAddExpense,
  onSaveSettings,
}) => {
  const [tab, setTab] = useState<'finance' | 'settings'>('finance');

  // Expense form state
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState('Meat & Poultry');
  const [expAmount, setExpAmount] = useState('');

  // Settings form state
  const [name, setName] = useState(data.settings.name || '');
  const [urduName, setUrduName] = useState(data.settings.urduName || '');
  const [phone, setPhone] = useState(data.settings.phone || '');
  const [easypaisaNumber, setEasypaisaNumber] = useState(data.settings.easypaisaNumber || '');
  const [jazzcashNumber, setJazzcashNumber] = useState(data.settings.jazzcashNumber || '');
  const [deliveryFee, setDeliveryFee] = useState(String(data.settings.defaultDeliveryFeePkr ?? 150));
  const [closingTime, setClosingTime] = useState(data.settings.dailyClosingTime || '12:00');

  React.useEffect(() => {
    setName(data.settings.name || '');
    setUrduName(data.settings.urduName || '');
    setPhone(data.settings.phone || '');
    setEasypaisaNumber(data.settings.easypaisaNumber || '');
    setJazzcashNumber(data.settings.jazzcashNumber || '');
    setDeliveryFee(String(data.settings.defaultDeliveryFeePkr ?? 150));
    setClosingTime(data.settings.dailyClosingTime || '12:00');
  }, [data.settings]);

  const deptSales = useMemo(
    () => computeDepartmentSales(data.orders, summary.cycleStartMs),
    [data.orders, summary.cycleStartMs],
  );

  const handleExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onAddExpense({
      title: expTitle,
      category: expCategory,
      amountPkr: Number(expAmount),
    });
    if (ok) {
      setExpTitle('');
      setExpAmount('');
    }
  };

  const handleSettingsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      name,
      urduName,
      phone,
      easypaisaNumber,
      jazzcashNumber,
      defaultDeliveryFeePkr: Number(deliveryFee) || 0,
      dailyClosingTime: closingTime,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg border border-slate-200 dark:border-slate-700/70 w-fit">
        <button
          type="button"
          onClick={() => setTab('finance')}
          className={`px-4 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
            tab === 'finance'
              ? 'bg-white dark:bg-[#111827] text-slate-950 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {t(lang, 'Sales, 4-Dept & Expenses', 'سیلز، 4 ڈیپارٹمنٹ اور اخراجات')}
        </button>
        <button
          type="button"
          onClick={() => setTab('settings')}
          className={`px-4 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
            tab === 'settings'
              ? 'bg-white dark:bg-[#111827] text-slate-950 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {t(lang, 'Restaurant & Connected Apps', 'ریسٹورنٹ اور ایپ کنکشن')}
        </button>
      </div>

      {tab === 'finance' ? (
        <div className="space-y-6">
          {/* 4-Department Sales Breakdown */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
                {t(lang, '4-Department Sales Breakdown (Today)', '4 ڈیپارٹمنٹ سیلز رپورٹ (آج)')}
              </h2>
              <span className="text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                {formatPkr(summary.salesTodayPkr)}
              </span>
            </div>
            {deptSales.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {t(lang, 'No department sales in the active cycle yet.', 'ابھی کوئی سیلز ریکارڈ نہیں ہے۔')}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 rtl:sm:divide-x-reverse">
                {deptSales.map((d) => (
                  <div key={d.department} className="p-5">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{d.department}</div>
                    <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-950 dark:text-white">
                      {formatPkr(d.revenuePkr)}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {d.itemsSold} {t(lang, 'items', 'آئٹمز')} · {d.sharePercent}%
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Expenses Logger + History */}
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
                {t(lang, 'Daily Expenses', 'روزانہ کے اخراجات')}
              </h2>
              <span className="text-xs font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400">
                {formatPkr(summary.expensesTodayPkr)}
              </span>
            </div>

            <form
              onSubmit={handleExpenseSubmit}
              className="p-5 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
            >
              <div className="sm:col-span-5">
                <label htmlFor="exp-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t(lang, 'Expense Title', 'تفصیل')}
                </label>
                <input
                  id="exp-title"
                  type="text"
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="e.g. Fresh Mutton Supply"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="exp-cat" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t(lang, 'Category', 'کیٹیگری')}
                </label>
                <select
                  id="exp-cat"
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="Meat & Poultry">Meat & Poultry</option>
                  <option value="Vegetables & Groceries">Vegetables & Groceries</option>
                  <option value="Utilities & Gas">Utilities & Gas</option>
                  <option value="Staff & Wages">Staff & Wages</option>
                  <option value="Maintenance">Maintenance</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="exp-amt" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t(lang, 'Amount (PKR)', 'رقم')}
                </label>
                <input
                  id="exp-amt"
                  type="number"
                  min={1}
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="2500"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="w-full h-9 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t(lang, 'Log Expense', 'شامل کریں')}</span>
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.expenses.slice(0, 15).map((exp) => (
                <div key={exp.id} className="px-5 py-3 flex items-center justify-between gap-3 text-sm">
                  <div>
                    <div className="font-medium text-slate-950 dark:text-white">{exp.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {exp.category} · {exp.dateKey}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                    -{formatPkr(exp.amountPkr)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Restaurant Settings Form */}
          <section className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h2 className="font-display font-bold text-base text-slate-950 dark:text-white mb-4">
              {t(lang, 'Restaurant & Payment Account Settings', 'ریسٹورنٹ اور پیمنٹ اکاؤنٹ سیٹنگز')}
            </h2>
            <form onSubmit={handleSettingsSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="set-name" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t(lang, 'Restaurant Name', 'ریسٹورنٹ کا نام')}
                </label>
                <input
                  id="set-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label htmlFor="set-urdu" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t(lang, 'Urdu Name', 'اردو نام')}
                </label>
                <input
                  id="set-urdu"
                  type="text"
                  value={urduName}
                  onChange={(e) => setUrduName(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label htmlFor="set-phone" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t(lang, 'Phone / WhatsApp', 'فون / واٹس ایپ')}
                </label>
                <input
                  id="set-phone"
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div>
                <label htmlFor="set-close" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t(lang, 'Daily Closing Time', 'روزانہ کلوزنگ ٹائم')}
                </label>
                <input
                  id="set-close"
                  type="time"
                  value={closingTime}
                  onChange={(e) => setClosingTime(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
              <div>
                <label htmlFor="set-ep" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  EasyPaisa Account
                </label>
                <input
                  id="set-ep"
                  type="text"
                  value={easypaisaNumber}
                  onChange={(e) => setEasypaisaNumber(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
              <div>
                <label htmlFor="set-jc" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  JazzCash Account
                </label>
                <input
                  id="set-jc"
                  type="text"
                  value={jazzcashNumber}
                  onChange={(e) => setJazzcashNumber(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
              <div>
                <label htmlFor="set-fee" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t(lang, 'Default Delivery Fee (PKR)', 'ڈیلیوری فیس')}
                </label>
                <input
                  id="set-fee"
                  type="number"
                  min={0}
                  value={deliveryFee}
                  onChange={(e) => setDeliveryFee(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2 pt-2">
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{t(lang, 'Save & Sync to All Apps', 'محفوظ کریں اور تمام ایپس پر سنک کریں')}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Connected Ecosystem Technical Confirmation */}
          <section className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
              {t(lang, 'Shared Backend Connection', 'مشترکہ فائربیس کنکشن')}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {t(
                lang,
                'This Admin Console connects to the exact same Firestore database used by your Counter POS App, Waiter App, Rider Delivery App, and Customer Ordering Website.',
                'یہ ایڈمن کنسول بالکل اسی فائربیس ڈیٹابیس سے جڑا ہوا ہے جو آپ کی کاؤنٹر ایپ، ویٹر ایپ، رائیڈر ایپ اور کسٹمر ویب سائٹ استعمال کرتی ہیں۔',
              )}
            </p>
            <dl className="space-y-2.5 text-xs border-t border-slate-200 dark:border-slate-800 pt-3">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Firebase Project</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100">{FIREBASE_META.projectId}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Firestore Database</dt>
                <dd className="font-mono text-slate-900 dark:text-slate-100 truncate max-w-[200px]" title={FIREBASE_META.databaseId}>
                  {FIREBASE_META.databaseId}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Connected Apps</dt>
                <dd className="font-medium text-emerald-700 dark:text-emerald-400">
                  Counter · Waiter · Website · Rider
                </dd>
              </div>
              {data.settings.customerWebUrl && (
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Customer Website</dt>
                  <dd className="font-mono text-blue-700 dark:text-blue-400 truncate max-w-[200px]">
                    {data.settings.customerWebUrl}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        </div>
      )}
    </div>
  );
};
