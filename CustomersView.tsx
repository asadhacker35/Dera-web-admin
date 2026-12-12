import React, {useMemo, useState} from 'react';
import {
  ExternalLink,
  Globe,
  MapPin,
  MessageCircle,
  Navigation,
  PackageCheck,
  Phone,
  Search,
  ShoppingBag,
  Star,
  UserCheck,
  Utensils,
} from 'lucide-react';
import {useAdminData} from '../context/AdminDataContext';
import {formatKarachiTime, formatPkr, normalizePkPhone, toWhatsAppNumber} from '../lib/format';
import type {CustomerRecord, OrderRecord, OrderReview} from '../types';

interface UnifiedCustomerSummary {
  key: string;
  name: string;
  phone: string;
  normalizedPhone: string;
  address: string;
  deliveryInstructions?: string;
  addressLabel?: 'Home' | 'Office' | 'Other';
  lastLat?: number;
  lastLng?: number;
  locationMapUrl?: string;
  locationUpdatedAt?: string;
  websiteLoggedIn: boolean;
  loggedInAt?: string;
  source?: string;
  khataBalancePkr: number;
  totalOrdersCount: number;
  totalBuyPkr: number;
  totalItemsQty: number;
  lastOrderAt?: string;
  orders: OrderRecord[];
  itemsBreakdown: {name: string; qty: number; spentPkr: number}[];
  reviewsSubmitted: OrderReview[];
}

type DirectoryFilter = 'all' | 'web_login' | 'live_gps' | 'repeat' | 'reviewed';

export const CustomersView: React.FC = () => {
  const {customers, orders, reviews} = useAdminData();
  const [subTab, setSubTab] = useState<'directory' | 'reviews'>('directory');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<DirectoryFilter>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const reviewByOrderId = useMemo(() => {
    const map = new Map<string, OrderReview>();
    for (const r of reviews) {
      map.set(r.orderId || r.id, r);
    }
    return map;
  }, [reviews]);

  const unifiedCustomers = useMemo(() => {
    const byKey = new Map<
      string,
      {
        key: string;
        doc?: CustomerRecord;
        orders: OrderRecord[];
        fallbackName: string;
        fallbackPhone: string;
        fallbackAddress: string;
        fallbackLat?: number;
        fallbackLng?: number;
        fallbackMapUrl?: string;
        fallbackInstructions?: string;
        fallbackAddressLabel?: 'Home' | 'Office' | 'Other';
      }
    >();

    const resolvePhoneGroupKey = (rawPhone?: string, fallbackId?: string): string => {
      const p = (rawPhone || '').trim();
      if (p && !/^table-/i.test(p)) {
        const norm = normalizePkPhone(p);
        if (norm.length >= 7) return `ph_${norm}`;
      }
      return fallbackId || `anon_${Math.random().toString(36).slice(2, 8)}`;
    };

    for (const c of customers) {
      const key = resolvePhoneGroupKey(c.phone, `doc_${c.id}`);
      const existing = byKey.get(key);
      if (existing) {
        existing.doc = {
          ...existing.doc,
          ...c,
          lastLat: c.lastLat ?? existing.doc?.lastLat,
          lastLng: c.lastLng ?? existing.doc?.lastLng,
          locationMapUrl: c.locationMapUrl || existing.doc?.locationMapUrl,
          websiteLoggedIn: Boolean(c.websiteLoggedIn || existing.doc?.websiteLoggedIn),
          address: c.address || existing.doc?.address,
          name: c.name || existing.doc?.name || 'Customer',
        };
      } else {
        byKey.set(key, {
          key,
          doc: c,
          orders: [],
          fallbackName: c.name || 'Customer',
          fallbackPhone: c.phone || '',
          fallbackAddress: c.address || '',
          fallbackLat: c.lastLat,
          fallbackLng: c.lastLng,
          fallbackMapUrl: c.locationMapUrl,
          fallbackInstructions: c.deliveryInstructions,
          fallbackAddressLabel: c.addressLabel,
        });
      }
    }

    const asAddressLabel = (val?: string): 'Home' | 'Office' | 'Other' | undefined =>
      val === 'Home' || val === 'Office' || val === 'Other' ? val : undefined;

    for (const o of orders) {
      const rawPhone = (o.customerPhone || '').trim();
      const isTablePlaceholder = !rawPhone || /^table-/i.test(rawPhone);
      if (isTablePlaceholder && (!o.customerName || /guest$/i.test(o.customerName))) {
        continue;
      }
      const key = resolvePhoneGroupKey(rawPhone, `ord_${o.customerId || o.id}`);
      const existing = byKey.get(key);
      if (existing) {
        existing.orders.push(o);
        if (!existing.fallbackName || existing.fallbackName === 'Customer') {
          existing.fallbackName = o.customerName || existing.fallbackName;
        }
        if (!existing.fallbackPhone && rawPhone) existing.fallbackPhone = rawPhone;
        if (!existing.fallbackAddress && o.deliveryAddress) existing.fallbackAddress = o.deliveryAddress;
        if (existing.fallbackLat === undefined && typeof o.deliveryLat === 'number') {
          existing.fallbackLat = o.deliveryLat;
          existing.fallbackLng = o.deliveryLng;
          existing.fallbackMapUrl = o.locationMapUrl;
        }
        if (!existing.fallbackInstructions && o.deliveryInstructions) {
          existing.fallbackInstructions = o.deliveryInstructions;
        }
        if (!existing.fallbackAddressLabel && o.deliveryAddressLabel) {
          existing.fallbackAddressLabel = asAddressLabel(o.deliveryAddressLabel);
        }
      } else {
        byKey.set(key, {
          key,
          orders: [o],
          fallbackName: o.customerName || 'Customer',
          fallbackPhone: rawPhone,
          fallbackAddress: o.deliveryAddress || '',
          fallbackLat: o.deliveryLat,
          fallbackLng: o.deliveryLng,
          fallbackMapUrl: o.locationMapUrl,
          fallbackInstructions: o.deliveryInstructions,
          fallbackAddressLabel: asAddressLabel(o.deliveryAddressLabel),
        });
      }
    }

    const list: UnifiedCustomerSummary[] = [];
    for (const entry of byKey.values()) {
      const sortedOrders = [...entry.orders].sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || ''),
      );
      const nonCancelled = sortedOrders.filter((o) => o.status !== 'cancelled');
      const totalBuyPkr = nonCancelled.reduce((s, o) => s + (o.totalPkr || 0), 0);

      const itemMap = new Map<string, {name: string; qty: number; spentPkr: number}>();
      let totalItemsQty = 0;
      const custReviews: OrderReview[] = [];
      for (const ord of nonCancelled) {
        for (const li of ord.items || []) {
          const itemKey = (li.name || 'Item').trim();
          const prev = itemMap.get(itemKey) || {name: itemKey, qty: 0, spentPkr: 0};
          prev.qty += li.quantity || 1;
          prev.spentPkr += li.lineTotalPkr || 0;
          itemMap.set(itemKey, prev);
          totalItemsQty += li.quantity || 1;
        }
        const rev = reviewByOrderId.get(ord.id);
        if (rev) custReviews.push(rev);
      }
      for (const ord of sortedOrders) {
        if (ord.status === 'cancelled') {
          const rev = reviewByOrderId.get(ord.id);
          if (rev && !custReviews.some((r) => r.id === rev.id)) custReviews.push(rev);
        }
      }

      const itemsBreakdown = Array.from(itemMap.values()).sort((a, b) => b.qty - a.qty || b.spentPkr - a.spentPkr);
      const doc = entry.doc;
      const phone = doc?.phone || entry.fallbackPhone || '—';
      const normalizedPhone = phone && !/^table-/i.test(phone) ? normalizePkPhone(phone) : '';
      const lastLat = doc?.lastLat ?? entry.fallbackLat;
      const lastLng = doc?.lastLng ?? entry.fallbackLng;
      const locationMapUrl =
        doc?.locationMapUrl ||
        entry.fallbackMapUrl ||
        (typeof lastLat === 'number' && typeof lastLng === 'number'
          ? `https://maps.google.com/?q=${lastLat},${lastLng}`
          : undefined);
      const latestOrdAt = sortedOrders[0]?.createdAt;
      const lastOrderAt =
        doc?.lastOrderAt && latestOrdAt
          ? doc.lastOrderAt > latestOrdAt
            ? doc.lastOrderAt
            : latestOrdAt
          : doc?.lastOrderAt || latestOrdAt;

      list.push({
        key: entry.key,
        name: doc?.name || entry.fallbackName || 'Customer',
        phone,
        normalizedPhone,
        address: doc?.address || entry.fallbackAddress || '',
        deliveryInstructions: doc?.deliveryInstructions || entry.fallbackInstructions,
        addressLabel: doc?.addressLabel || entry.fallbackAddressLabel,
        lastLat,
        lastLng,
        locationMapUrl,
        locationUpdatedAt: doc?.locationUpdatedAt,
        websiteLoggedIn: Boolean(doc?.websiteLoggedIn || doc?.source === 'customer_web' || sortedOrders.some((o) => o.channel === 'customer_web')),
        loggedInAt: doc?.loggedInAt,
        source: doc?.source,
        khataBalancePkr: doc?.khataBalancePkr || 0,
        totalOrdersCount: Math.max(nonCancelled.length, doc?.totalOrders || 0),
        totalBuyPkr,
        totalItemsQty,
        lastOrderAt,
        orders: sortedOrders,
        itemsBreakdown,
        reviewsSubmitted: custReviews,
      });
    }

    return list.sort((a, b) => {
      const dtCmp = (b.lastOrderAt || b.loggedInAt || '').localeCompare(a.lastOrderAt || a.loggedInAt || '');
      if (dtCmp !== 0) return dtCmp;
      return b.totalBuyPkr - a.totalBuyPkr;
    });
  }, [customers, orders, reviewByOrderId]);

  const filteredCustomers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return unifiedCustomers.filter((c) => {
      if (filterMode === 'web_login' && !c.websiteLoggedIn) return false;
      if (filterMode === 'live_gps' && (c.lastLat === undefined || c.lastLng === undefined)) return false;
      if (filterMode === 'repeat' && c.totalOrdersCount < 2) return false;
      if (filterMode === 'reviewed' && c.reviewsSubmitted.length === 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.normalizedPhone.includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.itemsBreakdown.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [unifiedCustomers, searchTerm, filterMode]);

  const activeCustomer = useMemo(
    () =>
      filteredCustomers.find((c) => c.key === selectedKey) ||
      unifiedCustomers.find((c) => c.key === selectedKey) ||
      filteredCustomers[0] ||
      null,
    [filteredCustomers, unifiedCustomers, selectedKey],
  );

  const stats = useMemo(() => {
    const webLoggedCount = unifiedCustomers.filter((c) => c.websiteLoggedIn).length;
    const gpsCount = unifiedCustomers.filter((c) => typeof c.lastLat === 'number' && typeof c.lastLng === 'number').length;
    const totalSales = unifiedCustomers.reduce((s, c) => s + c.totalBuyPkr, 0);
    return {
      totalCustomers: unifiedCustomers.length,
      webLoggedCount,
      gpsCount,
      totalSales,
      reviewsCount: reviews.length,
    };
  }, [unifiedCustomers, reviews]);

  return (
    <div className="space-y-5">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="glass-panel rounded-2xl p-4 space-y-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-cyan-300" />
            <span>Total Customers</span>
          </div>
          <div className="text-2xl font-bold text-white tabular-nums">{stats.totalCustomers}</div>
        </div>
        <div className="glass-panel rounded-2xl p-4 space-y-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-emerald-300" />
            <span>Website Logged-In</span>
          </div>
          <div className="text-2xl font-bold text-emerald-300 tabular-nums">{stats.webLoggedCount}</div>
        </div>
        <div className="glass-panel rounded-2xl p-4 space-y-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Navigation className="w-3.5 h-3.5 text-cyan-300" />
            <span>Live GPS Shared</span>
          </div>
          <div className="text-2xl font-bold text-cyan-300 tabular-nums">{stats.gpsCount}</div>
        </div>
        <div className="glass-panel rounded-2xl p-4 space-y-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <ShoppingBag className="w-3.5 h-3.5 text-amber-300" />
            <span>Total Customer Sales</span>
          </div>
          <div className="text-xl font-bold text-white tabular-nums">{formatPkr(stats.totalSales)}</div>
        </div>
        <div className="glass-panel rounded-2xl p-4 space-y-1 col-span-2 md:col-span-1">
          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
            <span>Food &amp; Rider Reviews</span>
          </div>
          <div className="text-2xl font-bold text-amber-300 tabular-nums">{stats.reviewsCount}</div>
        </div>
      </div>

      {/* Sub-Tab Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-slate-950 border border-slate-800">
          <button
            type="button"
            onClick={() => setSubTab('directory')}
            className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition ${
              subTab === 'directory' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            Customers Directory ({unifiedCustomers.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('reviews')}
            className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer transition ${
              subTab === 'reviews' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            All Food &amp; Rider Reviews ({reviews.length})
          </button>
        </div>
      </div>

      {subTab === 'reviews' ? (
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
            <span>Submitted Customer Reviews (Dish &amp; Delivery Rider)</span>
          </h3>
          {reviews.length === 0 ? (
            <p className="text-xs text-slate-400 py-10 text-center">
              No reviews submitted yet. Customers can review food &amp; rider once their order is delivered.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {reviews.map((rev) => (
                <div key={rev.id} className="clay-card rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-white text-sm flex items-center gap-2">
                        <span>{rev.customerName || 'Customer'}</span>
                        <span className="font-mono text-xs text-cyan-300">#{rev.orderNumber}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">{formatKarachiTime(rev.createdAt)}</div>
                    </div>
                    {rev.viaWhatsApp && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                        WhatsApp Shared
                      </span>
                    )}
                  </div>

                  <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-300 font-semibold">Food Rating</span>
                      <span className="text-amber-300 font-bold">
                        {'★'.repeat(rev.itemRating)}
                        {'☆'.repeat(Math.max(0, 5 - rev.itemRating))} ({rev.itemRating}/5)
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">Dishes: {(rev.itemNames || []).join(', ')}</div>
                    {rev.itemComment && <p className="text-slate-200 pt-1">{rev.itemComment}</p>}
                  </div>

                  {typeof rev.riderRating === 'number' && rev.riderRating > 0 && (
                    <div className="rounded-xl bg-slate-950/75 border border-slate-800 p-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-cyan-300 font-semibold">
                          Rider{rev.riderName ? `: ${rev.riderName}` : ''}
                        </span>
                        <span className="text-amber-300 font-bold">
                          {'★'.repeat(rev.riderRating)}
                          {'☆'.repeat(Math.max(0, 5 - rev.riderRating))} ({rev.riderRating}/5)
                        </span>
                      </div>
                      {rev.riderTags && rev.riderTags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {rev.riderTags.map((tg) => (
                            <span key={tg} className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-200 text-[10px]">
                              {tg}
                            </span>
                          ))}
                        </div>
                      )}
                      {rev.riderComment && <p className="text-slate-200 pt-1">{rev.riderComment}</p>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Pane: Search + Customer List */}
          <div className="lg:col-span-5 glass-panel rounded-2xl p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search customer name, phone, address, or dish..."
                className="w-full min-h-[40px] ps-9 pe-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {(
                [
                  {id: 'all', label: 'All'},
                  {id: 'web_login', label: 'Website Login'},
                  {id: 'live_gps', label: 'Live GPS'},
                  {id: 'repeat', label: 'Repeat Buyers'},
                  {id: 'reviewed', label: 'Reviewed'},
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterMode(f.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition ${
                    filterMode === f.id
                      ? 'bg-cyan-400 text-slate-950 font-bold'
                      : 'bg-slate-900 border border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="space-y-2 max-h-[70vh] overflow-y-auto pr-1">
              {filteredCustomers.length === 0 ? (
                <p className="text-xs text-slate-400 py-10 text-center">
                  No customers found yet. Customers logging in on the Customer Website or placing orders appear here automatically.
                </p>
              ) : (
                filteredCustomers.map((c) => {
                  const isActive = activeCustomer?.key === c.key;
                  const hasGps = typeof c.lastLat === 'number' && typeof c.lastLng === 'number';
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => setSelectedKey(c.key)}
                      className={`w-full text-left rounded-2xl p-3.5 border transition cursor-pointer space-y-1.5 ${
                        isActive
                          ? 'bg-cyan-500/15 border-cyan-400/50 shadow-sm'
                          : 'clay-card border-slate-800/80 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">{c.name}</div>
                          <div className="text-xs font-mono text-cyan-300">{c.phone}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-bold text-emerald-300 tabular-nums">
                            {formatPkr(c.totalBuyPkr)}
                          </div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {c.totalOrdersCount} order(s)
                          </div>
                        </div>
                      </div>

                      {c.address && (
                        <div className="text-[11px] text-slate-400 truncate">{c.address}</div>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {c.websiteLoggedIn && (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold">
                            Website Login
                          </span>
                        )}
                        {hasGps && (
                          <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-200 text-[10px] font-semibold inline-flex items-center gap-1">
                            <MapPin className="w-2.5 h-2.5" />
                            <span>Live GPS</span>
                          </span>
                        )}
                        {c.reviewsSubmitted.length > 0 && (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-200 text-[10px] font-semibold">
                            ★ {c.reviewsSubmitted.length} Review(s)
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Pane: Selected Customer Complete Record */}
          <div className="lg:col-span-7 glass-panel rounded-2xl p-5 space-y-5">
            {!activeCustomer ? (
              <div className="py-16 text-center text-xs text-slate-400">
                Click any customer on the left to inspect their phone number, live GPS pin, total orders, items bought, and order history.
              </div>
            ) : (
              <>
                {/* Customer Header & Quick Call / WhatsApp */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-white">{activeCustomer.name}</h2>
                      {activeCustomer.websiteLoggedIn && (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold">
                          Customer Web Logged-In
                        </span>
                      )}
                      {activeCustomer.addressLabel && (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[11px]">
                          {activeCustomer.addressLabel}
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-mono text-cyan-300">{activeCustomer.phone}</div>
                    {activeCustomer.address && (
                      <div className="text-xs text-slate-300">
                        Address: <span className="text-white">{activeCustomer.address}</span>
                      </div>
                    )}
                    {activeCustomer.deliveryInstructions && (
                      <div className="text-xs text-slate-400">
                        Landmark / Note: {activeCustomer.deliveryInstructions}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs">
                    {activeCustomer.normalizedPhone && (
                      <>
                        <a
                          href={`tel:${activeCustomer.normalizedPhone}`}
                          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold inline-flex items-center gap-1.5"
                        >
                          <Phone className="w-3.5 h-3.5 text-cyan-300" />
                          <span>Call</span>
                        </a>
                        <a
                          href={`https://wa.me/${toWhatsAppNumber(activeCustomer.normalizedPhone)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/35 hover:bg-emerald-500/30 text-emerald-200 font-semibold inline-flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>
                      </>
                    )}
                  </div>
                </div>

                {/* Stats Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="clay-card rounded-2xl p-3 space-y-0.5">
                    <div className="text-slate-400">Total Orders</div>
                    <div className="text-lg font-bold text-white tabular-nums">{activeCustomer.totalOrdersCount}</div>
                  </div>
                  <div className="clay-card rounded-2xl p-3 space-y-0.5">
                    <div className="text-slate-400">Total Buy / Sale</div>
                    <div className="text-lg font-bold text-emerald-300 tabular-nums">
                      {formatPkr(activeCustomer.totalBuyPkr)}
                    </div>
                  </div>
                  <div className="clay-card rounded-2xl p-3 space-y-0.5">
                    <div className="text-slate-400">Total Items Bought</div>
                    <div className="text-lg font-bold text-cyan-300 tabular-nums">{activeCustomer.totalItemsQty}</div>
                  </div>
                  <div className="clay-card rounded-2xl p-3 space-y-0.5">
                    <div className="text-slate-400">Avg Order Value</div>
                    <div className="text-lg font-bold text-white tabular-nums">
                      {formatPkr(
                        activeCustomer.totalOrdersCount > 0
                          ? Math.round(activeCustomer.totalBuyPkr / activeCustomer.totalOrdersCount)
                          : 0,
                      )}
                    </div>
                  </div>
                </div>

                {/* Live Location Map Preview & Google Maps Link */}
                <div className="clay-card rounded-2xl p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-white flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-cyan-300" />
                      <span>Customer Live GPS Location</span>
                    </div>
                    {activeCustomer.locationUpdatedAt && (
                      <span className="text-[11px] text-slate-400">
                        Updated: {formatKarachiTime(activeCustomer.locationUpdatedAt)}
                      </span>
                    )}
                  </div>

                  {typeof activeCustomer.lastLat === 'number' && typeof activeCustomer.lastLng === 'number' ? (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-cyan-200">
                          Lat: {activeCustomer.lastLat.toFixed(5)} · Lng: {activeCustomer.lastLng.toFixed(5)}
                        </span>
                        <a
                          href={
                            activeCustomer.locationMapUrl ||
                            `https://maps.google.com/?q=${activeCustomer.lastLat},${activeCustomer.lastLng}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-cyan-400 text-slate-950 font-bold inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open Live Location in Google Maps</span>
                        </a>
                      </div>
                      <div className="rounded-xl overflow-hidden border border-slate-800 h-44 bg-slate-950">
                        <iframe
                          title={`Map pin for ${activeCustomer.name}`}
                          className="w-full h-full border-0"
                          loading="lazy"
                          src={`https://www.openstreetmap.org/export/embed.html?bbox=${activeCustomer.lastLng - 0.008}%2C${activeCustomer.lastLat - 0.006}%2C${activeCustomer.lastLng + 0.008}%2C${activeCustomer.lastLat + 0.006}&layer=mapnik&marker=${activeCustomer.lastLat}%2C${activeCustomer.lastLng}`}
                        />
                      </div>
                    </div>
                  ) : (
                    <p className="text-slate-400">
                      Customer has not shared GPS pin yet. When they use &ldquo;Use Current Location&rdquo; or enable Live GPS on Customer Website, their live map appears here.
                    </p>
                  )}
                </div>

                {/* Total Items Purchased Breakdown */}
                <div className="clay-card rounded-2xl p-4 space-y-3 text-xs">
                  <div className="font-bold text-white flex items-center gap-2">
                    <Utensils className="w-4 h-4 text-cyan-300" />
                    <span>Total Items Purchased ({activeCustomer.itemsBreakdown.length} unique dishes/drinks)</span>
                  </div>
                  {activeCustomer.itemsBreakdown.length === 0 ? (
                    <p className="text-slate-400">No completed item purchases recorded yet.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                      {activeCustomer.itemsBreakdown.map((item) => (
                        <div
                          key={item.name}
                          className="rounded-xl bg-slate-950/80 border border-slate-800 px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-white truncate">{item.name}</div>
                            <div className="text-[11px] text-cyan-300 tabular-nums">{item.qty}x bought</div>
                          </div>
                          <div className="font-mono font-bold text-emerald-300 tabular-nums shrink-0">
                            {formatPkr(item.spentPkr)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Complete Order History */}
                <div className="clay-card rounded-2xl p-4 space-y-3 text-xs">
                  <div className="font-bold text-white flex items-center gap-2">
                    <PackageCheck className="w-4 h-4 text-cyan-300" />
                    <span>Complete Order History ({activeCustomer.orders.length})</span>
                  </div>
                  {activeCustomer.orders.length === 0 ? (
                    <p className="text-slate-400">Logged in on website — no orders placed yet.</p>
                  ) : (
                    <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                      {activeCustomer.orders.map((ord) => {
                        const rev = reviewByOrderId.get(ord.id);
                        return (
                          <div
                            key={ord.id}
                            className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono font-bold text-white">#{ord.orderNumber}</span>
                                <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                                  {ord.channel} · {ord.orderType}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-200 text-[10px] font-bold uppercase">
                                  {ord.status}
                                </span>
                              </div>
                              <div className="font-mono font-bold text-emerald-300 tabular-nums">
                                {formatPkr(ord.totalPkr)}
                              </div>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {formatKarachiTime(ord.createdAt)} · {ord.paymentMethod}
                              {ord.riderName ? ` · Rider: ${ord.riderName}` : ''}
                            </div>
                            <div className="text-slate-200">
                              {(ord.items || []).map((li) => `${li.quantity}x ${li.name}`).join(', ')}
                            </div>
                            {rev && (
                              <div className="rounded-lg bg-amber-500/10 border border-amber-400/30 px-2.5 py-1.5 text-[11px] text-amber-200 space-y-0.5">
                                <div>
                                  Food: {'★'.repeat(rev.itemRating)} ({rev.itemRating}/5)
                                  {rev.riderRating ? ` · Rider: ${'★'.repeat(rev.riderRating)} (${rev.riderRating}/5)` : ''}
                                </div>
                                {(rev.itemComment || rev.riderComment) && (
                                  <div className="text-slate-200">
                                    {rev.itemComment || ''} {rev.riderComment ? `| Rider: ${rev.riderComment}` : ''}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
