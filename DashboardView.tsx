import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Archive,
  Banknote,
  Bell,
  ChefHat,
  Clock,
  FileText,
  History,
  Lock,
  Minus,
  Package,
  Plus,
  Printer,
  Search,
  ShoppingBag,
  Trash2,
  Truck,
  Users,
  Utensils,
  Volume2,
  Wallet,
  X,
} from 'lucide-react';
import {useAdminData} from '../context/AdminDataContext';
import {
  computeCashDrawerSummary,
  resolveOpeningCashPkr,
} from '../lib/businessDay';
import {
  formatKarachiTime,
  formatPkr,
  generateOrderNumber,
  getKarachiDateKey,
  normalizePkPhone,
  safeExternalUrl,
  sanitizeId,
  t,
  toSafeDate,
  toSafeIsoString,
} from '../lib/format';
import {computeTablePeriodStats} from '../lib/reports';
import {
  getItemStartingPricePkr,
  getSelectableDishOptions,
  resolveVariantPricePkr,
  type AdminTab,
  type DiningTable,
  type ExpenseRecord,
  type MenuItem,
  type MenuModifierOption,
  type OrderLineItem,
  type OrderRecord,
  type OrderType,
} from '../types';
import {DeleteOrderPinModal} from './DeleteOrderPinModal';

export const DashboardView: React.FC<{onNavigate: (tab: AdminTab) => void}> = ({onNavigate}) => {
  const {
    user,
    language,
    settings,
    categories,
    menuItems,
    floors,
    tables,
    orders,
    expenses,
    cashSessions,
    inventoryItems,
    staff,
    attendance,
    riders,
    riderSOS,
    customers,
    dailyReports,
    businessCycle,
    overdueKitchenOrders,
    isOnline,
    lastSyncedAt,
    playAlertSound,
    safeSetDoc,
    safeUpdateDoc,
    seedInitialFloorsAndTables,
    printOrderReceipts,
    assignRiderToOrder,
    deleteOrderWithCleanup,
    closeCurrentBusinessDay,
    pushToast,
  } = useAdminData();

  const [range, setRange] = useState<'today' | 'yesterday' | 'week' | 'month' | 'custom'>('today');
  const [customStart, setCustomStart] = useState(() => getKarachiDateKey());
  const [customEnd, setCustomEnd] = useState(() => getKarachiDateKey());

  // Table management state on dashboard
  const [selectedFloorId, setSelectedFloorId] = useState<string>('all');
  const [showAddTableForm, setShowAddTableForm] = useState(false);
  const [newTableFloor, setNewTableFloor] = useState('hall');
  const [newTableNumber, setNewTableNumber] = useState('');
  const [newTableSeats, setNewTableSeats] = useState('4');
  const [newTableShape, setNewTableShape] = useState<'round' | 'square'>('square');

  // Inline Direct POS Terminal state
  const [posSearch, setPosSearch] = useState('');
  const [posCategoryId, setPosCategoryId] = useState('all');
  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [guestCount, setGuestCount] = useState<number>(2);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryFeePkr, setDeliveryFeePkr] = useState<number>(settings.defaultDeliveryFeePkr || 150);
  const [discountPkr, setDiscountPkr] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<string>(settings.paymentMethods[0] || 'Cash');
  const [orderNotes, setOrderNotes] = useState('');
  const [cart, setCart] = useState<OrderLineItem[]>([]);
  const [submittingPos, setSubmittingPos] = useState(false);

  // Custom POS +/- item builder state
  const [showCustomItemForm, setShowCustomItemForm] = useState(false);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState('');
  const [customItemMode, setCustomItemMode] = useState<'add' | 'deduct'>('add');

  // Table history modal & running tabs modal state
  const [historyTable, setHistoryTable] = useState<DiningTable | null>(null);
  const [showRunningTabsModal, setShowRunningTabsModal] = useState(false);

  // Cash Drawer (Daraj) quick controls & PIN delete state
  const [orderToDelete, setOrderToDelete] = useState<OrderRecord | null>(null);
  const [showCashOutForm, setShowCashOutForm] = useState(false);
  const [cashOutTitle, setCashOutTitle] = useState('');
  const [cashOutAmount, setCashOutAmount] = useState('');
  const [showOpeningCashForm, setShowOpeningCashForm] = useState(false);
  const [openingCashInput, setOpeningCashInput] = useState('');
  const [closingDayBusy, setClosingDayBusy] = useState(false);

  // Live Rider assignment selector per active order
  const [riderPickByOrder, setRiderPickByOrder] = useState<Record<string, string>>({});
  // Variant / Size / Drink picker modal for Quick POS
  const [variantModalItem, setVariantModalItem] = useState<MenuItem | null>(null);
  const [variantSearchQuery, setVariantSearchQuery] = useState('');

  const {startKey, endKey} = useMemo(() => {
    const now = new Date();
    const todayKey = getKarachiDateKey(now);
    if (range === 'today') return {startKey: todayKey, endKey: todayKey};
    if (range === 'yesterday') {
      const y = new Date(now.getTime() - 86_400_000);
      const yKey = getKarachiDateKey(y);
      return {startKey: yKey, endKey: yKey};
    }
    if (range === 'week') {
      const w = new Date(now.getTime() - 6 * 86_400_000);
      return {startKey: getKarachiDateKey(w), endKey: todayKey};
    }
    if (range === 'month') {
      const m = new Date(now.getTime() - 29 * 86_400_000);
      return {startKey: getKarachiDateKey(m), endKey: todayKey};
    }
    return {startKey: customStart, endKey: customEnd};
  }, [range, customStart, customEnd]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const iso = toSafeIsoString(o.createdAt);
      if (!iso) return false;
      if (range === 'today') {
        return iso >= businessCycle.effectiveStartIso;
      }
      if (range === 'yesterday') {
        return iso >= businessCycle.prevCycleStartIso && iso < businessCycle.prevCycleEndIso;
      }
      const dk = getKarachiDateKey(iso);
      return Boolean(dk) && dk >= startKey && dk <= endKey;
    });
  }, [orders, range, businessCycle, startKey, endKey]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (range === 'today') {
        const iso = toSafeIsoString(e.createdAt);
        if (iso) return iso >= businessCycle.effectiveStartIso;
        return e.dateKey === getKarachiDateKey();
      }
      if (range === 'yesterday') {
        const iso = toSafeIsoString(e.createdAt);
        if (iso) {
          return iso >= businessCycle.prevCycleStartIso && iso < businessCycle.prevCycleEndIso;
        }
        return e.dateKey >= startKey && e.dateKey <= endKey;
      }
      return e.dateKey >= startKey && e.dateKey <= endKey;
    });
  }, [expenses, range, businessCycle, startKey, endKey]);

  // Cancelled orders are automatically excluded ("minus") from Main Dashboard KPIs & lists
  const validDashboardOrders = useMemo(
    () => filteredOrders.filter((o) => o.status !== 'cancelled'),
    [filteredOrders],
  );

  const openingCashPkr = useMemo(
    () => resolveOpeningCashPkr(settings, cashSessions),
    [settings, cashSessions],
  );

  const cashDrawerSummary = useMemo(
    () =>
      computeCashDrawerSummary({
        orders: filteredOrders,
        expenses: filteredExpenses,
        openingCashPkr,
      }),
    [filteredOrders, filteredExpenses, openingCashPkr],
  );

  const stats = useMemo(() => {
    const pendingCount = validDashboardOrders.filter((o) => o.status === 'pending').length;
    const preparingCount = validDashboardOrders.filter((o) => o.status === 'preparing').length;
    return {
      totalOrders: validDashboardOrders.length,
      cancelledExcludedCount: cashDrawerSummary.cancelledOrdersCount,
      pendingCount,
      preparingCount,
      grossSales: cashDrawerSummary.grossSalesPkr,
      discounts: cashDrawerSummary.discountsPkr,
      deliveryFees: cashDrawerSummary.deliveryFeesPkr,
      netSales: cashDrawerSummary.netSalesPkr,
      totalExpenses: cashDrawerSummary.totalExpensesPkr,
    };
  }, [validDashboardOrders, cashDrawerSummary]);

  const activeOrdersQueue = useMemo(
    () =>
      validDashboardOrders.filter(
        (o) => !['completed', 'delivered', 'cancelled'].includes(o.status),
      ),
    [validDashboardOrders],
  );

  const completedDashboardOrders = useMemo(
    () =>
      validDashboardOrders.filter(
        (o) => o.status === 'completed' || o.status === 'delivered',
      ),
    [validDashboardOrders],
  );

  const lowStock = useMemo(
    () => inventoryItems.filter((i) => i.currentStock <= i.minThreshold),
    [inventoryItems],
  );
  const todayKey = getKarachiDateKey();
  const weekStartKey = useMemo(
    () => getKarachiDateKey(new Date(Date.now() - 6 * 86_400_000)),
    [],
  );
  const todayAttendance = useMemo(
    () => attendance.filter((a) => a.dateKey === todayKey),
    [attendance, todayKey],
  );
  const approvedRiders = useMemo(() => riders.filter((r) => r.status !== 'suspended'), [riders]);
  const onlineRiders = riders.filter((r) => r.isOnline);
  const openSos = riderSOS.filter((s) => s.status === 'open');

  const todayTableStats = useMemo(
    () =>
      computeTablePeriodStats(
        tables,
        range === 'today' ? validDashboardOrders : orders,
        range === 'today' ? '0000-00-00' : todayKey,
        range === 'today' ? '9999-12-31' : todayKey,
      ),
    [tables, range, validDashboardOrders, orders, todayKey],
  );
  const weekTableStats = useMemo(
    () => computeTablePeriodStats(tables, orders, weekStartKey, todayKey),
    [tables, orders, weekStartKey, todayKey],
  );
  const todayTableStatMap = useMemo(
    () => new Map(todayTableStats.map((s) => [s.tableId, s])),
    [todayTableStats],
  );
  const weekTableStatMap = useMemo(
    () => new Map(weekTableStats.map((s) => [s.tableId, s])),
    [weekTableStats],
  );

  // Table map helpers
  const sortedTables = useMemo(() => {
    return [...tables]
      .filter((tb) => selectedFloorId === 'all' || tb.floorId === selectedFloorId)
      .sort((a, b) => a.number.localeCompare(b.number, undefined, {numeric: true}));
  }, [tables, selectedFloorId]);

  const activeOrderByTableId = useMemo(() => {
    const map = new Map<string, OrderRecord>();
    for (const o of orders) {
      if (o.tableId && !['completed', 'cancelled', 'delivered'].includes(o.status)) {
        if (!map.has(o.tableId)) map.set(o.tableId, o);
      }
    }
    return map;
  }, [orders]);

  const selectedTable = useMemo(
    () => tables.find((tb) => tb.id === selectedTableId) || null,
    [tables, selectedTableId],
  );

  // Menu items for inline POS
  const visibleMenuItems = useMemo(() => {
    const q = posSearch.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (posCategoryId !== 'all' && item.categoryId !== posCategoryId) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.categoryName || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q)
      );
    });
  }, [menuItems, posCategoryId, posSearch]);

  const cartQtyByItemId = useMemo(() => {
    const map = new Map<string, number>();
    for (const li of cart) {
      map.set(li.itemId, (map.get(li.itemId) || 0) + li.quantity);
    }
    return map;
  }, [cart]);

  const cartSubtotal = useMemo(() => cart.reduce((s, li) => s + li.lineTotalPkr, 0), [cart]);
  const taxPkr = settings.taxPercent > 0 ? Math.round(Math.max(0, cartSubtotal - discountPkr) * (settings.taxPercent / 100)) : 0;
  const effectiveDeliveryFee = orderType === 'delivery' ? deliveryFeePkr : 0;
  const cartTotal = Math.max(0, cartSubtotal - discountPkr + taxPkr + effectiveDeliveryFee);

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableNumber.trim()) return;
    const fl = floors.find((f) => f.id === newTableFloor);
    const id = `table_${sanitizeId(newTableFloor)}_${sanitizeId(newTableNumber)}`;
    await safeSetDoc('tables', id, {
      id,
      floorId: newTableFloor,
      floorName: fl?.name || (newTableFloor === 'second_floor' ? '2nd Floor' : 'Hall'),
      number: newTableNumber.trim(),
      shape: newTableShape,
      seats: Math.max(1, Number(newTableSeats) || 4),
      status: 'free',
    });
    setNewTableNumber('');
    setShowAddTableForm(false);
    pushToast('success', `Table ${newTableNumber} added.`);
  };

  const handleSelectTable = (table: DiningTable) => {
    setOrderType('dine_in');
    setSelectedTableId(table.id);
    if (table.guestCount && table.guestCount > 0) {
      setGuestCount(table.guestCount);
    }
    const existing = activeOrderByTableId.get(table.id);
    if (existing?.customerName && !customerName) {
      setCustomerName(existing.customerName);
    }
    if (existing?.customerPhone && !customerPhone) {
      setCustomerPhone(existing.customerPhone);
    }
  };

  const handleFreeTable = async (table: DiningTable) => {
    await safeUpdateDoc('tables', table.id, {
      status: 'free',
      guestCount: 0,
      activeOrderId: '',
    });
    if (selectedTableId === table.id) {
      setSelectedTableId('');
    }
    pushToast('success', `Table ${table.number} marked Free (Green).`);
  };

  const handleUpdateTableGuests = async (table: DiningTable, nextGuests: number) => {
    const safeGuests = Math.max(1, nextGuests);
    await safeUpdateDoc('tables', table.id, {
      status: 'occupied',
      guestCount: safeGuests,
    });
  };

  const adjustDishQty = (item: MenuItem, delta: number) => {
    if (delta > 0 && !item.available) {
      pushToast('warning', `${item.name} is currently unavailable.`);
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((p) => p.itemId === item.id && !p.note);
      if (idx >= 0) {
        const nextQty = prev[idx].quantity + delta;
        if (nextQty <= 0) {
          return prev.filter((_, i) => i !== idx);
        }
        const next = [...prev];
        next[idx] = {...next[idx], quantity: nextQty, lineTotalPkr: nextQty * next[idx].unitPricePkr};
        return next;
      }
      if (delta <= 0) return prev;
      return [
        ...prev,
        {
          lineId: `${item.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          itemId: item.id,
          name: item.name,
          unitPricePkr: item.pricePkr,
          quantity: 1,
          lineTotalPkr: item.pricePkr,
          addedAt: new Date().toISOString(),
        },
      ];
    });
  };

  const addVariantDishToCart = (item: MenuItem, variant: MenuModifierOption | null) => {
    if (!item.available) {
      pushToast('warning', `${item.name} is currently unavailable.`);
      return;
    }
    if (!variant) {
      adjustDishQty(item, 1);
      pushToast('success', `Added ${item.name} (${formatPkr(item.pricePkr)})`);
      return;
    }
    const unitPrice = resolveVariantPricePkr(item.pricePkr, variant);
    const displayName = `${item.name} (${variant.name})`;
    setCart((prev) => {
      const idx = prev.findIndex((p) => p.itemId === item.id && p.name === displayName && !p.note);
      if (idx >= 0) {
        const nextQty = prev[idx].quantity + 1;
        const next = [...prev];
        next[idx] = {...next[idx], quantity: nextQty, lineTotalPkr: nextQty * unitPrice};
        return next;
      }
      return [
        ...prev,
        {
          lineId: `${item.id}_${sanitizeId(variant.id || variant.name)}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          itemId: item.id,
          name: displayName,
          unitPricePkr: unitPrice,
          quantity: 1,
          lineTotalPkr: unitPrice,
          addedAt: new Date().toISOString(),
        },
      ];
    });
    pushToast('success', `Added ${displayName} (${formatPkr(unitPrice)})`);
  };

  const addDishToCart = (item: MenuItem) => {
    if (item.variants && item.variants.length > 0) {
      setVariantModalItem(item);
      setVariantSearchQuery('');
      return;
    }
    adjustDishQty(item, 1);
  };

  const handleAddCustomCartItem = (e: React.FormEvent) => {
    e.preventDefault();
    const rawName = customItemName.trim();
    const rawPrice = Number(customItemPrice) || 0;
    if (!rawName || rawPrice <= 0) {
      pushToast('warning', 'Enter custom item name and valid PKR amount.');
      return;
    }
    const signedPrice = customItemMode === 'deduct' ? -Math.abs(rawPrice) : Math.abs(rawPrice);
    setCart((prev) => [
      ...prev,
      {
        lineId: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        itemId: `custom_${Date.now()}`,
        name: customItemMode === 'deduct' ? `Adjustment (-): ${rawName}` : rawName,
        unitPricePkr: signedPrice,
        quantity: 1,
        lineTotalPkr: signedPrice,
        addedAt: new Date().toISOString(),
      },
    ]);
    setCustomItemName('');
    setCustomItemPrice('');
    setShowCustomItemForm(false);
  };

  const updateCartQty = (lineId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((li) => {
          if (li.lineId !== lineId) return li;
          const nextQty = li.quantity + delta;
          if (nextQty <= 0) return null;
          return {...li, quantity: nextQty, lineTotalPkr: nextQty * li.unitPricePkr};
        })
        .filter(Boolean) as OrderLineItem[],
    );
  };

  const updateCartItemNote = (lineId: string, note: string) => {
    setCart((prev) =>
      prev.map((li) => (li.lineId === lineId ? {...li, note: note || undefined} : li)),
    );
  };

  const handleLookupPhone = (rawPhone: string) => {
    setCustomerPhone(rawPhone);
    const norm = normalizePkPhone(rawPhone);
    if (norm.length >= 10) {
      const found = customers.find((c) => normalizePkPhone(c.phone) === norm);
      if (found) {
        if (!customerName) setCustomerName(found.name);
        if (!deliveryAddress && found.address) setDeliveryAddress(found.address);
      }
    }
  };

  const handleSubmitDirectOrder = async (startKitchenTimerNow: boolean) => {
    if (cart.length === 0) {
      pushToast('warning', 'Select at least one dish from the menu below first.');
      return;
    }
    if (orderType === 'dine_in' && !selectedTable) {
      pushToast('warning', 'Please select a table above for Dine-In orders.');
      return;
    }
    if (orderType === 'delivery' && !deliveryAddress.trim()) {
      pushToast('warning', 'Please enter delivery address for Delivery orders.');
      return;
    }

    setSubmittingPos(true);
    try {
      const nowIso = new Date().toISOString();
      const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const orderNumber = generateOrderNumber();

      const orderRecord: OrderRecord = {
        id: orderId,
        orderNumber,
        channel: 'pos_walkin',
        orderType,
        status: startKitchenTimerNow ? 'preparing' : 'accepted',
        tableId: orderType === 'dine_in' ? selectedTable?.id : undefined,
        tableLabel: orderType === 'dine_in' && selectedTable ? `Table ${selectedTable.number}` : undefined,
        guestCount: orderType === 'dine_in' ? guestCount : undefined,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() ? normalizePkPhone(customerPhone) : undefined,
        deliveryAddress: orderType === 'delivery' ? deliveryAddress.trim() : undefined,
        items: cart,
        subtotalPkr: cartSubtotal,
        discountPkr,
        taxPkr,
        deliveryFeePkr: effectiveDeliveryFee,
        extraChargesPkr: 0,
        totalPkr: cartTotal,
        paidPkr: orderType === 'takeaway' ? cartTotal : 0,
        paymentMethod,
        paymentStatus: orderType === 'takeaway' ? 'paid' : 'unpaid',
        notes: orderNotes.trim() || undefined,
        preparationStartedAt: startKitchenTimerNow ? nowIso : undefined,
        preparationTargetMinutes: settings.prepTargetMinutes || 20,
        createdBy: user?.email || 'admin',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await safeSetDoc('orders', orderId, orderRecord as unknown as Record<string, unknown>);

      // Update Table Status -> Red (Occupied) with Guest Count
      if (orderType === 'dine_in' && selectedTable) {
        await safeUpdateDoc('tables', selectedTable.id, {
          status: 'occupied',
          guestCount,
          activeOrderId: orderId,
          serverName: customerName.trim() || selectedTable.serverName || '',
        });
      }

      // Save customer record if phone entered
      if (orderRecord.customerPhone) {
        const custId = `cust_${sanitizeId(orderRecord.customerPhone)}`;
        const prevCust = customers.find((c) => c.id === custId);
        await safeSetDoc('customers', custId, {
          id: custId,
          phone: orderRecord.customerPhone,
          name: orderRecord.customerName || prevCust?.name || 'Guest',
          address: orderRecord.deliveryAddress || prevCust?.address || '',
          totalOrders: (prevCust?.totalOrders || 0) + 1,
          khataBalancePkr: prevCust?.khataBalancePkr || 0,
          lastOrderAt: nowIso,
          updatedAt: nowIso,
        });
      }

      // Print Kitchen Parchi first, then Customer Parchi
      await printOrderReceipts(orderRecord, 'both');

      pushToast(
        'success',
        startKitchenTimerNow
          ? `Order ${orderNumber} sent to Kitchen (${settings.prepTargetMinutes || 20}m timer started) & Parchis printed!`
          : `Order ${orderNumber} saved & Kitchen + Customer Parchis printed!`,
      );

      setCart([]);
      setDiscountPkr(0);
      setOrderNotes('');
      if (orderType !== 'dine_in') {
        setCustomerName('');
        setCustomerPhone('');
        setDeliveryAddress('');
      }
    } finally {
      setSubmittingPos(false);
    }
  };

  const handleToggleAutoPrintWeb = async () => {
    const nextVal = settings.autoPrintWebOrders === false;
    await safeSetDoc('restaurantSettings', 'default', {
      ...settings,
      autoPrintWebOrders: nextVal,
      updatedAt: new Date().toISOString(),
    });
    pushToast(
      'info',
      nextVal
        ? 'Auto-Print for incoming Website/App orders enabled.'
        : 'Auto-Print for incoming Website/App orders paused.',
    );
  };

  const handleStartPreparing = async (order: OrderRecord) => {
    const nowIso = new Date().toISOString();
    await safeUpdateDoc('orders', order.id, {
      status: 'preparing',
      preparationStartedAt: order.preparationStartedAt || nowIso,
      preparationTargetMinutes: settings.prepTargetMinutes || 20,
      updatedAt: nowIso,
    });
    pushToast(
      'success',
      `Order ${order.orderNumber} sent to Kitchen — ${settings.prepTargetMinutes || 20}-minute timer started.`,
    );
  };

  const handleMarkOrderStatus = async (order: OrderRecord, nextStatus: OrderRecord['status']) => {
    const nowIso = new Date().toISOString();
    await safeUpdateDoc('orders', order.id, {
      status: nextStatus,
      readyAt: nextStatus === 'ready' ? nowIso : order.readyAt,
      completedAt: nextStatus === 'completed' ? nowIso : order.completedAt,
      updatedAt: nowIso,
    });
    if (nextStatus === 'completed' && order.tableId) {
      await safeUpdateDoc('tables', order.tableId, {
        status: 'free',
        guestCount: 0,
        activeOrderId: '',
      });
    }
    pushToast('success', `${order.orderNumber} updated to ${nextStatus.toUpperCase()}.`);
  };

  const handleQuickCashOut = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round(Number(cashOutAmount) || 0);
    if (!cashOutTitle.trim() || amt <= 0) {
      pushToast('warning', 'Enter cash-out reason and valid PKR amount.');
      return;
    }
    const nowIso = new Date().toISOString();
    const expId = `exp_${Date.now()}`;
    const record: ExpenseRecord = {
      id: expId,
      category: 'Cash Drawer Out',
      title: cashOutTitle.trim(),
      amountPkr: amt,
      paymentSource: 'Cash Drawer',
      dateKey: getKarachiDateKey(),
      actorEmail: user?.email || 'admin',
      createdAt: nowIso,
    };
    await safeSetDoc('expenses', expId, record as unknown as Record<string, unknown>);
    setCashOutTitle('');
    setCashOutAmount('');
    setShowCashOutForm(false);
    pushToast('success', `${formatPkr(amt)} deducted from Cash Drawer (Daraj).`);
  };

  const handleSaveOpeningCash = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Math.max(0, Math.round(Number(openingCashInput) || 0));
    const openSession = cashSessions.find((s) => s.status === 'open');
    if (openSession) {
      await safeUpdateDoc('cashSessions', openSession.id, {openingBalancePkr: val});
    }
    await safeSetDoc('restaurantSettings', 'default', {
      ...settings,
      openingCashPkr: val,
      updatedAt: new Date().toISOString(),
    });
    setShowOpeningCashForm(false);
    pushToast('success', `Opening Daraj Cash set to ${formatPkr(val)}.`);
  };

  const handleCloseDayNow = async () => {
    if (closingDayBusy) return;
    setClosingDayBusy(true);
    try {
      await closeCurrentBusinessDay(true);
    } finally {
      setClosingDayBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Range Filters, Closing Cycle & Live Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 min-w-0">
          <div className="flex items-center gap-1 p-1 bg-slate-900/90 border border-slate-800 rounded-2xl overflow-x-auto no-scrollbar max-w-full">
            {(['today', 'yesterday', 'week', 'month', 'custom'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-semibold capitalize whitespace-nowrap shrink-0 transition cursor-pointer ${
                  range === r ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                {r === 'today' ? 'Today (Cycle)' : r}
              </button>
            ))}
          </div>

          <div className="px-3.5 py-2 rounded-2xl bg-slate-900/90 border border-slate-800 text-[11px] text-slate-300 flex items-center gap-1.5 min-w-0">
            <Clock className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <span className="truncate">
              Closing: <strong className="text-white">{businessCycle.closingTimeLabel}</strong> ·{' '}
              <span className="text-slate-400">Since {formatKarachiTime(businessCycle.effectiveStartIso)}</span>
            </span>
          </div>
        </div>

        {range === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="flex-1 min-w-0 px-3 py-2 rounded-2xl bg-slate-900 border border-slate-700 text-slate-100"
            />
            <span className="text-slate-400">to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="flex-1 min-w-0 px-3 py-2 rounded-2xl bg-slate-900 border border-slate-700 text-slate-100"
            />
          </div>
        )}

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-xs w-full lg:w-auto">
          <button
            type="button"
            disabled={closingDayBusy}
            onClick={handleCloseDayNow}
            className="px-3 py-2.5 sm:py-2 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            title="Save today's Daily Report, download Daily PDF, and reset Main Dashboard to 0 Orders"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{closingDayBusy ? 'Closing...' : 'Close Day & Reset'}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('daily_reports')}
            className="px-3 py-2.5 sm:py-2 rounded-2xl bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-cyan-200 font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Archive className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Daily Archive ({dailyReports.length})</span>
          </button>

          <button
            type="button"
            onClick={handleToggleAutoPrintWeb}
            className={`px-3 py-2.5 sm:py-2 rounded-2xl border font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              settings.autoPrintWebOrders !== false
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              Auto-Print: {settings.autoPrintWebOrders !== false ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              playAlertSound('kitchen_overdue');
              pushToast('info', 'Kitchen 20-minute alarm beep tested & audio unlocked.');
            }}
            className="px-3 py-2.5 sm:py-2 rounded-2xl bg-slate-900 border border-slate-700 hover:border-cyan-400/40 text-cyan-200 font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Volume2 className="w-3.5 h-3.5 shrink-0" />
            <span>Alarm</span>
          </button>

          <span className="text-slate-400 hidden xl:inline">
            {isOnline ? 'Live Sync' : 'Offline Cache'}
            {lastSyncedAt ? ` · ${formatKarachiTime(lastSyncedAt)}` : ''}
          </span>
        </div>
      </div>

      {/* Top Primary KPI Row: Total Orders (Cancelled Excluded), Pending & Preparing, Total Sales, Cash in Daraj */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-1.5 min-w-0">
          <div className="text-[11px] sm:text-xs font-medium text-slate-400 leading-snug">
            {t('Total Orders', 'کل آرڈرز', language)}{' '}
            {range === 'today' ? '(Daily Reset)' : `(${startKey} → ${endKey})`}
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-white tabular-nums">{stats.totalOrders}</div>
          <div className="text-[11px] sm:text-xs text-slate-400 tabular-nums leading-snug">
            {stats.cancelledExcludedCount > 0
              ? `${stats.cancelledExcludedCount} cancelled auto-excluded`
              : `${tables.filter((tb) => tb.status === 'occupied').length} occupied · ${tables.filter((tb) => tb.status === 'free').length} free tables`}
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-2 min-w-0">
          <div className="text-[11px] sm:text-xs font-medium text-slate-400 leading-snug">
            {t('Pending & Preparing', 'زیر التواء / کچن', language)}
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-900/70 px-3 py-1.5">
              <span className="text-xs font-medium text-slate-300 truncate">Pending</span>
              <span className="text-lg sm:text-xl font-bold text-amber-300 tabular-nums shrink-0">
                {stats.pendingCount}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-900/70 px-3 py-1.5">
              <span className="text-xs font-medium text-slate-300 truncate">Preparing</span>
              <span className="text-lg sm:text-xl font-bold text-cyan-300 tabular-nums shrink-0">
                {stats.preparingCount}
              </span>
            </div>
          </div>
          <div className="text-[11px] sm:text-xs text-rose-300 tabular-nums leading-snug">
            {overdueKitchenOrders.length > 0
              ? `${overdueKitchenOrders.length} overdue (${settings.prepTargetMinutes || 20}m+)`
              : `Target: ${settings.prepTargetMinutes || 20} min`}
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-1.5 min-w-0">
          <div className="text-[11px] sm:text-xs font-medium text-slate-400 leading-snug">
            {t('Total Net Sales', 'کل فروخت', language)}
          </div>
          <div className="text-xl sm:text-3xl font-bold text-cyan-300 tabular-nums truncate">
            {formatPkr(stats.netSales)}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-400 tabular-nums leading-snug break-words">
            Cash {formatPkr(cashDrawerSummary.cashSalesPkr)} · Online {formatPkr(cashDrawerSummary.digitalSalesPkr)}
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-1.5 border border-emerald-500/35 min-w-0">
          <div className="text-[11px] sm:text-xs font-medium text-emerald-300 flex items-center justify-between gap-1.5">
            <span className="leading-snug">{t('Cash in Drawer (Daraj)', 'دراج میں موجود کیش', language)}</span>
            <Wallet className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
          </div>
          <div className="text-xl sm:text-3xl font-bold text-emerald-300 tabular-nums truncate">
            {formatPkr(cashDrawerSummary.expectedCashInDrawerPkr)}
          </div>
          <div className="text-[11px] sm:text-xs text-slate-400 tabular-nums leading-snug break-words">
            Open {formatPkr(cashDrawerSummary.openingCashPkr)} − Out {formatPkr(cashDrawerSummary.cashOutExpensesPkr)}
          </div>
        </div>
      </div>

      {/* CASH DRAWER (DARAJ) & SALES BREAKDOWN BAR */}
      <div className="glass-panel rounded-3xl p-4 sm:p-5 space-y-3 border border-emerald-500/25">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300 shrink-0">
              <Banknote className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white">
                Cash Drawer (Daraj) &amp; Daily Sales Balance
              </h2>
              <p className="text-[11px] text-slate-400 leading-snug">
                Opening Cash + Cash Sales − Cash Out Expenses = Exact Cash in Drawer · Riders {onlineRiders.length}/{riders.length} online · SOS {openSos.length}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setOpeningCashInput(String(cashDrawerSummary.openingCashPkr));
                setShowOpeningCashForm((v) => !v);
                setShowCashOutForm(false);
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/40 text-slate-200 font-semibold cursor-pointer"
            >
              Set Opening Cash
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCashOutForm((v) => !v);
                setShowOpeningCashForm(false);
              }}
              className="px-3 py-1.5 rounded-xl bg-rose-500/20 border border-rose-500/40 hover:bg-rose-500/30 text-rose-200 font-bold flex items-center gap-1 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
              <span>Cash Out (Daraj)</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="px-3 py-1.5 rounded-xl bg-slate-800 text-cyan-200 font-semibold cursor-pointer"
            >
              Full Finance
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs tabular-nums">
          <div className="clay-card rounded-xl p-3">
            <div className="text-slate-400 text-[11px]">Opening Cash (Daraj)</div>
            <div className="text-sm font-bold text-white font-mono mt-0.5">
              {formatPkr(cashDrawerSummary.openingCashPkr)}
            </div>
          </div>
          <div className="clay-card rounded-xl p-3">
            <div className="text-slate-400 text-[11px]">Cash Sales (+)</div>
            <div className="text-sm font-bold text-emerald-300 font-mono mt-0.5">
              {formatPkr(cashDrawerSummary.cashSalesPkr)}
            </div>
          </div>
          <div className="clay-card rounded-xl p-3">
            <div className="text-slate-400 text-[11px]">Online / Digital Sales</div>
            <div className="text-sm font-bold text-cyan-300 font-mono mt-0.5">
              {formatPkr(cashDrawerSummary.digitalSalesPkr)}
            </div>
          </div>
          <div className="clay-card rounded-xl p-3">
            <div className="text-slate-400 text-[11px]">Cash Out / Expenses (−)</div>
            <div className="text-sm font-bold text-rose-300 font-mono mt-0.5">
              {formatPkr(cashDrawerSummary.cashOutExpensesPkr)}
            </div>
          </div>
          <div className="rounded-xl p-3 bg-emerald-500/15 border border-emerald-400/40 col-span-2 sm:col-span-1">
            <div className="text-emerald-200 text-[11px] font-semibold">Available Cash in Daraj</div>
            <div className="text-base font-extrabold text-emerald-300 font-mono mt-0.5">
              {formatPkr(cashDrawerSummary.expectedCashInDrawerPkr)}
            </div>
          </div>
        </div>

        {showOpeningCashForm && (
          <form onSubmit={handleSaveOpeningCash} className="clay-card rounded-xl p-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-300 font-semibold">Opening Daraj Float (PKR):</span>
            <input
              type="number"
              min={0}
              value={openingCashInput}
              onChange={(e) => setOpeningCashInput(e.target.value)}
              className="w-36 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
              placeholder="e.g. 5000"
              required
            />
            <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-cyan-400 text-slate-950 font-bold cursor-pointer">
              Save Opening Cash
            </button>
            <button type="button" onClick={() => setShowOpeningCashForm(false)} className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer">
              Cancel
            </button>
          </form>
        )}

        {showCashOutForm && (
          <form onSubmit={handleQuickCashOut} className="clay-card rounded-xl p-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-rose-200 font-semibold">Daraj Cash Out:</span>
            <input
              type="text"
              value={cashOutTitle}
              onChange={(e) => setCashOutTitle(e.target.value)}
              placeholder="Reason (e.g. Bazaar, Ice, Gas, Petty cash)"
              className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
              required
            />
            <input
              type="number"
              min={1}
              value={cashOutAmount}
              onChange={(e) => setCashOutAmount(e.target.value)}
              placeholder="PKR"
              className="w-28 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
              required
            />
            <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-rose-500 text-white font-bold cursor-pointer">
              Deduct from Daraj
            </button>
            <button type="button" onClick={() => setShowCashOutForm(false)} className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer">
              Cancel
            </button>
          </form>
        )}
      </div>

      {/* TABLE STATUS SECTION (Green = Free, Red = Occupied + Guest Count + Add Table) */}
      <div className="glass-panel rounded-2xl p-3.5 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Utensils className="w-4 h-4 text-cyan-300 shrink-0" />
              <span>{t('Live Table Status & Guests', 'ٹیبل اسٹیٹس اور مہمان', language)}</span>
            </h2>
            <div className="flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                Free ({tables.filter((tb) => tb.status === 'free').length})
              </span>
              <span className="inline-flex items-center gap-1.5 text-rose-300 font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                Occupied ({tables.filter((tb) => tb.status === 'occupied').length})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 text-xs overflow-x-auto no-scrollbar max-w-full">
              <button
                type="button"
                onClick={() => setSelectedFloorId('all')}
                className={`px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedFloorId === 'all' ? 'bg-cyan-400 text-slate-950' : 'text-slate-300'
                }`}
              >
                All
              </button>
              {(floors.length
                ? floors
                : [
                    {id: 'hall', name: 'Hall'},
                    {id: 'second_floor', name: '2nd Floor'},
                  ]
              ).map((fl) => (
                <button
                  key={fl.id}
                  type="button"
                  onClick={() => setSelectedFloorId(fl.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedFloorId === fl.id ? 'bg-cyan-400 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  {fl.name}
                </button>
              ))}
            </div>

            {tables.length === 0 && (
              <button
                type="button"
                onClick={seedInitialFloorsAndTables}
                className="px-3 py-1.5 rounded-xl bg-slate-800 text-cyan-200 text-xs font-semibold cursor-pointer"
              >
                Load Hall &amp; 2nd Floor
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowAddTableForm((v) => !v)}
              className="px-3 py-1.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Table</span>
            </button>
          </div>
        </div>

        {showAddTableForm && (
          <form
            onSubmit={handleAddTable}
            className="clay-card rounded-2xl p-3.5 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs items-end"
          >
            <div>
              <label className="text-slate-400 block mb-1">Floor</label>
              <select
                value={newTableFloor}
                onChange={(e) => setNewTableFloor(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              >
                <option value="hall">Hall</option>
                <option value="second_floor">2nd Floor</option>
              </select>
            </div>
            <div>
              <label className="text-slate-400 block mb-1">Table Number</label>
              <input
                type="text"
                value={newTableNumber}
                onChange={(e) => setNewTableNumber(e.target.value)}
                placeholder="e.g. 11"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                required
              />
            </div>
            <div>
              <label className="text-slate-400 block mb-1">Seats (Capacity)</label>
              <input
                type="number"
                min={1}
                value={newTableSeats}
                onChange={(e) => setNewTableSeats(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              />
            </div>
            <div>
              <label className="text-slate-400 block mb-1">Shape</label>
              <select
                value={newTableShape}
                onChange={(e) => setNewTableShape(e.target.value as 'round' | 'square')}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              >
                <option value="square">Square</option>
                <option value="round">Round</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 py-2 rounded-xl bg-emerald-400 text-slate-950 font-bold cursor-pointer"
              >
                Save Table
              </button>
              <button
                type="button"
                onClick={() => setShowAddTableForm(false)}
                className="px-3 py-2 rounded-xl bg-slate-800 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}

        {sortedTables.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            No tables created yet. Click <strong>Load Hall &amp; 2nd Floor</strong> or <strong>+ Add Table</strong>.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-6 gap-3">
            {sortedTables.map((tb) => {
              const isOccupied = tb.status === 'occupied';
              const isSelected = selectedTableId === tb.id && orderType === 'dine_in';
              const runningOrder = activeOrderByTableId.get(tb.id);
              const seatedGuests = tb.guestCount || runningOrder?.guestCount || 0;
              const todayStat = todayTableStatMap.get(tb.id);

              return (
                <div
                  key={tb.id}
                  onClick={() => handleSelectTable(tb)}
                  className={`rounded-2xl p-3 border transition cursor-pointer flex flex-col justify-between gap-2 ${
                    isOccupied
                      ? 'bg-rose-950/55 border-rose-500/75 hover:border-rose-400'
                      : 'bg-emerald-950/45 border-emerald-500/60 hover:border-emerald-400'
                  } ${isSelected ? 'ring-2 ring-cyan-300 ring-offset-2 ring-offset-[#060913]' : ''}`}
                >
                  <div className="flex items-start justify-between gap-1">
                    <div>
                      <div className="text-sm font-bold text-white">Table {tb.number}</div>
                      <div className="text-[11px] text-slate-300">{tb.floorName || 'Hall'}</div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                        isOccupied ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-slate-950'
                      }`}
                    >
                      {isOccupied ? 'Occupied' : 'Free'}
                    </span>
                  </div>

                  <div className="text-xs space-y-0.5">
                    {isOccupied ? (
                      <>
                        <div className="text-rose-200 font-semibold flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" />
                          <span>{seatedGuests || 1} Guest(s)</span>
                        </div>
                        {(runningOrder?.customerName || tb.serverName) && (
                          <div className="text-[11px] text-slate-200 truncate">
                            {runningOrder?.customerName || tb.serverName}
                          </div>
                        )}
                        {runningOrder && (
                          <div className="text-[11px] font-mono text-cyan-300">
                            {runningOrder.orderNumber} · {formatPkr(runningOrder.totalPkr)}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-emerald-200/90 text-[11px]">{tb.seats} Seats Ready</div>
                    )}
                  </div>

                  {/* Per-Table Daily Record */}
                  <div
                    className="pt-1.5 border-t border-slate-700/40 flex items-center justify-between gap-1 text-[10px] text-slate-300 tabular-nums"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="truncate">
                      Today: <strong>{todayStat?.guestsCount || 0}g</strong> ·{' '}
                      <strong>{todayStat?.ordersCount || 0}</strong> ·{' '}
                      <strong className="text-cyan-300">{formatPkr(todayStat?.salesPkr || 0)}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setHistoryTable(tb)}
                      title={`View Table ${tb.number} daily & weekly history`}
                      className="p-1 rounded bg-slate-900/80 text-cyan-300 hover:text-white cursor-pointer shrink-0"
                    >
                      <History className="w-3 h-3" />
                    </button>
                  </div>

                  {isOccupied && (
                    <div
                      className="flex items-center justify-between gap-1 pt-1 border-t border-rose-500/30"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleUpdateTableGuests(tb, (seatedGuests || 1) - 1)}
                          className="w-7 h-7 rounded-lg bg-slate-900/90 text-white text-xs font-bold flex items-center justify-center cursor-pointer"
                          title="Decrease guests"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateTableGuests(tb, (seatedGuests || 1) + 1)}
                          className="w-7 h-7 rounded-lg bg-slate-900/90 text-white text-xs font-bold flex items-center justify-center cursor-pointer"
                          title="Increase guests"
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleFreeTable(tb)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-400 text-slate-950 font-bold text-[11px] cursor-pointer"
                      >
                        Free
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* LIVE ACTIVE ORDERS, 20-MIN KITCHEN TIMER & RIDER ASSIGNMENTS */}
      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <ChefHat className="w-4 h-4 text-cyan-300" />
            <span>
              Live Orders, Kitchen 20-Min Timer &amp; Rider Dispatch ({activeOrdersQueue.length})
            </span>
          </h2>
          <div className="flex gap-3 text-xs">
            <button onClick={() => onNavigate('kds')} className="text-cyan-300 hover:underline cursor-pointer">
              Full Kitchen Screen
            </button>
            <button onClick={() => onNavigate('orders')} className="text-cyan-300 hover:underline cursor-pointer">
              All Orders History
            </button>
          </div>
        </div>

        {activeOrdersQueue.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">
            No pending or active orders right now. Orders placed below or from the Customer Website appear here immediately and auto-print.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {activeOrdersQueue.slice(0, 9).map((order) => {
              const started = toSafeDate(order.preparationStartedAt)?.getTime() ?? null;
              const targetMin = order.preparationTargetMinutes || settings.prepTargetMinutes || 20;
              const elapsedMin = started ? Math.floor((Date.now() - started) / 60_000) : 0;
              const isOverdue = order.status === 'preparing' && started !== null && elapsedMin >= targetMin;

              return (
                <div
                  key={order.id}
                  className={`rounded-2xl p-4 border space-y-2.5 text-xs ${
                    isOverdue
                      ? 'bg-rose-950/65 border-rose-500/80'
                      : 'clay-card'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-sm text-white">
                        {order.orderNumber}{' '}
                        <span className="text-[11px] font-sans text-cyan-300 uppercase">
                          · {order.channel === 'customer_web' ? 'WEB/APP' : order.channel}
                        </span>
                      </div>
                      <div className="text-slate-300">
                        {order.orderType.toUpperCase()}
                        {order.tableLabel ? ` · ${order.tableLabel}` : ''}
                        {order.guestCount ? ` (${order.guestCount} guests)` : ''}
                      </div>
                      {(order.customerName || order.customerPhone) && (
                        <div className="text-slate-400">
                          {order.customerName || 'Guest'} {order.customerPhone ? `· ${order.customerPhone}` : ''}
                        </div>
                      )}
                      {order.deliveryAddress && (
                        <div className="text-slate-400 truncate max-w-[260px]">{order.deliveryAddress}</div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-bold text-cyan-300">{formatPkr(order.totalPkr)}</div>
                      <div
                        className={`text-[11px] font-bold uppercase ${
                          isOverdue ? 'text-rose-300' : 'text-amber-300'
                        }`}
                      >
                        {order.status}
                      </div>
                    </div>
                  </div>

                  {/* Kitchen Timer Indicator */}
                  {order.status === 'preparing' && started && (
                    <div
                      className={`px-2.5 py-1.5 rounded-xl flex items-center justify-between font-mono font-bold ${
                        isOverdue ? 'bg-rose-500 text-white' : 'bg-cyan-500/15 text-cyan-200'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        {isOverdue ? <Bell className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                        <span>
                          {isOverdue
                            ? `OVERDUE (${elapsedMin}m > ${targetMin}m)`
                            : `${Math.max(0, targetMin - elapsedMin)}m left (${elapsedMin}/${targetMin}m)`}
                        </span>
                      </span>
                    </div>
                  )}

                  {/* Quick Actions: Start Preparing (20m Timer), Ready, Print Parchis */}
                  <div className="flex flex-wrap gap-1.5">
                    {order.status !== 'preparing' && order.status !== 'ready' && order.status !== 'dispatched' && (
                      <button
                        type="button"
                        onClick={() => handleStartPreparing(order)}
                        className="px-2.5 py-1.5 rounded-lg bg-cyan-400 text-slate-950 font-bold cursor-pointer"
                      >
                        Preparing (Start 20m)
                      </button>
                    )}
                    {order.status === 'preparing' && (
                      <button
                        type="button"
                        onClick={() => handleMarkOrderStatus(order, 'ready')}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                      >
                        Mark Ready
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleMarkOrderStatus(order, 'completed')}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 font-semibold cursor-pointer"
                    >
                      Complete
                    </button>
                    <button
                      type="button"
                      onClick={() => printOrderReceipts(order, 'both')}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-cyan-200 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3 h-3" />
                      <span>Print Parchi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderToDelete(order)}
                      title="Delete Order (Requires PIN)"
                      className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 hover:bg-rose-500/30 text-rose-200 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  </div>

                  {/* Direct Rider Assignment for Delivery Orders */}
                  {order.orderType === 'delivery' && (
                    <div className="pt-2 border-t border-slate-800/80 flex items-center gap-2">
                      {order.riderName ? (
                        <span className="text-emerald-300 font-semibold flex items-center gap-1">
                          <Truck className="w-3.5 h-3.5" />
                          <span>
                            Rider: {order.riderName} ({order.riderPhone})
                          </span>
                        </span>
                      ) : (
                        <>
                          <select
                            value={riderPickByOrder[order.id] || ''}
                            onChange={(e) =>
                              setRiderPickByOrder((prev) => ({...prev, [order.id]: e.target.value}))
                            }
                            className="flex-1 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white"
                          >
                            <option value="">Select Rider (App)...</option>
                            {approvedRiders.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name} ({r.isOnline ? 'Online' : 'Offline'})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              const r = approvedRiders.find((x) => x.id === riderPickByOrder[order.id]);
                              if (r) void assignRiderToOrder(order, r);
                              else pushToast('warning', 'Select a rider first.');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-sky-400 text-slate-950 font-bold cursor-pointer"
                          >
                            Assign
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* COMPLETED / FINISHED ORDERS (TODAY'S CYCLE) WITH 1-CLICK PIN DELETE */}
      {completedDashboardOrders.length > 0 && (
        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-300" />
              <span>
                Finished Orders in Cycle ({completedDashboardOrders.length}) — Cancelled Excluded
              </span>
            </h2>
            <span className="text-[11px] text-slate-400">
              1-click Delete requires security PIN ({settings.deletePinCode ? 'Configured' : '1755'})
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {completedDashboardOrders.slice(0, 9).map((order) => (
              <div
                key={order.id}
                className="clay-card rounded-xl p-3 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-mono font-bold text-white truncate">
                    {order.orderNumber} · {order.orderType.toUpperCase()}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {order.customerName || order.tableLabel || 'Walk-in'} · {order.paymentMethod} ·{' '}
                    {formatKarachiTime(order.createdAt)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-mono font-bold text-emerald-300 tabular-nums">
                    {formatPkr(order.totalPkr)}
                  </span>
                  <button
                    type="button"
                    onClick={() => printOrderReceipts(order, 'customer')}
                    className="p-1.5 rounded-lg bg-slate-800 text-cyan-200 hover:bg-slate-700 cursor-pointer"
                    title="Reprint Parchi"
                  >
                    <Printer className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderToDelete(order)}
                    className="p-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 hover:bg-rose-500/35 cursor-pointer"
                    title="Delete Finished Order (Requires PIN)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* DIRECT MENU & INLINE POS TERMINAL ON MAIN DASHBOARD (Screenshot Grid/Box Layout) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Full Menu Grid directly on Home Dashboard */}
        <div className="xl:col-span-7 glass-panel rounded-2xl p-4 sm:p-5 space-y-3.5">
          {/* Screenshot-Matched Mode / Table / Running Tabs Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['dine_in', 'takeaway', 'delivery'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setOrderType(m)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold capitalize border transition cursor-pointer ${
                    orderType === m
                      ? 'bg-emerald-400 text-slate-950 border-emerald-400'
                      : 'bg-[#101d3b] border-slate-700/70 text-slate-200 hover:border-slate-500'
                  }`}
                >
                  {m === 'dine_in' ? 'Dine-In' : m === 'takeaway' ? 'Takeaway' : 'Delivery'}
                </button>
              ))}

              {orderType === 'dine_in' && (
                <div className="inline-flex items-center rounded-xl bg-[#101d3b] border border-slate-700/70 overflow-hidden text-xs">
                  <span className="px-2.5 py-2 font-bold text-white">
                    {selectedTable ? (
                      <>
                        Table <span className="text-emerald-400">{selectedTable.number}</span>
                      </>
                    ) : (
                      'Pick Table ↑'
                    )}
                  </span>
                  {selectedTable && (
                    <button
                      type="button"
                      onClick={() => setSelectedTableId('')}
                      className="px-2 py-2 border-s border-slate-700/70 text-slate-300 hover:text-white cursor-pointer"
                      title="Clear selected table"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowRunningTabsModal(true)}
                className="px-3 py-2 rounded-xl bg-[#101d3b] border border-slate-700/70 hover:border-cyan-400/50 text-xs font-bold text-white tabular-nums cursor-pointer"
              >
                Running tabs ({activeOrdersQueue.length})
              </button>
            </div>
          </div>

          {/* Search Bar matching screenshot */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={posSearch}
              onChange={(e) => setPosSearch(e.target.value)}
              placeholder="Search menu items..."
              className="w-full min-h-[42px] ps-10 pe-4 rounded-xl bg-[#0b152c] border border-slate-700/70 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-400"
            />
          </div>

          {/* Categories Strip with crisp white active pill matching screenshot */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setPosCategoryId('all')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition ${
                posCategoryId === 'all'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'bg-[#101d3b] border border-slate-700/70 text-slate-200 hover:text-white'
              }`}
            >
              All
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setPosCategoryId(cat.id)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
                  posCategoryId === cat.id
                    ? 'bg-white text-slate-950 font-bold shadow-sm'
                    : 'bg-[#101d3b] border border-slate-700/70 text-slate-200 hover:text-white'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {menuItems.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-xs text-slate-400">
              <p>No menu items in Firestore yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('menu')}
                className="px-4 py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold cursor-pointer"
              >
                Import 19 Categories &amp; 92 Dishes in Menu &amp; Reset
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[640px] overflow-y-auto pe-1">
              {visibleMenuItems.map((item) => {
                const imgSrc = safeExternalUrl(item.imageUrl);
                const hasVariants = Boolean(item.variants && item.variants.length > 0);
                const inCartQty = cartQtyByItemId.get(item.id) || 0;
                return (
                  <div
                    key={item.id}
                    onClick={() => addDishToCart(item)}
                    className={`rounded-2xl bg-[#102044] border border-slate-700/60 overflow-hidden flex flex-col justify-between transition hover:border-cyan-400/60 cursor-pointer ${
                      !item.available ? 'opacity-50' : ''
                    }`}
                  >
                    <div className="relative aspect-[4/3] w-full bg-slate-950 overflow-hidden">
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-600 text-[11px]">
                          No photo
                        </div>
                      )}

                      {/* Bottom-Right Cyan + / - Quick Stepper */}
                      <div
                        className="absolute bottom-2 end-2 flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {inCartQty > 0 && !hasVariants ? (
                          <div className="flex items-center rounded-xl bg-cyan-400 text-slate-950 font-bold shadow-lg overflow-hidden">
                            <button
                              type="button"
                              onClick={() => adjustDishQty(item, -1)}
                              aria-label={`Remove one ${item.name}`}
                              className="w-8 h-9 flex items-center justify-center hover:bg-cyan-300 cursor-pointer"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="px-1.5 text-xs font-extrabold tabular-nums">{inCartQty}</span>
                            <button
                              type="button"
                              onClick={() => adjustDishQty(item, 1)}
                              aria-label={`Add one ${item.name}`}
                              className="w-8 h-9 flex items-center justify-center hover:bg-cyan-300 cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addDishToCart(item)}
                            aria-label={`Add ${item.name}`}
                            className="w-9 h-9 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold flex items-center justify-center shadow-lg cursor-pointer"
                          >
                            <Plus className="w-5 h-5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-1">
                      <div className="text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2">
                        {item.name}
                      </div>
                      <div className="text-xs sm:text-sm font-extrabold text-cyan-300 tabular-nums">
                        {hasVariants
                          ? `From ${formatPkr(getItemStartingPricePkr(item))} · ${item.variants!.length}`
                          : formatPkr(item.pricePkr)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Direct POS Terminal (Customer Name, Table, Guests, Takeaway/Delivery, Custom +/- Item, Print Kitchen + Customer) */}
        <div className="xl:col-span-5 glass-panel rounded-2xl p-3.5 sm:p-5 space-y-4 xl:sticky xl:top-20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-cyan-300 shrink-0" />
              <span>Direct POS Order &amp; Parchi</span>
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCustomItemForm((v) => !v)}
                className="px-2.5 py-1 rounded-lg bg-cyan-400/15 border border-cyan-400/40 text-cyan-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Custom (+/-)</span>
              </button>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs text-rose-300 hover:text-rose-200 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          {/* Inline Custom Item (+ Add / - Subtract) Builder */}
          {showCustomItemForm && (
            <form
              onSubmit={handleAddCustomCartItem}
              className="clay-card rounded-2xl p-3 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-cyan-200">Add or Subtract Custom Item</span>
                <div className="flex rounded-lg overflow-hidden border border-slate-700">
                  <button
                    type="button"
                    onClick={() => setCustomItemMode('add')}
                    className={`px-2.5 py-1 font-bold cursor-pointer ${
                      customItemMode === 'add' ? 'bg-emerald-400 text-slate-950' : 'bg-slate-900 text-slate-300'
                    }`}
                  >
                    + Add
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomItemMode('deduct')}
                    className={`px-2.5 py-1 font-bold cursor-pointer ${
                      customItemMode === 'deduct' ? 'bg-rose-500 text-white' : 'bg-slate-900 text-slate-300'
                    }`}
                  >
                    - Subtract
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={customItemName}
                  onChange={(e) => setCustomItemName(e.target.value)}
                  placeholder="Item or deduction note..."
                  className="col-span-2 px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  required
                />
                <input
                  type="number"
                  min={1}
                  value={customItemPrice}
                  onChange={(e) => setCustomItemPrice(e.target.value)}
                  placeholder="PKR"
                  className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono"
                  required
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold cursor-pointer"
              >
                {customItemMode === 'add' ? 'Add Custom Item to Order' : 'Apply Minus Adjustment'}
              </button>
            </form>
          )}

          {/* Order Type Switch */}
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-950 rounded-xl border border-slate-800 text-xs">
            {(
              [
                {id: 'dine_in', label: 'Dine-In'},
                {id: 'takeaway', label: 'Takeaway'},
                {id: 'delivery', label: 'Delivery'},
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setOrderType(opt.id)}
                className={`py-2 rounded-lg font-bold cursor-pointer ${
                  orderType === opt.id ? 'bg-cyan-400 text-slate-950' : 'text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Table & Guest Count Selector (when Dine-In) */}
          {orderType === 'dine_in' && (
            <div className="clay-card rounded-2xl p-3 space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1">Table Number</label>
                  <select
                    value={selectedTableId}
                    onChange={(e) => {
                      const tb = tables.find((t) => t.id === e.target.value);
                      if (tb) handleSelectTable(tb);
                      else setSelectedTableId('');
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                  >
                    <option value="">Select Table...</option>
                    {sortedTables.map((tb) => (
                      <option key={tb.id} value={tb.id}>
                        Table {tb.number} ({tb.floorName}) — {tb.status === 'occupied' ? 'RED Occupied' : 'GREEN Free'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Guests (Kitne Bande)</label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setGuestCount((g) => Math.max(1, g - 1))}
                      className="w-8 h-9 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold cursor-pointer"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={1}
                      value={guestCount}
                      onChange={(e) => setGuestCount(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full px-2 py-2 rounded-xl bg-slate-950 border border-slate-800 text-center font-bold text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setGuestCount((g) => g + 1)}
                      className="w-8 h-9 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
              {selectedTable && (
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={
                      selectedTable.status === 'occupied' ? 'text-rose-300 font-semibold' : 'text-emerald-300 font-semibold'
                    }
                  >
                    Table {selectedTable.number}:{' '}
                    {selectedTable.status === 'occupied' ? 'Currently Occupied (Red)' : 'Free (Green) — will turn Red'}
                  </span>
                  {selectedTable.status === 'occupied' && (
                    <button
                      type="button"
                      onClick={() => handleFreeTable(selectedTable)}
                      className="text-emerald-300 underline cursor-pointer"
                    >
                      Mark Free
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Customer Name, Phone, Address & Delivery Fee */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Customer Name"
              className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
            />
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => handleLookupPhone(e.target.value)}
              placeholder="Phone (03XXXXXXXXX)"
              className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
            />
            {orderType === 'delivery' && (
              <>
                <input
                  type="text"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Delivery Address *"
                  className="col-span-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
                <div className="col-span-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-400">Delivery Fee:</span>
                  {[100, 150, 200].map((fee) => (
                    <button
                      key={fee}
                      type="button"
                      onClick={() => setDeliveryFeePkr(fee)}
                      className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                        deliveryFeePkr === fee
                          ? 'bg-cyan-400 text-slate-950'
                          : 'bg-slate-900 border border-slate-700 text-slate-300'
                      }`}
                    >
                      Rs {fee}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    value={deliveryFeePkr}
                    onChange={(e) => setDeliveryFeePkr(Math.max(0, Number(e.target.value) || 0))}
                    className="w-20 px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono"
                    title="Custom delivery fee"
                  />
                </div>
              </>
            )}
          </div>

          {/* Cart Items */}
          <div className="max-h-56 overflow-y-auto space-y-2 pe-1">
            {cart.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-2xl">
                Tap dishes from the menu on the left to build the order directly.
              </div>
            ) : (
              cart.map((li) => (
                <div key={li.lineId} className="clay-card rounded-xl p-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-white truncate">{li.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {formatPkr(li.unitPricePkr)} × {li.quantity} ={' '}
                        <strong className="text-cyan-300">{formatPkr(li.lineTotalPkr)}</strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQty(li.lineId, -1)}
                        className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-700 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center font-mono font-bold text-white">{li.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(li.lineId, 1)}
                        className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-700 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={li.note || ''}
                    onChange={(e) => updateCartItemNote(li.lineId, e.target.value)}
                    placeholder="Kitchen note (e.g. spicy, no garlic)..."
                    className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-slate-800/80 text-[11px] text-slate-200"
                  />
                </div>
              ))
            )}
          </div>

          {/* Discount, Payment & Totals */}
          <div className="border-t border-slate-800 pt-3 space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              >
                {settings.paymentMethods.map((pm) => (
                  <option key={pm}>{pm}</option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                value={discountPkr || ''}
                onChange={(e) => setDiscountPkr(Math.max(0, Number(e.target.value) || 0))}
                placeholder="Discount PKR"
                className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              />
            </div>

            <input
              type="text"
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              placeholder="Order instructions..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
            />

            <div className="clay-card rounded-xl p-3 space-y-1 tabular-nums">
              <div className="flex justify-between text-slate-400">
                <span>Subtotal</span>
                <span className="font-mono">{formatPkr(cartSubtotal)}</span>
              </div>
              {effectiveDeliveryFee > 0 && (
                <div className="flex justify-between text-slate-400">
                  <span>Delivery Fee</span>
                  <span className="font-mono">{formatPkr(effectiveDeliveryFee)}</span>
                </div>
              )}
              {discountPkr > 0 && (
                <div className="flex justify-between text-amber-300">
                  <span>Discount</span>
                  <span className="font-mono">-{formatPkr(discountPkr)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-white border-t border-slate-800 pt-1.5">
                <span>Total</span>
                <span className="font-mono text-cyan-300">{formatPkr(cartTotal)}</span>
              </div>
            </div>
          </div>

          {/* Direct Print Kitchen + Customer Parchi Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={submittingPos}
              onClick={() => handleSubmitDirectOrder(false)}
              className="clay-button py-3 px-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              <span>Print Kitchen + Customer</span>
            </button>
            <button
              type="button"
              disabled={submittingPos}
              onClick={() => handleSubmitDirectOrder(true)}
              className="py-3 px-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ChefHat className="w-4 h-4" />
              <span>Preparing (20m) &amp; Print</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Summary Strip: Low Stock & Staff */}
      {lowStock.length > 0 && (
        <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-300 font-semibold">
            <AlertTriangle className="w-4 h-4" />
            <span>
              Low Stock Alerts ({lowStock.length}):{' '}
              {lowStock
                .slice(0, 4)
                .map((i) => `${i.name} (${i.currentStock} ${i.unit})`)
                .join(', ')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="text-cyan-300 font-semibold hover:underline cursor-pointer flex items-center gap-1"
          >
            <Package className="w-3.5 h-3.5" />
            <span>Open Inventory</span>
          </button>
        </div>
      )}

      {/* Per-Table Daily & Weekly History Modal */}
      {historyTable && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="glass-panel rounded-3xl max-w-lg w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">
                  Table {historyTable.number} ({historyTable.floorName || 'Hall'}) History
                </h3>
                <p className="text-xs text-slate-400">
                  Daily &amp; 7-Day Guests, Orders, and PKR Sales
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTable(null)}
                className="p-2 rounded-xl bg-slate-900 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const tDay = todayTableStatMap.get(historyTable.id);
              const tWeek = weekTableStatMap.get(historyTable.id);
              const recentTableOrders = tWeek?.orders || [];

              return (
                <>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="clay-card rounded-2xl p-3.5 space-y-1">
                      <div className="text-slate-400 font-medium">Today ({todayKey})</div>
                      <div className="text-xl font-bold text-cyan-300 font-mono tabular-nums">
                        {formatPkr(tDay?.salesPkr || 0)}
                      </div>
                      <div className="text-slate-200 tabular-nums">
                        {tDay?.guestsCount || 0} Guests · {tDay?.ordersCount || 0} Orders
                      </div>
                    </div>
                    <div className="clay-card rounded-2xl p-3.5 space-y-1">
                      <div className="text-slate-400 font-medium">This Week (7 Days)</div>
                      <div className="text-xl font-bold text-emerald-300 font-mono tabular-nums">
                        {formatPkr(tWeek?.salesPkr || 0)}
                      </div>
                      <div className="text-slate-200 tabular-nums">
                        {tWeek?.guestsCount || 0} Guests · {tWeek?.ordersCount || 0} Orders
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-300">
                      Recent Orders on Table {historyTable.number} ({recentTableOrders.length})
                    </div>
                    {recentTableOrders.length === 0 ? (
                      <p className="text-xs text-slate-400 py-6 text-center">
                        No orders recorded on this table in the last 7 days.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-60 overflow-y-auto pe-1">
                        {recentTableOrders.map((ord) => (
                          <div
                            key={ord.id}
                            className="clay-card rounded-xl p-3 flex items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <div className="font-mono font-bold text-white">
                                {ord.orderNumber} · {ord.guestCount || 1} Guests
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {formatKarachiTime(ord.createdAt)} · {ord.customerName || 'Walk-in'} · {ord.status.toUpperCase()}
                              </div>
                            </div>
                            <div className="text-right flex items-center gap-2">
                              <div>
                                <div className="font-mono font-bold text-cyan-300 tabular-nums">
                                  {formatPkr(ord.totalPkr)}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => printOrderReceipts(ord, 'both')}
                                  className="text-[11px] text-slate-300 hover:text-cyan-300 underline cursor-pointer"
                                >
                                  Print
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => setOrderToDelete(ord)}
                                className="p-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 hover:bg-rose-500/35 cursor-pointer"
                                title="Delete Order (Requires PIN)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Running Tabs Quick Modal */}
      {showRunningTabsModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="glass-panel rounded-3xl max-w-lg w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                Running Tabs &amp; Active Orders ({activeOrdersQueue.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowRunningTabsModal(false)}
                className="p-2 rounded-xl bg-slate-900 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {activeOrdersQueue.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">No active orders right now.</p>
            ) : (
              <div className="space-y-2">
                {activeOrdersQueue.map((ord) => (
                  <div
                    key={ord.id}
                    className="clay-card rounded-2xl p-3.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">
                        {ord.tableLabel || ord.orderType.toUpperCase()} · {ord.orderNumber}
                      </div>
                      <div className="text-slate-400 truncate">
                        {ord.customerName || 'Guest'} · {ord.items.length} items · {ord.status.toUpperCase()}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-cyan-300 tabular-nums">
                        {formatPkr(ord.totalPkr)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void printOrderReceipts(ord, 'both');
                        }}
                        className="p-2 rounded-lg bg-slate-800 text-cyan-200 cursor-pointer"
                        title="Print Parchi"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void handleMarkOrderStatus(ord, 'completed');
                          setShowRunningTabsModal(false);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                      >
                        Settle
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrderToDelete(ord)}
                        className="p-2 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 cursor-pointer"
                        title="Delete Order (Requires PIN)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quick POS Size / Drink Variant Picker Modal */}
      {variantModalItem && (() => {
        const list = getSelectableDishOptions(variantModalItem);
        const q = variantSearchQuery.trim().toLowerCase();
        const visibleList = q ? list.filter((opt) => opt.label.toLowerCase().includes(q)) : list;
        return (
          <div
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setVariantModalItem(null)}
          >
            <div
              className="bg-[#0b1328] border border-slate-700/90 shadow-2xl rounded-3xl max-w-md w-full p-5 space-y-3.5 max-h-[85vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-white">{variantModalItem.name}</h3>
                  <p className="text-xs text-cyan-300">Select Size / Bottle Variant</p>
                </div>
                <button
                  type="button"
                  onClick={() => setVariantModalItem(null)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {list.length > 8 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={variantSearchQuery}
                    onChange={(e) => setVariantSearchQuery(e.target.value)}
                    placeholder="Filter brand or liter (Pepsi, 1.5 Liter, Water)..."
                    className="w-full ps-8 pe-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
              )}
              <div className="space-y-2 overflow-y-auto pr-1">
                {visibleList.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      addVariantDishToCart(variantModalItem, opt.variant);
                      setVariantModalItem(null);
                    }}
                    className="w-full px-4 py-3 rounded-2xl bg-slate-900/90 hover:bg-cyan-400/15 border border-slate-700 hover:border-cyan-400 text-left flex items-center justify-between gap-3 cursor-pointer transition"
                  >
                    <span className="text-xs font-bold text-white">{opt.label}</span>
                    <span className="font-mono text-xs font-extrabold text-cyan-300 tabular-nums shrink-0">
                      {formatPkr(opt.pricePkr)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Security PIN Order Deletion Modal (Default PIN: 1755) */}
      <DeleteOrderPinModal
        order={orderToDelete}
        expectedPin={settings.deletePinCode || '1755'}
        onClose={() => setOrderToDelete(null)}
        onConfirmDelete={deleteOrderWithCleanup}
      />
    </div>
  );
};
