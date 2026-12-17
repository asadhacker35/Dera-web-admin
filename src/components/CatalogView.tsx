import React, { useMemo, useState } from 'react';
import { Minus, Plus, Search } from 'lucide-react';
import type {
  EcosystemData,
  InventoryItemDoc,
  LanguageCode,
  MenuItemDoc,
} from '../types/restaurant';
import { formatPkr } from '../utils/monitoring';
import { t } from '../i18n/copy';

interface CatalogViewProps {
  data: EcosystemData;
  lang: LanguageCode;
  onToggleMenuAvailability: (item: MenuItemDoc) => void;
  onAdjustInventory: (item: InventoryItemDoc, delta: number) => void;
}

export const CatalogView: React.FC<CatalogViewProps> = ({
  data,
  lang,
  onToggleMenuAvailability,
  onAdjustInventory,
}) => {
  const [tab, setTab] = useState<'menu' | 'inventory'>('menu');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();

  const filteredMenu = useMemo(
    () =>
      data.menuItems.filter(
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          (m.categoryName || '').toLowerCase().includes(q) ||
          (m.department || '').toLowerCase().includes(q),
      ),
    [data.menuItems, q],
  );

  const filteredInventory = useMemo(
    () =>
      data.inventoryItems.filter(
        (inv) => !q || inv.name.toLowerCase().includes(q) || (inv.category || '').toLowerCase().includes(q),
      ),
    [data.inventoryItems, q],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg border border-slate-200 dark:border-slate-700/70 w-fit">
          <button
            type="button"
            onClick={() => setTab('menu')}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              tab === 'menu'
                ? 'bg-white dark:bg-[#111827] text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t(lang, `Menu Dishes (${data.menuItems.length})`, `مینو ڈشز (${data.menuItems.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setTab('inventory')}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              tab === 'inventory'
                ? 'bg-white dark:bg-[#111827] text-slate-950 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t(lang, `Kitchen Stock (${data.inventoryItems.length})`, `کچن سٹاک (${data.inventoryItems.length})`)}
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(lang, 'Filter dishes or stock...', 'ڈش یا سٹاک تلاش کریں...')}
            aria-label="Filter catalog"
            className="w-full h-9 ps-9 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />
        </div>
      </div>

      {tab === 'menu' ? (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
              {t(lang, 'Live Menu Availability (Synced to All Apps)', 'لائیو مینو (تمام ایپس میں اپ ڈیٹ)')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t(
                lang,
                'Marking a dish Out of Stock immediately hides or disables it on Customer Website, Counter POS, and Waiter App.',
                'کسی بھی ڈش کو بند کرنے پر وہ ویب سائٹ، کاؤنٹر اور ویٹر ایپ پر فوری اپ ڈیٹ ہو جاتی ہے۔',
              )}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 text-start font-medium">{t(lang, 'Dish', 'ڈش')}</th>
                  <th className="py-3 px-4 text-start font-medium">{t(lang, 'Department / Station', 'ڈیپارٹمنٹ')}</th>
                  <th className="py-3 px-4 text-end font-medium">{t(lang, 'Price', 'قیمت')}</th>
                  <th className="py-3 px-4 text-end font-medium">{t(lang, 'Availability', 'دستیابی')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMenu.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-950 dark:text-white">{item.name}</div>
                      {item.urduName && (
                        <div className="text-xs text-slate-500 dark:text-slate-400">{item.urduName}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                      {item.department || item.categoryName || 'General'}
                      {item.prepStation ? ` · ${item.prepStation}` : ''}
                    </td>
                    <td className="py-3 px-4 text-end font-mono tabular-nums font-semibold text-slate-950 dark:text-white whitespace-nowrap">
                      {formatPkr(item.pricePkr)}
                    </td>
                    <td className="py-3 px-4 text-end whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onToggleMenuAvailability(item)}
                        aria-label={`Toggle availability for ${item.name}`}
                        className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          item.available
                            ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50'
                            : 'border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50'
                        }`}
                      >
                        {item.available ? t(lang, 'Available', 'دستیاب') : t(lang, 'Out of Stock', 'ختم')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
              {t(lang, 'Kitchen Inventory & Low-Stock Monitor', 'کچن انوینٹری اور کم سٹاک الرٹ')}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 text-start font-medium">{t(lang, 'Ingredient', 'آئٹم')}</th>
                  <th className="py-3 px-4 text-end font-medium">{t(lang, 'Current Stock', 'موجودہ سٹاک')}</th>
                  <th className="py-3 px-4 text-end font-medium">{t(lang, 'Min Level', 'کم از کم')}</th>
                  <th className="py-3 px-4 text-end font-medium">{t(lang, 'Quick Adjust', 'تبدیلی')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredInventory.map((inv) => {
                  const low = typeof inv.minStock === 'number' && inv.currentStock <= inv.minStock;
                  return (
                    <tr key={inv.id}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-950 dark:text-white">{inv.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {inv.category || 'Kitchen'}
                          {low && (
                            <span className="text-rose-700 dark:text-rose-400 font-semibold ms-2">
                              · {t(lang, 'Low stock', 'کم سٹاک')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-end font-mono tabular-nums font-semibold text-slate-950 dark:text-white">
                        {inv.currentStock} {inv.unit}
                      </td>
                      <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {inv.minStock ?? '—'} {inv.unit}
                      </td>
                      <td className="py-3 px-4 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onAdjustInventory(inv, -1)}
                            aria-label={`Decrease stock for ${inv.name}`}
                            className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onAdjustInventory(inv, 1)}
                            aria-label={`Increase stock for ${inv.name}`}
                            className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
