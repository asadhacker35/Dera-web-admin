import React, {useMemo, useState} from 'react';
import {Download, Plus, Trash2, Wallet} from 'lucide-react';
import {useAdminData} from '../context/AdminDataContext';
import {formatKarachiTime, formatPkr, getKarachiDateKey} from '../lib/format';
import {exportCsvFile} from '../lib/reports';
import type {CashSession, ExpenseRecord} from '../types';

export const FinanceView: React.FC = () => {
  const {user, expenses, cashSessions, customers, orders, safeSetDoc, safeUpdateDoc, safeDeleteDoc, pushToast} =
    useAdminData();

  const [expCat, setExpCat] = useState('Ingredients / Bazaar');
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expSource, setExpSource] = useState('Cash Drawer');
  const [expDate, setExpDate] = useState(() => getKarachiDateKey());
  const [expNotes, setExpNotes] = useState('');

  const [openingCash, setOpeningCash] = useState('0');
  const [actualClosing, setActualClosing] = useState('');
  const [cashNotes, setCashNotes] = useState('');

  const openSession = useMemo(() => cashSessions.find((c) => c.status === 'open') || null, [cashSessions]);

  const todayKey = getKarachiDateKey();
  const todayCashSales = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'cancelled' && o.paymentMethod === 'Cash' && getKarachiDateKey(o.createdAt ?? '') === todayKey)
        .reduce((s, o) => s + (o.paidPkr || o.totalPkr || 0), 0),
    [orders, todayKey],
  );
  const todayCashExpenses = useMemo(
    () =>
      expenses
        .filter((e) => e.dateKey === todayKey && e.paymentSource === 'Cash Drawer')
        .reduce((s, e) => s + e.amountPkr, 0),
    [expenses, todayKey],
  );

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(expAmount);
    if (!expTitle.trim() || !Number.isFinite(amt) || amt <= 0) {
      pushToast('warning', 'Enter expense title and positive PKR amount.');
      return;
    }
    const id = `exp_${Date.now()}`;
    const record: ExpenseRecord = {
      id,
      category: expCat,
      title: expTitle.trim(),
      amountPkr: Math.round(amt),
      paymentSource: expSource,
      dateKey: expDate,
      notes: expNotes.trim() || undefined,
      actorEmail: user?.email || 'admin',
      createdAt: new Date().toISOString(),
    };
    await safeSetDoc('expenses', id, record as unknown as Record<string, unknown>);
    setExpTitle('');
    setExpAmount('');
    setExpNotes('');
    pushToast('success', 'Expense logged.');
  };

  const handleOpenCashDrawer = async () => {
    if (openSession) return;
    const id = `cash_${Date.now()}`;
    const session: CashSession = {
      id,
      openedBy: user?.email || 'admin',
      openingBalancePkr: Math.max(0, Math.round(Number(openingCash) || 0)),
      cashInPkr: 0,
      cashOutPkr: 0,
      status: 'open',
      openedAt: new Date().toISOString(),
    };
    await safeSetDoc('cashSessions', id, session as unknown as Record<string, unknown>);
    pushToast('success', 'Cash drawer session opened.');
  };

  const handleCloseCashDrawer = async () => {
    if (!openSession) return;
    const actual = Number(actualClosing);
    if (!Number.isFinite(actual) || actual < 0) {
      pushToast('warning', 'Enter counted closing cash balance.');
      return;
    }
    const expected = openSession.openingBalancePkr + todayCashSales - todayCashExpenses;
    const diff = actual - expected;
    await safeUpdateDoc('cashSessions', openSession.id, {
      cashInPkr: todayCashSales,
      cashOutPkr: todayCashExpenses,
      actualClosingPkr: Math.round(actual),
      differencePkr: Math.round(diff),
      status: 'closed',
      notes: cashNotes.trim() || undefined,
      closedAt: new Date().toISOString(),
    });
    setActualClosing('');
    setCashNotes('');
    pushToast('success', `Cash drawer closed. Difference: ${formatPkr(diff)}.`);
  };

  const adjustKhata = async (customerId: string, current: number, delta: number) => {
    await safeUpdateDoc('customers', customerId, {
      khataBalancePkr: current + delta,
      updatedAt: new Date().toISOString(),
    });
    pushToast('success', 'Customer Khata ledger updated.');
  };

  return (
    <div className="space-y-6">
      {/* Cash Drawer & Add Expense */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Wallet className="w-4 h-4 text-cyan-300" />
            <span>Cash Drawer Reconciliation (Today: {todayKey})</span>
          </h3>
          {!openSession ? (
            <div className="space-y-3 text-xs">
              <p className="text-slate-400">Open a cash drawer session at the start of the shift.</p>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={openingCash}
                  onChange={(e) => setOpeningCash(e.target.value)}
                  placeholder="Opening cash PKR"
                  className="flex-1 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
                <button
                  type="button"
                  onClick={handleOpenCashDrawer}
                  className="px-4 py-2.5 rounded-xl bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                >
                  Open Drawer
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="clay-card rounded-xl p-3 space-y-1 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-400">Opening Balance</span>
                  <span className="font-mono text-white">{formatPkr(openSession.openingBalancePkr)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Today Cash Sales (+)</span>
                  <span className="font-mono text-emerald-300">{formatPkr(todayCashSales)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Today Cash Drawer Expenses (-)</span>
                  <span className="font-mono text-rose-300">{formatPkr(todayCashExpenses)}</span>
                </div>
                <div className="flex justify-between font-bold border-t border-slate-800 pt-1.5">
                  <span className="text-white">Expected Cash in Drawer</span>
                  <span className="font-mono text-cyan-300">
                    {formatPkr(openSession.openingBalancePkr + todayCashSales - todayCashExpenses)}
                  </span>
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={actualClosing}
                  onChange={(e) => setActualClosing(e.target.value)}
                  placeholder="Counted closing cash PKR"
                  className="flex-1 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white"
                />
                <button
                  type="button"
                  onClick={handleCloseCashDrawer}
                  className="px-4 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold cursor-pointer"
                >
                  Close &amp; Reconcile
                </button>
              </div>
              <input
                type="text"
                value={cashNotes}
                onChange={(e) => setCashNotes(e.target.value)}
                placeholder="Reconciliation notes (optional)"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              />
            </div>
          )}
        </div>

        <form onSubmit={handleAddExpense} className="glass-panel rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Record Operational Expense</h3>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <select
              value={expCat}
              onChange={(e) => setExpCat(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white"
            >
              <option>Ingredients / Bazaar</option>
              <option>Gas / Electricity / Fuel</option>
              <option>Staff Advance / Meals</option>
              <option>Packaging &amp; Supplies</option>
              <option>Maintenance &amp; Rent</option>
              <option>Other</option>
            </select>
            <select
              value={expSource}
              onChange={(e) => setExpSource(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white"
            >
              <option>Cash Drawer</option>
              <option>Owner Wallet</option>
              <option>Bank / JazzCash / EasyPaisa</option>
            </select>
            <input
              type="text"
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              placeholder="Expense description"
              className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white"
              required
            />
            <input
              type="number"
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              placeholder="Amount PKR"
              className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white"
              required
            />
            <input
              type="date"
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white"
            />
            <input
              type="text"
              value={expNotes}
              onChange={(e) => setExpNotes(e.target.value)}
              placeholder="Notes (optional)"
              className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Save Expense</span>
          </button>
        </form>
      </div>

      {/* Expense Ledger */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Expenses Ledger ({expenses.length})</h3>
          <button
            type="button"
            onClick={() =>
              exportCsvFile(
                'dera-shanwari-expenses.csv',
                ['Date', 'Category', 'Title', 'AmountPKR', 'Source', 'RecordedBy'],
                expenses.map((e) => [e.dateKey, e.category, e.title, e.amountPkr, e.paymentSource, e.actorEmail || '']),
              )
            }
            className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
        {expenses.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">No expenses recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-800 bg-slate-900/60">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Title</th>
                  <th className="py-2.5 px-4">Source</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4 text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {expenses.map((exp) => (
                  <tr key={exp.id}>
                    <td className="py-2.5 px-4 font-mono text-slate-300">{exp.dateKey}</td>
                    <td className="py-2.5 px-4 text-slate-300">{exp.category}</td>
                    <td className="py-2.5 px-4 font-semibold text-white">{exp.title}</td>
                    <td className="py-2.5 px-4 text-slate-400">{exp.paymentSource}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-300 font-bold">
                      {formatPkr(exp.amountPkr)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => safeDeleteDoc('expenses', exp.id)}
                        className="text-slate-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Customer Khata & Cash Session History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Customer Directory &amp; Khata Ledger</h3>
          {customers.length === 0 ? (
            <p className="text-xs text-slate-400">Customers attached during POS orders appear here automatically.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
              {customers.map((c) => (
                <div key={c.id} className="clay-card rounded-xl p-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-white">{c.name}</div>
                    <div className="text-slate-400 font-mono">
                      {c.phone} · Orders: {c.totalOrders}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-cyan-300 tabular-nums">{formatPkr(c.khataBalancePkr || 0)}</span>
                    <button
                      type="button"
                      onClick={() => adjustKhata(c.id, c.khataBalancePkr || 0, 500)}
                      className="px-2 py-1 rounded bg-slate-800 text-slate-200 cursor-pointer"
                    >
                      +500
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustKhata(c.id, c.khataBalancePkr || 0, -500)}
                      className="px-2 py-1 rounded bg-slate-800 text-slate-200 cursor-pointer"
                    >
                      -500
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Closed Cash Reconciliation History</h3>
          <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
            {cashSessions.filter((c) => c.status === 'closed').map((cs) => (
              <div key={cs.id} className="clay-card rounded-xl p-3 flex justify-between">
                <div>
                  <div className="font-semibold text-white">{formatKarachiTime(cs.closedAt)}</div>
                  <div className="text-slate-400">By {cs.openedBy}</div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-white">Counted: {formatPkr(cs.actualClosingPkr || 0)}</div>
                  <div className={(cs.differencePkr || 0) === 0 ? 'text-emerald-300' : 'text-amber-300'}>
                    Diff: {formatPkr(cs.differencePkr || 0)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
