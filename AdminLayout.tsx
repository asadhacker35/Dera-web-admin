import React, {useEffect, useState} from 'react';
import {
  AlertOctagon,
  Archive,
  BarChart3,
  Bot,
  ChefHat,
  ClipboardList,
  Download,
  Flame,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquarePlus,
  Package,
  Printer,
  RefreshCw,
  Settings,
  ShoppingBag,
  Store,
  Truck,
  UserCheck,
  Users,
  Utensils,
  Volume2,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {useAdminData} from '../context/AdminDataContext';
import {usePWAInstall} from '../hooks/usePWA';
import {getKarachiDateKey, safeExternalUrl, t, toSafeDate} from '../lib/format';
import type {AdminTab} from '../types';

interface AdminLayoutProps {
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  onOpenCustomerStorefront?: () => void;
  children: React.ReactNode;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  activeTab,
  onSelectTab,
  onOpenCustomerStorefront,
  children,
}) => {
  const {
    user,
    adminProfile,
    logout,
    language,
    setLanguage,
    settings,
    isOnline,
    pendingSyncCount,
    shiftStartedAt,
    serialPrinterConnected,
    serialPrinterName,
    bridgeOnline,
    connectDirectPrinter,
    disconnectDirectPrinter,
    flushSyncQueue,
    overdueKitchenOrders,
    dismissedAlarmIds,
    dismissKitchenAlarm,
    audioUnlocked,
    unlockAudio,
    playAlertSound,
    toasts,
    dismissToast,
    riderSOS,
    attendance,
    orders,
    customers,
  } = useAdminData();

  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showIOSPrompt, setShowIOSPrompt] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const shiftDurationText = (() => {
    const startMs = toSafeDate(shiftStartedAt)?.getTime() ?? nowMs;
    const diffMin = Math.max(0, Math.floor((nowMs - startMs) / 60_000));
    const hrs = Math.floor(diffMin / 60);
    const mins = diffMin % 60;
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  })();

  const todayKey = getKarachiDateKey();
  const staffPresentToday = attendance.filter((a) => a.dateKey === todayKey && a.status !== 'absent').length;
  const activeOrdersCount = orders.filter(
    (o) => !['completed', 'delivered', 'cancelled'].includes(o.status),
  ).length;
  const printerReady = serialPrinterConnected || bridgeOnline;

  const openSosCount = riderSOS.filter((s) => s.status === 'open').length;
  const activeAlarms = overdueKitchenOrders.filter((o) => !dismissedAlarmIds.includes(o.id));
  const logoSrc = safeExternalUrl(settings.logoUrl);

  const navItems: {id: AdminTab; en: string; ur: string; icon: React.ReactNode; badge?: number}[] = [
    {id: 'dashboard', en: 'Dashboard', ur: 'ڈیش بورڈ', icon: <LayoutDashboard className="w-4 h-4" />},
    {id: 'pos', en: 'POS Terminal', ur: 'پی او ایس', icon: <ShoppingBag className="w-4 h-4" />},
    {id: 'orders', en: 'Orders', ur: 'آرڈرز', icon: <ClipboardList className="w-4 h-4" />},
    {
      id: 'whatsapp_bot',
      en: 'WhatsApp Order Bot',
      ur: 'واٹس ایپ آرڈر بوٹ',
      icon: <MessageSquarePlus className="w-4 h-4" />,
    },
    {
      id: 'kds',
      en: 'Kitchen (KDS)',
      ur: 'کچن اسکرین',
      icon: <ChefHat className="w-4 h-4" />,
      badge: activeAlarms.length || undefined,
    },
    {id: 'menu', en: 'Menu & Catalog', ur: 'مینو', icon: <Utensils className="w-4 h-4" />},
    {id: 'inventory', en: 'Inventory', ur: 'انوینٹری', icon: <Package className="w-4 h-4" />},
    {id: 'finance', en: 'Finance & Cash', ur: 'مالیات', icon: <Wallet className="w-4 h-4" />},
    {id: 'staff', en: 'Staff & Attendance', ur: 'اسٹاف', icon: <Users className="w-4 h-4" />},
    {
      id: 'riders',
      en: 'Riders & SOS',
      ur: 'رائیڈرز',
      icon: <Truck className="w-4 h-4" />,
      badge: openSosCount || undefined,
    },
    {
      id: 'customers',
      en: 'Customers',
      ur: 'کسٹمرز',
      icon: <UserCheck className="w-4 h-4" />,
      badge: customers.length || undefined,
    },
    {id: 'reports', en: 'Reports & PDF', ur: 'رپورٹس', icon: <BarChart3 className="w-4 h-4" />},
    {id: 'daily_reports', en: 'Daily Archive', ur: 'روزانہ رپورٹس', icon: <Archive className="w-4 h-4" />},
    {id: 'ai_manager', en: 'AI Manager', ur: 'اے آئی مینیجر', icon: <Bot className="w-4 h-4" />},
    {id: 'settings', en: 'Settings & PWA', ur: 'ترتیبات', icon: <Settings className="w-4 h-4" />},
  ];

  const currentNav = navItems.find((n) => n.id === activeTab);

  const renderNavContent = (isDrawer = false) => (
    <div className="flex flex-col h-full">
      <div className="px-4 py-4 border-b border-slate-800/80 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {logoSrc ? (
            <img
              src={logoSrc}
              alt="Dera Shanwari"
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-2xl object-cover border border-cyan-400/30 shrink-0"
            />
          ) : (
            <div className="w-11 h-11 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shrink-0">
              <Flame className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <div className="font-bold text-sm text-white truncate">{settings.name}</div>
            <div className="text-xs text-slate-400 truncate">
              {adminProfile?.role ? adminProfile.role.toUpperCase() : 'ADMIN'} · {settings.urduName}
            </div>
          </div>
        </div>
        {isDrawer && (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation"
            className="w-10 h-10 rounded-2xl bg-slate-800/90 border border-slate-700/80 text-slate-200 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-1.5">
        {navItems.map((item) => {
          const isActive = item.id === activeTab;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl text-sm font-medium flex items-center justify-between transition cursor-pointer ${
                isActive
                  ? 'bg-cyan-400/18 text-cyan-200 border border-cyan-400/40 shadow-xs'
                  : 'text-slate-300 hover:bg-slate-800/75 hover:text-white border border-transparent'
              }`}
            >
              <span className="flex items-center gap-3 whitespace-nowrap truncate">
                {item.icon}
                <span>{t(item.en, item.ur, language)}</span>
              </span>
              {item.badge ? (
                <span className="px-2 py-0.5 text-[11px] font-bold rounded-xl bg-rose-500 text-white tabular-nums shrink-0">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="p-3.5 pb-5 border-t border-slate-800/80 space-y-2.5 bg-[#0a1122]/90 rounded-br-3xl">
        {onOpenCustomerStorefront && (
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              onOpenCustomerStorefront();
            }}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Store className="w-3.5 h-3.5" />
            <span>Open Customer App</span>
          </button>
        )}
        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={install}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-cyan-200 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install Admin PWA</span>
          </button>
        )}
        {!isInstalled && !isInstallable && isIOS && (
          <button
            type="button"
            onClick={() => setShowIOSPrompt(true)}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-2xl border border-slate-700 text-slate-300 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install on iPhone/iPad</span>
          </button>
        )}

        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-slate-900/80 border border-slate-800 text-xs text-slate-300">
          <span className="truncate">{user?.email || adminProfile?.email || 'Admin'}</span>
          <button
            type="button"
            onClick={logout}
            title="Sign out"
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-rose-500/20 text-slate-200 hover:text-rose-300 cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100 flex overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-e border-slate-800/80 bg-[#0b1222] sticky top-0 h-screen no-print">
        {renderNavContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative w-72 max-w-[86vw] bg-[#0b1222] border-e border-slate-700/60 rounded-e-3xl h-full z-10 shadow-2xl overflow-hidden">
            {renderNavContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar: Pinned Menu button on the left (never clipped/overlapped) + clean rounded quick action icons on the right */}
        <header className="sticky top-0 z-30 bg-[#080f21]/95 backdrop-blur-md border-b border-slate-800/80 px-3 sm:px-5 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4 no-print">
          {/* Mobile Left: Always-Visible Rounded Menu Drawer Trigger */}
          <div className="flex lg:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="h-10 px-3 rounded-2xl bg-cyan-400/15 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/25 flex items-center gap-1.5 cursor-pointer shrink-0 font-semibold text-xs"
              aria-label="Open navigation menu"
              title="Open Drawer Menu"
            >
              <Menu className="w-4 h-4 shrink-0" />
              <span>Menu</span>
            </button>
          </div>

          {/* Desktop Left Title + Shift Badge */}
          <div className="hidden lg:flex items-center gap-2.5 min-w-0">
            <h1 className="text-base font-bold text-white truncate whitespace-nowrap">
              {currentNav ? t(currentNav.en, currentNav.ur, language) : 'Admin'}
            </h1>
            <button
              type="button"
              onClick={() => onSelectTab('finance')}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-2xl bg-emerald-400/15 border border-emerald-400/35 text-emerald-200 text-[11px] font-bold tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
              title="Open Cash Shift & Register"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>Shift live · {shiftDurationText}</span>
            </button>
          </div>

          {/* Right Quick Icon Strip (scrollable cleanly without touching left Menu button) */}
          <div className="flex items-center justify-end gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar py-1 min-w-0">
            <button
              type="button"
              onClick={pendingSyncCount > 0 ? flushSyncQueue : undefined}
              title={isOnline ? 'Online & Synced' : 'Offline Mode — All local operations active'}
              className={`w-9 h-9 rounded-2xl flex items-center justify-center border transition shrink-0 ${
                isOnline
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
                  : 'bg-amber-500/20 text-amber-300 border-amber-400/50 cursor-pointer'
              }`}
            >
              {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            </button>

            {pendingSyncCount > 0 && (
              <button
                type="button"
                onClick={flushSyncQueue}
                className="px-2.5 h-9 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-1 cursor-pointer tabular-nums shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{pendingSyncCount}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelectTab('staff')}
              title={`Staff & Attendance (${staffPresentToday} present today)`}
              className={`relative hidden sm:flex w-9 h-9 rounded-2xl border items-center justify-center transition cursor-pointer shrink-0 ${
                activeTab === 'staff'
                  ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                  : 'bg-slate-900/90 text-slate-200 border-slate-700/70 hover:border-cyan-400/50'
              }`}
            >
              <Users className="w-4 h-4" />
              {staffPresentToday > 0 && (
                <span className="absolute top-1 end-1 w-2 h-2 rounded-full bg-emerald-400" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('kds')}
              title="Kitchen Queue & 20m Timer"
              className={`relative w-9 h-9 rounded-2xl border flex items-center justify-center transition cursor-pointer shrink-0 ${
                activeTab === 'kds'
                  ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                  : 'bg-slate-900/90 text-slate-200 border-slate-700/70 hover:border-cyan-400/50'
              }`}
            >
              <ChefHat className="w-4 h-4" />
              {activeAlarms.length > 0 && (
                <span className="absolute -top-1 -end-1 px-1 min-w-[16px] h-4 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {activeAlarms.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('orders')}
              title={`Orders (${activeOrdersCount} active)`}
              className={`relative w-9 h-9 rounded-2xl border flex items-center justify-center transition cursor-pointer shrink-0 ${
                activeTab === 'orders'
                  ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                  : 'bg-slate-900/90 text-slate-200 border-slate-700/70 hover:border-cyan-400/50'
              }`}
            >
              <ClipboardList className="w-4 h-4" />
              {activeOrdersCount > 0 && (
                <span className="absolute -top-1 -end-1 px-1 min-w-[16px] h-4 rounded-full bg-cyan-400 text-slate-950 text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {activeOrdersCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (serialPrinterConnected) {
                  void disconnectDirectPrinter();
                } else {
                  void connectDirectPrinter();
                }
              }}
              title={
                serialPrinterConnected
                  ? `Connected: ${serialPrinterName} (click to disconnect)`
                  : bridgeOnline
                    ? 'Local POS80 Print Bridge Active (click to pair USB/Serial)'
                    : 'Connect Device USB/Serial Thermal Printer'
              }
              className={`hidden sm:flex w-9 h-9 rounded-2xl border items-center justify-center transition cursor-pointer shrink-0 ${
                printerReady
                  ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                  : 'bg-slate-900/90 text-slate-200 border-slate-700/70 hover:border-cyan-400/50'
              }`}
            >
              <Printer className="w-4 h-4" />
            </button>

            {!audioUnlocked && (
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  playAlertSound('new_order');
                }}
                className="hidden sm:flex h-9 px-2.5 rounded-2xl bg-amber-500/15 border border-amber-400/35 text-xs font-semibold text-amber-200 items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                title="Click once to enable audible 20-minute kitchen alarm"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Alarm</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'ur' : 'en')}
              title={language === 'en' ? 'Switch to Urdu' : 'Switch to English'}
              className="w-9 sm:w-auto h-9 sm:px-3 rounded-2xl bg-slate-900/90 border border-slate-700/70 hover:border-slate-600 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
            >
              <Languages className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline">{language === 'en' ? 'اردو' : 'EN'}</span>
            </button>

            {onOpenCustomerStorefront && (
              <button
                type="button"
                onClick={onOpenCustomerStorefront}
                title="Open Customer Ordering Website"
                className="hidden sm:flex h-9 px-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 hover:bg-emerald-500/25 text-xs font-semibold text-emerald-200 items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
              >
                <Store className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Customer App</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onSelectTab('pos')}
              className="h-9 px-3.5 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs whitespace-nowrap cursor-pointer shrink-0"
            >
              {t('POS', 'پی او ایس', language)}
            </button>
          </div>
        </header>

        {/* Active 20-Minute Kitchen Overdue Alarm Banner */}
        {activeAlarms.length > 0 && (
          <div className="bg-rose-950/90 border-b border-rose-500/40 px-3 sm:px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5 no-print">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-rose-100 min-w-0">
              <AlertOctagon className="w-4 h-4 sm:w-5 sm:h-5 text-rose-400 shrink-0" />
              <div className="min-w-0">
                <span className="font-bold">Kitchen Preparation Overdue ({settings.prepTargetMinutes || 20}m+): </span>
                <span className="break-words">{activeAlarms.map((o) => o.orderNumber).join(', ')}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectTab('kds')}
                className="px-3 py-1.5 rounded-xl bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                Open Kitchen Queue
              </button>
              <button
                type="button"
                onClick={() => activeAlarms.forEach((o) => dismissKitchenAlarm(o.id))}
                className="px-3 py-1.5 rounded-xl bg-rose-900/70 text-rose-200 text-xs font-medium cursor-pointer"
              >
                Acknowledge
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 px-3 py-3.5 sm:p-5 lg:p-6 max-w-[1600px] w-full mx-auto space-y-4">
          {/* Mobile / Tablet Title & Live Shift Strip */}
          <div className="lg:hidden flex items-center justify-between gap-2 pb-2 border-b border-slate-800/70 no-print">
            <h1 className="text-base font-bold text-white truncate">
              {currentNav ? t(currentNav.en, currentNav.ur, language) : 'Admin'}
            </h1>
            <button
              type="button"
              onClick={() => onSelectTab('finance')}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-2xl bg-emerald-400/15 border border-emerald-400/35 text-emerald-200 text-[11px] font-bold tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>Shift · {shiftDurationText}</span>
            </button>
          </div>

          {children}
        </main>
      </div>

      {/* Toast Notifications: top on mobile so it never covers open drawer footer; bottom-end on desktop */}
      {toasts.length > 0 && (
        <div className="fixed top-16 sm:top-auto sm:bottom-4 inset-x-3 sm:inset-x-auto sm:end-4 z-40 space-y-2 sm:max-w-sm sm:w-full no-print">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`glass-panel rounded-2xl px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 border ${
                toast.type === 'error'
                  ? 'border-rose-500/50 text-rose-100'
                  : toast.type === 'warning'
                    ? 'border-amber-500/50 text-amber-100'
                    : toast.type === 'success'
                      ? 'border-emerald-500/50 text-emerald-100'
                      : 'border-cyan-500/40 text-slate-100'
              }`}
            >
              <span className="min-w-0 break-words">{toast.text}</span>
              <button type="button" onClick={() => dismissToast(toast.id)} className="text-slate-400 hover:text-white shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {showIOSPrompt && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="glass-panel rounded-2xl max-w-sm w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-white">Install on iPhone / iPad</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              1. Tap the <strong>Share</strong> button in Safari.
              <br />
              2. Scroll down and select <strong>Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSPrompt(false)}
              className="w-full py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-sm"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
