/* =========================================================
   DERA SHANWARI — MANAGEMENT VIEWS
   Inventory & Wastage, Menu & Daily Deals, Tables & Offline QR,
   Parchi & Print Queue, Z-Report & P&L, Unified Accounts,
   Staff & RBAC, Hybrid AI Manager, Audit Log, and Settings
   ========================================================= */

import {
  escapeHtml as esc,
  normalizePhoneDigits
} from '../shared/ui-helpers.js';
import {
  reconcileFinancialReport,
  isDealActiveNow
} from '../shared/schema.js';
import { renderOfflineQrSvg } from '../shared/qr.js';
import { renderReceiptPreviewText } from '../shared/printer.js';

export const MENU_CATEGORIES = [
  'Special Pizza', 'Deals', 'Burger Deal', 'Burgers', 'Shawarma',
  'Roll Parathas', 'Pasta', 'Fries', 'Broast', 'Bar B Q',
  'Chicken Karahi', 'Mutton Karahi', 'Tandoor', 'Naan-Roti', 'Drinks', 'Pakistani Food'
];

export const PARCHI_TOGGLE_DEFS = [
  ['printKitchenFirst', 'Print Kitchen Parchi First'],
  ['showHeader', 'Restaurant Header'],
  ['showAddress', 'Restaurant Address'],
  ['showPhone', 'Phone Number'],
  ['showOrderNumber', 'Order Number (#)'],
  ['showOrderType', 'Order Type (Dine-in/Delivery)'],
  ['showSource', 'Order Channel Source'],
  ['showDateTime', 'Date & Time'],
  ['showTableGuests', 'Table & Guests'],
  ['showCustomerName', 'Customer Name'],
  ['showCustomerPhone', 'Customer Phone'],
  ['showDeliveryAddress', 'Delivery Address & Notes'],
  ['showDishNotes', 'Per-Dish Kitchen Notes'],
  ['showModifiers', 'Variants / Add-ons'],
  ['showCustomerPrices', 'Prices on Customer Bill'],
  ['showKitchenPrices', 'Prices on Kitchen Parchi'],
  ['showBreakdown', 'Subtotal/Delivery/Discount Breakdown'],
  ['showPayment', 'Payment Method & Status'],
  ['showRider', 'Assigned Rider Info'],
  ['showTopBanner', 'Top Banner / Bismillah'],
  ['showPreItemsNote', 'Custom Pre-Items Note'],
  ['showPostTotalNote', 'Custom Post-Total Note'],
  ['showUrduGreeting', 'Urdu Greeting Line'],
  ['showFooter', 'Footer Thank-You Message']
];

export function renderInventoryView(state, helpers) {
  const { fmtPkr } = helpers;
  const lowItems = state.inventory.filter((it) => Number(it.stockQty) <= Number(it.reorderLevel));
  const totalStockValue = state.inventory.reduce((s, it) => s + Number(it.stockQty || 0) * Number(it.unitCostPkr || 0), 0);
  const totalWasteValue = state.inventory.reduce((s, it) => s + Number(it.wastageQty || 0) * Number(it.unitCostPkr || 0), 0);

  return `
    <section class="kpi-grid">
      <div class="kpi-card-3d"><span class="kpi-lbl">Tracked Ingredients</span><strong>${state.inventory.length}</strong><span class="kpi-sub">Kitchen &amp; Tandoor pantry</span></div>
      <div class="kpi-card-3d ${lowItems.length ? 'warn' : 'success'}"><span class="kpi-lbl">Low-Stock Alerts</span><strong>${lowItems.length}</strong><span class="kpi-sub">${lowItems.length ? 'Reorder required' : 'Stock levels healthy'}</span></div>
      <div class="kpi-card-3d"><span class="kpi-lbl">Stock Valuation</span><strong>${fmtPkr(totalStockValue)}</strong><span class="kpi-sub">Current on-hand cost</span></div>
      <div class="kpi-card-3d"><span class="kpi-lbl">Logged Wastage</span><strong>${fmtPkr(totalWasteValue)}</strong><span class="kpi-sub">Tracked kitchen spoilage</span></div>
    </section>

    <article class="card-3d border-primary">
      <h3 class="card-title" style="margin-bottom:10px;">Add Ingredient / Kitchen Stock Item</h3>
      <form id="formAddInventory" class="form-grid cols-2">
        <div><label class="field-lbl">Ingredient Name *</label><input type="text" id="inpInvName" class="input-3d" required placeholder="e.g. Fresh Tomatoes" /></div>
        <div>
          <label class="field-lbl">Category</label>
          <select id="selInvCat" class="select-3d">
            <option value="Meat">Meat</option>
            <option value="Tandoor">Tandoor</option>
            <option value="Kitchen">Kitchen</option>
            <option value="Fast Food">Fast Food</option>
            <option value="Beverages">Beverages</option>
          </select>
        </div>
        <div><label class="field-lbl">Unit</label><input type="text" id="inpInvUnit" class="input-3d" value="kg" placeholder="kg, L, pcs" /></div>
        <div><label class="field-lbl">Opening Stock</label><input type="number" id="inpInvQty" class="input-3d" value="10" min="0" step="0.5" /></div>
        <div><label class="field-lbl">Reorder Alert Level</label><input type="number" id="inpInvReorder" class="input-3d" value="5" min="0" step="0.5" /></div>
        <div><label class="field-lbl">Unit Cost (PKR)</label><input type="number" id="inpInvCost" class="input-3d" value="400" min="0" /></div>
        <div style="grid-column:1 / -1;"><button type="submit" class="btn-3d btn-primary-3d">Add Stock Item</button></div>
      </form>
    </article>

    <article class="card-3d">
      <h3 class="card-title" style="margin-bottom:10px;">Live Inventory Ledger</h3>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Ingredient</th>
              <th>Category</th>
              <th>In Stock</th>
              <th>Reorder At</th>
              <th>Wastage</th>
              <th>Unit Cost</th>
              <th>Quick Adjustment</th>
            </tr>
          </thead>
          <tbody>
            ${state.inventory.map((it) => {
              const isLow = Number(it.stockQty) <= Number(it.reorderLevel);
              return `
                <tr>
                  <td><strong>${esc(it.name)}</strong> ${isLow ? '<span class="badge danger" style="margin-left:4px;">LOW</span>' : ''}</td>
                  <td>${esc(it.category || 'Kitchen')}</td>
                  <td class="mono"><strong>${it.stockQty} ${esc(it.unit || 'kg')}</strong></td>
                  <td class="mono">${it.reorderLevel} ${esc(it.unit || 'kg')}</td>
                  <td class="mono">${it.wastageQty || 0} ${esc(it.unit || 'kg')}</td>
                  <td class="mono">${fmtPkr(it.unitCostPkr || 0)}</td>
                  <td>
                    <div style="display:flex;gap:4px;flex-wrap:wrap;">
                      <button type="button" class="btn-3d btn-success-3d sm" data-inv-adj="${esc(it.id)}" data-inv-delta="5">+5</button>
                      <button type="button" class="btn-3d btn-neutral-3d sm" data-inv-adj="${esc(it.id)}" data-inv-delta="-1">-1 Use</button>
                      <button type="button" class="btn-3d btn-warning-3d sm" data-inv-waste="${esc(it.id)}">+1 Waste</button>
                    </div>
                  </td>
                </tr>`;
            }).join('') || '<tr><td colspan="7" class="empty-state">No inventory items yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </article>
  `;
}

export function renderMenuView(state, helpers) {
  const { fmtPkr, classifyFoodSection } = helpers;
  const editing = state.menuItems.find((m) => m.id === state.editingMenuId) || null;
  const q = state.menuSearch.trim().toLowerCase();
  const filtered = state.menuItems.filter((it) => {
    const matchCat = state.menuCatFilter === 'All' || it.categoryName === state.menuCatFilter;
    const matchQ = !q || String(it.name || '').toLowerCase().includes(q) || String(it.categoryName || '').toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  const existingVars = editing && Array.isArray(editing.variants) ? editing.variants : [];
  const defaultDept = editing ? (editing.department || classifyFoodSection(editing.name, editing.categoryName)) : 'pakistani';

  return `
    <div class="grid-2">
      <article class="card-3d border-primary">
        <div class="card-head">
          <h3 class="card-title">${editing ? `Edit Dish: ${esc(editing.name)}` : 'Add Menu Item'}</h3>
          ${editing ? `<button type="button" id="btnCancelMenuEdit" class="btn-3d btn-neutral-3d sm">Cancel Edit</button>` : ''}
        </div>
        <form id="formMenuCrud" class="form-grid cols-2">
          <div><label class="field-lbl">Dish Name *</label><input type="text" id="inpMenuName" class="input-3d" required value="${esc(editing?.name || '')}" placeholder="e.g. Chicken Shanwari Karahi" /></div>
          <div>
            <label class="field-lbl">Category *</label>
            <select id="selMenuCat" class="select-3d">
              ${MENU_CATEGORIES.map((c) => `<option value="${esc(c)}" ${(editing?.categoryName || 'Chicken Karahi') === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="field-lbl">Kitchen Section *</label>
            <select id="selMenuDept" class="select-3d">
              <option value="tandoor" ${defaultDept === 'tandoor' ? 'selected' : ''}>Tandoor</option>
              <option value="bbq" ${defaultDept === 'bbq' ? 'selected' : ''}>Bar B Q</option>
              <option value="fast_food" ${defaultDept === 'fast_food' ? 'selected' : ''}>Fast Food</option>
              <option value="pakistani" ${defaultDept === 'pakistani' ? 'selected' : ''}>Pakistani Food</option>
            </select>
          </div>
          <div><label class="field-lbl">Base Price (PKR) *</label><input type="number" id="inpMenuPrice" class="input-3d" required min="0" value="${editing?.pricePkr ?? ''}" placeholder="1650" /></div>
          <div style="grid-column:1 / -1;"><label class="field-lbl">Description</label><input type="text" id="inpMenuDesc" class="input-3d" value="${esc(editing?.description || '')}" placeholder="Short dish ingredients or serving size" /></div>
          <div style="grid-column:1 / -1;">
            <label class="field-lbl">Dish Photo (optional)</label>
            <input type="file" id="inpMenuFile" class="input-3d" accept="image/*" />
            <input type="hidden" id="inpMenuExistingImg" value="${esc(editing?.imageDataUrl || editing?.imageUrl || '')}" />
          </div>
          <div style="grid-column:1 / -1;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <span class="field-lbl" style="margin:0;">Size / Portion Variants</span>
              <button type="button" id="btnAddVariantRow" class="btn-3d btn-neutral-3d sm">+ Add Variant</button>
            </div>
            <div id="variantsContainer" style="display:flex;flex-direction:column;gap:6px;">
              ${existingVars.map((v) => `
                <div class="variant-row-edit" style="display:flex;gap:6px;">
                  <input type="text" class="input-3d var-name" placeholder="Half / Full / Large" value="${esc(v.name || '')}" />
                  <input type="number" class="input-3d var-price" placeholder="Price" min="0" value="${Number(v.pricePkr ?? 0)}" style="max-width:120px;" />
                  <button type="button" class="btn-3d btn-danger-3d sm btn-rm-var">X</button>
                </div>`).join('')}
            </div>
          </div>
          <div style="grid-column:1 / -1;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;">
              <input type="checkbox" id="chkMenuAvail" ${editing ? (editing.available !== false ? 'checked' : '') : 'checked'} /> Available for POS &amp; Web
            </label>
            <button type="submit" id="btnSaveMenu" class="btn-3d btn-success-3d">${editing ? 'Save Changes' : 'Add Dish to Menu'}</button>
          </div>
        </form>
      </article>

      <article class="card-3d">
        <h3 class="card-title" style="margin-bottom:10px;">Daily Deals &amp; Combos (${state.dailyDeals.length})</h3>
        <form id="formAddDeal" class="form-grid cols-2" style="margin-bottom:12px;">
          <div style="grid-column:1 / -1;"><label class="field-lbl">Deal Title *</label><input type="text" id="inpDealTitle" class="input-3d" required placeholder="e.g. Family Shanwari Deal" /></div>
          <div style="grid-column:1 / -1;"><label class="field-lbl">Included Items / Portion</label><input type="text" id="inpDealDesc" class="input-3d" placeholder="1 kg Karahi + 4 Naan + 1.5L Drink" /></div>
          <div><label class="field-lbl">Original Price (PKR)</label><input type="number" id="inpDealOrig" class="input-3d" min="0" value="2500" /></div>
          <div><label class="field-lbl">Deal Price (PKR) *</label><input type="number" id="inpDealPrice" class="input-3d" required min="0" value="2150" /></div>
          <div style="grid-column:1 / -1;"><button type="submit" class="btn-3d btn-primary-3d sm">Publish Deal</button></div>
        </form>
        ${state.dailyDeals.map((d) => {
          const active = isDealActiveNow(d);
          return `
            <div class="order-row-item">
              <div>
                <strong>${esc(d.title)}</strong> · <span class="badge ${active ? 'success' : 'warning'}">${active ? 'ACTIVE' : 'PAUSED'}</span>
                <div class="muted-sm">${esc(d.description || d.portionDetails)} · <strong>${fmtPkr(d.dealPricePkr)}</strong></div>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn-3d btn-neutral-3d sm" data-toggle-deal="${esc(d.id)}" data-cur="${d.isActive ? '1' : '0'}">${d.isActive ? 'Pause' : 'Enable'}</button>
                <button type="button" class="btn-3d btn-danger-3d sm" data-delete-deal="${esc(d.id)}">Del</button>
              </div>
            </div>`;
        }).join('') || '<p class="muted-sm">No daily deals published yet.</p>'}
      </article>
    </div>

    <div class="card-head" style="flex-wrap:wrap;gap:8px;margin-bottom:0;">
      <input type="search" id="inpMenuSearch" class="input-3d" style="max-width:280px;" placeholder="Search menu items..." value="${esc(state.menuSearch)}" />
      <select id="selMenuCatFilter" class="select-3d" style="max-width:200px;">
        <option value="All" ${state.menuCatFilter === 'All' ? 'selected' : ''}>All Categories (${state.menuItems.length})</option>
        ${MENU_CATEGORIES.map((c) => `<option value="${esc(c)}" ${state.menuCatFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
      </select>
    </div>

    <div class="grid-3">
      ${filtered.map((it) => {
        const avail = it.available !== false;
        const imgSrc = it.imageDataUrl || it.imageUrl || '';
        const dept = it.department || classifyFoodSection(it.name, it.categoryName);
        return `
          <article class="card-3d">
            ${imgSrc ? `<img src="${esc(imgSrc)}" alt="${esc(it.name)}" style="width:100%;height:110px;object-fit:cover;border-radius:8px;margin-bottom:8px;" />` : ''}
            <div class="card-head">
              <strong>${esc(it.name)}</strong>
              <span class="badge ${avail ? 'success' : 'danger'}">${avail ? 'LIVE' : 'OUT'}</span>
            </div>
            <p class="card-meta">${esc(it.categoryName || 'Menu')} · <strong>${esc(dept.toUpperCase())}</strong><br/><strong>${fmtPkr(it.pricePkr)}</strong>${it.variants?.length ? ` · ${it.variants.length} variants` : ''}</p>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn-3d btn-primary-3d sm" data-edit-menu="${esc(it.id)}">Edit</button>
              <button type="button" class="btn-3d btn-neutral-3d sm" data-toggle-menu="${esc(it.id)}" data-cur="${avail ? '1' : '0'}">${avail ? 'Mark Out' : 'Enable'}</button>
              <button type="button" class="btn-3d btn-danger-3d sm" data-delete-menu="${esc(it.id)}">Delete</button>
            </div>
          </article>`;
      }).join('') || '<div class="card-3d empty-state">No menu items match your filter.</div>'}
    </div>
  `;
}

export function renderTablesView(state) {
  const baseUrl = String(state.settings.customerAppUrl || '').replace(/\/+$/, '') || 'https://derashanwari.pk';
  return `
    <div class="card-head" style="flex-wrap:wrap;">
      <div>
        <h3 class="card-title">Dynamic Tables &amp; Offline SVG QR Codes (${state.tables.length})</h3>
        <p class="muted-sm">QR matrices are generated locally offline — zero external QR server dependencies.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" id="btnSeed10Tables" class="btn-3d btn-neutral-3d sm">Seed 10 Tables</button>
        <button type="button" id="btnPrintAllQrs" class="btn-3d btn-primary-3d sm">Print All Table QRs</button>
      </div>
    </div>

    <article class="card-3d border-primary">
      <form id="formAddTable" class="form-grid cols-2">
        <div><label class="field-lbl">Table Label *</label><input type="text" id="inpNewTableLabel" class="input-3d" required placeholder="e.g. Table 11 or VIP 1" /></div>
        <div>
          <label class="field-lbl">Floor Zone</label>
          <select id="selNewTableZone" class="select-3d">
            <option value="Hall">Main Hall</option>
            <option value="2nd Floor">2nd Floor</option>
            <option value="VIP Family">VIP Family</option>
            <option value="Outdoor">Outdoor</option>
          </select>
        </div>
        <div><label class="field-lbl">Seat Capacity</label><input type="number" id="inpNewTableCap" class="input-3d" value="4" min="1" max="24" /></div>
        <div style="display:flex;align-items:flex-end;"><button type="submit" class="btn-3d btn-success-3d full-w">+ Add Table</button></div>
      </form>
    </article>

    <div class="grid-3">
      ${state.tables.map((tb) => {
        const qrTarget = `${baseUrl}/?table=${encodeURIComponent(tb.id)}&mode=dine_in`;
        const svgQr = renderOfflineQrSvg(qrTarget, { size: 120 });
        return `
          <article class="card-3d">
            <div class="card-head">
              <strong>${esc(tb.label)}</strong>
              <span class="badge ${tb.status === 'occupied' ? 'warning' : tb.status === 'reserved' ? 'primary' : 'success'}">${esc(tb.status.toUpperCase())}</span>
            </div>
            <p class="card-meta">${esc(tb.zone)} · ${tb.capacity} seats${tb.activeOrderId ? ` · Active: #${esc(tb.activeOrderId.slice(-4))}` : ''}</p>
            <div style="text-align:center;margin:8px 0;background:#ffffff;padding:8px;border-radius:8px;border:1px solid var(--border);">${svgQr}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn-3d btn-primary-3d sm" data-print-qr="${esc(tb.id)}">Print QR</button>
              ${tb.status !== 'available' ? `<button type="button" class="btn-3d btn-success-3d sm" data-release-table="${esc(tb.id)}">Release</button>` : ''}
              <button type="button" class="btn-3d btn-danger-3d sm" data-delete-table="${esc(tb.id)}">Remove</button>
            </div>
          </article>`;
      }).join('')}
    </div>
  `;
}

export function renderParchiView(state, helpers) {
  const { sampleOrder } = helpers;
  const p = state.parchi;
  const f = p.features;
  const preview = renderReceiptPreviewText(sampleOrder, p, state.settings, state.parchiPreviewMode);
  const printJobs = state.printQueue.getAll();

  return `
    <div class="grid-2">
      <article class="card-3d">
        <div class="card-head">
          <h3 class="card-title">Parchi / Receipt Studio</h3>
          <div style="display:flex;gap:6px;">
            <button type="button" id="btnResetParchi" class="btn-3d btn-neutral-3d sm">Reset</button>
            <button type="button" id="btnSaveParchi" class="btn-3d btn-success-3d sm">Save Layout</button>
          </div>
        </div>
        <div class="form-grid cols-2">
          <div><label class="field-lbl">Header Title</label><input type="text" id="pHeaderTitle" class="input-3d" value="${esc(p.headerTitle)}" /></div>
          <div><label class="field-lbl">Subtitle</label><input type="text" id="pHeaderSubtitle" class="input-3d" value="${esc(p.headerSubtitle)}" /></div>
          <div><label class="field-lbl">Phone Override</label><input type="text" id="pPhoneOverride" class="input-3d" value="${esc(p.phoneOverride)}" placeholder="Default store phone" /></div>
          <div><label class="field-lbl">Kitchen Heading</label><input type="text" id="pKitchenHeading" class="input-3d" value="${esc(p.kitchenHeading)}" /></div>
          <div><label class="field-lbl">Top Banner / Bismillah</label><input type="text" id="pTopBanner" class="input-3d" value="${esc(p.topBanner)}" /></div>
          <div><label class="field-lbl">Urdu Greeting</label><input type="text" id="pUrduGreeting" class="input-3d" dir="rtl" value="${esc(p.urduGreeting)}" /></div>
          <div style="grid-column:1 / -1;"><label class="field-lbl">Footer Message</label><input type="text" id="pFooterMessage" class="input-3d" value="${esc(p.footerMessage)}" /></div>
        </div>

        <h4 class="field-lbl" style="margin-top:14px;">Receipt Element Toggles</h4>
        <div class="toggle-grid">
          ${PARCHI_TOGGLE_DEFS.map(([key, lbl]) => `
            <label class="toggle-row">
              <span>${esc(lbl)}</span>
              <input type="checkbox" data-parchi-toggle="${key}" ${f[key] ? 'checked' : ''} />
            </label>`).join('')}
        </div>

        <h4 class="field-lbl" style="margin-top:14px;">Section Order</h4>
        <div style="display:flex;flex-direction:column;gap:5px;">
          ${p.sectionOrder.map((sec, i) => `
            <div class="order-row-item">
              <strong style="font-size:12.5px;">${i + 1}. ${esc(sec.label)}</strong>
              <div style="display:flex;gap:4px;">
                <button type="button" class="btn-3d btn-neutral-3d sm" data-sec-move="${i}" data-dir="-1" ${i === 0 ? 'disabled' : ''}>Up</button>
                <button type="button" class="btn-3d btn-neutral-3d sm" data-sec-move="${i}" data-dir="1" ${i === p.sectionOrder.length - 1 ? 'disabled' : ''}>Down</button>
              </div>
            </div>`).join('')}
        </div>
      </article>

      <div style="display:flex;flex-direction:column;gap:14px;">
        <article class="card-3d border-primary">
          <div class="card-head">
            <h3 class="card-title">Live Thermal Preview (${state.settings.paperWidthPreset}mm)</h3>
            <div class="segmented-bar">
              <button type="button" class="seg-btn ${state.parchiPreviewMode === 'customer' ? 'active' : ''}" data-preview-mode="customer">Customer</button>
              <button type="button" class="seg-btn ${state.parchiPreviewMode === 'kitchen' ? 'active' : ''}" data-preview-mode="kitchen">Kitchen KOT</button>
            </div>
          </div>
          <pre id="parchiLivePreview" class="receipt-preview-paper" style="max-width:${state.settings.paperWidthPreset === '80' ? '390px' : '290px'};">${esc(preview)}</pre>
          <div class="action-bar-2" style="margin:12px 0 0;">
            <button type="button" id="btnTestPrintSample" class="btn-3d btn-primary-3d">Test Print (${esc(state.settings.printerEngine)})</button>
            <button type="button" id="btnSimulatePrintFail" class="btn-3d btn-warning-3d">Test Retry Queue</button>
          </div>
        </article>

        <article class="card-3d">
          <h3 class="card-title" style="margin-bottom:8px;">Print Job Queue (${printJobs.length})</h3>
          ${printJobs.length ? printJobs.slice(0, 8).map((job) => `
            <div class="order-row-item">
              <div>
                <strong>#${esc(job.orderNumber)} · ${esc(job.slipType.toUpperCase())}</strong>
                <div class="muted-sm">${esc(job.engine)} · Attempts: ${job.attempts}${job.lastError ? ` · ${esc(job.lastError)}` : ''}</div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;">
                <span class="badge ${job.status === 'printed' ? 'success' : job.status === 'failed' ? 'danger' : 'warning'}">${esc(job.status.toUpperCase())}</span>
                <button type="button" class="btn-3d btn-neutral-3d sm" data-retry-print="${esc(job.id)}">Retry</button>
              </div>
            </div>`).join('') : '<p class="muted-sm">No print jobs dispatched in this session yet.</p>'}
        </article>
      </div>
    </div>
  `;
}

export function renderZReportView(state, helpers) {
  const { fmtPkr, isWithinFilter } = helpers;
  const filteredOrders = state.orders.filter((o) => isWithinFilter(o.createdAt, state.reportDateFilter));
  const filteredExpenses = state.expenses.filter((e) => isWithinFilter(e.createdAt, state.reportDateFilter));
  const rec = reconcileFinancialReport({
    orders: filteredOrders,
    expenses: filteredExpenses,
    assignments: state.assignments,
    openingCashPkr: state.openingCashDrawer
  });

  return `
    <div class="card-head" style="flex-wrap:wrap;gap:8px;">
      <h3 class="card-title">Reconciled Z-Report &amp; Profit / Loss</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <select id="selReportRange" class="select-3d" style="max-width:155px;">
          <option value="today" ${state.reportDateFilter === 'today' ? 'selected' : ''}>Today</option>
          <option value="7d" ${state.reportDateFilter === '7d' ? 'selected' : ''}>Last 7 Days</option>
          <option value="month" ${state.reportDateFilter === 'month' ? 'selected' : ''}>This Month</option>
          <option value="all" ${state.reportDateFilter === 'all' ? 'selected' : ''}>All Time</option>
        </select>
        <button type="button" id="btnExportZPdf" class="btn-3d btn-primary-3d sm">Export PDF</button>
      </div>
    </div>

    <section class="kpi-grid">
      <div class="kpi-card-3d success"><span class="kpi-lbl">Verified Paid Sales</span><strong>${fmtPkr(rec.paidTotalPkr)}</strong><span class="kpi-sub">Net billed: ${fmtPkr(rec.netBilledPkr)}</span></div>
      <div class="kpi-card-3d"><span class="kpi-lbl">Cash vs Digital</span><strong>${fmtPkr(rec.cashPaidPkr)}</strong><span class="kpi-sub">Digital: ${fmtPkr(rec.digitalPaidPkr)}</span></div>
      <div class="kpi-card-3d warn"><span class="kpi-lbl">COD Custody Pending</span><strong>${fmtPkr(rec.codWithRiderPkr + rec.codSubmittedPkr)}</strong><span class="kpi-sub">Unpaid total: ${fmtPkr(rec.unpaidBalancePkr)}</span></div>
      <div class="kpi-card-3d"><span class="kpi-lbl">Expected Cash Drawer</span><strong>${fmtPkr(rec.expectedCashDrawerPkr)}</strong><span class="kpi-sub">Net Operating Cash: ${fmtPkr(rec.netOperatingCashPkr)}</span></div>
    </section>

    <div class="grid-2">
      <article class="card-3d">
        <h3 class="card-title" style="margin-bottom:10px;">Opening Cash Float &amp; Reconciliation</h3>
        <div class="form-grid">
          <div>
            <label class="field-lbl">Opening Cash Drawer Float (PKR)</label>
            <div style="display:flex;gap:8px;">
              <input type="number" id="inpOpeningCash" class="input-3d" min="0" value="${state.openingCashDrawer}" />
              <button type="button" id="btnSaveOpeningCash" class="btn-3d btn-primary-3d sm">Update</button>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <tbody>
                <tr><td>Paid Cash Orders</td><td class="mono"><strong>${fmtPkr(rec.cashPaidPkr)}</strong></td></tr>
                <tr><td>Verified COD Received from Riders</td><td class="mono"><strong>${fmtPkr(rec.codReceivedByCounterPkr)}</strong></td></tr>
                <tr><td>Recorded Operational Expenses</td><td class="mono" style="color:var(--danger);">-${fmtPkr(rec.expensesPkr)}</td></tr>
                <tr><td>Refunded / Voided Orders</td><td class="mono">${rec.cancelledOrders} orders (${fmtPkr(rec.refundedPkr)})</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </article>

      <article class="card-3d">
        <h3 class="card-title" style="margin-bottom:10px;">Record Operational Expense</h3>
        <form id="formAddExpense" class="form-grid">
          <div><label class="field-lbl">Expense Title *</label><input type="text" id="inpExpTitle" class="input-3d" required placeholder="e.g. Fresh Meat / Gas / Sabzi Mandi" /></div>
          <div><label class="field-lbl">Amount (PKR) *</label><input type="number" id="inpExpAmount" class="input-3d" required min="1" placeholder="2500" /></div>
          <button type="submit" class="btn-3d btn-danger-3d">Log Expense</button>
        </form>
        <div style="margin-top:12px;">
          ${filteredExpenses.slice(0, 6).map((e) => `
            <div class="order-row-item">
              <span>${esc(e.title)}</span>
              <strong class="mono" style="color:var(--danger);">-${fmtPkr(e.amountPkr)}</strong>
            </div>`).join('') || '<p class="muted-sm">No expenses logged for this range.</p>'}
        </div>
      </article>
    </div>
  `;
}

export function renderAccountsView(state, helpers) {
  const { buildUnifiedAccountsDirectory, fmtDateTime } = helpers;
  const all = buildUnifiedAccountsDirectory();
  const q = state.accountSearch.trim().toLowerCase();
  const qDigits = normalizePhoneDigits(q);
  const filtered = all.filter((a) => {
    if (state.accountCategoryFilter !== 'all' && a.category !== state.accountCategoryFilter) return false;
    if (state.accountStatusFilter !== 'all' && a.status !== state.accountStatusFilter) return false;
    if (!q) return true;
    return (
      a.name.toLowerCase().includes(q) ||
      a.email.toLowerCase().includes(q) ||
      a.phone.toLowerCase().includes(q) ||
      (qDigits && normalizePhoneDigits(a.phone).includes(qDigits))
    );
  });

  const activeGps = state.locationSessions.filter((s) => s.active && s.lat !== null && s.lng !== null);

  return `
    <div class="card-head" style="flex-wrap:wrap;gap:8px;">
      <h3 class="card-title">Unified Accounts Directory (${filtered.length} / ${all.length})</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <input type="search" id="acctSearchInput" class="input-3d" style="max-width:220px;" placeholder="Search name, phone, email..." value="${esc(state.accountSearch)}" />
        <select id="acctCatFilter" class="select-3d" style="max-width:140px;">
          <option value="all" ${state.accountCategoryFilter === 'all' ? 'selected' : ''}>All Roles</option>
          <option value="customer" ${state.accountCategoryFilter === 'customer' ? 'selected' : ''}>Customers</option>
          <option value="staff" ${state.accountCategoryFilter === 'staff' ? 'selected' : ''}>Staff</option>
          <option value="rider" ${state.accountCategoryFilter === 'rider' ? 'selected' : ''}>Riders</option>
          <option value="admin" ${state.accountCategoryFilter === 'admin' ? 'selected' : ''}>Admins</option>
        </select>
        <select id="acctStatusFilter" class="select-3d" style="max-width:130px;">
          <option value="all" ${state.accountStatusFilter === 'all' ? 'selected' : ''}>All Status</option>
          <option value="active" ${state.accountStatusFilter === 'active' ? 'selected' : ''}>Active</option>
          <option value="pending" ${state.accountStatusFilter === 'pending' ? 'selected' : ''}>Pending</option>
          <option value="blocked" ${state.accountStatusFilter === 'blocked' ? 'selected' : ''}>Blocked</option>
        </select>
      </div>
    </div>

    ${activeGps.length ? `
      <article class="card-3d border-primary">
        <h3 class="card-title" style="margin-bottom:8px;">Active Live GPS Sharing Sessions (${activeGps.length})</h3>
        ${activeGps.map((s) => `
          <div class="order-row-item">
            <div>
              <strong>${esc(s.displayName || s.uid)}</strong> (${esc(s.role.toUpperCase())})
              <div class="muted-sm">Coords: ${Number(s.lat).toFixed(4)}, ${Number(s.lng).toFixed(4)} · Updated: ${esc(fmtDateTime(s.updatedAt))}</div>
            </div>
            <a class="btn-3d btn-neutral-3d sm" href="https://maps.google.com/?q=${encodeURIComponent(`${s.lat},${s.lng}`)}" target="_blank" rel="noopener noreferrer">View Map</a>
          </div>`).join('')}
      </article>` : ''}

    <article class="card-3d">
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Account</th><th>Role</th><th>Contact</th><th>Status</th><th>Orders</th><th>Action</th></tr></thead>
          <tbody>
            ${filtered.map((a) => `
              <tr>
                <td><strong>${esc(a.name)}</strong><div class="muted-sm">${esc(a.id)}</div></td>
                <td><span class="badge primary">${esc(a.role.toUpperCase())}</span></td>
                <td>${esc(a.phone || a.email || '—')}</td>
                <td><span class="badge ${a.status === 'blocked' ? 'danger' : a.status === 'pending' ? 'warning' : 'success'}">${esc(a.status.toUpperCase())}</span></td>
                <td class="mono">${a.orderCount || 0}</td>
                <td><button type="button" class="btn-3d btn-neutral-3d sm" data-inspect-account="${esc(a.key)}">Inspect</button></td>
              </tr>`).join('') || '<tr><td colspan="6" class="empty-state">No matching accounts.</td></tr>'}
          </tbody>
        </table>
      </div>
    </article>
  `;
}

export function renderPermissionsView(state) {
  const renderStaffList = (title, col, list) => `
    <article class="card-3d">
      <h3 class="card-title" style="margin-bottom:10px;">${esc(title)} (${list.length})</h3>
      ${list.map((m) => {
        const cur = m.approvalStatus || m.status || (m.blocked ? 'suspended' : 'approved');
        return `
          <div class="order-row-item">
            <div>
              <strong>${esc(m.name || m.email || m.id)}</strong> · <span class="badge ${cur === 'approved' ? 'success' : cur === 'pending' ? 'warning' : 'danger'}">${esc(String(cur).toUpperCase())}</span>
              <div class="muted-sm">${esc(m.role || col)} · ${esc(m.phone || m.email || '')} ${m.shift ? `· ${esc(m.shift)}` : ''}</div>
            </div>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn-3d ${cur === 'approved' ? 'btn-warning-3d' : 'btn-success-3d'} sm" data-rbac-toggle="${esc(m.id)}" data-rbac-col="${esc(col)}" data-rbac-cur="${esc(cur)}">${cur === 'approved' ? 'Suspend' : 'Approve'}</button>
            </div>
          </div>`;
      }).join('') || '<p class="muted-sm">No records yet.</p>'}
    </article>`;

  return `
    <article class="card-3d border-primary">
      <h3 class="card-title" style="margin-bottom:10px;">Grant Staff / Rider / Admin Role Access</h3>
      <form id="formAddStaff" class="form-grid cols-2">
        <div><label class="field-lbl">Full Name *</label><input type="text" id="inpStaffName" class="input-3d" required placeholder="e.g. Tariq Cashier" /></div>
        <div><label class="field-lbl">Phone / Email *</label><input type="text" id="inpStaffContact" class="input-3d" required placeholder="03xx-xxxxxxx or email" /></div>
        <div>
          <label class="field-lbl">Role *</label>
          <select id="selStaffRole" class="select-3d">
            <option value="counter">Counter / Cashier</option>
            <option value="waiter">Waiter</option>
            <option value="kitchen">Kitchen Staff</option>
            <option value="rider">Delivery Rider</option>
            <option value="admin">Admin Manager</option>
          </select>
        </div>
        <div><label class="field-lbl">Shift / Bike Info</label><input type="text" id="inpStaffShift" class="input-3d" placeholder="Evening Shift or Bike #" /></div>
        <div style="grid-column:1 / -1;"><button type="submit" class="btn-3d btn-success-3d">Approve &amp; Add Staff</button></div>
      </form>
    </article>

    <div class="grid-2">
      ${renderStaffList('Counter, Waiter & Kitchen Staff', 'waiters', state.waiters)}
      ${renderStaffList('Delivery Riders', 'riders', state.riders)}
    </div>
    ${renderStaffList('Authorized Admins', 'admins', state.adminsList)}
  `;
}

export function renderAiView(state) {
  return `
    <article class="card-3d border-primary">
      <div class="card-head">
        <div>
          <h3 class="card-title">Hybrid AI Operations Manager</h3>
          <p class="muted-sm">Routine queries run instantly; financial, menu-price, or status changes require explicit Admin confirmation.</p>
        </div>
        <span class="badge primary">HYBRID MODE</span>
      </div>

      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">
        <button type="button" class="btn-3d btn-neutral-3d sm" data-ai-prompt="Summarize today sales, unpaid orders, and COD custody">Daily Sales Brief</button>
        <button type="button" class="btn-3d btn-neutral-3d sm" data-ai-prompt="Which inventory items are low in stock right now?">Low-Stock Check</button>
        <button type="button" class="btn-3d btn-neutral-3d sm" data-ai-prompt="List pending JazzCash or EasyPaisa payment proofs">Pending Proofs</button>
      </div>

      <div id="aiChatFeed" style="display:flex;flex-direction:column;gap:8px;max-height:320px;overflow-y:auto;margin-bottom:12px;">
        ${state.aiMessages.map((m) => `
          <div style="padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:${m.role === 'user' ? 'var(--primary-soft)' : 'var(--bg-elevated)'};">
            <strong style="font-size:11.5px;text-transform:uppercase;color:var(--text-muted);">${esc(m.role)}</strong>
            <div style="font-size:13px;margin-top:3px;white-space:pre-wrap;">${esc(m.text)}</div>
          </div>`).join('') || '<p class="muted-sm">Ask about live sales, kitchen backlog, low stock, or rider COD settlements.</p>'}
      </div>

      ${state.pendingAiAction ? `
        <div style="padding:12px;border-radius:10px;border:1px solid var(--warning);background:var(--warning-soft);margin-bottom:12px;">
          <strong style="color:var(--warning);">Manager Confirmation Required</strong>
          <p class="muted-sm" style="margin:4px 0 8px;">${esc(state.pendingAiAction.summary)}</p>
          <div style="display:flex;gap:8px;">
            <button type="button" id="btnConfirmAiAction" class="btn-3d btn-success-3d sm">Confirm &amp; Execute</button>
            <button type="button" id="btnCancelAiAction" class="btn-3d btn-neutral-3d sm">Cancel</button>
          </div>
        </div>` : ''}

      <form id="formAiQuery" style="display:flex;gap:8px;">
        <input type="text" id="inpAiPrompt" class="input-3d" placeholder="Ask operational question or request report..." />
        <button type="submit" class="btn-3d btn-primary-3d">Ask</button>
      </form>
    </article>
  `;
}

export function renderAuditView(state, helpers) {
  const { fmtDateTime } = helpers;
  return `
    <article class="card-3d">
      <h3 class="card-title" style="margin-bottom:10px;">Operational &amp; Financial Audit Log (${state.auditEvents.length})</h3>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Target</th><th>Summary</th></tr></thead>
          <tbody>
            ${state.auditEvents.slice(0, 60).map((ev) => `
              <tr>
                <td class="mono">${esc(fmtDateTime(ev.clientTimestamp || ev.createdAt))}</td>
                <td><span class="badge primary">${esc(ev.actionType || 'ACTION')}</span></td>
                <td>${esc(ev.actorName || ev.actorUid || 'System')}</td>
                <td class="mono">${esc(ev.targetCollection || '')}/${esc(ev.targetId || '')}</td>
                <td>${esc(ev.summary || '')}</td>
              </tr>`).join('') || '<tr><td colspan="5" class="empty-state">No audit events recorded yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </article>
  `;
}

export function renderSettingsView(state) {
  const s = state.settings;
  return `
    <article class="card-3d border-primary">
      <div class="card-head">
        <h3 class="card-title">Restaurant &amp; Printer Settings</h3>
        <span class="badge ${state.runtimeMode === 'firebase' ? 'success' : 'warning'}">${state.runtimeMode === 'firebase' ? 'LIVE FIREBASE' : 'LOCAL TERMINAL MODE'}</span>
      </div>
      <form id="formSettings" class="form-grid cols-2">
        <div><label class="field-lbl">Restaurant Name (English)</label><input type="text" id="setName" class="input-3d" value="${esc(s.restaurantName)}" /></div>
        <div><label class="field-lbl">Restaurant Name (Urdu)</label><input type="text" id="setUrduName" class="input-3d" dir="rtl" value="${esc(s.urduName)}" /></div>
        <div><label class="field-lbl">Phone Number</label><input type="text" id="setPhone" class="input-3d" value="${esc(s.phone)}" /></div>
        <div><label class="field-lbl">Opening / Closing Timings</label><input type="text" id="setHours" class="input-3d" value="${esc(s.businessHours)}" /></div>
        <div style="grid-column:1 / -1;"><label class="field-lbl">Branch Address</label><input type="text" id="setAddress" class="input-3d" value="${esc(s.address)}" /></div>
        <div><label class="field-lbl">Default Delivery Fee (PKR)</label><input type="number" id="setDeliveryFee" class="input-3d" min="0" value="${s.defaultDeliveryFeePkr}" /></div>
        <div><label class="field-lbl">Tax %</label><input type="number" id="setTaxPercent" class="input-3d" min="0" max="50" step="0.5" value="${s.taxPercent}" /></div>
        <div>
          <label class="field-lbl">Thermal Paper Width</label>
          <select id="setPaperWidth" class="select-3d">
            <option value="58" ${s.paperWidthPreset === '58' ? 'selected' : ''}>58mm (32 Chars)</option>
            <option value="80" ${s.paperWidthPreset === '80' ? 'selected' : ''}>80mm (42 Chars)</option>
          </select>
        </div>
        <div>
          <label class="field-lbl">Printer Transport Profile</label>
          <select id="setPrinterEngine" class="select-3d">
            <option value="browser_print" ${s.printerEngine === 'browser_print' ? 'selected' : ''}>Browser / USB / LAN Print</option>
            <option value="rawbt_image" ${s.printerEngine === 'rawbt_image' ? 'selected' : ''}>Android RawBT Bluetooth (Urdu PNG)</option>
            <option value="rawbt_text" ${s.printerEngine === 'rawbt_text' ? 'selected' : ''}>Android RawBT ESC/POS Text</option>
          </select>
        </div>
        <div><label class="field-lbl">JazzCash Account Number</label><input type="text" id="setJazzCash" class="input-3d" value="${esc(s.jazzCashNumber || '')}" placeholder="0300-xxxxxxx" /></div>
        <div><label class="field-lbl">EasyPaisa Account Number</label><input type="text" id="setEasyPaisa" class="input-3d" value="${esc(s.easyPaisaNumber || '')}" placeholder="0345-xxxxxxx" /></div>
        <div style="grid-column:1 / -1;"><label class="field-lbl">Customer Website URL (for Table QR)</label><input type="url" id="setCustUrl" class="input-3d" value="${esc(s.customerAppUrl)}" /></div>
        <div style="grid-column:1 / -1;display:flex;gap:14px;flex-wrap:wrap;align-items:center;">
          <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;">
            <input type="checkbox" id="setAutoPrint" ${s.autoPrintWebOrders ? 'checked' : ''} /> Queue Auto-Print for Incoming Web Orders
          </label>
          <button type="submit" class="btn-3d btn-success-3d">Save Settings</button>
          ${state.runtimeMode === 'local' ? `<button type="button" id="btnResetLocalDemo" class="btn-3d btn-warning-3d sm">Reset Local Demo Data</button>` : ''}
        </div>
      </form>
    </article>
  `;
}
