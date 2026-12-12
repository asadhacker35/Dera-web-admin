import React, {useMemo, useState} from 'react';
import {BarChart3, Bot, Download, FileText, Send, Utensils} from 'lucide-react';
import {auth} from '../firebase';
import {useAdminData} from '../context/AdminDataContext';
import {safeApiJsonFetch} from '../lib/apiClient';
import {computeCashDrawerSummary, resolveOpeningCashPkr} from '../lib/businessDay';
import {formatPkr, getKarachiDateKey} from '../lib/format';
import {computeTablePeriodStats, exportCsvFile, generateOperationsPdfReport} from '../lib/reports';

export const ReportsView: React.FC = () => {
  const {orders, expenses, attendance, inventoryItems, stockMovements, menuItems, tables, settings, cashSessions} = useAdminData();
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const todayKey = getKarachiDateKey();
  const cutoffKey = useMemo(() => {
    const now = new Date();
    const days = period === 'daily' ? 0 : period === 'weekly' ? 6 : 29;
    return getKarachiDateKey(new Date(now.getTime() - days * 86_400_000));
  }, [period]);

  const periodOrders = useMemo(
    () =>
      orders.filter((o) => {
        const dk = getKarachiDateKey(o.createdAt ?? '');
        return Boolean(dk) && dk >= cutoffKey && dk <= todayKey;
      }),
    [orders, cutoffKey, todayKey],
  );

  const periodExpenses = useMemo(
    () => expenses.filter((e) => e.dateKey >= cutoffKey && e.dateKey <= todayKey),
    [expenses, cutoffKey, todayKey],
  );

  const periodAttendance = useMemo(
    () => attendance.filter((a) => a.dateKey >= cutoffKey && a.dateKey <= todayKey),
    [attendance, cutoffKey, todayKey],
  );

  const tableStats = useMemo(
    () => computeTablePeriodStats(tables, orders, cutoffKey, todayKey),
    [tables, orders, cutoffKey, todayKey],
  );

  const estimatedCogsPkr = useMemo(() => {
    const valid = periodOrders.filter((o) => o.status !== 'cancelled');
    if (valid.length === 0) return null;
    const costMap = new Map(menuItems.map((m) => [m.id, m.costPricePkr]));
    let total = 0;
    for (const o of valid) {
      for (const li of o.items) {
        const c = costMap.get(li.itemId);
        if (typeof c !== 'number') return null;
        total += c * li.quantity;
      }
    }
    return total;
  }, [periodOrders, menuItems]);

  const channelSummary = useMemo(() => {
    const valid = periodOrders.filter((o) => o.status !== 'cancelled');
    return (['pos_walkin', 'whatsapp', 'customer_web', 'phone_call'] as const).map((ch) => {
      const list = valid.filter((o) => o.channel === ch);
      return {
        channel: ch,
        count: list.length,
        totalPkr: list.reduce((s, o) => s + o.totalPkr, 0),
      };
    });
  }, [periodOrders]);

  const handleDownloadPdf = () => {
    const cashDrawer = computeCashDrawerSummary({
      orders: periodOrders,
      expenses: periodExpenses,
      openingCashPkr: resolveOpeningCashPkr(settings, cashSessions),
    });
    generateOperationsPdfReport({
      title: `${period.toUpperCase()} OPERATIONS REPORT`,
      periodLabel: period === 'daily' ? todayKey : `${cutoffKey} to ${todayKey}`,
      settings,
      orders: periodOrders,
      expenses: periodExpenses,
      attendance: periodAttendance,
      inventory: inventoryItems,
      movements: stockMovements,
      estimatedCogsPkr,
      tableStats,
      cashDrawer,
    });
  };

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800">
          {(['daily', 'weekly', 'monthly'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-4 py-2 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                period === p ? 'bg-cyan-400 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              exportCsvFile(
                `dera-orders-${period}.csv`,
                ['OrderNumber', 'Date', 'Channel', 'Type', 'Table', 'Guests', 'Status', 'SubtotalPKR', 'DiscountPKR', 'DeliveryFeePKR', 'TotalPKR', 'Payment'],
                periodOrders.map((o) => [
                  o.orderNumber,
                  o.createdAt,
                  o.channel,
                  o.orderType,
                  o.tableLabel || '',
                  o.guestCount || '',
                  o.status,
                  o.subtotalPkr,
                  o.discountPkr,
                  o.deliveryFeePkr,
                  o.totalPkr,
                  o.paymentMethod,
                ]),
              )
            }
            className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-100 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export Orders CSV</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="px-4 py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>Generate {period.toUpperCase()} PDF Report</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {channelSummary.map((c) => (
          <div key={c.channel} className="glass-panel rounded-2xl p-5 space-y-1">
            <div className="text-xs text-slate-400 font-medium">{c.channel}</div>
            <div className="text-xl font-bold text-white tabular-nums">{formatPkr(c.totalPkr)}</div>
            <div className="text-xs text-cyan-300 tabular-nums">{c.count} order(s)</div>
          </div>
        ))}
      </div>

      {/* Table-Wise Guests, Orders & Sales Record */}
      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Utensils className="w-4 h-4 text-cyan-300" />
            <span>
              Table-Wise Guests &amp; Sales History ({period === 'daily' ? todayKey : `${cutoffKey} → ${todayKey}`})
            </span>
          </h3>
          <span className="text-xs text-slate-400 tabular-nums">
            Total Table Guests: {tableStats.reduce((s, t) => s + t.guestsCount, 0)} · Table Orders:{' '}
            {tableStats.reduce((s, t) => s + t.ordersCount, 0)}
          </span>
        </div>

        {tableStats.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">No dining tables configured yet.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
            {tableStats.map((tb) => (
              <div key={tb.tableId} className="clay-card rounded-xl p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">{tb.tableLabel}</span>
                  <span className="text-[11px] text-slate-400">{tb.floorName}</span>
                </div>
                <div className="text-cyan-300 font-mono font-bold tabular-nums">{formatPkr(tb.salesPkr)}</div>
                <div className="text-[11px] text-slate-300 tabular-nums">
                  {tb.guestsCount} guests · {tb.ordersCount} orders
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="glass-panel rounded-2xl p-5 space-y-2 text-xs text-slate-300">
        <div className="font-bold text-white flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-cyan-300" />
          <span>Profit &amp; Formula Transparency (Asia/Karachi)</span>
        </div>
        <p>
          <strong>Gross Item Sales:</strong> Sum of line subtotals excluding cancelled orders ={' '}
          <span className="font-mono text-white">
            {formatPkr(periodOrders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.subtotalPkr, 0))}
          </span>
        </p>
        <p>
          <strong>Expenses ({periodExpenses.length} entries):</strong>{' '}
          <span className="font-mono text-amber-300">
            {formatPkr(periodExpenses.reduce((s, e) => s + e.amountPkr, 0))}
          </span>
        </p>
        <p className="text-slate-400">
          {estimatedCogsPkr === null
            ? 'Profit Warning: One or more sold dishes do not have a cost price configured in Menu Management. Sales are never mislabeled as profit.'
            : `Known COGS: ${formatPkr(estimatedCogsPkr)} · Net Profit = Net Sales - Expenses - Known COGS.`}
        </p>
      </div>
    </div>
  );
};

export const AiManagerView: React.FC = () => {
  const {
    user,
    orders,
    expenses,
    inventoryItems,
    stockMovements,
    staff,
    attendance,
    riders,
    menuItems,
    tables,
    settings,
    safeSetDoc,
    pushToast,
  } = useAdminData();

  const [ownerInstructions, setOwnerInstructions] = useState(
    'Dera Shanwari Restaurant and Fast Food. Answer concisely using exact PKR figures, per-table guest counts, and Asia/Karachi dates.',
  );
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<{role: 'user' | 'model'; text: string}[]>([]);

  const todayKey = getKarachiDateKey();
  const weekCutoffKey = useMemo(
    () => getKarachiDateKey(new Date(Date.now() - 6 * 86_400_000)),
    [],
  );

  const todayTableStats = useMemo(
    () => computeTablePeriodStats(tables, orders, todayKey, todayKey),
    [tables, orders, todayKey],
  );
  const weekTableStats = useMemo(
    () => computeTablePeriodStats(tables, orders, weekCutoffKey, todayKey),
    [tables, orders, weekCutoffKey, todayKey],
  );

  const exportQuickPdf = (mode: 'daily' | 'weekly') => {
    const startKey = mode === 'daily' ? todayKey : weekCutoffKey;
    const filteredOrders = orders.filter((o) => {
      const dk = getKarachiDateKey(o.createdAt ?? '');
      return Boolean(dk) && dk >= startKey && dk <= todayKey;
    });
    const filteredExpenses = expenses.filter((e) => e.dateKey >= startKey && e.dateKey <= todayKey);
    const filteredAttendance = attendance.filter((a) => a.dateKey >= startKey && a.dateKey <= todayKey);

    const valid = filteredOrders.filter((o) => o.status !== 'cancelled');
    const costMap = new Map(menuItems.map((m) => [m.id, m.costPricePkr]));
    let cogs: number | null = valid.length > 0 ? 0 : null;
    if (cogs !== null) {
      for (const o of valid) {
        for (const li of o.items) {
          const c = costMap.get(li.itemId);
          if (typeof c !== 'number') {
            cogs = null;
            break;
          }
          cogs += c * li.quantity;
        }
        if (cogs === null) break;
      }
    }

    generateOperationsPdfReport({
      title: mode === 'daily' ? 'DAILY OPERATIONS & TABLE REPORT' : 'WEEKLY OPERATIONS & TABLE REPORT',
      periodLabel: mode === 'daily' ? todayKey : `${weekCutoffKey} to ${todayKey}`,
      settings,
      orders: filteredOrders,
      expenses: filteredExpenses,
      attendance: filteredAttendance,
      inventory: inventoryItems,
      movements: stockMovements,
      estimatedCogsPkr: cogs,
      tableStats: mode === 'daily' ? todayTableStats : weekTableStats,
    });
    pushToast('success', `${mode === 'daily' ? 'Daily' : 'Weekly'} PDF report downloaded.`);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const prompt = input.trim();
    setInput('');
    const nextHistory = [...messages, {role: 'user' as const, text: prompt}];
    setMessages(nextHistory);
    setLoading(true);

    try {
      const token = await auth.currentUser?.getIdToken();
      const validOrders = orders.filter((o) => o.status !== 'cancelled');
      const todayOrders = validOrders.filter((o) => getKarachiDateKey(o.createdAt ?? '') === todayKey);
      const weekOrders = validOrders.filter((o) => {
        const dk = getKarachiDateKey(o.createdAt ?? '');
        return Boolean(dk) && dk >= weekCutoffKey && dk <= todayKey;
      });
      const weekExpenses = expenses.filter((e) => e.dateKey >= weekCutoffKey && e.dateKey <= todayKey);

      const contextSnapshot = {
        timezone: 'Asia/Karachi',
        todayKey,
        weekRange: `${weekCutoffKey} to ${todayKey}`,
        totals: {
          allOrdersCount: orders.length,
          todayOrdersCount: todayOrders.length,
          todayNetSalesPkr: todayOrders.reduce((s, o) => s + o.totalPkr, 0),
          todayGuestsServed: todayTableStats.reduce((s, t) => s + t.guestsCount, 0),
          pendingOrdersCount: orders.filter((o) => o.status === 'pending' || o.status === 'preparing').length,
          totalExpensesCount: expenses.length,
          todayExpensesPkr: expenses.filter((e) => e.dateKey === todayKey).reduce((s, e) => s + e.amountPkr, 0),
          menuItemsCount: menuItems.length,
          lowStockItems: inventoryItems
            .filter((i) => i.currentStock <= i.minThreshold)
            .map((i) => ({name: i.name, current: i.currentStock, min: i.minThreshold, unit: i.unit})),
          staffCount: staff.length,
          todayAttendance: attendance.filter((a) => a.dateKey === todayKey),
          onlineRidersCount: riders.filter((r) => r.isOnline).length,
        },
        weeklySummary: {
          ordersCount: weekOrders.length,
          netSalesPkr: weekOrders.reduce((s, o) => s + o.totalPkr, 0),
          expensesPkr: weekExpenses.reduce((s, e) => s + e.amountPkr, 0),
          totalTableGuests: weekTableStats.reduce((s, t) => s + t.guestsCount, 0),
        },
        tableDailyStats: todayTableStats.map((t) => ({
          table: t.tableLabel,
          floor: t.floorName,
          status: t.status,
          guestsToday: t.guestsCount,
          ordersToday: t.ordersCount,
          salesPkrToday: t.salesPkr,
        })),
        tableWeeklyStats: weekTableStats.map((t) => ({
          table: t.tableLabel,
          guestsThisWeek: t.guestsCount,
          ordersThisWeek: t.ordersCount,
          salesPkrThisWeek: t.salesPkr,
        })),
        recentOrders: orders.slice(0, 20).map((o) => ({
          orderNumber: o.orderNumber,
          channel: o.channel,
          type: o.orderType,
          tableLabel: o.tableLabel,
          guestCount: o.guestCount,
          status: o.status,
          totalPkr: o.totalPkr,
          createdAt: o.createdAt,
        })),
      };

      const result = await safeApiJsonFetch<{reply: string}>('/api/ai/manager', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          prompt,
          ownerInstructions,
          restaurantContext: contextSnapshot,
          history: messages.slice(-6),
        }),
      });
      if (!result.ok || !result.data) {
        throw new Error(result.error || 'AI request failed');
      }

      setMessages((prev) => [...prev, {role: 'model', text: result.data!.reply}]);

      await safeSetDoc('aiActionLogs', `ai_${Date.now()}`, {
        prompt,
        responseSummary: String(result.data.reply).slice(0, 1500),
        actorEmail: user?.email || 'admin',
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'AI Manager error.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Bot className="w-4 h-4 text-cyan-300" />
          <span>AI Manager &amp; Direct PDF Reports</span>
        </h3>
        <p className="text-xs text-slate-400">
          Full live access to daily &amp; weekly orders, per-table guest history, expenses, stock, and staff attendance.
        </p>

        {/* Direct 1-Click Daily & Weekly PDF Reports */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => exportQuickPdf('daily')}
            className="py-2.5 px-3 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Daily PDF</span>
          </button>
          <button
            type="button"
            onClick={() => exportQuickPdf('weekly')}
            className="py-2.5 px-3 rounded-xl bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Weekly PDF</span>
          </button>
        </div>

        <textarea
          rows={4}
          value={ownerInstructions}
          onChange={(e) => setOwnerInstructions(e.target.value)}
          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
        />
        <div className="space-y-1.5">
          {[
            "Give me today's table-by-table guests, orders & sales report.",
            "Summarize this week's sales, expenses, and top tables.",
            'Which raw materials are currently low on stock?',
            'Summarize today staff attendance including half-days.',
          ].map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setInput(q)}
              className="w-full text-left px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs text-cyan-200 cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      <div className="lg:col-span-2 glass-panel rounded-2xl p-5 flex flex-col h-[560px]">
        <div className="flex-1 overflow-y-auto space-y-3 pe-1">
          {messages.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400 text-center px-6">
              Ask the AI Restaurant Manager about today&apos;s or weekly sales, per-table guest counts, low stock, attendance, or click Daily/Weekly PDF on the left.
            </div>
          ) : (
            messages.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-2xl p-3.5 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-cyan-400/15 border border-cyan-400/30 text-white ms-10'
                    : 'clay-card text-slate-200 me-10'
                }`}
              >
                {m.text}
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSend} className="pt-3 mt-3 border-t border-slate-800 flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about daily/weekly reports, table history, stock, or staff..."
            className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{loading ? 'Analyzing...' : 'Ask'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
