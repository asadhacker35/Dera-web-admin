import {jsPDF} from 'jspdf';
import type {
  AttendanceRecord,
  DailyReportRecord,
  DiningTable,
  ExpenseRecord,
  InventoryItem,
  OrderRecord,
  RestaurantSettings,
  StockMovement,
} from '../types';
import {formatKarachiTime, formatPkr, getKarachiDateKey} from './format';

export interface TablePeriodStat {
  tableId: string;
  tableNumber: string;
  tableLabel: string;
  floorName: string;
  seats: number;
  status: DiningTable['status'];
  ordersCount: number;
  guestsCount: number;
  salesPkr: number;
  lastOrderAt?: string;
  orders: OrderRecord[];
}

export function computeTablePeriodStats(
  tables: DiningTable[],
  orders: OrderRecord[],
  startKey: string,
  endKey: string,
): TablePeriodStat[] {
  const statsMap = new Map<string, TablePeriodStat>();

  for (const tb of tables) {
    statsMap.set(tb.id, {
      tableId: tb.id,
      tableNumber: tb.number,
      tableLabel: `Table ${tb.number}`,
      floorName: tb.floorName || 'Hall',
      seats: tb.seats || 4,
      status: tb.status,
      ordersCount: 0,
      guestsCount: 0,
      salesPkr: 0,
      orders: [],
    });
  }

  for (const o of orders) {
    if (o.status === 'cancelled') continue;
    const dk = getKarachiDateKey(o.createdAt ?? '');
    if (!dk || dk < startKey || dk > endKey) continue;

    let targetStat = o.tableId ? statsMap.get(o.tableId) : undefined;
    if (!targetStat && o.tableLabel) {
      const normalized = o.tableLabel.toLowerCase().replace(/[^a-z0-9]/g, '');
      for (const s of statsMap.values()) {
        if (`table${s.tableNumber.toLowerCase()}` === normalized) {
          targetStat = s;
          break;
        }
      }
    }

    if (!targetStat && o.orderType === 'dine_in' && (o.tableId || o.tableLabel)) {
      const id = o.tableId || o.tableLabel || 'unknown_table';
      targetStat = {
        tableId: id,
        tableNumber: (o.tableLabel || id).replace(/^table\s*/i, ''),
        tableLabel: o.tableLabel || id,
        floorName: 'Hall',
        seats: 4,
        status: 'free',
        ordersCount: 0,
        guestsCount: 0,
        salesPkr: 0,
        orders: [],
      };
      statsMap.set(id, targetStat);
    }

    if (targetStat) {
      targetStat.ordersCount += 1;
      targetStat.guestsCount += o.guestCount && o.guestCount > 0 ? o.guestCount : 1;
      targetStat.salesPkr += o.totalPkr || 0;
      targetStat.orders.push(o);
      if (!targetStat.lastOrderAt || (o.createdAt || '') > targetStat.lastOrderAt) {
        targetStat.lastOrderAt = o.createdAt;
      }
    }
  }

  return Array.from(statsMap.values()).sort((a, b) =>
    a.tableNumber.localeCompare(b.tableNumber, undefined, {numeric: true}),
  );
}

export function exportCsvFile(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function generateOperationsPdfReport(params: {
  title: string;
  periodLabel: string;
  settings: RestaurantSettings;
  orders: OrderRecord[];
  expenses: ExpenseRecord[];
  attendance: AttendanceRecord[];
  inventory: InventoryItem[];
  movements: StockMovement[];
  estimatedCogsPkr: number | null;
  tableStats?: TablePeriodStat[];
  cashDrawer?: {
    openingCashPkr: number;
    cashSalesPkr: number;
    digitalSalesPkr: number;
    cashOutExpensesPkr: number;
    expectedCashInDrawerPkr: number;
  };
  fileName?: string;
}) {
  const {
    title,
    periodLabel,
    settings,
    orders,
    expenses,
    attendance,
    inventory,
    movements,
    estimatedCogsPkr,
    tableStats,
    cashDrawer,
    fileName,
  } = params;
  const doc = new jsPDF();
  let y = 16;

  const line = (text: string, size = 10, bold = false) => {
    if (y > 276) {
      doc.addPage();
      y = 16;
    }
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.text(text, 14, y);
    y += size * 0.55 + 2;
  };

  line(`${settings.name} — ${title}`, 15, true);
  line(`Period: ${periodLabel} · Timezone: Asia/Karachi · Generated: ${formatKarachiTime(new Date().toISOString())}`, 9);
  y += 3;

  const validOrders = orders.filter((o) => o.status !== 'cancelled');
  const grossSales = validOrders.reduce((s, o) => s + o.subtotalPkr, 0);
  const discounts = validOrders.reduce((s, o) => s + o.discountPkr, 0);
  const deliveryFees = validOrders.reduce((s, o) => s + o.deliveryFeePkr, 0);
  const netSales = validOrders.reduce((s, o) => s + o.totalPkr, 0);
  const totalExpenses = expenses.reduce((s, e) => s + e.amountPkr, 0);
  const totalGuests = validOrders
    .filter((o) => o.orderType === 'dine_in')
    .reduce((s, o) => s + (o.guestCount && o.guestCount > 0 ? o.guestCount : 1), 0);

  line('1. Sales, Guests & Financial Summary (Cancelled Excluded)', 12, true);
  line(`Valid Orders: ${validOrders.length} (Cancelled Auto-Excluded: ${orders.length - validOrders.length}) | Dine-In Guests: ${totalGuests}`);
  line(`Gross Item Sales: ${formatPkr(grossSales)} | Discounts: ${formatPkr(discounts)} | Delivery Fees: ${formatPkr(deliveryFees)}`);
  line(`Net Collected/Billed Sales: ${formatPkr(netSales)}`);
  line(`Total Recorded Expenses: ${formatPkr(totalExpenses)}`);
  if (estimatedCogsPkr !== null) {
    const netProfit = netSales - totalExpenses - estimatedCogsPkr;
    line(`Known Menu Cost (COGS): ${formatPkr(estimatedCogsPkr)} | Est. Net Profit: ${formatPkr(netProfit)}`);
  } else {
    line('Profit Note: Cost price is missing on one or more menu items; sales are not labeled as profit.');
  }

  if (cashDrawer) {
    y += 3;
    line('2. Cash Drawer (Daraj) & Payment Breakdown', 12, true);
    line(`Opening Cash in Drawer (Float): ${formatPkr(cashDrawer.openingCashPkr)}`);
    line(`Cash Sales (+): ${formatPkr(cashDrawer.cashSalesPkr)} | Online/Digital Sales (EasyPaisa/JazzCash/Card): ${formatPkr(cashDrawer.digitalSalesPkr)}`);
    line(`Cash Out / Drawer Expenses (-): ${formatPkr(cashDrawer.cashOutExpensesPkr)}`);
    line(`TOTAL CASH IN DRAWER (DARAJ): ${formatPkr(cashDrawer.expectedCashInDrawerPkr)}`, 11, true);
  }

  y += 3;
  line(`${cashDrawer ? '3' : '2'}. Channel & Order Type Breakdown`, 12, true);
  const channels = ['pos_walkin', 'whatsapp', 'customer_web', 'phone_call'] as const;
  for (const ch of channels) {
    const chOrders = validOrders.filter((o) => o.channel === ch);
    const sum = chOrders.reduce((s, o) => s + o.totalPkr, 0);
    line(`- ${ch}: ${chOrders.length} orders · ${formatPkr(sum)}`);
  }
  const orderTypes = ['dine_in', 'takeaway', 'delivery'] as const;
  for (const ot of orderTypes) {
    const otOrders = validOrders.filter((o) => o.orderType === ot);
    line(`- ${ot.toUpperCase()}: ${otOrders.length} orders · ${formatPkr(otOrders.reduce((s, o) => s + o.totalPkr, 0))}`);
  }

  if (tableStats && tableStats.length > 0) {
    y += 3;
    line(`${cashDrawer ? '4' : '3'}. Table-Wise Guests, Orders & Sales History`, 12, true);
    for (const tb of tableStats) {
      line(
        `- ${tb.tableLabel} (${tb.floorName}): ${tb.guestsCount} guests · ${tb.ordersCount} order(s) · ${formatPkr(tb.salesPkr)}`,
      );
    }
  }

  y += 3;
  line(`${cashDrawer ? '5' : '4'}. Top Dishes Sold in Period`, 12, true);
  const dishTotals = new Map<string, {name: string; qty: number; rev: number}>();
  for (const o of validOrders) {
    for (const li of o.items) {
      const prev = dishTotals.get(li.name) || {name: li.name, qty: 0, rev: 0};
      prev.qty += li.quantity;
      prev.rev += li.lineTotalPkr;
      dishTotals.set(li.name, prev);
    }
  }
  const topDishes = Array.from(dishTotals.values())
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 12);
  if (topDishes.length === 0) {
    line('- No dish sales recorded in this period.');
  } else {
    for (const d of topDishes) {
      line(`- ${d.name}: ${d.qty} sold · ${formatPkr(d.rev)}`);
    }
  }

  y += 3;
  line(`${cashDrawer ? '6' : '5'}. Staff Attendance Summary`, 12, true);
  const present = attendance.filter((a) => a.status === 'present').length;
  const halfDay = attendance.filter((a) => a.status === 'half_day').length;
  const late = attendance.filter((a) => a.status === 'late').length;
  const absent = attendance.filter((a) => a.status === 'absent').length;
  line(`Records: ${attendance.length} (Present: ${present}, Late: ${late}, Half-day: ${halfDay}, Absent: ${absent})`);

  y += 3;
  line(`${cashDrawer ? '7' : '6'}. Inventory & Daily Stock Updates`, 12, true);
  const lowStock = inventory.filter((i) => i.currentStock <= i.minThreshold);
  line(`Tracked Ingredients: ${inventory.length} | Low Stock Alerts: ${lowStock.length} | Stock Movements in Period: ${movements.length}`);
  for (const low of lowStock.slice(0, 12)) {
    line(`  * LOW: ${low.name} (${low.currentStock} ${low.unit}, min ${low.minThreshold})`);
  }

  doc.save(
    fileName || `dera-shanwari-report-${periodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`,
  );
}

export function downloadDailyReportArchivePdf(report: DailyReportRecord, settings: RestaurantSettings) {
  const doc = new jsPDF();
  let y = 16;

  const line = (text: string, size = 10, bold = false) => {
    if (y > 276) {
      doc.addPage();
      y = 16;
    }
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.text(text, 14, y);
    y += size * 0.55 + 2;
  };

  line(`${settings.name} — DAILY CLOSING REPORT`, 15, true);
  line(`Business Cycle: ${report.businessDateLabel} (Closing: ${report.closingTimeLabel})`, 9);
  line(`Saved At: ${formatKarachiTime(report.createdAt)} · Mode: ${report.triggerMode === 'auto_closing' ? 'Automatic Closing' : 'Manual Close'}`, 9);
  y += 3;

  line('1. Daily Sales & Orders Summary (Cancelled Excluded)', 12, true);
  line(`Total Completed/Valid Orders: ${report.totalOrders} | Excluded Cancelled Orders: ${report.cancelledOrdersCount}`);
  line(`Dine-In Guests Served: ${report.dineInGuests}`);
  line(`Gross Item Sales: ${formatPkr(report.grossSalesPkr)} | Discounts: ${formatPkr(report.discountsPkr)} | Delivery Fees: ${formatPkr(report.deliveryFeesPkr)}`);
  line(`Total Net Sales: ${formatPkr(report.netSalesPkr)}`, 11, true);

  y += 3;
  line('2. Cash Drawer (Daraj) Balance', 12, true);
  line(`Opening Cash Float: ${formatPkr(report.openingCashPkr)}`);
  line(`Cash Sales (+): ${formatPkr(report.cashSalesPkr)} | Online/Digital Sales: ${formatPkr(report.digitalSalesPkr)}`);
  line(`Cash Out / Drawer Expenses (-): ${formatPkr(report.cashOutExpensesPkr)} (Total Expenses: ${formatPkr(report.totalExpensesPkr)})`);
  line(`Total Cash in Drawer (Daraj): ${formatPkr(report.expectedCashInDrawerPkr)}`, 11, true);

  if (report.tableBreakdown.length > 0) {
    y += 3;
    line('3. Table-Wise Activity', 12, true);
    for (const tb of report.tableBreakdown) {
      line(`- ${tb.tableLabel} (${tb.floorName}): ${tb.guestsCount} guests · ${tb.ordersCount} orders · ${formatPkr(tb.salesPkr)}`);
    }
  }

  if (report.topDishes.length > 0) {
    y += 3;
    line('4. Top Dishes Sold', 12, true);
    for (const dish of report.topDishes) {
      line(`- ${dish.name}: ${dish.qty} sold · ${formatPkr(dish.revPkr)}`);
    }
  }

  if (report.ordersSnapshot.length > 0) {
    y += 3;
    line('5. Orders Included in This Daily Report', 12, true);
    for (const ord of report.ordersSnapshot.slice(0, 60)) {
      line(
        `- ${ord.orderNumber} | ${ord.orderType.toUpperCase()} | ${ord.customerName || ord.tableLabel || 'Walk-in'} | ${ord.paymentMethod} | ${formatPkr(ord.totalPkr)}`,
        9,
      );
    }
  }

  doc.save(`dera-shanwari-daily-${report.cycleKey.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`);
}

export function generateReceiptPdf(receiptText: string, orderNumber: string) {
  const doc = new jsPDF({unit: 'mm', format: [80, 180]});
  doc.setFont('courier', 'normal');
  doc.setFontSize(8);
  const lines = receiptText.split('\n');
  let y = 8;
  for (const l of lines) {
    if (y > 172) {
      doc.addPage([80, 180]);
      y = 8;
    }
    doc.text(l, 4, y);
    y += 4;
  }
  doc.save(`receipt-${orderNumber}.pdf`);
}
