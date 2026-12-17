import React, { useState } from 'react';
import {
  Activity,
  Bike,
  ClipboardList,
  Globe,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Receipt,
  Store,
  Sun,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { AppSection, LanguageCode, ThemeMode } from '../types/restaurant';
import type { ToastNotice } from '../hooks/useEcosystemData';
import { NAV_ITEMS, t } from '../i18n/copy';

interface ShellProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  lang: LanguageCode;
  theme: ThemeMode;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  isDemoMode: boolean;
  userEmail: string;
  onSignOut: () => void;
  onSignInLive: () => void;
  badges: Partial<Record<AppSection, number>>;
  toast: ToastNotice | null;
  onDismissToast: () => void;
  children: React.ReactNode;
}

const SECTION_ICONS: Record<AppSection, React.FC<{ className?: string }>> = {
  monitor: Activity,
  orders: ClipboardList,
  operations: Store,
  riders: Bike,
  accounts: Users,
  catalog: UtensilsCrossed,
  finance: Receipt,
};

export const Shell: React.FC<ShellProps> = ({
  activeSection,
  onSelectSection,
  lang,
  theme,
  onToggleLang,
  onToggleTheme,
  isDemoMode,
  userEmail,
  onSignOut,
  onSignInLive,
  badges,
  toast,
  onDismissToast,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const currentNav = NAV_ITEMS.find((item) => item.id === activeSection) || NAV_ITEMS[0];

  const handleNavClick = (id: AppSection) => {
    onSelectSection(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#111827] border-e border-slate-200 dark:border-slate-800">
      <div className="h-14 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="./branding/admin/admin-icon-192.png"
            alt="Dera Shanwari"
            className="w-8 h-8 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700"
          />
          <div className="min-w-0">
            <div className="font-display font-bold text-sm text-slate-950 dark:text-white truncate">
              Dera Shanwari
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {t(lang, 'Admin Monitor', 'ایڈمن مانیٹر')}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = SECTION_ICONS[item.id];
          const active = activeSection === item.id;
          const count = badges[item.id] || 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`w-full min-h-[42px] px-3 py-2 rounded-lg flex items-center justify-between gap-2 text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-blue-700 dark:text-blue-400' : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <span className="truncate">{lang === 'ur' ? item.labelUr : item.labelEn}</span>
              </span>
              {count > 0 && (
                <span className="text-xs font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
        <div className="px-2 py-1">
          <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
            {isDemoMode ? t(lang, 'Preview Mode', 'پریویو موڈ') : userEmail}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {isDemoMode
              ? t(lang, 'Local sample data', 'مقامی ڈیمو ڈیٹا')
              : t(lang, 'Live Firestore Sync', 'لائیو فائربیس کنیکٹڈ')}
          </div>
        </div>
        {isDemoMode ? (
          <button
            type="button"
            onClick={onSignInLive}
            className="w-full h-9 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{t(lang, 'Sign in for Live Sync', 'لائیو ڈیٹا کے لیے سائن ان')}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignOut}
            className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t(lang, 'Sign out', 'لاگ آؤٹ')}</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 sticky top-0 z-30 px-4 sm:px-6 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-base sm:text-lg text-slate-950 dark:text-white truncate">
                {lang === 'ur' ? currentNav.labelUr : currentNav.labelEn}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span className="hidden sm:inline">
                {theme === 'dark' ? t(lang, 'Light', 'لائٹ') : t(lang, 'Dark', 'ڈارک')}
              </span>
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
            >
              <Globe className="w-4 h-4" />
              <span>{lang === 'ur' ? 'EN' : 'اردو'}</span>
            </button>
          </div>
        </header>

        {isDemoMode && (
          <div className="px-4 sm:px-6 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
            <span>
              {t(
                lang,
                'Preview mode with sample restaurant data — sign in with Google to monitor live Firestore orders.',
                'پریویو موڈ (نمونہ ڈیٹا) — لائیو فائربیس آرڈرز اور ایپس دیکھنے کے لیے گوگل اکاؤنٹ سے سائن ان کریں۔',
              )}
            </span>
            <button
              type="button"
              onClick={onSignInLive}
              className="font-semibold underline hover:no-underline whitespace-nowrap cursor-pointer"
            >
              {t(lang, 'Connect Live Firebase', 'لائیو فائربیس جوڑیں')}
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {children}
        </main>
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 end-4 z-50 max-w-sm px-4 py-3 rounded-lg border text-sm font-medium flex items-center justify-between gap-3 ${
            toast.tone === 'error'
              ? 'bg-rose-50 dark:bg-rose-950 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-100'
              : toast.tone === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={onDismissToast}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
