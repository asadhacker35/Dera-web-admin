import React, {useMemo, useState} from 'react';
import {CheckCircle2, ExternalLink, Image as ImageIcon, MapPin, MessageCircle, Plus, Printer, Search, Trash2, Truck, X} from 'lucide-react';
import {useAdminData} from '../context/AdminDataContext';
import {formatKarachiTime, formatPkr, toWhatsAppNumber} from '../lib/format';
import {formatReceiptText, triggerSystemPrintWindow} from '../lib/printer';
import type {OrderChannel, OrderRecord, OrderStatus, OrderType, RiderAssignment} from '../types';
import {DeleteOrderPinModal} from './DeleteOrderPinModal';

const STATUS_FLOW: OrderStatus[] = [
  'pending',
  'accepted',
  'preparing',
  'ready',
  'dispatched',
  'delivered',
  'completed',
];

export const OrdersView: React.FC = () => {
  const {user, orders, riders, settings, menuItems, safeSetDoc, safeUpdateDoc, deleteOrderWithCleanup, pushToast} = useAdminData();

  const [channelFilter, setChannelFilter] = useState<'all' | OrderChannel>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | OrderType>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [orderToDelete, setOrderToDelete] = useState<OrderRecord | null>(null);
  const [selectedRiderId, setSelectedRiderId] = useState('');
  const [addExtraItemId, setAddExtraItemId] = useState('');
  const [extraChargeInput, setExtraChargeInput] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [proofZoomUrl, setProofZoomUrl] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((o) => {
      if (channelFilter !== 'all' && o.channel !== channelFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (typeFilter !== 'all' && o.orderType !== typeFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.customerPhone || '').toLowerCase().includes(q) ||
        o.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [orders, channelFilter, statusFilter, typeFilter, searchTerm]);

  const updateOrderStatus = async (order: OrderRecord, nextStatus: OrderStatus, reason?: string) => {
    if (nextStatus === 'cancelled' && !reason?.trim()) {
      pushToast('warning', 'Cancellation reason is required.');
      return;
    }
    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = {
      status: nextStatus,
      updatedAt: nowIso,
    };
    if (nextStatus === 'preparing' && !order.preparationStartedAt) {
      patch.preparationStartedAt = nowIso;
      patch.preparationTargetMinutes = settings.prepTargetMinutes || 20;
    }
    if (nextStatus === 'ready') patch.readyAt = nowIso;
    if (nextStatus === 'completed' || nextStatus === 'delivered') patch.completedAt = nowIso;
    if (nextStatus === 'cancelled') patch.cancelReason = reason?.trim();

    await safeUpdateDoc('orders', order.id, patch);
    await safeSetDoc(`orders/${order.id}/events`, `evt_${Date.now()}`, {
      action: 'status_change',
      fromStatus: order.status,
      toStatus: nextStatus,
      note: reason || undefined,
      actorEmail: user?.email || 'admin',
      createdAt: nowIso,
    });
    if (order.tableId && (nextStatus === 'completed' || nextStatus === 'cancelled')) {
      await safeUpdateDoc('tables', order.tableId, {status: 'free', activeOrderId: '', guestCount: 0, serverName: ''});
    }
    pushToast('success', `Order ${order.orderNumber} updated to ${nextStatus}.`);
    setSelectedOrder((prev) => (prev && prev.id === order.id ? {...prev, ...patch} as OrderRecord : prev));
  };

  const handleAssignRider = async (order: OrderRecord) => {
    const rider = riders.find((r) => r.id === selectedRiderId);
    if (!rider) {
      pushToast('warning', 'Select an approved rider.');
      return;
    }
    const nowIso = new Date().toISOString();
    const assignId = `assign_${order.id}`;
    const assignment: RiderAssignment = {
      id: assignId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      riderId: rider.id,
      riderName: rider.name,
      riderPhone: rider.phone,
      customerName: order.customerName,
      customerPhone: order.customerPhone || '',
      deliveryAddress: order.deliveryAddress || '',
      deliveryLat: order.deliveryLat,
      deliveryLng: order.deliveryLng,
      deliveryInstructions: order.deliveryInstructions,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      totalPkr: order.totalPkr,
      status: 'assigned',
      assignedAt: nowIso,
    };
    await safeSetDoc('riderAssignments', assignId, assignment as unknown as Record<string, unknown>);
    await safeUpdateDoc('orders', order.id, {
      riderId: rider.id,
      riderName: rider.name,
      riderPhone: rider.phone,
      status: 'dispatched',
      updatedAt: nowIso,
    });
    await safeUpdateDoc('riders', rider.id, {activeOrderId: order.id});
    await safeSetDoc(`orders/${order.id}/events`, `evt_${Date.now()}`, {
      action: 'rider_assigned',
      note: `Assigned to ${rider.name} (${rider.phone})`,
      actorEmail: user?.email || 'admin',
      createdAt: nowIso,
    });
    pushToast('success', `Rider ${rider.name} assigned to ${order.orderNumber}.`);
  };

  const handleSendRiderPhoneWhatsApp = async (order: OrderRecord) => {
    if (!order.customerPhone || !order.riderPhone) {
      pushToast('warning', 'Customer phone and assigned rider phone are required.');
      return;
    }
    const waTarget = toWhatsAppNumber(order.customerPhone);
    const msg = `Assalam-o-Alaikum${order.customerName ? ` ${order.customerName}` : ''}, your ${settings.name} order #${order.orderNumber} (${formatPkr(order.totalPkr)}) has been dispatched with rider ${order.riderName || ''} (${order.riderPhone}).`;
    const url = `https://wa.me/${waTarget}?text=${encodeURIComponent(msg)}`;
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();

    const nowIso = new Date().toISOString();
    await safeSetDoc('notifications', `notif_${Date.now()}`, {
      type: 'whatsapp_rider_handoff',
      title: `Rider contact shared for ${order.orderNumber}`,
      message: msg,
      channel: 'whatsapp',
      orderId: order.id,
      recipientPhone: order.customerPhone,
      status: 'pending_manual',
      createdAt: nowIso,
    });
    pushToast('info', 'WhatsApp opened — click Send in WhatsApp to complete delivery.');
  };

  const handleAddItemToExistingOrder = async (order: OrderRecord) => {
    const item = menuItems.find((m) => m.id === addExtraItemId);
    if (!item) return;
    const nowIso = new Date().toISOString();
    const newLine = {
      lineId: `${item.id}_${Date.now()}`,
      itemId: item.id,
      name: item.name,
      unitPricePkr: item.pricePkr,
      quantity: 1,
      lineTotalPkr: item.pricePkr,
      addedAt: nowIso,
    };
    const nextItems = [...order.items, newLine];
    const nextSubtotal = nextItems.reduce((s, i) => s + i.lineTotalPkr, 0);
    const nextTotal = Math.max(0, nextSubtotal - order.discountPkr + order.taxPkr + order.deliveryFeePkr + order.extraChargesPkr);
    await safeUpdateDoc('orders', order.id, {
      items: nextItems,
      subtotalPkr: nextSubtotal,
      totalPkr: nextTotal,
      updatedAt: nowIso,
    });
    await safeSetDoc(`orders/${order.id}/events`, `evt_${Date.now()}`, {
      action: 'item_added',
      note: `Added 1x ${item.name} (${formatPkr(item.pricePkr)})`,
      actorEmail: user?.email || 'admin',
      createdAt: nowIso,
    });
    setAddExtraItemId('');
    pushToast('success', `Added ${item.name} to ${order.orderNumber}.`);
  };

  const handleAddExtraCharge = async (order: OrderRecord) => {
    const amount = Number(extraChargeInput);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const nowIso = new Date().toISOString();
    const nextExtra = (order.extraChargesPkr || 0) + Math.round(amount);
    const nextTotal = Math.max(0, order.subtotalPkr - order.discountPkr + order.taxPkr + order.deliveryFeePkr + nextExtra);
    await safeUpdateDoc('orders', order.id, {
      extraChargesPkr: nextExtra,
      totalPkr: nextTotal,
      updatedAt: nowIso,
    });
    await safeSetDoc(`orders/${order.id}/events`, `evt_${Date.now()}`, {
      action: 'extra_charge_approved',
      note: `Added extra charge ${formatPkr(amount)}`,
      actorEmail: user?.email || 'admin',
      createdAt: nowIso,
    });
    setExtraChargeInput('');
    pushToast('success', 'Extra charge recorded and order total updated.');
  };

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="glass-panel rounded-2xl p-3.5 sm:p-4 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
        <div className="relative col-span-2 sm:flex-1 sm:min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search order #, customer phone, name, or dish..."
            className="w-full min-h-[40px] ps-9 pe-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
        </div>
        <select
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value as 'all' | OrderChannel)}
          className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 min-w-0"
        >
          <option value="all">All Channels</option>
          <option value="pos_walkin">Local POS</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="customer_web">Customer Web</option>
          <option value="phone_call">Phone Call</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | OrderType)}
          className="min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 min-w-0"
        >
          <option value="all">All Types</option>
          <option value="dine_in">Dine-in</option>
          <option value="takeaway">Takeaway</option>
          <option value="delivery">Delivery</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
          className="col-span-2 sm:col-span-1 min-h-[40px] px-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 min-w-0"
        >
          <option value="all">All Statuses</option>
          {[...STATUS_FLOW, 'cancelled'].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Orders List (Mobile Cards + Desktop Table) */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">No orders match the selected filters.</div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-800/70">
              {filtered.map((o) => (
                <div key={o.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-white truncate">
                        {o.orderNumber} · <span className="text-cyan-300 uppercase">{o.status}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {formatKarachiTime(o.createdAt)} · {o.orderType}
                        {o.tableLabel ? ` · ${o.tableLabel}` : ''} · {o.channel}
                      </div>
                    </div>
                    <div className="font-mono text-sm font-bold text-cyan-300 tabular-nums shrink-0">
                      {formatPkr(o.totalPkr)}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 text-slate-300 truncate">
                      <span>{o.customerName || 'Walk-in'}</span>
                      {o.customerPhone ? <span className="text-slate-400 font-mono"> · {o.customerPhone}</span> : null}
                      {o.riderName ? <span className="text-emerald-300"> · {o.riderName}</span> : null}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOrder(o);
                          setSelectedRiderId(o.riderId || '');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-cyan-400/15 border border-cyan-400/30 text-cyan-200 text-xs font-semibold cursor-pointer"
                      >
                        Manage
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrderToDelete(o)}
                        title="Delete Order (Requires PIN)"
                        className="p-2 rounded-lg bg-rose-500/20 border border-rose-500/40 hover:bg-rose-500/35 text-rose-200 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-400 border-b border-slate-800 bg-slate-900/60">
                    <th className="py-3 px-4">Order #</th>
                    <th className="py-3 px-4">Channel</th>
                    <th className="py-3 px-4">Type / Ref</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Rider</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filtered.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-900/50">
                      <td className="py-3 px-4 font-mono text-xs text-white">
                        <div>{o.orderNumber}</div>
                        <div className="text-[11px] text-slate-500">{formatKarachiTime(o.createdAt)}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-300">{o.channel}</td>
                      <td className="py-3 px-4 text-xs text-slate-300">
                        {o.orderType} {o.tableLabel ? `· ${o.tableLabel}` : ''}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-300">
                        <div>{o.customerName || '—'}</div>
                        <div className="text-slate-400 font-mono">{o.customerPhone || ''}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-cyan-300">{o.status}</td>
                      <td className="py-3 px-4 text-xs text-slate-300">{o.riderName || 'Unassigned'}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-bold text-white tabular-nums">
                        {formatPkr(o.totalPkr)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrder(o);
                              setSelectedRiderId(o.riderId || '');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-cyan-400/15 border border-cyan-400/30 text-cyan-200 text-xs font-semibold cursor-pointer"
                          >
                            Manage
                          </button>
                          <button
                            type="button"
                            onClick={() => setOrderToDelete(o)}
                            title="Delete Order (Requires PIN)"
                            className="p-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 hover:bg-rose-500/35 text-rose-200 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Order Detail & Dispatch Drawer */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4">
          <div className="glass-panel rounded-3xl max-w-2xl w-full p-4 sm:p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-white">
                  Order #{selectedOrder.orderNumber} · {selectedOrder.channel}
                </h3>
                <p className="text-xs text-slate-400">
                  {selectedOrder.orderType} · {formatKarachiTime(selectedOrder.createdAt)} · Payment:{' '}
                  {selectedOrder.paymentMethod} ({selectedOrder.paymentStatus})
                </p>
              </div>
              <button onClick={() => setSelectedOrder(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Status Transitions */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-400">Update Status</div>
              <div className="flex flex-wrap gap-1.5">
                {STATUS_FLOW.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => updateOrderStatus(selectedOrder, st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize cursor-pointer ${
                      selectedOrder.status === st
                        ? 'bg-cyan-400 text-slate-950 font-bold'
                        : 'bg-slate-900 border border-slate-700 text-slate-300 hover:text-white'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Items & Adjustments */}
            <div className="clay-card rounded-2xl p-4 space-y-2">
              <div className="text-xs font-bold text-slate-300">Order Items</div>
              {selectedOrder.items.map((li) => (
                <div key={li.lineId} className="flex justify-between text-xs text-slate-200">
                  <span>
                    {li.quantity}x {li.name} {li.note ? `(${li.note})` : ''}
                  </span>
                  <span className="font-mono tabular-nums">{formatPkr(li.lineTotalPkr)}</span>
                </div>
              ))}
              <div className="border-t border-slate-800 pt-2 flex justify-between text-sm font-bold text-cyan-300 tabular-nums">
                <span>Total (incl. delivery {formatPkr(selectedOrder.deliveryFeePkr)}, extra {formatPkr(selectedOrder.extraChargesPkr || 0)})</span>
                <span>{formatPkr(selectedOrder.totalPkr)}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                <div className="flex gap-1.5">
                  <select
                    value={addExtraItemId}
                    onChange={(e) => setAddExtraItemId(e.target.value)}
                    className="flex-1 px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    <option value="">Add item to order...</option>
                    {menuItems.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({formatPkr(m.pricePkr)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleAddItemToExistingOrder(selectedOrder)}
                    className="px-3 py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={1}
                    value={extraChargeInput}
                    onChange={(e) => setExtraChargeInput(e.target.value)}
                    placeholder="Extra charge PKR"
                    className="flex-1 px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddExtraCharge(selectedOrder)}
                    className="px-3 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
                  >
                    Approve Fee
                  </button>
                </div>
              </div>
            </div>

            {/* Rider Dispatch & WhatsApp Handoff */}
            {selectedOrder.orderType === 'delivery' && (
              <div className="clay-card rounded-2xl p-4 space-y-3">
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <Truck className="w-4 h-4 text-cyan-300" />
                  <span>Rider Assignment &amp; Customer WhatsApp Notification</span>
                </div>
                <div className="text-xs text-slate-400 space-y-1">
                  <div>
                    Address: {selectedOrder.deliveryAddress || '—'} · Phone: {selectedOrder.customerPhone || '—'}
                  </div>
                  {(selectedOrder.locationMapUrl || (selectedOrder.deliveryLat && selectedOrder.deliveryLng)) && (
                    <div>
                      <a
                        href={
                          selectedOrder.locationMapUrl ||
                          `https://maps.google.com/?q=${selectedOrder.deliveryLat},${selectedOrder.deliveryLng}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 underline font-semibold"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Open Customer GPS Pin in Maps</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={selectedRiderId}
                    onChange={(e) => setSelectedRiderId(e.target.value)}
                    className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  >
                    <option value="">Select Rider...</option>
                    {riders
                      .filter((r) => r.status === 'approved')
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({r.phone}) · {r.isOnline ? 'Online' : 'Offline'}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleAssignRider(selectedOrder)}
                    className="px-4 py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
                  >
                    Assign Rider
                  </button>
                  {selectedOrder.riderPhone && selectedOrder.customerPhone && (
                    <button
                      type="button"
                      onClick={() => handleSendRiderPhoneWhatsApp(selectedOrder)}
                      className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Send Rider # via WhatsApp</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Online Payment Proof & Transaction ID (EasyPaisa / JazzCash) */}
            {(selectedOrder.transactionId || selectedOrder.paymentProofDataUrl || selectedOrder.paymentMethod === 'EasyPaisa' || selectedOrder.paymentMethod === 'JazzCash') && (
              <div className="clay-card rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-white flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-emerald-300" />
                    <span>
                      {selectedOrder.paymentMethod} Payment Verification ({selectedOrder.paymentStatus})
                    </span>
                  </div>
                  {selectedOrder.paymentStatus !== 'paid' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const nowIso = new Date().toISOString();
                        await safeUpdateDoc('orders', selectedOrder.id, {
                          paymentStatus: 'paid',
                          paidPkr: selectedOrder.totalPkr,
                          updatedAt: nowIso,
                        });
                        setSelectedOrder((prev) =>
                          prev ? {...prev, paymentStatus: 'paid', paidPkr: prev.totalPkr, updatedAt: nowIso} : null,
                        );
                        pushToast('success', `Marked ${selectedOrder.orderNumber} payment as Verified & Paid.`);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Verify &amp; Mark Paid</span>
                    </button>
                  )}
                </div>
                {selectedOrder.transactionId && (
                  <div className="text-xs text-slate-200">
                    Transaction ID (TID):{' '}
                    <span className="font-mono font-bold text-cyan-300">{selectedOrder.transactionId}</span>
                  </div>
                )}
                {selectedOrder.paymentProofDataUrl && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setProofZoomUrl(selectedOrder.paymentProofDataUrl || null)}
                      className="group relative rounded-xl overflow-hidden border border-slate-700 hover:border-cyan-400 cursor-pointer"
                    >
                      <img
                        src={selectedOrder.paymentProofDataUrl}
                        alt="Payment screenshot proof"
                        className="w-28 h-28 object-cover"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setProofZoomUrl(selectedOrder.paymentProofDataUrl || null)}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-cyan-200 cursor-pointer"
                    >
                      Inspect Payment Screenshot
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Print & Cancel Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    triggerSystemPrintWindow(
                      formatReceiptText(selectedOrder, settings, 'duplicate_receipt', true),
                      settings.printerPaperWidth,
                      selectedOrder.orderNumber,
                    )
                  }
                  className="px-3.5 py-2 rounded-xl bg-slate-800 text-slate-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Reprint Duplicate Receipt</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerSystemPrintWindow(
                      formatReceiptText(selectedOrder, settings, 'kitchen_ticket', true),
                      settings.printerPaperWidth,
                      `${selectedOrder.orderNumber}-KOT`,
                    )
                  }
                  className="px-3.5 py-2 rounded-xl bg-slate-800 text-slate-100 text-xs font-semibold cursor-pointer"
                >
                  Reprint Kitchen Ticket
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedOrder.status !== 'cancelled' && (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Cancel reason..."
                      className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(selectedOrder, 'cancelled', cancelReason)}
                      className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs font-bold cursor-pointer"
                    >
                      Cancel Order
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setOrderToDelete(selectedOrder)}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Order (PIN)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {proofZoomUrl && (
        <div className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4">
          <div className="glass-panel rounded-3xl max-w-xl w-full p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white">Customer Payment Receipt Screenshot</span>
              <button
                type="button"
                onClick={() => setProofZoomUrl(null)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={proofZoomUrl}
              alt="Full payment proof"
              className="w-full max-h-[75vh] object-contain rounded-2xl bg-slate-950"
            />
          </div>
        </div>
      )}

      <DeleteOrderPinModal
        order={orderToDelete}
        expectedPin={settings.deletePinCode || '1755'}
        onClose={() => setOrderToDelete(null)}
        onConfirmDelete={async (ord) => {
          await deleteOrderWithCleanup(ord);
          if (selectedOrder?.id === ord.id) {
            setSelectedOrder(null);
          }
        }}
      />
    </div>
  );
};
