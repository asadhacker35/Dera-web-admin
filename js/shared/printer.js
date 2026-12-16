/* =========================================================
   DERA SHANWARI — THERMAL RECEIPT ENGINE & PRINT QUEUE
   - Supports 58mm (32 chars / 384px) & 80mm (42 chars / 576px)
   - Crisp Canvas PNG rendering for Urdu + English thermal slips
   - Abstracted PrintQueueManager with Preview, Retry & safe
     non-navigating fallback on desktop browsers
   ========================================================= */

import { normalizeOrder, formatPkr, orderTypeDisplayLabel } from './schema.js';

export const PAPER_PRESETS = Object.freeze({
  '58': { mm: 58, chars: 32, px: 384 },
  '80': { mm: 80, chars: 42, px: 576 }
});

export const DEFAULT_PARCHI = Object.freeze({
  headerTitle: 'DERA SHANWARI',
  headerSubtitle: 'Restaurant & Fast Food',
  phoneOverride: '',
  kitchenHeading: 'KITCHEN TOKEN / PARCHI',
  topBanner: 'Bismillah-ir-Rahman-ir-Rahim',
  preItemsNote: '',
  postTotalNote: '',
  urduGreeting: 'خوش آمدید - شکریہ',
  footerMessage: 'Thank you for dining with Dera Shanwari!',
  features: {
    printKitchenFirst: true,
    showHeader: true,
    showAddress: true,
    showPhone: true,
    showOrderNumber: true,
    showOrderType: true,
    showSource: true,
    showDateTime: true,
    showTableGuests: true,
    showCustomerName: true,
    showCustomerPhone: true,
    showDeliveryAddress: true,
    showDishNotes: true,
    showModifiers: true,
    showCustomerPrices: true,
    showKitchenPrices: false,
    showBreakdown: true,
    showPayment: true,
    showRider: true,
    showTopBanner: false,
    showPreItemsNote: false,
    showPostTotalNote: false,
    showUrduGreeting: true,
    showFooter: true
  },
  sectionOrder: [
    { id: 'banner', label: 'Top Banner / Bismillah Line' },
    { id: 'order_meta', label: 'Order #, Type, Table & Time' },
    { id: 'customer', label: 'Customer Name, Phone & Address' },
    { id: 'items', label: 'Ordered Items & Notes' },
    { id: 'totals', label: 'Subtotal, Delivery, Discount & Total' },
    { id: 'payment', label: 'Payment Method & Status' },
    { id: 'rider', label: 'Assigned Rider Details' },
    { id: 'footer', label: 'Post-Total Note, Urdu Greeting & Footer' }
  ]
});

export function mergeParchiConfig(incoming) {
  const base = structuredClone(DEFAULT_PARCHI);
  if (!incoming || typeof incoming !== 'object') return base;
  return {
    ...base,
    ...incoming,
    features: {
      ...base.features,
      ...(incoming.features || {})
    },
    sectionOrder: Array.isArray(incoming.sectionOrder) && incoming.sectionOrder.length
      ? incoming.sectionOrder
      : base.sectionOrder
  };
}

export function padLine(left, right, width) {
  const l = String(left);
  const r = String(right);
  const clip = l.slice(0, Math.max(4, width - r.length - 1));
  return clip + ' '.repeat(Math.max(1, width - clip.length - r.length)) + r;
}

export function centerLine(txt, width) {
  const s = String(txt || '');
  if (s.length >= width) return s.slice(0, width);
  return ' '.repeat(Math.floor((width - s.length) / 2)) + s;
}

export function buildCleanReceiptLines(rawOrder, parchi, settings, slipType = 'customer') {
  const order = normalizeOrder(rawOrder.id, rawOrder);
  const w = Number(settings?.paperChars) || 32;
  const sep = '-'.repeat(w);
  const p = mergeParchiConfig(parchi);
  const f = p.features;
  const isKitchen = slipType === 'kitchen';
  const items = order.items;
  const out = [];

  const pushSec = (secId) => {
    if (secId === 'banner' && f.showTopBanner && p.topBanner) {
      out.push({ text: p.topBanner, align: 'center', bold: true });
      out.push({ text: sep, align: 'left' });
    } else if (secId === 'order_meta') {
      if (f.showHeader) {
        out.push({ text: p.headerTitle || 'DERA SHANWARI', align: 'center', bold: true, size: 1.25 });
        if (p.headerSubtitle) out.push({ text: p.headerSubtitle, align: 'center' });
        if (settings?.urduName) out.push({ text: settings.urduName, align: 'center', bold: true, urdu: true });
        if (f.showAddress && settings?.address) out.push({ text: settings.address, align: 'center' });
        const tel = p.phoneOverride || settings?.phone;
        if (f.showPhone && tel) out.push({ text: `Tel: ${tel}`, align: 'center' });
        out.push({ text: sep, align: 'left' });
      }
      out.push({ text: isKitchen ? (p.kitchenHeading || 'KITCHEN TOKEN / PARCHI') : 'CUSTOMER RECEIPT', align: 'center', bold: true });
      out.push({ text: sep, align: 'left' });
      const oId = f.showOrderNumber ? `Order: ${order.orderNumber}` : '';
      const oTp = f.showOrderType ? orderTypeDisplayLabel(order.orderType).toUpperCase() : '';
      if (oId || oTp) out.push({ text: padLine(oId, oTp, w), align: 'left', bold: true });
      if (f.showSource && order.channel) out.push({ text: `Channel: ${order.channel.toUpperCase()}`, align: 'left' });
      if (f.showDateTime) out.push({ text: `Time: ${order.timeStr || new Date().toLocaleString()}`, align: 'left' });
      if (f.showTableGuests && order.tableId) {
        out.push({ text: `Table: ${order.tableLabel || order.tableId} | ${order.guestCount} Guests`, align: 'left' });
      }
      out.push({ text: sep, align: 'left' });
    } else if (secId === 'customer') {
      let hasC = false;
      if (f.showCustomerName && order.customerName) { out.push({ text: `Customer: ${order.customerName}`, align: 'left' }); hasC = true; }
      if (f.showCustomerPhone && order.customerPhone) { out.push({ text: `Phone:    ${order.customerPhone}`, align: 'left' }); hasC = true; }
      if (f.showDeliveryAddress && order.deliveryAddress) { out.push({ text: `Address:  ${order.deliveryAddress}`, align: 'left' }); hasC = true; }
      if (f.showDeliveryAddress && order.note) { out.push({ text: `Note:     ${order.note}`, align: 'left' }); hasC = true; }
      if (hasC) out.push({ text: sep, align: 'left' });
    } else if (secId === 'items') {
      if (f.showPreItemsNote && p.preItemsNote) {
        out.push({ text: p.preItemsNote, align: 'left' });
        out.push({ text: sep, align: 'left' });
      }
      items.forEach((it) => {
        const showP = isKitchen ? f.showKitchenPrices : f.showCustomerPrices;
        const lbl = `${it.quantity}x ${it.name}${it.variantName ? ' (' + it.variantName + ')' : ''}`;
        out.push({ text: showP ? padLine(lbl, formatPkr(it.lineTotalPkr), w) : lbl, align: 'left', bold: true });
        if (f.showDishNotes && it.notes) out.push({ text: `  Note: ${it.notes}`, align: 'left' });
      });
      out.push({ text: sep, align: 'left' });
    } else if (secId === 'totals' && !isKitchen) {
      if (f.showBreakdown) {
        out.push({ text: padLine('Subtotal', formatPkr(order.subtotalPkr), w), align: 'left' });
        if (order.discountPkr > 0) out.push({ text: padLine('Discount', '-' + formatPkr(order.discountPkr), w), align: 'left' });
        if (order.deliveryFeePkr > 0) out.push({ text: padLine('Delivery Fee', formatPkr(order.deliveryFeePkr), w), align: 'left' });
        if (order.taxPkr > 0) out.push({ text: padLine('Tax', formatPkr(order.taxPkr), w), align: 'left' });
        out.push({ text: sep, align: 'left' });
      }
      out.push({ text: padLine('TOTAL', formatPkr(order.totalPkr), w), align: 'left', bold: true, size: 1.2 });
      if (order.paidPkr > 0 && order.balancePkr > 0) {
        out.push({ text: padLine('Paid', formatPkr(order.paidPkr), w), align: 'left' });
        out.push({ text: padLine('Balance Due', formatPkr(order.balancePkr), w), align: 'left', bold: true });
      }
      out.push({ text: sep, align: 'left' });
    } else if (secId === 'payment' && !isKitchen && f.showPayment) {
      out.push({ text: padLine('Payment', `${order.paymentMethod} (${order.paymentStatus.toUpperCase()})`, w), align: 'left' });
      out.push({ text: sep, align: 'left' });
    } else if (secId === 'rider' && !isKitchen && f.showRider && order.riderName) {
      out.push({ text: `Rider: ${order.riderName} (${order.riderPhone || ''})`, align: 'left' });
      out.push({ text: sep, align: 'left' });
    } else if (secId === 'footer') {
      if (f.showPostTotalNote && p.postTotalNote) out.push({ text: p.postTotalNote, align: 'center' });
      if (f.showUrduGreeting && p.urduGreeting) out.push({ text: p.urduGreeting, align: 'center', bold: true, urdu: true });
      if (f.showFooter && p.footerMessage) out.push({ text: p.footerMessage, align: 'center' });
    }
  };

  p.sectionOrder.forEach((s) => pushSec(s.id));
  return out;
}

export function renderReceiptPreviewText(order, parchi, settings, slipType = 'customer') {
  const w = Number(settings?.paperChars) || 32;
  return buildCleanReceiptLines(order, parchi, settings, slipType)
    .map((row) => (row.align === 'center' ? centerLine(row.text, w) : row.text))
    .join('\n');
}

export function renderReceiptToPngDataUrl(order, parchi, settings, slipType = 'customer') {
  const preset = PAPER_PRESETS[settings?.paperWidthPreset] || PAPER_PRESETS['58'];
  const canvasW = preset.px;
  const rows = buildCleanReceiptLines(order, parchi, settings, slipType);
  const baseFont = canvasW >= 500 ? 22 : 17;
  const lineH = Math.round(baseFont * 1.42);
  const padY = 24;
  const canvasH = padY * 2 + rows.length * lineH + 30;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'top';

  let y = padY;
  rows.forEach((r) => {
    const fSize = Math.round(baseFont * (r.size || 1));
    const family = r.urdu ? '"Noto Sans Arabic", Tahoma, sans-serif' : '"Courier New", Courier, monospace';
    ctx.font = `${r.bold ? 'bold ' : ''}${fSize}px ${family}`;
    if (r.align === 'center') {
      ctx.textAlign = 'center';
      ctx.fillText(r.text, canvasW / 2, y);
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(r.text, 8, y);
    }
    y += lineH;
  });

  return canvas.toDataURL('image/png');
}

export class PrintQueueManager {
  constructor({ maxJobs = 30 } = {}) {
    this.maxJobs = maxJobs;
    this.jobs = [];
  }

  enqueue({ order, parchi, settings, slipType = 'customer', engine = 'browser_print' }) {
    const norm = normalizeOrder(order.id, order);
    const previewText = renderReceiptPreviewText(norm, parchi, settings, slipType);
    const job = {
      id: `prn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      orderId: norm.id,
      orderNumber: norm.orderNumber,
      slipType,
      engine,
      status: 'queued', // queued | printed | failed
      attempts: 0,
      lastError: '',
      previewText,
      orderSnapshot: norm,
      createdAt: new Date().toISOString()
    };
    this.jobs.unshift(job);
    if (this.jobs.length > this.maxJobs) this.jobs.length = this.maxJobs;
    return job;
  }

  markPrinted(jobId) {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) return null;
    job.attempts += 1;
    job.status = 'printed';
    job.lastError = '';
    return job;
  }

  markFailed(jobId, reason) {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) return null;
    job.attempts += 1;
    job.status = 'failed';
    job.lastError = String(reason || 'Printer unavailable');
    return job;
  }

  getAll() {
    return this.jobs;
  }
}
