import React, {useEffect, useRef, useState} from 'react';
import {AlertTriangle, Delete, Lock, ShieldAlert, Trash2, X} from 'lucide-react';
import {formatPkr} from '../lib/format';
import type {OrderRecord} from '../types';

interface DeleteOrderPinModalProps {
  order: OrderRecord | null;
  expectedPin: string;
  onClose: () => void;
  onConfirmDelete: (order: OrderRecord) => Promise<void>;
}

export const DeleteOrderPinModal: React.FC<DeleteOrderPinModalProps> = ({
  order,
  expectedPin,
  onClose,
  onConfirmDelete,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (order) {
      setPin('');
      setError(null);
      setDeleting(false);
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [order]);

  if (!order) return null;

  const targetPin = (expectedPin || '1755').trim() || '1755';

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (deleting) return;
    if (pin.trim() !== targetPin) {
      setError('Invalid confirmation PIN. Please enter the correct security PIN.');
      setPin('');
      inputRef.current?.focus();
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await onConfirmDelete(order);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete order. Please try again.');
      setDeleting(false);
    }
  };

  const appendDigit = (digit: string) => {
    if (pin.length >= 8) return;
    setError(null);
    setPin((prev) => prev + digit);
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="glass-panel rounded-3xl max-w-sm w-full p-6 space-y-4 border border-rose-500/40 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-300 shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Confirm Order Deletion</h3>
              <p className="text-xs text-slate-400">Security PIN required to delete order</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-900 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="clay-card rounded-2xl p-3.5 space-y-1 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-mono font-bold text-white">{order.orderNumber}</span>
            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-amber-300 font-bold uppercase text-[10px]">
              {order.status}
            </span>
          </div>
          <div className="text-slate-300 flex items-center justify-between">
            <span>
              {order.orderType.toUpperCase()}
              {order.tableLabel ? ` · ${order.tableLabel}` : ''}
              {order.customerName ? ` · ${order.customerName}` : ''}
            </span>
            <span className="font-mono font-bold text-cyan-300">{formatPkr(order.totalPkr)}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5 mb-1.5">
              <Lock className="w-3.5 h-3.5 text-rose-300" />
              <span>Enter Confirmation PIN</span>
            </label>
            <input
              ref={inputRef}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              value={pin}
              onChange={(e) => {
                setError(null);
                setPin(e.target.value.replace(/\s+/g, ''));
              }}
              placeholder="••••"
              className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-700 focus:border-rose-400 text-center font-mono text-xl tracking-[0.5em] text-white focus:outline-none"
            />
          </div>

          {/* Touch-Friendly Keypad */}
          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendDigit(d)}
                className="py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-white font-mono font-bold text-sm cursor-pointer"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setPin('');
                setError(null);
              }}
              className="py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => appendDigit('0')}
              className="py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-white font-mono font-bold text-sm cursor-pointer"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => setPin((prev) => prev.slice(0, -1))}
              className="py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
              aria-label="Backspace"
            >
              <Delete className="w-4 h-4" />
            </button>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={deleting || pin.length === 0}
              className="flex-1 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" />
              <span>{deleting ? 'Deleting...' : 'Delete Order'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
