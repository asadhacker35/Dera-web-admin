import React, {useMemo, useState} from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  Upload,
  Utensils,
  X,
} from 'lucide-react';
import {getDownloadURL, ref, uploadBytes} from 'firebase/storage';
import {storage} from '../firebase';
import {useAdminData} from '../context/AdminDataContext';
import {formatPkr, safeExternalUrl, sanitizeId} from '../lib/format';
import {exportCsvFile} from '../lib/reports';
import {resolveVariantPricePkr, type MenuCategory, type MenuItem, type MenuModifierOption} from '../types';

const PRESET_VARIANT_SIZES = ['Small', 'Medium', 'Large', 'Extra Large', 'Half', 'Full'] as const;
const DRINK_PRESET_SIZES = [
  'Mineral Water Small (500ml)',
  'Mineral Water Large (1.5 Liter)',
  'Pepsi 500ml',
  'Pepsi 1.5 Liter',
  'Coca-Cola 500ml',
  'Coca-Cola 1.5 Liter',
  '7Up 1.5 Liter',
  'Sprite 1.5 Liter',
] as const;

export const MenuAndMigrationView: React.FC = () => {
  const {
    categories,
    menuItems,
    orders,
    safeSetDoc,
    safeUpdateDoc,
    safeDeleteDoc,
    pushToast,
  } = useAdminData();

  const [searchTerm, setSearchTerm] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [subTab, setSubTab] = useState<'catalog' | 'ranking'>('catalog');

  // Category modal
  const [editingCat, setEditingCat] = useState<Partial<MenuCategory> | null>(null);
  // Item modal
  const [editingItem, setEditingItem] = useState<Partial<MenuItem> | null>(null);
  const [showAdvancedFields, setShowAdvancedFields] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return menuItems.filter((m) => {
      if (catFilter !== 'all' && m.categoryId !== catFilter) return false;
      if (!q) return true;
      return m.name.toLowerCase().includes(q) || (m.description || '').toLowerCase().includes(q);
    });
  }, [menuItems, catFilter, searchTerm]);

  const itemRankings = useMemo(() => {
    const map = new Map<string, {qty: number; revenue: number}>();
    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      for (const li of o.items) {
        const cur = map.get(li.itemId) || {qty: 0, revenue: 0};
        map.set(li.itemId, {qty: cur.qty + li.quantity, revenue: cur.revenue + li.lineTotalPkr});
      }
    }
    return menuItems
      .map((item) => {
        const st = map.get(item.id) || {qty: 0, revenue: 0};
        return {item, qty: st.qty, revenue: st.revenue};
      })
      .sort((a, b) => b.qty - a.qty);
  }, [menuItems, orders]);

  const handleSaveCategory = async () => {
    if (!editingCat?.name?.trim()) {
      pushToast('warning', 'Category name is required.');
      return;
    }
    const id = editingCat.id || sanitizeId(editingCat.name);
    await safeSetDoc('menuCategories', id, {
      id,
      name: editingCat.name.trim(),
      urduName: editingCat.urduName || '',
      imageUrl: editingCat.imageUrl || '',
      sortOrder: Number(editingCat.sortOrder) || categories.length + 1,
      active: editingCat.active ?? true,
      updatedAt: new Date().toISOString(),
    });
    setEditingCat(null);
    pushToast('success', 'Category saved.');
  };

  const handleSaveItem = async () => {
    if (!editingItem?.name?.trim() || !editingItem.categoryId) {
      pushToast('warning', 'Dish name and category are required.');
      return;
    }
    const cat = categories.find((c) => c.id === editingItem.categoryId);
    const id = editingItem.id || `item_${sanitizeId(editingItem.name)}_${Date.now().toString().slice(-4)}`;
    const rawBasePrice = Math.max(0, Math.round(Number(editingItem.pricePkr) || 0));

    const cleanVariants: MenuModifierOption[] = (editingItem.variants || [])
      .filter((v) => v && v.name && v.name.trim())
      .slice(0, 60)
      .map((v, idx) => {
        const sizeLabel = v.name.trim().slice(0, 60);
        const exactPrice = Math.max(
          0,
          Math.round(
            typeof v.pricePkr === 'number' && !Number.isNaN(v.pricePkr)
              ? v.pricePkr
              : rawBasePrice + (Number(v.priceDeltaPkr) || 0),
          ),
        );
        return {
          id: v.id || `var_${sanitizeId(sizeLabel)}_${idx + 1}`,
          name: sizeLabel,
          pricePkr: exactPrice,
          priceDeltaPkr: exactPrice - rawBasePrice,
        };
      });

    const effectiveBasePrice =
      rawBasePrice > 0
        ? rawBasePrice
        : cleanVariants.length > 0
          ? Math.min(...cleanVariants.map((v) => v.pricePkr ?? 0))
          : 0;

    // Recompute priceDeltaPkr against effectiveBasePrice for full compatibility
    const finalVariants = cleanVariants.map((v) => ({
      ...v,
      priceDeltaPkr: (v.pricePkr ?? 0) - effectiveBasePrice,
    }));

    await safeSetDoc('menuItems', id, {
      id,
      categoryId: editingItem.categoryId,
      categoryName: cat?.name || editingItem.categoryName || '',
      name: editingItem.name.trim(),
      urduName: editingItem.urduName || '',
      description: editingItem.description || '',
      pricePkr: effectiveBasePrice,
      variants: finalVariants,
      imageUrl: editingItem.imageUrl || '',
      storagePath: editingItem.storagePath || '',
      prepStation: editingItem.prepStation || '',
      available: editingItem.available ?? true,
      sortOrder: Number(editingItem.sortOrder) || menuItems.length + 1,
      updatedAt: new Date().toISOString(),
    });
    setEditingItem(null);
    pushToast('success', 'Menu item & variants saved to shared Firebase catalog.');
  };

  const addPresetVariantToEditing = (sizeLabel: string) => {
    setEditingItem((prev) => {
      if (!prev) return prev;
      const existing = prev.variants || [];
      if (existing.some((v) => v.name.trim().toLowerCase() === sizeLabel.toLowerCase())) {
        return prev;
      }
      const nextVar: MenuModifierOption = {
        id: `var_${sanitizeId(sizeLabel)}_${Date.now().toString().slice(-4)}`,
        name: sizeLabel,
        pricePkr: Math.max(0, Math.round(Number(prev.pricePkr) || 0)),
        priceDeltaPkr: 0,
      };
      return {...prev, variants: [...existing, nextVar]};
    });
  };

  const addBlankVariantToEditing = () => {
    setEditingItem((prev) => {
      if (!prev) return prev;
      const existing = prev.variants || [];
      const nextVar: MenuModifierOption = {
        id: `var_custom_${Date.now().toString().slice(-5)}`,
        name: '',
        pricePkr: Math.max(0, Math.round(Number(prev.pricePkr) || 0)),
        priceDeltaPkr: 0,
      };
      return {...prev, variants: [...existing, nextVar]};
    });
  };

  const handleUploadItemPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingItem) return;
    setUploadingImage(true);
    try {
      const storagePath = `menuItems/${editingItem.id || Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const storageRef = ref(storage, storagePath);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      setEditingItem((prev) => (prev ? {...prev, imageUrl: url, storagePath} : prev));
      pushToast('success', 'Uploaded photo to Firebase Storage.');
    } catch (err) {
      pushToast('error', `Upload failed: ${err instanceof Error ? err.message : 'Check Storage rules'}`);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleExportCatalog = () => {
    exportCsvFile(
      'dera-shanwari-menu.csv',
      ['Category', 'Name', 'UrduName', 'Description', 'PricePKR', 'CostPricePKR', 'Available', 'ImageURL'],
      menuItems.map((m) => [
        m.categoryName,
        m.name,
        m.urduName || '',
        m.description || '',
        m.pricePkr,
        m.costPricePkr ?? '',
        m.available ? 'Yes' : 'No',
        m.imageUrl || '',
      ]),
    );
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {items?: Partial<MenuItem>[]};
      if (!Array.isArray(parsed.items)) throw new Error('Expected JSON with an "items" array.');
      let imported = 0;
      for (const row of parsed.items.slice(0, 150)) {
        if (!row.name || !row.categoryId) continue;
        const id = row.id || `imp_${sanitizeId(row.name)}`;
        await safeSetDoc('menuItems', id, {
          id,
          categoryId: row.categoryId,
          categoryName: row.categoryName || '',
          name: row.name,
          description: row.description || '',
          pricePkr: Math.max(0, Number(row.pricePkr) || 0),
          imageUrl: row.imageUrl || '',
          available: row.available ?? true,
          updatedAt: new Date().toISOString(),
        });
        imported++;
      }
      pushToast('success', `Imported ${imported} menu items from JSON.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Invalid JSON file.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="glass-panel rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800">
          {[
            {id: 'catalog' as const, label: `Catalog (${categories.length} / ${menuItems.length})`},
            {id: 'ranking' as const, label: 'Item Ranking'},
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                subTab === tab.id ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCatalog}
            className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <label className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON</span>
            <input type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() => setEditingCat({name: '', sortOrder: categories.length + 1, active: true})}
            className="px-3 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-cyan-200 flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Category</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingItem({
                name: '',
                categoryId: categories[0]?.id || '',
                pricePkr: 0,
                available: true,
              });
              setShowAdvancedFields(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Dish</span>
          </button>
        </div>
      </div>

      {subTab === 'ranking' && (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-800">
            <h3 className="text-sm font-bold text-white">Menu Item Ranking (Most Ordered, Least Ordered, Never Ordered)</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-800 bg-slate-900/60">
                  <th className="py-2.5 px-4">Rank</th>
                  <th className="py-2.5 px-4">Dish</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Qty Sold</th>
                  <th className="py-2.5 px-4 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {itemRankings.map((row, idx) => (
                  <tr key={row.item.id}>
                    <td className="py-2.5 px-4 font-mono text-slate-400">#{idx + 1}</td>
                    <td className="py-2.5 px-4 font-semibold text-white">{row.item.name}</td>
                    <td className="py-2.5 px-4 text-slate-300">{row.item.categoryName}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-cyan-300">
                      {row.qty === 0 ? 'Never ordered' : row.qty}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-white">
                      {formatPkr(row.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'catalog' && (
        <div className="space-y-4">

          {/* Filter & Categories */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search dishes..."
                className="w-full min-h-[40px] ps-9 pe-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
            >
              <option value="all">All Categories ({categories.length})</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Categories Horizontal Strip */}
          {categories.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {categories.map((c) => (
                <div
                  key={c.id}
                  className="clay-card rounded-xl px-3 py-2 flex items-center gap-2 text-xs shrink-0"
                >
                  <span className="font-semibold text-white">{c.name}</span>
                  <button
                    type="button"
                    onClick={() => setEditingCat(c)}
                    className="text-slate-400 hover:text-cyan-300 cursor-pointer"
                    title="Edit category"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Menu Items Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredItems.map((item) => {
              const imgUrl = safeExternalUrl(item.imageUrl);
              return (
                <div key={item.id} className="clay-card rounded-2xl p-3.5 flex gap-3.5 items-center">
                  <div className="w-20 h-20 rounded-xl bg-slate-900 overflow-hidden shrink-0">
                    {imgUrl ? (
                      <img
                        src={imgUrl}
                        alt={item.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-600">
                        <Utensils className="w-6 h-6" />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-sm text-white truncate">{item.name}</div>
                      <span className="font-mono text-xs font-bold text-cyan-300 tabular-nums shrink-0">
                        {formatPkr(item.pricePkr)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {item.categoryName}
                    </div>
                    {item.variants && item.variants.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {item.variants.length > 6 ? (
                          <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-[10px] font-semibold text-cyan-200 tabular-nums">
                            {item.variants.length} Variants (Drinks &amp; Liter Sizes)
                          </span>
                        ) : (
                          item.variants.map((v) => (
                            <span
                              key={v.id || v.name}
                              className="px-1.5 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-500/25 text-[10px] font-semibold text-cyan-200 tabular-nums"
                            >
                              {v.name}: Rs {resolveVariantPricePkr(item.pricePkr, v)}
                            </span>
                          ))
                        )}
                      </div>
                    )}
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          safeUpdateDoc('menuItems', item.id, {
                            available: !item.available,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          item.available
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {item.available ? 'Available' : 'Unavailable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingItem(item);
                          setShowAdvancedFields(false);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 text-[11px] cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => safeDeleteDoc('menuItems', item.id)}
                        className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                        title="Delete item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Category Modal */}
      {editingCat && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="glass-panel rounded-3xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Category</h3>
              <button onClick={() => setEditingCat(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              value={editingCat.name || ''}
              onChange={(e) => setEditingCat({...editingCat, name: e.target.value})}
              placeholder="Category name"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
            />
            <input
              type="text"
              value={editingCat.urduName || ''}
              onChange={(e) => setEditingCat({...editingCat, urduName: e.target.value})}
              placeholder="Urdu name (optional)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
            />
            <input
              type="number"
              value={editingCat.sortOrder ?? 1}
              onChange={(e) => setEditingCat({...editingCat, sortOrder: Number(e.target.value)})}
              placeholder="Sort order"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
            />
            <button
              type="button"
              onClick={handleSaveCategory}
              className="w-full py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              Save Category
            </button>
          </div>
        </div>
      )}

      {/* Simplified Dish Modal: Product Name, Main Price, Description, and Variants (Small/Medium/Large/Drinks) */}
      {editingItem && (() => {
        const isDrinksItem =
          editingItem.categoryId === 'drinks' ||
          /drink|botal|bottle|beverage/i.test(editingItem.categoryName || editingItem.name || '');
        const activePresets = isDrinksItem ? DRINK_PRESET_SIZES : PRESET_VARIANT_SIZES;
        return (
          <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
            <div className="bg-[#0b1328] border border-slate-700/90 shadow-2xl rounded-3xl max-w-lg w-full p-4 sm:p-6 space-y-3.5 max-h-[92vh] overflow-y-auto overflow-x-hidden">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white">
                    {editingItem.id ? 'Edit Product & Variants' : 'Add New Dish'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Main price stays selectable too—add sizes or bottle variants below.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 min-w-0">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Product Name</label>
                  <input
                    type="text"
                    value={editingItem.name || ''}
                    onChange={(e) => setEditingItem({...editingItem, name: e.target.value})}
                    placeholder="Dish or Drink name"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Main Price (PKR)</label>
                  <input
                    type="number"
                    min={0}
                    value={editingItem.pricePkr ?? 0}
                    onChange={(e) => setEditingItem({...editingItem, pricePkr: Number(e.target.value)})}
                    placeholder="Price PKR"
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editingItem.description || ''}
                  onChange={(e) => setEditingItem({...editingItem, description: e.target.value})}
                  placeholder="Short description..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>

              {/* Size / Variant Price Builder */}
              <div className="rounded-2xl bg-slate-950/90 border border-slate-800 p-3 sm:p-3.5 space-y-2.5 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-cyan-300">
                      {isDrinksItem
                        ? 'All Cold Drinks & Liter Variants'
                        : 'Variants & Sizes (Small, Medium, Large, Half)'}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {isDrinksItem
                        ? 'Add all companies & bottle sizes with separate PKR prices.'
                        : 'Tap a size below or add your own with exact PKR price.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addBlankVariantToEditing}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-400 text-slate-950 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Variant</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {activePresets.map((preset) => {
                    const alreadyAdded = (editingItem.variants || []).some(
                      (v) => v.name.trim().toLowerCase() === preset.toLowerCase(),
                    );
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={alreadyAdded}
                        onClick={() => addPresetVariantToEditing(preset)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          alreadyAdded
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 cursor-default'
                            : 'bg-slate-900 border border-slate-700 text-slate-200 hover:border-cyan-400'
                        }`}
                      >
                        {alreadyAdded ? `✓ ${preset}` : `+ ${preset}`}
                      </button>
                    );
                  })}
                </div>

                {(editingItem.variants || []).length > 0 && (
                  <div className="space-y-2 pt-1 max-h-60 overflow-y-auto overflow-x-hidden">
                    {(editingItem.variants || []).map((variant, idx) => {
                      const currentVal =
                        typeof variant.pricePkr === 'number' && !Number.isNaN(variant.pricePkr)
                          ? variant.pricePkr
                          : Math.max(0, (Number(editingItem.pricePkr) || 0) + (Number(variant.priceDeltaPkr) || 0));
                      return (
                        <div key={variant.id || idx} className="flex items-center gap-1.5 w-full min-w-0">
                          <input
                            type="text"
                            value={variant.name}
                            onChange={(e) => {
                              const next = [...(editingItem.variants || [])];
                              next[idx] = {...next[idx], name: e.target.value};
                              setEditingItem({...editingItem, variants: next});
                            }}
                            placeholder={isDrinksItem ? 'e.g. Pepsi 1.5 Liter' : 'Size (Small, Medium, Large)'}
                            className="min-w-0 flex-1 px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                          />
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[11px] text-slate-400 font-mono">Rs</span>
                            <input
                              type="number"
                              min={0}
                              value={currentVal}
                              onChange={(e) => {
                                const next = [...(editingItem.variants || [])];
                                const p = Math.max(0, Number(e.target.value) || 0);
                                next[idx] = {
                                  ...next[idx],
                                  pricePkr: p,
                                  priceDeltaPkr: p - (Number(editingItem.pricePkr) || 0),
                                };
                                setEditingItem({...editingItem, variants: next});
                              }}
                              placeholder="Price"
                              className="w-[74px] sm:w-24 px-2 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white font-mono"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next = (editingItem.variants || []).filter((_, i) => i !== idx);
                              setEditingItem({...editingItem, variants: next});
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 cursor-pointer shrink-0"
                            title="Remove variant"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Optional Category & Photo toggle (expanded by default only for New Dish) */}
              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowAdvancedFields((v) => !v)}
                  className="text-[11px] font-semibold text-slate-400 hover:text-cyan-300 cursor-pointer"
                >
                  {showAdvancedFields ? '▾ Hide Category & Photo Settings' : '▸ Category & Photo Settings (Optional)'}
                </button>
                {showAdvancedFields && (
                  <div className="mt-2.5 space-y-2.5 rounded-2xl bg-slate-950/60 border border-slate-800/80 p-3">
                    <select
                      value={editingItem.categoryId || ''}
                      onChange={(e) => setEditingItem({...editingItem, categoryId: e.target.value})}
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="url"
                      value={editingItem.imageUrl || ''}
                      onChange={(e) => setEditingItem({...editingItem, imageUrl: e.target.value})}
                      placeholder="Photo URL (optional)"
                      className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                    />
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-cyan-200 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingImage ? 'Uploading...' : 'Upload Photo'}</span>
                      <input type="file" accept="image/*" onChange={handleUploadItemPhoto} className="hidden" />
                    </label>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleSaveItem}
                className="w-full py-3 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Save Menu Item</span>
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
