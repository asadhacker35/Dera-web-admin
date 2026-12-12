import React, {useMemo, useState} from 'react';
import {
  ArrowRightLeft,
  Check,
  MapPin,
  Merge,
  Minus,
  PauseCircle,
  Phone,
  Plus,
  Printer,
  Search,
  ShoppingBag,
  Trash2,
  UserPlus,
  Utensils,
  X,
} from 'lucide-react';
import {useAdminData} from '../context/AdminDataContext';
import {formatPkr, generateOrderNumber, getKarachiDateKey, normalizePkPhone, safeExternalUrl, sanitizeId} from '../lib/format';
import {checkLocalPrintBridge, formatReceiptText, sendToLocalPrintBridge, triggerSystemPrintWindow} from '../lib/printer';
import {computeTablePeriodStats, generateReceiptPdf} from '../lib/reports';
import {
  getItemStartingPricePkr,
  getSelectableDishOptions,
  resolveVariantPricePkr,
  type DiningTable,
  type HeldSale,
  type MenuItem,
  type MenuModifierOption,
  type OrderChannel,
  type OrderLineItem,
  type OrderRecord,
  type OrderType,
  type PrintJob,
} from '../types';

export const PosView: React.FC = () => {
  const {
    user,
    categories,
    menuItems,
    floors,
    tables,
    heldSales,
    orders,
    customers,
    settings,
    safeSetDoc,
    safeUpdateDoc,
    safeDeleteDoc,
    seedInitialFloorsAndTables,
    pushToast,
  } = useAdminData();

  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [channel, setChannel] = useState<OrderChannel>('pos_walkin');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Active cart state
  const [cart, setCart] = useState<OrderLineItem[]>([]);
  const [activeTable, setActiveTable] = useState<DiningTable | null>(null);
  const [activeRunningOrder, setActiveRunningOrder] = useState<OrderRecord | null>(null);
  const [guestCount, setGuestCount] = useState<number>(2);
  const [serverName, setServerName] = useState<string>('');

  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [deliveryLat, setDeliveryLat] = useState<number | undefined>();
  const [deliveryLng, setDeliveryLng] = useState<number | undefined>();
  const [deliveryFeePkr, setDeliveryFeePkr] = useState<number>(0);
  const [discountPkr, setDiscountPkr] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<string>(settings.paymentMethods[0] || 'Cash');
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [orderNotes, setOrderNotes] = useState('');

  // Modals
  const [showTableModal, setShowTableModal] = useState(false);
  const [selectedFloorId, setSelectedFloorId] = useState<string>('hall');
  const [seatDraftTable, setSeatDraftTable] = useState<DiningTable | null>(null);
  const [showRunningTabsModal, setShowRunningTabsModal] = useState(false);
  const [showHeldModal, setShowHeldModal] = useState(false);
  const [holdLabel, setHoldLabel] = useState('');
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [showDeliveryFeeModal, setShowDeliveryFeeModal] = useState(false);
  const [customDeliveryInput, setCustomDeliveryInput] = useState('');
  const [customizeItem, setCustomizeItem] = useState<MenuItem | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<MenuModifierOption | null>(null);
  const [customNote, setCustomNote] = useState('');
  const [selectedModifiers, setSelectedModifiers] = useState<{name: string; priceDeltaPkr: number}[]>([]);

  const [moveTargetTableId, setMoveTargetTableId] = useState('');
  const [mergeTargetOrderId, setMergeTargetOrderId] = useState('');
  const [showTableActionsModal, setShowTableActionsModal] = useState<'move' | 'merge' | 'cancel' | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Custom (+/-) item builder
  const [showCustomBuilder, setShowCustomBuilder] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [customMode, setCustomMode] = useState<'add' | 'deduct'>('add');

  const [printPreviewJob, setPrintPreviewJob] = useState<{
    order: OrderRecord;
    text: string;
    jobType: PrintJob['jobType'];
    printerTarget: string;
  } | null>(null);

  const todayKey = getKarachiDateKey();
  const todayTableStatMap = useMemo(() => {
    const stats = computeTablePeriodStats(tables, orders, todayKey, todayKey);
    return new Map(stats.map((s) => [s.tableId, s]));
  }, [tables, orders, todayKey]);

  const cartQtyByItemId = useMemo(() => {
    const map = new Map<string, number>();
    for (const li of cart) {
      map.set(li.itemId, (map.get(li.itemId) || 0) + li.quantity);
    }
    return map;
  }, [cart]);

  const runningTabOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.orderType === 'dine_in' &&
          o.status !== 'completed' &&
          o.status !== 'cancelled' &&
          o.paymentStatus !== 'paid',
      ),
    [orders],
  );

  const visibleItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCategoryId !== 'all' && item.categoryId !== selectedCategoryId) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q)
      );
    });
  }, [menuItems, selectedCategoryId, searchTerm]);

  const cartSubtotal = useMemo(() => cart.reduce((s, li) => s + li.lineTotalPkr, 0), [cart]);
  const existingSubtotal = activeRunningOrder ? activeRunningOrder.subtotalPkr : 0;
  const combinedSubtotal = existingSubtotal + cartSubtotal;
  const taxPkr = settings.taxPercent > 0 ? Math.round((combinedSubtotal - discountPkr) * (settings.taxPercent / 100)) : 0;
  const effectiveDelivery = orderType === 'delivery' ? deliveryFeePkr : 0;
  const combinedTotal = Math.max(0, combinedSubtotal - discountPkr + taxPkr + effectiveDelivery);

  const addItemToCart = (
    item: MenuItem,
    modifiers: {name: string; priceDeltaPkr: number}[] = [],
    note = '',
    variant?: MenuModifierOption | null,
  ) => {
    if (!item.available) {
      pushToast('warning', `${item.name} is currently marked unavailable.`);
      return;
    }
    const baseOrVariantPrice = variant ? resolveVariantPricePkr(item.pricePkr, variant) : item.pricePkr;
    const modTotal = modifiers.reduce((s, m) => s + m.priceDeltaPkr, 0);
    const unitPrice = baseOrVariantPrice + modTotal;
    const displayName = variant ? `${item.name} (${variant.name})` : item.name;
    const variantKey = variant ? (variant.id || variant.name) : '';
    const modKey = [variantKey, ...modifiers.map((m) => m.name).sort()].filter(Boolean).join('|');

    setCart((prev) => {
      const idx = prev.findIndex(
        (p) =>
          p.itemId === item.id &&
          p.name === displayName &&
          (p.note || '') === note &&
          (p.modifiers?.map((m) => m.name).sort().join('|') || '') === modifiers.map((m) => m.name).sort().join('|'),
      );
      if (idx >= 0) {
        const next = [...prev];
        const updatedQty = next[idx].quantity + 1;
        next[idx] = {
          ...next[idx],
          quantity: updatedQty,
          lineTotalPkr: updatedQty * unitPrice,
        };
        return next;
      }
      return [
        ...prev,
        {
          lineId: `${item.id}_${modKey || 'std'}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          itemId: item.id,
          name: displayName,
          unitPricePkr: unitPrice,
          quantity: 1,
          note: note || undefined,
          modifiers: modifiers.length ? modifiers : undefined,
          lineTotalPkr: unitPrice,
          addedAt: new Date().toISOString(),
        },
      ];
    });
  };

  const adjustItemQtyInCart = (item: MenuItem, delta: number) => {
    if (delta > 0 && !item.available) {
      pushToast('warning', `${item.name} is currently marked unavailable.`);
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((p) => p.itemId === item.id && !p.note && (!p.modifiers || p.modifiers.length === 0));
      if (idx >= 0) {
        const nextQty = prev[idx].quantity + delta;
        if (nextQty <= 0) return prev.filter((_, i) => i !== idx);
        const next = [...prev];
        next[idx] = {...next[idx], quantity: nextQty, lineTotalPkr: nextQty * next[idx].unitPricePkr};
        return next;
      }
      if (delta <= 0) return prev;
      return [
        ...prev,
        {
          lineId: `${item.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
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

  const handleAddCustomLine = (e: React.FormEvent) => {
    e.preventDefault();
    const nm = customName.trim();
    const amt = Number(customAmount) || 0;
    if (!nm || amt <= 0) {
      pushToast('warning', 'Enter custom item name and valid PKR amount.');
      return;
    }
    const unit = customMode === 'deduct' ? -Math.abs(amt) : Math.abs(amt);
    setCart((prev) => [
      ...prev,
      {
        lineId: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        itemId: `custom_${Date.now()}`,
        name: customMode === 'deduct' ? `Adjustment (-): ${nm}` : nm,
        unitPricePkr: unit,
        quantity: 1,
        lineTotalPkr: unit,
        addedAt: new Date().toISOString(),
      },
    ]);
    setCustomName('');
    setCustomAmount('');
    setShowCustomBuilder(false);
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

  const resetPosSession = () => {
    setCart([]);
    setActiveTable(null);
    setActiveRunningOrder(null);
    setCustomerPhone('');
    setCustomerName('');
    setDeliveryAddress('');
    setDeliveryInstructions('');
    setDeliveryLat(undefined);
    setDeliveryLng(undefined);
    setDiscountPkr(0);
    setOrderNotes('');
    setPaidAmountInput('');
  };

  const handleAttachPhone = () => {
    const normalized = normalizePkPhone(phoneInput);
    if (!normalized || normalized.length < 10) {
      pushToast('warning', 'Enter a valid Pakistan mobile number (e.g. 03001234567).');
      return;
    }
    setCustomerPhone(normalized);
    const existingCust = customers.find((c) => normalizePkPhone(c.phone) === normalized);
    if (existingCust) {
      setCustomerName(existingCust.name);
      if (existingCust.address && !deliveryAddress) setDeliveryAddress(existingCust.address);
      pushToast('info', `Loaded saved customer: ${existingCust.name}`);
    }
    setShowPhoneModal(false);
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      pushToast('error', 'Geolocation is not supported in this browser. Please type address manually.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDeliveryLat(pos.coords.latitude);
        setDeliveryLng(pos.coords.longitude);
        if (!deliveryAddress) {
          setDeliveryAddress(`GPS Pin (${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)})`);
        }
        pushToast('success', 'Customer GPS coordinates captured.');
      },
      (err) => {
        pushToast('warning', `Location denied/unavailable (${err.message}). Enter address manually.`);
      },
      {enableHighAccuracy: true, timeout: 8000},
    );
  };

  const enqueueAndPrintOrder = async (
    order: OrderRecord,
    jobType: PrintJob['jobType'],
    printerTarget = 'POS80 Printer USB',
  ) => {
    const text = formatReceiptText(order, settings, jobType, jobType === 'duplicate_receipt');
    const jobId = `pj_${order.id}_${jobType}_${Date.now()}`;
    const job: PrintJob = {
      id: jobId,
      idempotencyKey: `${order.id}:${jobType}:${Date.now()}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      jobType,
      paperWidth: settings.printerPaperWidth || '80mm',
      printerTarget,
      status: 'queued',
      isDuplicate: jobType === 'duplicate_receipt',
      payloadText: text,
      attempts: 0,
      createdAt: new Date().toISOString(),
    };

    await safeSetDoc('printJobs', jobId, job as unknown as Record<string, unknown>);

    if (printerTarget === 'POS80 Printer USB' && settings.localBridgeUrl) {
      const bridge = await checkLocalPrintBridge(settings.localBridgeUrl);
      if (bridge.online) {
        const res = await sendToLocalPrintBridge(settings.localBridgeUrl, jobId, text);
        await safeUpdateDoc('printJobs', jobId, {
          status: res.ok ? 'printed' : 'failed',
          attempts: 1,
          lastError: res.error || undefined,
        });
        if (res.ok) {
          pushToast('success', `Sent ${jobType.replace('_', ' ')} to ${bridge.printer || 'POS80'}.`);
          return;
        }
      } else {
        await safeUpdateDoc('printJobs', jobId, {
          status: 'failed',
          lastError: 'Local print bridge offline',
        });
        pushToast('warning', 'Printer bridge offline — previewing receipt for manual/PDF print.');
      }
    }

    setPrintPreviewJob({order, text, jobType, printerTarget});
  };

  const handleOpenOrResumeTable = (tb: DiningTable) => {
    if (tb.status === 'occupied' && tb.activeOrderId) {
      const foundOrder = orders.find((o) => o.id === tb.activeOrderId);
      if (foundOrder) {
        setOrderType('dine_in');
        setActiveTable(tb);
        setActiveRunningOrder(foundOrder);
        setCart([]);
        setCustomerPhone(foundOrder.customerPhone || '');
        setCustomerName(foundOrder.customerName || '');
        setGuestCount(foundOrder.guestCount || tb.seats);
        setServerName(foundOrder.serverName || '');
        setShowTableModal(false);
        return;
      }
    }
    setSeatDraftTable(tb);
    setGuestCount(Math.min(2, tb.seats));
  };

  const handleConfirmOpenTable = () => {
    if (!seatDraftTable) return;
    setOrderType('dine_in');
    setActiveTable(seatDraftTable);
    setActiveRunningOrder(null);
    setSeatDraftTable(null);
    setShowTableModal(false);
  };

  const handleHoldCurrentSale = async () => {
    if (cart.length === 0) {
      pushToast('warning', 'Add at least one item before holding a sale.');
      return;
    }
    const id = `hold_${Date.now()}`;
    const label =
      holdLabel.trim() ||
      (activeTable ? `Table ${activeTable.number}` : customerName || customerPhone || `Hold ${new Date().toLocaleTimeString()}`);
    const payload: HeldSale = {
      id,
      label,
      orderType,
      tableId: activeTable?.id,
      tableLabel: activeTable ? `Table ${activeTable.number}` : undefined,
      customerPhone: customerPhone || undefined,
      customerName: customerName || undefined,
      items: cart,
      subtotalPkr: cartSubtotal,
      deliveryFeePkr: effectiveDelivery,
      discountPkr,
      notes: orderNotes || undefined,
      createdAt: new Date().toISOString(),
      createdBy: user?.email || 'admin',
    };
    await safeSetDoc('heldSales', id, payload as unknown as Record<string, unknown>);
    setHoldLabel('');
    resetPosSession();
    pushToast('success', `Held sale "${label}" saved.`);
  };

  const handleResumeHeldSale = async (held: HeldSale) => {
    setOrderType(held.orderType);
    setCart(held.items);
    setCustomerPhone(held.customerPhone || '');
    setCustomerName(held.customerName || '');
    setDeliveryFeePkr(held.deliveryFeePkr || 0);
    setDiscountPkr(held.discountPkr || 0);
    setOrderNotes(held.notes || '');
    if (held.tableId) {
      const tb = tables.find((t) => t.id === held.tableId);
      if (tb) setActiveTable(tb);
    }
    await safeDeleteDoc('heldSales', held.id);
    setShowHeldModal(false);
    pushToast('info', `Resumed "${held.label}".`);
  };

  const handleFireOrSubmitOrder = async (settleNow: boolean) => {
    if (cart.length === 0 && !activeRunningOrder) {
      pushToast('warning', 'Add items to the order first.');
      return;
    }
    if (orderType === 'dine_in' && !activeTable && !activeRunningOrder) {
      setShowTableModal(true);
      pushToast('info', 'Select a table for Dine-in order.');
      return;
    }
    if (orderType === 'delivery' && (!customerPhone || !deliveryAddress)) {
      pushToast('warning', 'Delivery orders require customer phone and address.');
      return;
    }

    const nowIso = new Date().toISOString();
    const isAppending = Boolean(activeRunningOrder);
    const orderId = activeRunningOrder ? activeRunningOrder.id : `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const orderNumber = activeRunningOrder ? activeRunningOrder.orderNumber : generateOrderNumber();

    const mergedItems = isAppending ? [...activeRunningOrder!.items, ...cart] : cart;
    const paidInput = paidAmountInput ? Number(paidAmountInput) : settleNow ? combinedTotal : 0;
    const paymentStatus: OrderRecord['paymentStatus'] =
      paidInput >= combinedTotal && combinedTotal > 0
        ? 'paid'
        : paidInput > 0
          ? 'partial'
          : 'unpaid';

    const newStatus: OrderRecord['status'] = settleNow
      ? 'completed'
      : activeRunningOrder
        ? activeRunningOrder.status
        : 'preparing';

    const orderPayload: OrderRecord = {
      id: orderId,
      orderNumber,
      idempotencyKey: `${orderId}:${nowIso}`,
      channel: activeRunningOrder ? activeRunningOrder.channel : channel,
      orderType,
      status: newStatus,
      tableId: activeTable?.id || activeRunningOrder?.tableId,
      tableLabel: activeTable ? `Table ${activeTable.number}` : activeRunningOrder?.tableLabel,
      guestCount: orderType === 'dine_in' ? guestCount : undefined,
      serverName: serverName || activeRunningOrder?.serverName,
      customerPhone: customerPhone || activeRunningOrder?.customerPhone,
      customerName: customerName || activeRunningOrder?.customerName,
      deliveryAddress: orderType === 'delivery' ? deliveryAddress : undefined,
      deliveryLat: orderType === 'delivery' ? deliveryLat : undefined,
      deliveryLng: orderType === 'delivery' ? deliveryLng : undefined,
      deliveryInstructions: orderType === 'delivery' ? deliveryInstructions : undefined,
      items: mergedItems,
      subtotalPkr: combinedSubtotal,
      discountPkr,
      taxPkr,
      deliveryFeePkr: effectiveDelivery,
      extraChargesPkr: activeRunningOrder?.extraChargesPkr || 0,
      totalPkr: combinedTotal,
      paidPkr: paidInput,
      paymentMethod,
      paymentStatus,
      notes: orderNotes || activeRunningOrder?.notes,
      preparationStartedAt: activeRunningOrder?.preparationStartedAt || nowIso,
      preparationTargetMinutes: settings.prepTargetMinutes || 20,
      completedAt: settleNow ? nowIso : undefined,
      createdBy: activeRunningOrder?.createdBy || user?.email || 'admin',
      createdAt: activeRunningOrder?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    await safeSetDoc('orders', orderId, orderPayload as unknown as Record<string, unknown>);

    // Log audit event
    await safeSetDoc(`orders/${orderId}/events`, `evt_${Date.now()}`, {
      action: settleNow ? 'settled' : isAppending ? 'items_added' : 'fired_to_kitchen',
      toStatus: newStatus,
      note: isAppending ? `Added ${cart.length} new line(s)` : undefined,
      actorEmail: user?.email || 'admin',
      createdAt: nowIso,
    });

    // Update table status
    if (orderType === 'dine_in' && activeTable) {
      await safeUpdateDoc('tables', activeTable.id, {
        status: settleNow ? 'free' : 'occupied',
        activeOrderId: settleNow ? '' : orderId,
        guestCount: settleNow ? 0 : guestCount,
        serverName: settleNow ? '' : serverName,
      });
    }

    // Save/update customer phone record for future reuse
    if (customerPhone) {
      const custId = sanitizeId(normalizePkPhone(customerPhone));
      const existingCust = customers.find((c) => c.id === custId);
      await safeSetDoc('customers', custId, {
        phone: normalizePkPhone(customerPhone),
        name: customerName || existingCust?.name || 'Walk-in Customer',
        address: deliveryAddress || existingCust?.address || '',
        totalOrders: (existingCust?.totalOrders || 0) + (isAppending ? 0 : 1),
        khataBalancePkr: existingCust?.khataBalancePkr || 0,
        lastOrderAt: nowIso,
        updatedAt: nowIso,
      });
    }

    // Queue print job (kitchen ticket on Fire, customer receipt on Settle)
    if (settleNow) {
      await enqueueAndPrintOrder(orderPayload, 'customer_receipt');
    } else if (settings.autoPrintOnAccept || cart.length > 0) {
      await enqueueAndPrintOrder(
        {...orderPayload, items: cart.length > 0 ? cart : orderPayload.items},
        'kitchen_ticket',
      );
    }

    pushToast('success', settleNow ? `Order ${orderNumber} settled!` : `Order ${orderNumber} fired to kitchen!`);
    resetPosSession();
  };

  const handleMoveTable = async () => {
    if (!activeRunningOrder || !activeTable || !moveTargetTableId) return;
    const target = tables.find((t) => t.id === moveTargetTableId);
    if (!target || target.status === 'occupied') {
      pushToast('warning', 'Select a free destination table.');
      return;
    }
    const nowIso = new Date().toISOString();
    await safeUpdateDoc('orders', activeRunningOrder.id, {
      tableId: target.id,
      tableLabel: `Table ${target.number}`,
      updatedAt: nowIso,
    });
    await safeUpdateDoc('tables', activeTable.id, {status: 'free', activeOrderId: '', guestCount: 0, serverName: ''});
    await safeUpdateDoc('tables', target.id, {
      status: 'occupied',
      activeOrderId: activeRunningOrder.id,
      guestCount: activeRunningOrder.guestCount || target.seats,
      serverName: activeRunningOrder.serverName || '',
    });
    await safeSetDoc(`orders/${activeRunningOrder.id}/events`, `evt_${Date.now()}`, {
      action: 'moved_table',
      note: `Moved from Table ${activeTable.number} to Table ${target.number}`,
      actorEmail: user?.email || 'admin',
      createdAt: nowIso,
    });
    setActiveTable(target);
    setShowTableActionsModal(null);
    pushToast('success', `Moved order to Table ${target.number}.`);
  };

  const handleMergeTable = async () => {
    if (!activeRunningOrder || !mergeTargetOrderId) return;
    const targetOrder = orders.find((o) => o.id === mergeTargetOrderId);
    if (!targetOrder) return;
    const nowIso = new Date().toISOString();
    const mergedItems = [...targetOrder.items, ...activeRunningOrder.items, ...cart];
    const subtotal = mergedItems.reduce((s, i) => s + i.lineTotalPkr, 0);
    await safeUpdateDoc('orders', targetOrder.id, {
      items: mergedItems,
      subtotalPkr: subtotal,
      totalPkr: Math.max(0, subtotal - targetOrder.discountPkr + targetOrder.taxPkr + targetOrder.extraChargesPkr),
      updatedAt: nowIso,
    });
    await safeUpdateDoc('orders', activeRunningOrder.id, {
      status: 'cancelled',
      cancelReason: `Merged into ${targetOrder.orderNumber}`,
      updatedAt: nowIso,
    });
    if (activeTable) {
      await safeUpdateDoc('tables', activeTable.id, {status: 'free', activeOrderId: '', guestCount: 0, serverName: ''});
    }
    setShowTableActionsModal(null);
    resetPosSession();
    pushToast('success', `Merged tab into ${targetOrder.orderNumber}.`);
  };

  const handleCancelTab = async () => {
    if (!activeRunningOrder || !cancelReason.trim()) {
      pushToast('warning', 'Cancellation reason is required.');
      return;
    }
    const nowIso = new Date().toISOString();
    await safeUpdateDoc('orders', activeRunningOrder.id, {
      status: 'cancelled',
      cancelReason: cancelReason.trim(),
      updatedAt: nowIso,
    });
    await safeSetDoc(`orders/${activeRunningOrder.id}/events`, `evt_${Date.now()}`, {
      action: 'cancelled',
      fromStatus: activeRunningOrder.status,
      toStatus: 'cancelled',
      note: cancelReason.trim(),
      actorEmail: user?.email || 'admin',
      createdAt: nowIso,
    });
    if (activeTable) {
      await safeUpdateDoc('tables', activeTable.id, {status: 'free', activeOrderId: '', guestCount: 0, serverName: ''});
    }
    setCancelReason('');
    setShowTableActionsModal(null);
    resetPosSession();
    pushToast('info', 'Tab cancelled and logged.');
  };

  const deliveryPresets = settings.deliveryFeePresets?.length ? settings.deliveryFeePresets : [100, 150, 200];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left: POS Controls & Menu Grid */}
      <div className="xl:col-span-7 space-y-4">
        {/* Top Mode Bar matching screenshot direction */}
        <div className="glass-panel rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-950/80 rounded-xl border border-slate-800">
            {(['dine_in', 'takeaway', 'delivery'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setOrderType(m);
                  if (m === 'delivery' && deliveryFeePkr === 0) {
                    setDeliveryFeePkr(settings.defaultDeliveryFeePkr || 150);
                  }
                }}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-bold capitalize transition cursor-pointer ${
                  orderType === m ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                {m === 'dine_in' ? 'Dine-in' : m === 'takeaway' ? 'Takeaway' : 'Delivery'}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {orderType === 'dine_in' && (
              <button
                type="button"
                onClick={() => setShowTableModal(true)}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-xs font-semibold text-cyan-300 cursor-pointer"
              >
                {activeTable ? `Table ${activeTable.number}` : 'Table pick'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowRunningTabsModal(true)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-xs font-semibold text-slate-200 tabular-nums cursor-pointer"
            >
              Running tabs ({runningTabOrders.length})
            </button>

            <button
              type="button"
              onClick={() => setShowHeldModal(true)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-amber-400/50 text-xs font-semibold text-amber-200 tabular-nums cursor-pointer"
            >
              Held ({heldSales.length})
            </button>
          </div>
        </div>

        {/* Channel Switch & Search */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search menu items..."
              className="w-full min-h-[44px] ps-10 pe-4 rounded-2xl bg-[#0c1528] border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value as OrderChannel)}
            aria-label="Order source channel"
            className="min-h-[44px] px-3 rounded-2xl bg-[#0c1528] border border-slate-800 text-xs font-semibold text-cyan-300"
          >
            <option value="pos_walkin">Channel: Local POS</option>
            <option value="whatsapp">Channel: WhatsApp Order</option>
            <option value="phone_call">Channel: Phone Call</option>
          </select>
        </div>

        {/* Category Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('all')}
            className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition ${
              selectedCategoryId === 'all'
                ? 'bg-white text-slate-950'
                : 'clay-card text-slate-300 hover:text-white'
            }`}
          >
            All ({menuItems.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategoryId(cat.id)}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition ${
                selectedCategoryId === cat.id
                  ? 'bg-white text-slate-950 font-bold'
                  : 'clay-card text-slate-300 hover:text-white'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Product Grid */}
        {menuItems.length === 0 ? (
          <div className="glass-panel rounded-2xl p-8 text-center space-y-2">
            <Utensils className="w-8 h-8 text-cyan-400 mx-auto" />
            <h3 className="text-base font-bold text-white">Menu Not Imported Yet</h3>
            <p className="text-xs text-slate-400">
              Go to Menu &amp; Reset to run the dry-run backup and import the 19 categories &amp; 92 Cartline dishes.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {visibleItems.map((item) => {
              const imgUrl = safeExternalUrl(item.imageUrl);
              const inCartQty = cartQtyByItemId.get(item.id) || 0;
              return (
                <div
                  key={item.id}
                  className={`clay-card rounded-2xl overflow-hidden flex flex-col ${
                    !item.available ? 'opacity-50' : ''
                  }`}
                >
                  <div
                    onClick={() => {
                      const opts = getSelectableDishOptions(item);
                      setCustomizeItem(item);
                      setSelectedVariant(opts[0]?.variant ?? null);
                      setCustomNote('');
                      setSelectedModifiers([]);
                    }}
                    className="relative aspect-[4/3] bg-slate-900 cursor-pointer overflow-hidden"
                  >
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
                        <Utensils className="w-8 h-8" />
                      </div>
                    )}
                    <div
                      className="absolute bottom-2.5 end-2.5 flex items-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {inCartQty > 0 && !(item.variants && item.variants.length > 0) ? (
                        <div className="flex items-center rounded-xl bg-cyan-400 text-slate-950 font-bold shadow-lg overflow-hidden">
                          <button
                            type="button"
                            onClick={() => adjustItemQtyInCart(item, -1)}
                            aria-label={`Remove ${item.name}`}
                            className="w-9 h-10 flex items-center justify-center hover:bg-cyan-300 cursor-pointer"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="px-1.5 text-xs font-extrabold tabular-nums">{inCartQty}</span>
                          <button
                            type="button"
                            onClick={() => adjustItemQtyInCart(item, 1)}
                            aria-label={`Add ${item.name}`}
                            className="w-9 h-10 flex items-center justify-center hover:bg-cyan-300 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (item.variants && item.variants.length > 0) {
                              const opts = getSelectableDishOptions(item);
                              setCustomizeItem(item);
                              setSelectedVariant(opts[0]?.variant ?? null);
                              setCustomNote('');
                              setSelectedModifiers([]);
                            } else {
                              addItemToCart(item);
                            }
                          }}
                          aria-label={`Add ${item.name}`}
                          className="w-11 h-11 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold flex items-center justify-center shadow-lg cursor-pointer"
                        >
                          <Plus className="w-5 h-5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div
                    onClick={() => {
                      const opts = getSelectableDishOptions(item);
                      setCustomizeItem(item);
                      setSelectedVariant(opts[0]?.variant ?? null);
                      setCustomNote('');
                      setSelectedModifiers([]);
                    }}
                    className="p-3 flex-1 flex flex-col justify-between gap-1 cursor-pointer"
                  >
                    <div className="text-sm font-semibold text-white leading-snug line-clamp-2">{item.name}</div>
                    <div className="text-sm font-bold text-cyan-300 tabular-nums">
                      {item.variants && item.variants.length > 0
                        ? `From ${formatPkr(getItemStartingPricePkr(item))} (${item.variants.length} sizes)`
                        : formatPkr(item.pricePkr)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Active Order Panel */}
      <div className="xl:col-span-5 glass-panel rounded-3xl p-4 sm:p-5 space-y-4 xl:sticky xl:top-20">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-cyan-400 shrink-0" />
              <span>Order</span>
              {activeRunningOrder && (
                <span className="text-xs font-mono text-emerald-300">#{activeRunningOrder.orderNumber}</span>
              )}
            </h2>
            <p className="text-xs text-slate-400">
              {orderType === 'dine_in'
                ? activeTable
                  ? `Table ${activeTable.number} · ${guestCount} guests`
                  : 'No table selected'
                : orderType === 'delivery'
                  ? 'Delivery Order'
                  : 'Takeaway Order'}{' '}
              · {cart.reduce((s, i) => s + i.quantity, 0)} new item(s)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowCustomBuilder((v) => !v)}
              className="min-h-[40px] px-2.5 rounded-xl bg-cyan-400/15 border border-cyan-400/40 text-cyan-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Custom (+/-)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPhoneInput(customerPhone);
                setShowPhoneModal(true);
              }}
              title="Attach customer phone"
              className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                customerPhone
                  ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>{customerPhone || 'Customer'}</span>
            </button>

            <button
              type="button"
              onClick={resetPosSession}
              title="Clear current order"
              className="w-10 h-10 rounded-xl border border-slate-700 bg-slate-900 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Custom Item (+/-) Builder */}
        {showCustomBuilder && (
          <form onSubmit={handleAddCustomLine} className="clay-card rounded-2xl p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-200">Custom Item or Deduction</span>
              <div className="flex rounded-lg overflow-hidden border border-slate-700">
                <button
                  type="button"
                  onClick={() => setCustomMode('add')}
                  className={`px-2.5 py-1 font-bold cursor-pointer ${
                    customMode === 'add' ? 'bg-emerald-400 text-slate-950' : 'bg-slate-900 text-slate-300'
                  }`}
                >
                  + Add
                </button>
                <button
                  type="button"
                  onClick={() => setCustomMode('deduct')}
                  className={`px-2.5 py-1 font-bold cursor-pointer ${
                    customMode === 'deduct' ? 'bg-rose-500 text-white' : 'bg-slate-900 text-slate-300'
                  }`}
                >
                  - Subtract
                </button>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Item / adjustment..."
                className="col-span-2 px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
                required
              />
              <input
                type="number"
                min={1}
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                placeholder="PKR"
                className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono"
                required
              />
            </div>
            <button type="submit" className="w-full py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold cursor-pointer">
              {customMode === 'add' ? 'Add to Order' : 'Apply Minus Adjustment'}
            </button>
          </form>
        )}

        {/* Delivery customer fields */}
        {orderType === 'delivery' && (
          <div className="clay-card rounded-2xl p-3.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Customer name"
                className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-white"
              />
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="03001234567"
                className="px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-white"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Full delivery address / street / landmark"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                className="px-3 py-2 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-200 text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>GPS</span>
              </button>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Delivery Fee:</span>
              <button
                type="button"
                onClick={() => setShowDeliveryFeeModal(true)}
                className="px-3 py-1 rounded-lg bg-slate-900 border border-cyan-400/40 text-cyan-300 font-bold tabular-nums cursor-pointer"
              >
                {formatPkr(deliveryFeePkr)} (Change)
              </button>
            </div>
          </div>
        )}

        {/* Existing items on running table */}
        {activeRunningOrder && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-400 tracking-wide">ON THIS TABLE</div>
            <div className="max-h-36 overflow-y-auto space-y-1.5">
              {activeRunningOrder.items.map((li) => (
                <div
                  key={li.lineId}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800 text-xs"
                >
                  <span className="text-slate-200">
                    {li.quantity}x {li.name}
                  </span>
                  <span className="font-mono text-slate-300 tabular-nums">{formatPkr(li.lineTotalPkr)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* New Cart Items */}
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {cart.length === 0 && !activeRunningOrder ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Tap + on menu dishes to build an order.
            </div>
          ) : (
            cart.map((li) => (
              <div
                key={li.lineId}
                className="clay-card rounded-2xl p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white truncate">{li.name}</div>
                  {li.modifiers?.length ? (
                    <div className="text-[11px] text-cyan-300 truncate">
                      + {li.modifiers.map((m) => m.name).join(', ')}
                    </div>
                  ) : null}
                  {li.note && <div className="text-[11px] text-amber-300 truncate">Note: {li.note}</div>}
                  <div className="text-xs text-slate-400 tabular-nums">{formatPkr(li.unitPricePkr)} each</div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateCartQty(li.lineId, -1)}
                    className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-6 text-center text-sm font-bold tabular-nums">{li.quantity}</span>
                  <button
                    type="button"
                    onClick={() => updateCartQty(li.lineId, 1)}
                    className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  <div className="w-20 text-right font-mono text-sm font-bold text-cyan-300 tabular-nums">
                    {formatPkr(li.lineTotalPkr)}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Discount, Payment & Notes */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div>
            <label className="text-slate-400 block mb-1">Discount (PKR)</label>
            <input
              type="number"
              min={0}
              value={discountPkr}
              onChange={(e) => setDiscountPkr(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-white tabular-nums"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Payment Method</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-white"
            >
              {(settings.paymentMethods?.length ? settings.paymentMethods : ['Cash']).map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>
        </div>

        <input
          type="text"
          value={orderNotes}
          onChange={(e) => setOrderNotes(e.target.value)}
          placeholder="Kitchen / order notes (optional)"
          className="w-full px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-white"
        />

        {/* Totals */}
        <div className="border-t border-slate-800 pt-3 space-y-1.5 text-sm">
          <div className="flex justify-between text-slate-400">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums text-slate-200">{formatPkr(combinedSubtotal)}</span>
          </div>
          {discountPkr > 0 && (
            <div className="flex justify-between text-amber-300">
              <span>Discount</span>
              <span className="font-mono tabular-nums">-{formatPkr(discountPkr)}</span>
            </div>
          )}
          {effectiveDelivery > 0 && (
            <div className="flex justify-between text-slate-400">
              <span>Delivery Fee</span>
              <span className="font-mono tabular-nums text-slate-200">{formatPkr(effectiveDelivery)}</span>
            </div>
          )}
          {taxPkr > 0 && (
            <div className="flex justify-between text-slate-400">
              <span>Tax ({settings.taxPercent}%)</span>
              <span className="font-mono tabular-nums text-slate-200">{formatPkr(taxPkr)}</span>
            </div>
          )}
          <div className="flex justify-between text-lg font-bold text-white pt-1">
            <span>Total</span>
            <span className="font-mono tabular-nums text-cyan-300">{formatPkr(combinedTotal)}</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={() => handleFireOrSubmitOrder(false)}
            className="clay-button w-full min-h-[48px] rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-sm cursor-pointer tabular-nums"
          >
            {activeRunningOrder
              ? `Fire Update · ${formatPkr(combinedTotal)}`
              : orderType === 'dine_in'
                ? `Open Tab / Fire · ${formatPkr(combinedTotal)}`
                : `Send to Kitchen · ${formatPkr(combinedTotal)}`}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleFireOrSubmitOrder(true)}
              className="min-h-[44px] rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs cursor-pointer"
            >
              Settle &amp; Print Receipt
            </button>
            <button
              type="button"
              onClick={handleHoldCurrentSale}
              className="min-h-[44px] rounded-2xl clay-card text-amber-200 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <PauseCircle className="w-4 h-4" />
              <span>Hold Sale</span>
            </button>
          </div>

          {activeRunningOrder && (
            <div className="grid grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowTableActionsModal('move')}
                className="min-h-[40px] rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>Move</span>
              </button>
              <button
                type="button"
                onClick={() => setShowTableActionsModal('merge')}
                className="min-h-[40px] rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
              >
                <Merge className="w-3.5 h-3.5" />
                <span>Merge</span>
              </button>
              <button
                type="button"
                onClick={() => setShowTableActionsModal('cancel')}
                className="min-h-[40px] rounded-xl bg-rose-500/15 border border-rose-500/50 text-xs font-semibold text-rose-300 cursor-pointer"
              >
                Cancel tab
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Table Picker Modal */}
      {showTableModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="glass-panel rounded-3xl max-w-xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">Select a table</h3>
                <p className="text-xs text-slate-400">Green = free · Red = occupied (tap to resume running tab)</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowTableModal(false);
                  setSeatDraftTable(null);
                }}
                className="p-2 rounded-xl bg-slate-900 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {tables.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-sm text-slate-300">No floors or tables configured yet.</p>
                <button
                  type="button"
                  onClick={seedInitialFloorsAndTables}
                  className="px-4 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  Initialize Hall &amp; 2nd Floor Tables
                </button>
              </div>
            ) : seatDraftTable ? (
              <div className="space-y-5">
                <div className="text-center space-y-1">
                  <div className="text-base font-bold text-white">Seat guests · Table {seatDraftTable.number}</div>
                  <div className="text-xs text-slate-400">Seats up to {seatDraftTable.seats}</div>
                </div>

                <div className="flex items-center justify-center gap-5">
                  <button
                    type="button"
                    onClick={() => setGuestCount((g) => Math.max(1, g - 1))}
                    className="w-12 h-12 rounded-2xl clay-card text-white flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-5 h-5" />
                  </button>
                  <div className="text-center">
                    <div className="text-3xl font-bold text-cyan-300 tabular-nums">{guestCount}</div>
                    <div className="text-xs text-slate-400">GUESTS</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGuestCount((g) => g + 1)}
                    className="w-12 h-12 rounded-2xl clay-card text-white flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex justify-center gap-2">
                  {[1, 2, 4, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setGuestCount(n)}
                      className={`w-12 h-10 rounded-xl text-xs font-bold cursor-pointer ${
                        guestCount === n ? 'bg-emerald-400 text-slate-950' : 'bg-slate-900 border border-slate-700 text-slate-300'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={serverName}
                  onChange={(e) => setServerName(e.target.value)}
                  placeholder="Server / waiter name (optional)"
                  className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-sm text-white"
                />

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSeatDraftTable(null)}
                    className="flex-1 py-3 rounded-2xl bg-slate-900 text-slate-300 text-xs font-semibold cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmOpenTable}
                    className="flex-1 py-3 rounded-2xl bg-emerald-400 text-slate-950 font-bold text-sm cursor-pointer"
                  >
                    Open tab
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex gap-2">
                  {(floors.length ? floors : [{id: 'hall', name: 'Hall', sortOrder: 1, active: true}]).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSelectedFloorId(f.id)}
                      className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                        selectedFloorId === f.id
                          ? 'bg-emerald-400 text-slate-950'
                          : 'bg-slate-900 border border-slate-700 text-slate-300'
                      }`}
                    >
                      {f.name}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {tables
                    .filter((t) => t.floorId === selectedFloorId)
                    .map((tb) => {
                      const occupied = tb.status === 'occupied';
                      const tStat = todayTableStatMap.get(tb.id);
                      return (
                        <button
                          key={tb.id}
                          type="button"
                          onClick={() => handleOpenOrResumeTable(tb)}
                          className={`p-4 flex flex-col items-center justify-center gap-1 border-2 transition cursor-pointer ${
                            tb.shape === 'round' ? 'rounded-full aspect-square' : 'rounded-2xl min-h-[115px]'
                          } ${
                            occupied
                              ? 'border-rose-500/70 bg-rose-500/15 text-rose-200'
                              : 'border-emerald-500/60 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                          }`}
                        >
                          <span className="text-lg font-bold tabular-nums">{tb.number}</span>
                          <span className="text-xs">
                            {occupied ? 'Tap to resume' : `${tb.seats} seats`}
                          </span>
                          <span className="text-[10px] opacity-80 tabular-nums">
                            Today: {tStat?.guestsCount || 0}g · {tStat?.ordersCount || 0} ord
                          </span>
                        </button>
                      );
                    })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Running Tabs Modal */}
      {showRunningTabsModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="glass-panel rounded-3xl max-w-lg w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Running Tabs ({runningTabOrders.length})</h3>
              <button onClick={() => setShowRunningTabsModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            {runningTabOrders.length === 0 ? (
              <p className="text-sm text-slate-400 py-8 text-center">No open dine-in tabs right now.</p>
            ) : (
              <div className="space-y-2">
                {runningTabOrders.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      const tb = tables.find((t) => t.id === o.tableId) || null;
                      setOrderType('dine_in');
                      setActiveTable(tb);
                      setActiveRunningOrder(o);
                      setCart([]);
                      setCustomerPhone(o.customerPhone || '');
                      setCustomerName(o.customerName || '');
                      setShowRunningTabsModal(false);
                    }}
                    className="w-full clay-card rounded-2xl p-3.5 flex items-center justify-between text-left hover:border-cyan-400/50 cursor-pointer"
                  >
                    <div>
                      <div className="text-sm font-bold text-white">
                        {o.tableLabel || o.orderNumber} · {o.items.length} items
                      </div>
                      <div className="text-xs text-slate-400">
                        #{o.orderNumber} · Status: {o.status}
                      </div>
                    </div>
                    <div className="font-mono text-sm font-bold text-cyan-300 tabular-nums">
                      {formatPkr(o.totalPkr)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Held Sales Modal */}
      {showHeldModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="glass-panel rounded-3xl max-w-lg w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">Held Sales</h3>
                <p className="text-xs text-slate-400">Tap Resume to restore a parked cart across devices.</p>
              </div>
              <button onClick={() => setShowHeldModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            {heldSales.length === 0 ? (
              <p className="text-sm text-slate-400 py-8 text-center">No held sales.</p>
            ) : (
              <div className="space-y-2">
                {heldSales.map((h) => (
                  <div key={h.id} className="clay-card rounded-2xl p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-white">{h.label}</div>
                      <div className="text-xs text-slate-400 tabular-nums">
                        {h.items.length} items · {formatPkr(h.subtotalPkr)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleResumeHeldSale(h)}
                        className="px-3 py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
                      >
                        Resume
                      </button>
                      <button
                        type="button"
                        onClick={() => safeDeleteDoc('heldSales', h.id)}
                        className="p-2 rounded-xl bg-rose-500/15 text-rose-300 cursor-pointer"
                        title="Delete held sale"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Attach Customer Phone Modal */}
      {showPhoneModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="glass-panel rounded-3xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Phone className="w-4 h-4 text-cyan-300" />
              <span>Attach Customer Phone</span>
            </h3>
            <input
              type="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="Customer phone (e.g. 03001234567)"
              className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-700 text-sm text-white"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowPhoneModal(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAttachPhone}
                className="flex-1 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
              >
                Attach
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delivery Fee Modal */}
      {showDeliveryFeeModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="glass-panel rounded-3xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Delivery fee</h3>
              <button onClick={() => setShowDeliveryFeeModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {deliveryPresets.map((fee) => (
                <button
                  key={fee}
                  type="button"
                  onClick={() => {
                    setDeliveryFeePkr(fee);
                    setShowDeliveryFeeModal(false);
                  }}
                  className={`px-4 py-2.5 rounded-xl text-sm font-bold tabular-nums cursor-pointer ${
                    deliveryFeePkr === fee
                      ? 'bg-cyan-400 text-slate-950'
                      : 'bg-slate-900 border border-slate-700 text-slate-200'
                  }`}
                >
                  Rs {fee}
                </button>
              ))}
            </div>
            {settings.allowCustomDeliveryFee && (
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  value={customDeliveryInput}
                  onChange={(e) => setCustomDeliveryInput(e.target.value)}
                  placeholder="Custom PKR"
                  className="flex-1 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    setDeliveryFeePkr(Math.max(0, Number(customDeliveryInput) || 0));
                    setShowDeliveryFeeModal(false);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  Apply
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Item Customize / Size Variants & Modifiers Modal */}
      {customizeItem && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="glass-panel rounded-3xl max-w-md w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">{customizeItem.name}</h3>
                <p className="text-xs text-cyan-300 font-bold tabular-nums">
                  {formatPkr(
                    selectedVariant
                      ? resolveVariantPricePkr(customizeItem.pricePkr, selectedVariant)
                      : customizeItem.pricePkr,
                  )}
                </p>
              </div>
              <button onClick={() => setCustomizeItem(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            {customizeItem.description && <p className="text-xs text-slate-300">{customizeItem.description}</p>}

            {customizeItem.variants?.length ? (() => {
              const opts = getSelectableDishOptions(customizeItem);
              return (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-400">
                    {opts.length > 6
                      ? `Select Drink / Size (${opts.length})`
                      : 'Select Size / Variant'}
                  </div>
                  <div
                    className={`grid gap-2 max-h-64 overflow-y-auto pr-1 ${
                      opts.length > 6 ? 'grid-cols-1' : 'grid-cols-2'
                    }`}
                  >
                    {opts.map((opt) => {
                      const isSelected = opt.isBasePriceOption
                        ? selectedVariant === null
                        : selectedVariant?.id === opt.variant?.id || selectedVariant?.name === opt.label;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setSelectedVariant(opt.variant)}
                          className={`px-3 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 cursor-pointer ${
                            isSelected
                              ? 'border-cyan-400 bg-cyan-400/20 text-white font-bold'
                              : 'border-slate-800 bg-slate-900 text-slate-300'
                          }`}
                        >
                          <span className="text-left">{opt.label}</span>
                          <span className="font-mono tabular-nums text-cyan-300 shrink-0">{formatPkr(opt.pricePkr)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })() : null}

            {customizeItem.modifiers?.length ? (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-400">Configured Modifiers</div>
                {customizeItem.modifiers.map((mod) => {
                  const active = selectedModifiers.some((m) => m.name === mod.name);
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() =>
                        setSelectedModifiers((prev) =>
                          active ? prev.filter((m) => m.name !== mod.name) : [...prev, {name: mod.name, priceDeltaPkr: mod.priceDeltaPkr}],
                        )
                      }
                      className={`w-full px-3 py-2 rounded-xl border text-xs flex items-center justify-between cursor-pointer ${
                        active ? 'border-cyan-400 bg-cyan-400/15 text-white' : 'border-slate-800 bg-slate-900 text-slate-300'
                      }`}
                    >
                      <span>{mod.name}</span>
                      <span className="tabular-nums">+{formatPkr(mod.priceDeltaPkr)}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            <input
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="Cooking note (e.g. less spicy, no onion)"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />

            <button
              type="button"
              onClick={() => {
                addItemToCart(customizeItem, selectedModifiers, customNote.trim(), selectedVariant);
                setCustomizeItem(null);
              }}
              className="w-full py-3 rounded-2xl bg-cyan-400 text-slate-950 font-bold text-sm cursor-pointer"
            >
              Add to Order ({formatPkr(
                (selectedVariant
                  ? resolveVariantPricePkr(customizeItem.pricePkr, selectedVariant)
                  : customizeItem.pricePkr) + selectedModifiers.reduce((s, m) => s + m.priceDeltaPkr, 0),
              )})
            </button>
          </div>
        </div>
      )}

      {/* Move / Merge / Cancel Table Modal */}
      {showTableActionsModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="glass-panel rounded-3xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white capitalize">{showTableActionsModal} Table</h3>
              <button onClick={() => setShowTableActionsModal(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            {showTableActionsModal === 'move' && (
              <>
                <select
                  value={moveTargetTableId}
                  onChange={(e) => setMoveTargetTableId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                >
                  <option value="">Select free table...</option>
                  {tables
                    .filter((t) => t.status === 'free')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        Table {t.number} ({t.floorName})
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={handleMoveTable}
                  className="w-full py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  Confirm Move
                </button>
              </>
            )}
            {showTableActionsModal === 'merge' && (
              <>
                <select
                  value={mergeTargetOrderId}
                  onChange={(e) => setMergeTargetOrderId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                >
                  <option value="">Merge into running tab...</option>
                  {runningTabOrders
                    .filter((o) => o.id !== activeRunningOrder?.id)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.tableLabel || o.orderNumber} ({formatPkr(o.totalPkr)})
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={handleMergeTable}
                  className="w-full py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  Confirm Merge
                </button>
              </>
            )}
            {showTableActionsModal === 'cancel' && (
              <>
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Required cancellation reason"
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                />
                <button
                  type="button"
                  onClick={handleCancelTab}
                  className="w-full py-2.5 rounded-xl bg-rose-500 text-white font-bold text-xs cursor-pointer"
                >
                  Confirm Cancel Tab
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Receipt Preview & Print Modal */}
      {printPreviewJob && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="glass-panel rounded-3xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Printer className="w-4 h-4 text-cyan-300" />
                <span>Receipt Preview ({settings.printerPaperWidth})</span>
              </h3>
              <button onClick={() => setPrintPreviewJob(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <pre className="bg-white text-slate-950 p-4 rounded-xl font-mono text-[11px] leading-snug max-h-80 overflow-y-auto whitespace-pre-wrap">
              {printPreviewJob.text}
            </pre>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  triggerSystemPrintWindow(
                    printPreviewJob.text,
                    settings.printerPaperWidth,
                    printPreviewJob.order.orderNumber,
                  )
                }
                className="py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
              >
                Print via Browser / USB
              </button>
              <button
                type="button"
                onClick={() => generateReceiptPdf(printPreviewJob.text, printPreviewJob.order.orderNumber)}
                className="py-2.5 rounded-xl bg-slate-800 text-white font-semibold text-xs cursor-pointer"
              >
                Save as PDF
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPrintPreviewJob(null)}
              className="w-full py-2 rounded-xl border border-slate-700 text-xs text-slate-300 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Done</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
