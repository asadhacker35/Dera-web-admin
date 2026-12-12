import type {OrderRecord, PrintJob, ReceiptSectionKey, ReceiptTemplateConfig, RestaurantSettings} from '../types';
import {formatKarachiTime, formatPkr} from './format';

export const DEFAULT_RECEIPT_TEMPLATE: ReceiptTemplateConfig = {
  headerTitle: 'DERA SHANWARI',
  headerUrduName: 'دیره شنوار',
  headerSubtitle: 'Restaurant & Fast Food',
  headerPhone: '',
  topBannerText: 'Bismillah-ir-Rahman-ir-Rahim',
  kitchenHeaderTitle: 'KITCHEN TOKEN / PARCHI',
  preItemsNote: '',
  postTotalNote: '',
  footerText: 'Thank you for dining with Dera Shanwari!',
  urduGreeting: 'خوش آمدید - شکریہ',
  showBrandHeader: true,
  showAddress: true,
  showPhone: true,
  showOrderNumber: true,
  showOrderType: true,
  showChannel: true,
  showTableAndGuests: true,
  showDateTime: true,
  showCustomerName: true,
  showCustomerPhone: true,
  showCustomerAddress: true,
  showItemNotes: true,
  showItemModifiers: true,
  showItemPricesOnCustomer: true,
  showItemPricesOnKitchen: false,
  showSubtotalBreakdown: true,
  showPaymentMethod: true,
  showRiderDetails: true,
  showUrduGreeting: false,
  showTopBanner: false,
  showPreItemsNote: false,
  showPostTotalNote: false,
  showFooter: true,
  printKitchenBeforeCustomer: true,
  sectionOrder: [
    'topBanner',
    'orderMeta',
    'customerInfo',
    'items',
    'totals',
    'paymentInfo',
    'riderInfo',
    'bottomNote',
  ],
};

export function mergeReceiptTemplate(settings: RestaurantSettings): ReceiptTemplateConfig {
  return {
    ...DEFAULT_RECEIPT_TEMPLATE,
    headerTitle: settings.name ? settings.name.toUpperCase() : DEFAULT_RECEIPT_TEMPLATE.headerTitle,
    headerUrduName: settings.urduName || DEFAULT_RECEIPT_TEMPLATE.headerUrduName,
    headerSubtitle: settings.descriptor || DEFAULT_RECEIPT_TEMPLATE.headerSubtitle,
    headerPhone: settings.phone || settings.officialWhatsApp || '',
    footerText: settings.receiptFooter || DEFAULT_RECEIPT_TEMPLATE.footerText,
    ...(settings.receiptTemplate || {}),
    sectionOrder:
      settings.receiptTemplate?.sectionOrder && settings.receiptTemplate.sectionOrder.length > 0
        ? settings.receiptTemplate.sectionOrder
        : DEFAULT_RECEIPT_TEMPLATE.sectionOrder,
  };
}

export function formatReceiptText(
  order: OrderRecord,
  settings: RestaurantSettings,
  jobType: PrintJob['jobType'],
  isDuplicate = false,
): string {
  const tpl = mergeReceiptTemplate(settings);
  const width = settings.printerPaperWidth === '58mm' ? 32 : 46;
  const line = '-'.repeat(width);
  const center = (text: string) => {
    const clean = text.slice(0, width);
    const pad = Math.max(0, Math.floor((width - clean.length) / 2));
    return ' '.repeat(pad) + clean;
  };
  const row = (left: string, right: string) => {
    const maxL = Math.max(4, width - right.length - 1);
    const l = left.slice(0, maxL);
    const gap = Math.max(1, width - l.length - right.length);
    return l + ' '.repeat(gap) + right;
  };

  const isKitchen = jobType === 'kitchen_ticket';
  const out: string[] = [];

  if (tpl.showBrandHeader) {
    if (tpl.headerTitle) out.push(center(tpl.headerTitle.toUpperCase()));
    if (tpl.headerSubtitle && !isKitchen) out.push(center(tpl.headerSubtitle));
    if (tpl.headerUrduName && !isKitchen) out.push(center(tpl.headerUrduName));
  }
  if (tpl.showAddress && settings.address && !isKitchen) {
    out.push(center(settings.address));
  }
  const phoneToShow = tpl.headerPhone || settings.phone || settings.officialWhatsApp;
  if (tpl.showPhone && phoneToShow) {
    out.push(center(`Tel: ${phoneToShow}`));
  }

  out.push(line);
  if (isDuplicate || jobType === 'duplicate_receipt') {
    out.push(center('*** DUPLICATE COPY ***'));
    out.push(line);
  }
  out.push(center(isKitchen ? tpl.kitchenHeaderTitle || 'KITCHEN TICKET / TOKEN' : 'CUSTOMER RECEIPT'));
  out.push(line);

  const renderSection = (section: ReceiptSectionKey) => {
    if (section === 'topBanner') {
      if (!isKitchen && tpl.showTopBanner && tpl.topBannerText.trim()) {
        out.push(center(tpl.topBannerText.trim()));
        out.push(line);
      }
      return;
    }

    if (section === 'orderMeta') {
      const metaLines: string[] = [];
      if (tpl.showOrderNumber && tpl.showOrderType) {
        metaLines.push(row(`Order: ${order.orderNumber}`, order.orderType.toUpperCase()));
      } else if (tpl.showOrderNumber) {
        metaLines.push(`Order: ${order.orderNumber}`);
      } else if (tpl.showOrderType) {
        metaLines.push(`Type:  ${order.orderType.toUpperCase()}`);
      }
      if (tpl.showChannel) {
        metaLines.push(`Channel: ${order.channel.replace('_', ' ').toUpperCase()}`);
      }
      if (tpl.showDateTime) {
        metaLines.push(`Time:  ${formatKarachiTime(order.createdAt)}`);
      }
      if (tpl.showTableAndGuests && (order.tableLabel || order.guestCount)) {
        const tbl = order.tableLabel || 'Table';
        const g = order.guestCount ? ` · ${order.guestCount} Guests` : '';
        metaLines.push(`Table: ${tbl}${g}`);
      }
      if (metaLines.length > 0) {
        out.push(...metaLines);
        out.push(line);
      }
      return;
    }

    if (section === 'customerInfo') {
      const custLines: string[] = [];
      if (tpl.showCustomerName && order.customerName) {
        custLines.push(`Customer: ${order.customerName}`);
      }
      if (tpl.showCustomerPhone && order.customerPhone) {
        custLines.push(`Phone:    ${order.customerPhone}`);
      }
      if (tpl.showCustomerAddress && order.deliveryAddress) {
        custLines.push(`Address:  ${order.deliveryAddress}`);
      }
      if (tpl.showCustomerAddress && order.deliveryInstructions) {
        custLines.push(`Note:     ${order.deliveryInstructions}`);
      }
      if (custLines.length > 0) {
        out.push(...custLines);
        out.push(line);
      }
      return;
    }

    if (section === 'items') {
      if (tpl.showPreItemsNote && tpl.preItemsNote.trim()) {
        out.push(center(tpl.preItemsNote.trim()));
      }
      const showPrice = isKitchen ? tpl.showItemPricesOnKitchen : tpl.showItemPricesOnCustomer;
      for (const item of order.items || []) {
        if (showPrice) {
          out.push(row(`${item.quantity}x ${item.name}`, formatPkr(item.lineTotalPkr)));
        } else {
          out.push(`${item.quantity}x ${item.name}`);
        }
        if (tpl.showItemModifiers && item.modifiers?.length) {
          out.push(`   + ${item.modifiers.map((m) => m.name).join(', ')}`);
        }
        if (tpl.showItemNotes && item.note) {
          out.push(`   * ${item.note}`);
        }
      }
      if (order.notes) {
        out.push(`ORDER NOTE: ${order.notes}`);
      }
      out.push(line);
      return;
    }

    if (section === 'totals') {
      if (isKitchen) return;
      if (tpl.showSubtotalBreakdown) {
        out.push(row('Subtotal', formatPkr(order.subtotalPkr)));
        if (order.discountPkr > 0) out.push(row('Discount', `-${formatPkr(order.discountPkr)}`));
        if (order.taxPkr > 0) out.push(row('Tax', formatPkr(order.taxPkr)));
        if (order.deliveryFeePkr > 0) out.push(row('Delivery Fee', formatPkr(order.deliveryFeePkr)));
        if (order.extraChargesPkr > 0) out.push(row('Extra Charges', formatPkr(order.extraChargesPkr)));
        out.push(line);
      }
      out.push(row('TOTAL', formatPkr(order.totalPkr)));
      out.push(line);
      return;
    }

    if (section === 'paymentInfo') {
      if (isKitchen || !tpl.showPaymentMethod) return;
      out.push(row('Payment', `${order.paymentMethod} (${order.paymentStatus})`));
      if (order.transactionId) {
        out.push(`TID: ${order.transactionId}`);
      }
      out.push(line);
      return;
    }

    if (section === 'riderInfo') {
      if (!tpl.showRiderDetails || (!order.riderName && !order.riderPhone)) return;
      out.push(`Rider: ${order.riderName || ''}${order.riderPhone ? ` (${order.riderPhone})` : ''}`.trim());
      out.push(line);
      return;
    }

    if (section === 'bottomNote') {
      if (tpl.showPostTotalNote && tpl.postTotalNote.trim()) {
        out.push(center(tpl.postTotalNote.trim()));
      }
      if (!isKitchen && tpl.showUrduGreeting && tpl.urduGreeting.trim()) {
        out.push(center(tpl.urduGreeting.trim()));
      }
      if (!isKitchen && tpl.showFooter && (tpl.footerText || settings.receiptFooter)) {
        out.push(center((tpl.footerText || settings.receiptFooter).trim()));
      }
    }
  };

  for (const section of tpl.sectionOrder) {
    renderSection(section);
  }

  return out.join('\n');
}

export async function checkLocalPrintBridge(bridgeUrl: string): Promise<{online: boolean; printer?: string; error?: string}> {
  if (!bridgeUrl) return {online: false, error: 'Bridge URL not set'};
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const res = await fetch(`${bridgeUrl.replace(/\/$/, '')}/status`, {signal: controller.signal});
    clearTimeout(timer);
    if (!res.ok) return {online: false, error: `HTTP ${res.status}`};
    const data = (await res.json()) as {ok?: boolean; printer?: string};
    return {online: Boolean(data.ok), printer: data.printer};
  } catch (err) {
    return {online: false, error: err instanceof Error ? err.message : 'Unreachable'};
  }
}

export async function sendToLocalPrintBridge(
  bridgeUrl: string,
  jobId: string,
  text: string,
): Promise<{ok: boolean; error?: string}> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${bridgeUrl.replace(/\/$/, '')}/print`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({jobId, text}),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const data = (await res.json()) as {ok?: boolean; error?: string};
    return {ok: Boolean(res.ok && data.ok), error: data.error};
  } catch (err) {
    return {ok: false, error: err instanceof Error ? err.message : 'Local bridge unreachable'};
  }
}

export function triggerSystemPrintWindow(receiptText: string, paperWidth: '58mm' | '80mm', title: string) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return false;
  }

  const html = doc.createElement('html');
  const head = doc.createElement('head');
  const titleEl = doc.createElement('title');
  titleEl.textContent = title;
  const style = doc.createElement('style');
  style.textContent = `@page { margin: 4mm; size: ${paperWidth} auto; } body { font-family: 'Courier New', monospace; font-size: ${paperWidth === '58mm' ? '11px' : '12px'}; width: ${paperWidth}; margin: 0 auto; color: #000; } pre { white-space: pre-wrap; word-break: break-word; margin: 0; line-height: 1.35; }`;
  head.appendChild(titleEl);
  head.appendChild(style);

  const body = doc.createElement('body');
  const pre = doc.createElement('pre');
  pre.textContent = receiptText;
  body.appendChild(pre);

  html.appendChild(head);
  html.appendChild(body);
  doc.open();
  doc.appendChild(html);
  doc.close();

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  };

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  }, 50);
  return true;
}

interface SerialPortLike {
  open: (options: {baudRate: number}) => Promise<void>;
  close: () => Promise<void>;
  writable?: WritableStream<Uint8Array> | null;
  getInfo?: () => {usbVendorId?: number; usbProductId?: number};
}

let activeSerialPort: SerialPortLike | null = null;
let activeSerialName: string | null = null;

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function getSerialPrinterStatus(): {connected: boolean; name: string | null; supported: boolean} {
  return {
    connected: Boolean(activeSerialPort && activeSerialPort.writable),
    name: activeSerialName,
    supported: isWebSerialSupported(),
  };
}

export async function connectSerialPrinter(baudRate = 9600): Promise<{ok: boolean; name?: string; error?: string}> {
  if (!isWebSerialSupported()) {
    return {ok: false, error: 'Direct USB/Serial printing requires Chrome/Edge on desktop or Android.'};
  }
  try {
    const serialApi = (navigator as unknown as {serial: {requestPort: () => Promise<SerialPortLike>}}).serial;
    const port = await serialApi.requestPort();
    await port.open({baudRate});
    activeSerialPort = port;
    const info = port.getInfo?.();
    activeSerialName = info?.usbVendorId
      ? `USB Thermal (${info.usbVendorId.toString(16).toUpperCase()})`
      : 'Connected Thermal Printer';
    return {ok: true, name: activeSerialName};
  } catch (err) {
    return {ok: false, error: err instanceof Error ? err.message : 'Printer pairing cancelled'};
  }
}

export async function disconnectSerialPrinter(): Promise<void> {
  try {
    if (activeSerialPort) {
      await activeSerialPort.close();
    }
  } catch {
    // ignore close errors
  } finally {
    activeSerialPort = null;
    activeSerialName = null;
  }
}

export async function sendToSerialPrinter(text: string): Promise<{ok: boolean; error?: string}> {
  if (!activeSerialPort || !activeSerialPort.writable) {
    return {ok: false, error: 'No direct thermal printer connected'};
  }
  try {
    const writer = activeSerialPort.writable.getWriter();
    const encoder = new TextEncoder();
    // ESC/POS init + receipt text + 4 blank lines + partial paper cut
    const initBytes = new Uint8Array([0x1b, 0x40]);
    const bodyBytes = encoder.encode(`${text}\n\n\n\n`);
    const cutBytes = new Uint8Array([0x1d, 0x56, 0x42, 0x00]);
    const packet = new Uint8Array(initBytes.length + bodyBytes.length + cutBytes.length);
    packet.set(initBytes, 0);
    packet.set(bodyBytes, initBytes.length);
    packet.set(cutBytes, initBytes.length + bodyBytes.length);
    await writer.write(packet);
    writer.releaseLock();
    return {ok: true};
  } catch (err) {
    activeSerialPort = null;
    activeSerialName = null;
    return {ok: false, error: err instanceof Error ? err.message : 'Serial write error'};
  }
}

