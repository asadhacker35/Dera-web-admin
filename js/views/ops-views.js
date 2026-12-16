/* =========================================================
   DERA SHANWARI — OPERATIONS VIEWS
   Overview, Counter & Waiter POS, 4 Food Sections, Live Orders,
   Dark High-Contrast KDS, Riders & COD, and Rider Terminal
   ========================================================= */

import {
  escapeHtml as esc,
  formatAgeShort
} from '../shared/ui-helpers.js';
import {
  orderTypeDisplayLabel,
  reconcileFinancialReport,
  computeOrderTotals,
  isDealActiveNow,
  toPkrInt
} from '../shared/schema.js';
import { t } from '../shared/i18n.js';

export const FOOD_SECTIONS = [
  { id: 'tandoor', label: 'Tandoor', desc: 'Naan, Roti, Kulcha & Paratha' },
  { id: 'bbq', label: 'Bar B Q', desc: 'Tikka, Kabab, Malai Boti & Grill' },
  { id: 'fast_food', label: 'Fast Food', desc: 'Pizza, Burgers, Fries, Broast & Drinks' },
  { id: 'pakistani', label: 'Pakistani Food', desc: 'Karahi, Handi, Daal, Biryani & Shinwari' }
];

export function renderOverviewView(state, helpers) {
  const { fmtPkr, isWithinFilter, computeDepartmentBreakdown } = helpers;
  const lang = state.lang;
  const rec = reconcileFinancialReport({
    orders: state.orders.filter((o) => isWithinFilter(o.createdAt, 'today')),
    expenses: state.expenses.filter((e) => isWithinFilter(e.createdAt, 'today')),
    assignments: state.assignments,
    openingCashPkr: state.openingCashDrawer
  });
  const dept = computeDepartmentBreakdown();
  const onlineRiders = state.riders.filter((r) => r.isOnline && r.approvalStatus === 'approved').length;
  const busyTables = state.tables.filter((tItem) => tItem.status === 'occupied').length;
  const openSos = state.riderSos.filter((s) => s.status !== 'resolved');
  const pendingProofs = state.orders.filter((o) => o.paymentVerificationStatus === 'pending_review' && o.paymentStatus !== 'paid');
  const lowStockCount = state.inventory.filter((it) => Number(it.stockQty) <= Number(it.reorderLevel)).length;

  return `
    ${openSos.length ? `
      <article class="card-3d" style="border-color:var(--danger);background:var(--danger-soft);">
        <div class="card-head">
          <strong style="color:var(--danger);">ACTIVE RIDER SOS ALERTS (${openSos.length})</strong>
          <button type="button" class="btn-3d btn-danger-3d sm" data-nav="riders">Open Riders</button>
        </div>
        <p class="card-meta">${esc(openSos[0].riderName || 'Rider')}: ${esc(openSos[0].reason || 'Emergency')} ${openSos[0].note ? '— ' + esc(openSos[0].note) : ''}</p>
      </article>` : ''}

    <section class="kpi-grid">
      <button type="button" class="kpi-card-3d" data-nav="orders">
        <span class="kpi-lbl">${esc(t(lang, 'todayOrders'))}</span>
        <strong>${rec.totalOrders}</strong>
        <span class="kpi-sub">${pendingProofs.length} ${esc(t(lang, 'pendingProofs'))}</span>
      </button>
      <button type="button" class="kpi-card-3d success" data-nav="zreport">
        <span class="kpi-lbl">${esc(t(lang, 'todayPaidSales'))}</span>
        <strong>${fmtPkr(rec.paidTotalPkr)}</strong>
        <span class="kpi-sub">${esc(t(lang, 'unpaid'))}: ${fmtPkr(rec.unpaidBalancePkr)}</span>
      </button>
      <button type="button" class="kpi-card-3d" data-nav="riders">
        <span class="kpi-lbl">${esc(t(lang, 'onlineRiders'))}</span>
        <strong>${onlineRiders} / ${state.riders.length}</strong>
        <span class="kpi-sub">${esc(t(lang, 'codWithRiders'))}: ${fmtPkr(rec.codWithRiderPkr + rec.codSubmittedPkr)}</span>
      </button>
      <button type="button" class="kpi-card-3d ${lowStockCount ? 'warn' : ''}" data-nav="tables">
        <span class="kpi-lbl">${esc(t(lang, 'tablesOccupied'))}</span>
        <strong>${busyTables} / ${state.tables.length}</strong>
        <span class="kpi-sub">${lowStockCount ? `${lowStockCount} low-stock alerts` : 'All dining zones synced'}</span>
      </button>
    </section>

    <article class="card-3d border-primary">
      <div class="card-head">
        <h3 class="card-title">Food For Section — Department Sales</h3>
        <button type="button" class="btn-3d btn-primary-3d sm" data-nav="sections">Full History</button>
      </div>
      <div class="section-tabs-4">
        ${FOOD_SECTIONS.map((sec) => `
          <button type="button" class="sec-tab-3d" data-open-dept="${sec.id}">
            <span>${esc(sec.label)}</span>
            <strong>${dept[sec.id].qty} · ${fmtPkr(dept[sec.id].sales)}</strong>
          </button>`).join('')}
      </div>
    </article>

    <div class="card-head" style="margin-bottom:0;">
      <h3 class="card-title">${esc(t(lang, 'recentOrders'))}</h3>
      <button type="button" class="btn-3d btn-primary-3d sm" data-nav="pos">+ ${esc(t(lang, 'newOrder'))}</button>
    </div>
    <div class="grid-2">
      ${state.orders.slice(0, 8).map((o) => `
        <article class="card-3d">
          <div class="card-head">
            <strong>#${esc(o.orderNumber)} · ${esc(orderTypeDisplayLabel(o.orderType))}</strong>
            <span class="badge ${o.status === 'cancelled' ? 'danger' : o.status === 'completed' ? 'success' : 'primary'}">${esc(o.status.toUpperCase())}</span>
          </div>
          <p class="card-meta">${esc(o.customerName || o.tableLabel || 'Walk-in')} · <strong>${fmtPkr(o.totalPkr)}</strong> · ${esc(o.paymentMethod)} (${esc(o.paymentStatus.toUpperCase())})</p>
          <div class="action-bar-2" style="margin-bottom:0;">
            <button type="button" class="btn-3d btn-primary-3d sm" data-rawbt-print="${esc(o.id)}">Print Receipt</button>
            <button type="button" class="btn-3d btn-neutral-3d sm" data-inspect-order="${esc(o.id)}">Details</button>
          </div>
        </article>`).join('') || '<div class="card-3d empty-state">No live orders yet. Create one in Counter POS.</div>'}
    </div>
  `;
}

export function renderPosView(state, helpers) {
  const { fmtPkr } = helpers;
  const pos = state.pos;
  const isWaiter = pos.role === 'waiter';
  const orderType = isWaiter ? 'dine_in' : pos.orderType;
  const deliveryFee = orderType === 'delivery' ? toPkrInt(state.settings.defaultDeliveryFeePkr) : 0;
  const totals = computeOrderTotals({
    items: pos.cart,
    deliveryFeePkr: deliveryFee,
    discountPkr: toPkrInt(pos.discountPkr),
    taxPercent: Number(state.settings.taxPercent) || 0
  });

  const q = pos.search.trim().toLowerCase();
  const categories = ['All', 'Deals', ...new Set(state.menuItems.map((m) => m.categoryName).filter(Boolean))];
  const filteredItems = state.menuItems.filter((it) => {
    if (pos.category === 'Deals') return false;
    if (pos.category !== 'All' && it.categoryName !== pos.category) return false;
    return !q || String(it.name).toLowerCase().includes(q) || String(it.categoryName).toLowerCase().includes(q);
  });
  const activeDeals = state.dailyDeals.filter((d) => isDealActiveNow(d) && (!q || d.title.toLowerCase().includes(q)));

  return `
    <div class="card-head" style="flex-wrap:wrap;margin-bottom:0;">
      <div class="segmented-bar" role="tablist" aria-label="POS Role Mode">
        <button type="button" class="seg-btn ${!isWaiter ? 'active' : ''}" data-pos-role="counter">Counter / Cashier POS</button>
        <button type="button" class="seg-btn ${isWaiter ? 'active' : ''}" data-pos-role="waiter">Waiter Floor Mode</button>
      </div>
      <span class="muted-sm">${isWaiter ? 'Waiter policy: creates Dine-In KOTs; Counter/Admin settles & releases tables.' : 'Counter policy: Dine-In, Takeaway & Delivery + table settlement.'}</span>
    </div>

    <div class="pos-layout">
      <section class="card-3d">
        <div class="form-grid cols-2" style="margin-bottom:12px;">
          <input type="search" id="inpPosSearch" class="input-3d" placeholder="Search Karahi, Naan, BBQ, Pizza, Deals..." value="${esc(pos.search)}" />
          <select id="selPosCategory" class="select-3d">
            ${categories.map((c) => `<option value="${esc(c)}" ${pos.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
        </div>

        ${(pos.category === 'All' || pos.category === 'Deals') && activeDeals.length ? `
          <div style="margin-bottom:14px;">
            <span class="field-lbl">Active Daily Deals (${activeDeals.length})</span>
            <div class="pos-menu-grid">
              ${activeDeals.map((d) => `
                <div class="pos-item-card" style="border-color:var(--primary);">
                  <div>
                    <div class="pos-item-name">${esc(d.title)}</div>
                    <div class="muted-sm">${esc(d.portionDetails || d.description)}</div>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <span class="pos-price">${fmtPkr(d.dealPricePkr)}</span>
                    <button type="button" class="btn-3d btn-primary-3d sm" data-pos-add-deal="${esc(d.id)}">+ Add</button>
                  </div>
                </div>`).join('')}
            </div>
          </div>` : ''}

        <div class="pos-menu-grid">
          ${filteredItems.map((it) => {
            const avail = it.available !== false;
            const vars = Array.isArray(it.variants) ? it.variants.filter((v) => v.available !== false) : [];
            return `
              <div class="pos-item-card ${avail ? '' : 'unavailable'}">
                <div>
                  <div class="pos-item-name">${esc(it.name)}</div>
                  <div class="muted-sm">${esc(it.categoryName || 'Menu')}</div>
                </div>
                ${vars.length ? `
                  <div class="pos-var-list">
                    ${vars.map((v) => `
                      <button type="button" class="btn-3d btn-neutral-3d sm" ${!avail ? 'disabled' : ''} data-pos-add-item="${esc(it.id)}" data-pos-var="${esc(v.variantId || v.id || v.name)}">
                        ${esc(v.name)} · ${fmtPkr(v.pricePkr)}
                      </button>`).join('')}
                  </div>` : `
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <span class="pos-price">${fmtPkr(it.pricePkr)}</span>
                    <button type="button" class="btn-3d btn-primary-3d sm" ${!avail ? 'disabled' : ''} data-pos-add-item="${esc(it.id)}">${avail ? '+ Add' : 'Sold Out'}</button>
                  </div>`}
              </div>`;
          }).join('') || '<div class="empty-state">No menu items match your filter.</div>'}
        </div>
      </section>

      <aside class="card-3d pos-cart-sticky border-primary">
        <div class="card-head">
          <h3 class="card-title">${isWaiter ? 'Waiter KOT Ticket' : 'Active Order Cart'}</h3>
          ${pos.cart.length ? `<button type="button" id="btnPosClearCart" class="btn-3d btn-neutral-3d sm">Clear</button>` : ''}
        </div>

        ${!isWaiter ? `
          <div class="segmented-bar" style="width:100%;margin-bottom:10px;">
            <button type="button" class="seg-btn ${orderType === 'dine_in' ? 'active' : ''}" data-pos-type="dine_in" style="flex:1;">Dine-In</button>
            <button type="button" class="seg-btn ${orderType === 'takeaway' ? 'active' : ''}" data-pos-type="takeaway" style="flex:1;">Takeaway</button>
            <button type="button" class="seg-btn ${orderType === 'delivery' ? 'active' : ''}" data-pos-type="delivery" style="flex:1;">Delivery</button>
          </div>` : ''}

        <div class="form-grid" style="margin-bottom:10px;">
          ${orderType === 'dine_in' ? `
            <div class="form-grid cols-2">
              <div>
                <label class="field-lbl">Dining Table</label>
                <select id="selPosTable" class="select-3d">
                  <option value="">Select Table...</option>
                  ${state.tables.map((tb) => `<option value="${esc(tb.id)}" ${pos.tableId === tb.id ? 'selected' : ''}>${esc(tb.label)} (${esc(tb.zone)} · ${esc(tb.status)})</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="field-lbl">Guests</label>
                <input type="number" id="inpPosGuests" class="input-3d" min="1" max="30" value="${esc(pos.guestCount)}" />
              </div>
            </div>` : ''}

          <div class="form-grid cols-2">
            <div><label class="field-lbl">Customer Name</label><input type="text" id="inpPosCustName" class="input-3d" placeholder="${orderType === 'dine_in' ? 'Optional guest name' : 'Customer name *'}" value="${esc(pos.customerName)}" /></div>
            <div><label class="field-lbl">Phone Number</label><input type="tel" id="inpPosCustPhone" class="input-3d" placeholder="03xx-xxxxxxx" value="${esc(pos.customerPhone)}" /></div>
          </div>

          ${orderType === 'delivery' ? `
            <div><label class="field-lbl">Delivery Address *</label><input type="text" id="inpPosAddress" class="input-3d" placeholder="Street, House #, Landmark..." value="${esc(pos.deliveryAddress)}" /></div>` : ''}

          ${!isWaiter ? `
            <div class="form-grid cols-2">
              <div>
                <label class="field-lbl">Payment Method</label>
                <select id="selPosPayMethod" class="select-3d">
                  <option value="Cash" ${pos.paymentMethod === 'Cash' ? 'selected' : ''}>Cash</option>
                  <option value="JazzCash" ${pos.paymentMethod === 'JazzCash' ? 'selected' : ''}>JazzCash (Manual TRX)</option>
                  <option value="EasyPaisa" ${pos.paymentMethod === 'EasyPaisa' ? 'selected' : ''}>EasyPaisa (Manual TRX)</option>
                </select>
              </div>
              <div>
                <label class="field-lbl">Discount (PKR)</label>
                <input type="number" id="inpPosDiscount" class="input-3d" min="0" value="${esc(pos.discountPkr)}" />
              </div>
            </div>
            ${(pos.paymentMethod === 'JazzCash' || pos.paymentMethod === 'EasyPaisa') ? `
              <div>
                <label class="field-lbl">${esc(pos.paymentMethod)} TRX ID (Remains Pending Review Until Approved)</label>
                <input type="text" id="inpPosTrxId" class="input-3d" placeholder="e.g. JC-998120344" value="${esc(pos.transactionId)}" />
              </div>` : ''}` : ''}

          <div><label class="field-lbl">Kitchen / Order Note</label><input type="text" id="inpPosNote" class="input-3d" placeholder="Less spicy, extra raita, etc." value="${esc(pos.note)}" /></div>
        </div>

        <div style="max-height:220px;overflow-y:auto;">
          ${pos.cart.length ? pos.cart.map((c, idx) => `
            <div class="pos-cart-row">
              <div style="min-width:0;">
                <strong style="font-size:13px;">${esc(c.name)}${c.variantName ? ` (${esc(c.variantName)})` : ''}</strong>
                <div class="muted-sm">${fmtPkr(c.unitPricePkr)} each</div>
              </div>
              <div class="pos-qty-ctrl">
                <button type="button" class="pos-qty-btn" data-pos-qty-dec="${idx}" aria-label="Decrease quantity">−</button>
                <strong class="mono">${c.quantity}</strong>
                <button type="button" class="pos-qty-btn" data-pos-qty-inc="${idx}" aria-label="Increase quantity">+</button>
              </div>
            </div>`).join('') : '<div class="empty-state" style="padding:18px 8px;">Tap any menu item or deal to add to ticket.</div>'}
        </div>

        <div class="pos-summary-box">
          <div class="pos-summary-row"><span>Subtotal</span><span class="mono">${fmtPkr(totals.subtotalPkr)}</span></div>
          ${totals.deliveryFeePkr ? `<div class="pos-summary-row"><span>Delivery Fee</span><span class="mono">${fmtPkr(totals.deliveryFeePkr)}</span></div>` : ''}
          ${totals.discountPkr ? `<div class="pos-summary-row"><span>Discount</span><span class="mono">-${fmtPkr(totals.discountPkr)}</span></div>` : ''}
          ${totals.taxPkr ? `<div class="pos-summary-row"><span>Tax (${state.settings.taxPercent}%)</span><span class="mono">${fmtPkr(totals.taxPkr)}</span></div>` : ''}
          <div class="pos-summary-row total"><span>Grand Total</span><span class="pos-total-val">${fmtPkr(totals.totalPkr)}</span></div>
        </div>

        <button type="button" id="btnSubmitPosOrder" class="btn-3d btn-success-3d full-w" style="margin-top:12px;" ${!pos.cart.length ? 'disabled' : ''}>
          ${isWaiter ? 'Send KOT to Kitchen KDS' : 'Place Order & Sync KDS'}
        </button>
      </aside>
    </div>
  `;
}

export function renderSectionsView(state, helpers) {
  const { fmtPkr, computeDepartmentBreakdown } = helpers;
  const deptData = computeDepartmentBreakdown();
  const activeId = state.activeFoodSection;
  const activeMeta = FOOD_SECTIONS.find((s) => s.id === activeId) || FOOD_SECTIONS[0];
  const bucket = deptData[activeId];
  const itemBreakdown = Object.entries(bucket.items).sort((a, b) => b[1].qty - a[1].qty);

  return `
    <div class="card-head">
      <h3 class="card-title">Food For Section</h3>
      <select id="selSectionRange" class="select-3d" style="max-width:170px;">
        <option value="today" ${state.sectionDateFilter === 'today' ? 'selected' : ''}>Today</option>
        <option value="7d" ${state.sectionDateFilter === '7d' ? 'selected' : ''}>Last 7 Days</option>
        <option value="month" ${state.sectionDateFilter === 'month' ? 'selected' : ''}>This Month</option>
        <option value="all" ${state.sectionDateFilter === 'all' ? 'selected' : ''}>All Time</option>
      </select>
    </div>

    <div class="section-tabs-4">
      ${FOOD_SECTIONS.map((sec) => `
        <button type="button" class="sec-tab-3d ${activeId === sec.id ? 'active' : ''}" data-select-dept="${sec.id}">
          <span>${esc(sec.label)}</span>
          <strong>${deptData[sec.id].qty} Sold</strong>
          <span>${fmtPkr(deptData[sec.id].sales)}</span>
        </button>`).join('')}
    </div>

    <article class="card-3d border-primary">
      <div class="card-head">
        <div>
          <h3 class="card-title">${esc(activeMeta.label)} — Sales Summary</h3>
          <p class="muted-sm">${esc(activeMeta.desc)}</p>
        </div>
        <div style="text-align:right;">
          <strong class="mono" style="font-size:18px;">${fmtPkr(bucket.sales)}</strong>
          <div class="muted-sm">Sold: ${bucket.qty}</div>
        </div>
      </div>
      <div class="table-wrap" style="margin-top:8px;">
        <table class="data-table">
          <thead><tr><th>Item Name</th><th>Qty Sold</th><th>Sales</th></tr></thead>
          <tbody>
            ${itemBreakdown.length ? itemBreakdown.map(([name, info]) => `
              <tr><td><strong>${esc(name)}</strong></td><td><strong>${info.qty}</strong></td><td>${fmtPkr(info.sales)}</td></tr>
            `).join('') : `<tr><td colspan="3" class="empty-state">No sales recorded in this section yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </article>

    <article class="card-3d">
      <h3 class="card-title" style="margin-bottom:8px;">${esc(activeMeta.label)} — Order History (${bucket.history.length})</h3>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Order #</th><th>Item</th><th>Qty</th><th>Table / Customer</th><th>Amount</th><th>Time</th></tr></thead>
          <tbody>
            ${bucket.history.length ? bucket.history.map((h) => `
              <tr>
                <td><strong>#${esc(h.orderNumber)}</strong></td>
                <td>${esc(h.itemName)}</td>
                <td><strong>${h.qty}x</strong></td>
                <td>${esc(h.target)}</td>
                <td>${fmtPkr(h.total)}</td>
                <td>${esc(h.time)}</td>
              </tr>`).join('') : `<tr><td colspan="6" class="empty-state">No order history found.</td></tr>`}
          </tbody>
        </table>
      </div>
    </article>
  `;
}

export function renderOrdersView(state, helpers) {
  const { fmtPkr } = helpers;
  const q = state.orderSearch.trim().toLowerCase();
  const approvedRiders = state.riders.filter((r) => r.approvalStatus === 'approved');
  const filtered = state.orders.filter((o) => {
    if (state.orderStatusFilter !== 'all' && o.status !== state.orderStatusFilter) return false;
    if (!q) return true;
    return (
      o.orderNumber.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.customerPhone.toLowerCase().includes(q) ||
      o.tableLabel.toLowerCase().includes(q)
    );
  });

  return `
    <div class="card-head" style="flex-wrap:wrap;gap:8px;">
      <div style="display:flex;gap:8px;flex:1;min-width:220px;">
        <input type="search" id="inpOrderSearch" class="input-3d" placeholder="Search order #, customer, phone, table..." value="${esc(state.orderSearch)}" />
        <select id="selOrderStatus" class="select-3d" style="max-width:165px;">
          <option value="all" ${state.orderStatusFilter === 'all' ? 'selected' : ''}>All Statuses</option>
          ${['new', 'preparing', 'ready', 'dispatched', 'delivered', 'completed', 'cancelled'].map((st) => `
            <option value="${st}" ${state.orderStatusFilter === st ? 'selected' : ''}>${st.toUpperCase()}</option>`).join('')}
        </select>
      </div>
      <div style="display:flex;gap:8px;">
        <button type="button" class="btn-3d btn-success-3d sm" data-nav="pos">+ New Order</button>
        <button type="button" id="btnExportPdfTop" class="btn-3d btn-primary-3d sm">Export PDF</button>
      </div>
    </div>

    <div class="grid-2">
      ${filtered.map((o) => {
        const needsPayReview = o.paymentVerificationStatus === 'pending_review' && o.paymentStatus !== 'paid' && o.status !== 'cancelled';
        const canAssignRider = o.orderType === 'delivery' && !['completed', 'cancelled', 'delivered'].includes(o.status);
        return `
        <article class="card-3d ${needsPayReview ? 'border-primary' : ''}">
          <div class="card-head">
            <strong>#${esc(o.orderNumber)} · ${esc(orderTypeDisplayLabel(o.orderType))} · ${esc(o.channel)}</strong>
            <span class="badge ${o.status === 'cancelled' ? 'danger' : o.status === 'completed' ? 'success' : 'primary'}">${esc(o.status.toUpperCase())}</span>
          </div>
          <p class="card-meta">
            ${esc(o.customerName || o.tableLabel || 'Walk-in')} ${o.customerPhone ? '· ' + esc(o.customerPhone) : ''}<br/>
            <strong>Total: ${fmtPkr(o.totalPkr)}</strong> · Paid: ${fmtPkr(o.paidPkr)} · Balance: ${fmtPkr(o.balancePkr)}<br/>
            Pay: <strong>${esc(o.paymentMethod)} (${esc(o.paymentStatus.toUpperCase())})</strong> ${o.transactionId ? `· TRX: <code>${esc(o.transactionId)}</code>` : ''}
            ${o.riderName ? `<br/>Rider: <strong>${esc(o.riderName)}</strong> (${esc(o.riderPhone || '')})` : ''}
          </p>

          ${needsPayReview ? `
            <div style="padding:10px;border-radius:10px;background:var(--warning-soft);border:1px solid var(--warning);margin-bottom:10px;">
              <strong style="font-size:12.5px;color:var(--warning);">Manual Payment Proof Pending Admin Approval</strong>
              ${o.transactionId ? `<div class="muted-sm" style="margin-top:2px;">Submitted TRX ID: <code>${esc(o.transactionId)}</code></div>` : ''}
              ${o.paymentProofDataUrl ? `<div style="margin-top:6px;"><img src="${esc(o.paymentProofDataUrl)}" alt="Payment Proof" style="max-height:110px;border-radius:8px;" /></div>` : ''}
              <div class="action-bar-2" style="margin:8px 0 0;">
                <button type="button" class="btn-3d btn-success-3d sm" data-verify-pay="${esc(o.id)}">Approve Paid</button>
                <button type="button" class="btn-3d btn-danger-3d sm" data-reject-pay="${esc(o.id)}">Reject Proof</button>
              </div>
            </div>` : ''}

          ${canAssignRider && approvedRiders.length ? `
            <div style="display:flex;gap:6px;margin-bottom:10px;">
              <select class="select-3d" id="assignRiderSel_${esc(o.id)}">
                <option value="">Assign Delivery Rider...</option>
                ${approvedRiders.map((r) => `<option value="${esc(r.id)}" ${o.riderId === r.id ? 'selected' : ''}>${esc(r.name)} (${r.isOnline ? 'Online' : 'Offline'})</option>`).join('')}
              </select>
              <button type="button" class="btn-3d btn-primary-3d sm" data-assign-rider="${esc(o.id)}">Dispatch</button>
            </div>` : ''}

          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${o.status === 'new' ? `<button type="button" class="btn-3d btn-warning-3d sm" data-ord-status="${esc(o.id)}" data-next-st="preparing">Accept</button>` : ''}
            ${o.status === 'preparing' ? `<button type="button" class="btn-3d btn-success-3d sm" data-ord-status="${esc(o.id)}" data-next-st="ready">Ready</button>` : ''}
            ${(o.status === 'ready' || o.status === 'delivered') ? `<button type="button" class="btn-3d btn-success-3d sm" data-ord-status="${esc(o.id)}" data-next-st="completed">Complete</button>` : ''}
            ${o.orderType === 'dine_in' && o.paymentStatus !== 'paid' && o.status !== 'cancelled' ? `<button type="button" class="btn-3d btn-success-3d sm" data-settle-cash="${esc(o.id)}">Settle Cash</button>` : ''}
            <button type="button" class="btn-3d btn-primary-3d sm" data-rawbt-print="${esc(o.id)}">Print</button>
            <button type="button" class="btn-3d btn-neutral-3d sm" data-inspect-order="${esc(o.id)}">Details</button>
            ${o.status !== 'cancelled' && o.status !== 'completed' ? `<button type="button" class="btn-3d btn-danger-3d sm" data-void-order="${esc(o.id)}">Void</button>` : ''}
            ${o.paymentStatus === 'paid' && o.status !== 'cancelled' ? `<button type="button" class="btn-3d btn-danger-3d sm" data-refund-order="${esc(o.id)}">Refund</button>` : ''}
          </div>
        </article>`;
      }).join('') || '<div class="card-3d empty-state">No matching orders found.</div>'}
    </div>
  `;
}

export function renderKitchenView(state, helpers) {
  const { classifyFoodSection } = helpers;
  const station = state.kdsStationFilter || 'all';
  const matchesStation = (ord) => {
    if (station === 'all') return true;
    return ord.items.some((it) => classifyFoodSection(it.name, it.categoryName || '') === station);
  };

  const kdsNew = state.orders.filter((o) => o.status === 'new' && matchesStation(o));
  const kdsPrep = state.orders.filter((o) => o.status === 'preparing' && matchesStation(o));
  const kdsReady = state.orders.filter((o) => o.status === 'ready' && matchesStation(o));

  const renderCol = (title, list, nextSt, nextLabel, accentColor) => `
    <div class="kds-col">
      <div class="card-head">
        <h3 class="card-title" style="color:${accentColor};">${esc(title)}</h3>
        <strong class="mono" style="color:${accentColor};">${list.length}</strong>
      </div>
      ${list.map((o) => {
        const ageMs = o.createdAt ? Math.max(0, Date.now() - new Date(o.createdAt).getTime()) : 0;
        const urgent = ageMs > 15 * 60000 && o.status !== 'ready';
        return `
        <div class="kds-ticket ${urgent ? 'urgent' : ''}">
          <div class="kds-ticket-head">
            <strong>#${esc(o.orderNumber)} · ${esc(o.tableLabel || orderTypeDisplayLabel(o.orderType))}</strong>
            <span class="kds-timer muted-sm">${esc(formatAgeShort(ageMs))}</span>
          </div>
          <ul class="kds-ticket-items">
            ${o.items.map((it) => {
              const sec = classifyFoodSection(it.name, it.categoryName || '');
              if (station !== 'all' && sec !== station) return '';
              return `<li><strong>${it.quantity}×</strong> ${esc(it.name)}${it.variantName ? ' (' + esc(it.variantName) + ')' : ''} <span class="kds-station-tag">[${esc(sec.toUpperCase())}]</span>${it.notes ? `<div style="color:#fbbf24;font-size:12px;">Note: ${esc(it.notes)}</div>` : ''}</li>`;
            }).join('')}
          </ul>
          ${o.note ? `<p style="color:#fbbf24;font-size:12px;margin-bottom:8px;">Order Note: ${esc(o.note)}</p>` : ''}
          <div class="action-bar-2" style="margin-bottom:0;">
            <button type="button" class="btn-3d btn-neutral-3d sm" style="background:#0f172a;color:#f8fafc;border-color:#334155;" data-rawbt-kitchen="${esc(o.id)}">KOT Slip</button>
            ${nextSt ? `<button type="button" class="btn-3d btn-success-3d sm" data-ord-status="${esc(o.id)}" data-next-st="${nextSt}">${esc(nextLabel)}</button>` : ''}
          </div>
        </div>`;
      }).join('') || '<p class="muted-sm">No tickets in this stage.</p>'}
    </div>`;

  return `
    <section class="kds-board-shell">
      <div class="kds-header-row">
        <div>
          <h2 style="font-size:18px;font-weight:800;">Kitchen Display System (KDS)</h2>
          <p class="muted-sm">High-contrast live kitchen ticket queue · Station routing enabled</p>
        </div>
        <div class="segmented-bar" style="background:#111827;border-color:#334155;">
          ${[['all', 'All Stations'], ...FOOD_SECTIONS.map((s) => [s.id, s.label])].map(([id, lbl]) => `
            <button type="button" class="seg-btn ${station === id ? 'active' : ''}" style="${station === id ? 'background:#2563eb;color:#ffffff;' : 'color:#cbd5e1;'}" data-kds-station="${id}">${esc(lbl)}</button>
          `).join('')}
        </div>
      </div>

      <div class="grid-3">
        ${renderCol('New Tickets', kdsNew, 'preparing', 'Start Cooking', '#f87171')}
        ${renderCol('Preparing', kdsPrep, 'ready', 'Mark Ready', '#fbbf24')}
        ${renderCol('Ready for Serve / Pickup', kdsReady, 'completed', 'Complete', '#4ade80')}
      </div>
    </section>
  `;
}

export function renderRidersView(state, helpers) {
  const { fmtPkr } = helpers;
  const openSos = state.riderSos.filter((s) => s.status !== 'resolved');
  const codPending = state.assignments.filter((a) => ['with_rider', 'submitted_by_rider'].includes(a.cashHandoverStatus));

  return `
    ${openSos.length ? `
      <article class="card-3d" style="border-color:var(--danger);background:var(--danger-soft);">
        <h3 class="card-title" style="color:var(--danger);margin-bottom:8px;">Open Rider Emergency SOS (${openSos.length})</h3>
        ${openSos.map((s) => `
          <div class="order-row-item">
            <div>
              <strong>${esc(s.riderName || 'Rider')} (${esc(s.riderPhone || '')})</strong> · <span class="badge danger">${esc(s.reason || 'SOS')}</span>
              <div class="muted-sm">${esc(s.note || '')} ${s.lat && s.lng ? `· Coords: ${Number(s.lat).toFixed(4)}, ${Number(s.lng).toFixed(4)}` : ''}</div>
            </div>
            <button type="button" class="btn-3d btn-success-3d sm" data-resolve-sos="${esc(s.id)}">Resolve</button>
          </div>`).join('')}
      </article>` : ''}

    <article class="card-3d border-primary">
      <div class="card-head">
        <h3 class="card-title">COD Cash Handover Verification (${codPending.length})</h3>
        <button type="button" class="btn-3d btn-neutral-3d sm" data-nav="rider_app">Open Rider Terminal</button>
      </div>
      ${codPending.length ? codPending.map((a) => `
        <div class="order-row-item" style="flex-direction:column;align-items:stretch;">
          <div class="card-head" style="margin-bottom:4px;">
            <strong>Order #${esc(a.orderNumber)} · ${esc(a.riderName || 'Rider')}</strong>
            <span class="badge ${a.cashHandoverStatus === 'submitted_by_rider' ? 'success' : 'warning'}">${esc(a.cashHandoverStatus.toUpperCase())}</span>
          </div>
          <p class="card-meta" style="margin-bottom:6px;">Due: <strong>${fmtPkr(a.cashDuePkr)}</strong> · Rider Collected: <strong>${fmtPkr(a.cashCollectedPkr || a.cashDuePkr)}</strong></p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="number" class="input-3d" style="max-width:150px;" id="codRecv_${esc(a.id)}" value="${a.cashCollectedPkr || a.cashDuePkr}" min="0" />
            <button type="button" class="btn-3d btn-success-3d sm" data-verify-cod="${esc(a.id)}">Verify Cash Received</button>
          </div>
        </div>`).join('') : '<p class="muted-sm">No pending COD handovers from riders.</p>'}
    </article>

    <article class="card-3d">
      <h3 class="card-title" style="margin-bottom:10px;">Riders Fleet &amp; Live GPS (${state.riders.length})</h3>
      <div class="grid-2">
        ${state.riders.map((r) => `
          <div class="order-row-item" style="flex-direction:column;align-items:stretch;gap:6px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong>${esc(r.name)} (${esc(r.phone || 'No phone')})</strong>
              <span class="badge ${r.isOnline ? 'success' : 'danger'}">${r.isOnline ? 'ONLINE' : 'OFFLINE'}</span>
            </div>
            <div class="muted-sm">
              Approval: <strong>${esc(r.approvalStatus.toUpperCase())}</strong> · Bike: ${esc(r.bike || 'N/A')}
              ${r.lastLat !== null && r.lastLng !== null ? `· GPS: ${Number(r.lastLat).toFixed(4)}, ${Number(r.lastLng).toFixed(4)}` : ''}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn-3d ${r.approvalStatus === 'approved' ? 'btn-warning-3d' : 'btn-success-3d'} sm" data-rbac-toggle="${esc(r.id)}" data-rbac-col="riders" data-rbac-cur="${esc(r.approvalStatus)}">${r.approvalStatus === 'approved' ? 'Suspend' : 'Approve'}</button>
            </div>
          </div>`).join('') || '<p class="muted-sm">No riders registered yet.</p>'}
      </div>
    </article>
  `;
}

export function renderRiderTerminalView(state, helpers) {
  const { fmtPkr } = helpers;
  const approvedRiders = state.riders.filter((r) => r.approvalStatus === 'approved');
  const activeRider = approvedRiders.find((r) => r.id === state.riderTerminal.selectedRiderId) || approvedRiders[0] || null;
  const jobs = activeRider ? state.assignments.filter((a) => a.riderId === activeRider.id) : [];
  const activeJobs = jobs.filter((a) => a.cashHandoverStatus !== 'received_by_counter' && a.status !== 'cancelled');
  const totalWithRider = activeJobs.filter((a) => a.cashHandoverStatus === 'with_rider').reduce((s, a) => s + a.cashCollectedPkr, 0);

  return `
    <section class="rider-shell ${state.riderTerminal.nightMode ? 'night-mode' : ''}">
      <div class="card-head" style="flex-wrap:wrap;">
        <div>
          <h2 style="font-size:18px;font-weight:800;">Rider Delivery Terminal</h2>
          <p class="muted-sm">Mobile-first delivery updates, COD cash collection &amp; handover</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <select id="selRiderTerminalProfile" class="select-3d" style="max-width:200px;">
            ${approvedRiders.map((r) => `<option value="${esc(r.id)}" ${activeRider && activeRider.id === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('') || '<option value="">No approved riders</option>'}
          </select>
          <button type="button" id="btnToggleRiderNight" class="btn-3d btn-neutral-3d sm">
            ${state.riderTerminal.nightMode ? 'Daylight Mode' : 'Night-Driving Mode'}
          </button>
          ${activeRider ? `<button type="button" class="btn-3d btn-danger-3d sm" data-rider-sos="${esc(activeRider.id)}">Send SOS</button>` : ''}
        </div>
      </div>

      ${activeRider ? `
        <div class="kpi-grid" style="margin-bottom:14px;">
          <div class="kpi-card-3d" style="background:transparent;">
            <span class="kpi-lbl">Duty Status</span>
            <strong>${activeRider.isOnline ? 'ON DUTY' : 'OFFLINE'}</strong>
            <span class="kpi-sub">${esc(activeRider.bike || 'Delivery Bike')}</span>
          </div>
          <div class="kpi-card-3d" style="background:transparent;">
            <span class="kpi-lbl">Active Assignments</span>
            <strong>${activeJobs.length}</strong>
            <span class="kpi-sub">Real-time synced</span>
          </div>
          <div class="kpi-card-3d warn" style="background:transparent;">
            <span class="kpi-lbl">COD Cash in Hand</span>
            <strong>${fmtPkr(totalWithRider)}</strong>
            <span class="kpi-sub">Submit to Counter to settle</span>
          </div>
          <div class="kpi-card-3d" style="background:transparent;">
            <span class="kpi-lbl">Quick Duty Toggle</span>
            <button type="button" class="btn-3d ${activeRider.isOnline ? 'btn-warning-3d' : 'btn-success-3d'} sm" data-rider-duty="${esc(activeRider.id)}" style="margin-top:4px;">
              ${activeRider.isOnline ? 'Go Offline' : 'Go Online'}
            </button>
          </div>
        </div>

        <div>
          ${activeJobs.length ? activeJobs.map((a) => `
            <article class="rider-job-card">
              <div class="card-head">
                <strong>Order #${esc(a.orderNumber)} · ${esc(a.customerName || 'Customer')}</strong>
                <span class="badge primary">${esc(a.status.toUpperCase())}</span>
              </div>
              <p class="card-meta">
                Phone: <strong>${esc(a.customerPhone || 'N/A')}</strong><br/>
                Address: ${esc(a.deliveryAddress || 'Confirm with counter')}<br/>
                Payment: <strong>${esc(a.paymentMethod)}</strong> · COD Due: <strong>${fmtPkr(a.cashDuePkr)}</strong> · Custody: <strong>${esc(a.cashHandoverStatus.toUpperCase())}</strong>
              </p>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${a.status === 'assigned' ? `<button type="button" class="btn-3d btn-primary-3d sm" data-rider-step="${esc(a.id)}" data-step="picked_up">Mark Picked Up</button>` : ''}
                ${a.status === 'picked_up' ? `<button type="button" class="btn-3d btn-warning-3d sm" data-rider-step="${esc(a.id)}" data-step="on_the_way">On The Way</button>` : ''}
                ${(a.status === 'on_the_way' || a.status === 'picked_up' || a.status === 'assigned') ? `<button type="button" class="btn-3d btn-success-3d sm" data-rider-step="${esc(a.id)}" data-step="delivered">Confirm Delivered${a.cashDuePkr > 0 ? ' & Collect COD' : ''}</button>` : ''}
                ${a.status === 'delivered' && a.cashHandoverStatus === 'with_rider' ? `<button type="button" class="btn-3d btn-primary-3d sm" data-rider-submit-cod="${esc(a.id)}">Submit ${fmtPkr(a.cashCollectedPkr || a.cashDuePkr)} to Counter</button>` : ''}
                ${a.cashHandoverStatus === 'submitted_by_rider' ? `<span class="badge success">Submitted — Awaiting Counter Verification</span>` : ''}
              </div>
            </article>`).join('') : '<div class="empty-state">No active delivery assignments for this rider. Dispatch an order from Live Orders.</div>'}
        </div>
      ` : '<div class="empty-state">Approve a rider in Staff &amp; RBAC to use the Rider Terminal.</div>'}
    </section>
  `;
}
