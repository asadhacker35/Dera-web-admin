import React, { useEffect, useMemo, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, testFirestoreConnection } from './firebase/client';
import type { AppSection, LanguageCode, OrderDoc, ThemeMode } from './types/restaurant';
import type { OrderPipelineStage, SourceAppKey } from './utils/monitoring';
import { computeEcosystemSummary } from './utils/monitoring';
import { useEcosystemData } from './hooks/useEcosystemData';
import { AuthGate } from './components/AuthGate';
import { Shell } from './components/Shell';
import { MonitorView } from './components/MonitorView';
import { OrdersView } from './components/OrdersView';
import { OperationsView } from './components/OperationsView';
import { RidersView } from './components/RidersView';
import { AccountsView } from './components/AccountsView';
import { CatalogView } from './components/CatalogView';
import { FinanceView } from './components/FinanceView';

function getInitialDemoFlag(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' || params.get('demo') === '1';
  } catch {
    return false;
  }
}

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => getInitialDemoFlag());

  const [activeSection, setActiveSection] = useState<AppSection>('monitor');
  const [orderSourceFilter, setOrderSourceFilter] = useState<SourceAppKey | 'all'>('all');
  const [orderStageFilter, setOrderStageFilter] = useState<OrderPipelineStage | 'all'>('all');
  const [operationsTab, setOperationsTab] = useState<'waiter' | 'counter'>('waiter');
  const [selectedOrder, setSelectedOrder] = useState<OrderDoc | null>(null);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('dera_theme_mode_v2') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [lang, setLang] = useState<LanguageCode>(() => {
    try {
      return localStorage.getItem('dera_lang_v2') === 'ur' ? 'ur' : 'en';
    } catch {
      return 'en';
    }
  });

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    try {
      localStorage.setItem('dera_theme_mode_v2', theme);
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  // Sync language & RTL dir on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.dir = lang === 'ur' ? 'rtl' : 'ltr';
    root.lang = lang === 'ur' ? 'ur' : 'en';
    try {
      localStorage.setItem('dera_lang_v2', lang);
    } catch {
      // ignore storage failure
    }
  }, [lang]);

  // Startup Firestore connectivity check + Auth state subscription
  useEffect(() => {
    testFirestoreConnection();
    getRedirectResult(auth).catch((err) => {
      if (err?.message) setAuthError(err.message);
    });
    const fallbackTimer = window.setTimeout(() => {
      setAuthReady(true);
    }, 4000);
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      window.clearTimeout(fallbackTimer);
      setUser(nextUser);
      if (nextUser) {
        setIsDemoMode(false);
      }
      setAuthReady(true);
    });
    return () => {
      window.clearTimeout(fallbackTimer);
      unsub();
    };
  }, []);

  const { data, loading, accessStatus, toast, dismissToast, actions } = useEcosystemData(
    user,
    isDemoMode,
  );

  const summary = useMemo(() => computeEcosystemSummary(data), [data]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setIsDemoMode(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (msg.includes('unauthorized-domain')) {
        setAuthError(
          `This preview domain (${window.location.hostname}) is not yet added in Firebase Authorized Domains. You can use Preview Monitor right now, or authorize this domain in Firebase Console.`,
        );
      } else {
        setAuthError(msg);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRedirectSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Redirect login failed.');
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setIsDemoMode(false);
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
  };

  const handleNavigate = (
    section: AppSection,
    filter?: { source?: SourceAppKey | 'all'; stage?: OrderPipelineStage | 'all'; operationsTab?: 'waiter' | 'counter' },
  ) => {
    if (filter?.source) setOrderSourceFilter(filter.source);
    if (filter?.stage) setOrderStageFilter(filter.stage);
    if (filter?.operationsTab) setOperationsTab(filter.operationsTab);
    setActiveSection(section);
  };

  const handleInspectOrder = (order: OrderDoc) => {
    setSelectedOrder(order);
    setOrderSourceFilter('all');
    setOrderStageFilter('all');
    setActiveSection('orders');
  };

  if (!authReady && !isDemoMode) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-600 dark:text-slate-300 text-sm">
        Connecting to Dera Shanwari Admin...
      </div>
    );
  }

  if (!isDemoMode && (!user || accessStatus === 'denied')) {
    return (
      <AuthGate
        lang={lang}
        theme={theme}
        onToggleLang={() => setLang((l) => (l === 'ur' ? 'en' : 'ur'))}
        onToggleTheme={() => setTheme((m) => (m === 'dark' ? 'light' : 'dark'))}
        onGoogleSignIn={handleGoogleSignIn}
        onRedirectSignIn={handleRedirectSignIn}
        onOpenDemo={() => setIsDemoMode(true)}
        authError={authError}
        busy={authBusy}
        deniedEmail={accessStatus === 'denied' ? user?.email || null : null}
        onSignOut={handleSignOut}
      />
    );
  }

  const badges: Partial<Record<AppSection, number>> = {
    orders: summary.pendingPaymentVerifications,
    operations: summary.failedPrintJobs + data.waiters.filter((w) => w.status === 'pending').length,
    riders:
      summary.openSosCount +
      data.riderAssignments.filter((a) => a.cashHandoverStatus === 'submitted_by_rider').length,
    catalog: summary.lowStockCount,
  };

  return (
    <Shell
      activeSection={activeSection}
      onSelectSection={(sec) => {
        setActiveSection(sec);
        if (sec !== 'orders') setSelectedOrder(null);
      }}
      lang={lang}
      theme={theme}
      onToggleLang={() => setLang((l) => (l === 'ur' ? 'en' : 'ur'))}
      onToggleTheme={() => setTheme((m) => (m === 'dark' ? 'light' : 'dark'))}
      isDemoMode={isDemoMode}
      userEmail={user?.email || 'Admin'}
      onSignOut={handleSignOut}
      onSignInLive={() => setIsDemoMode(false)}
      badges={badges}
      toast={toast}
      onDismissToast={dismissToast}
    >
      {loading ? (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Syncing live data from Firebase...
        </div>
      ) : activeSection === 'monitor' ? (
        <MonitorView
          data={data}
          summary={summary}
          lang={lang}
          isDemoMode={isDemoMode}
          onNavigate={handleNavigate}
          onInspectOrder={handleInspectOrder}
        />
      ) : activeSection === 'orders' ? (
        <OrdersView
          orders={data.orders}
          lang={lang}
          initialSource={orderSourceFilter}
          initialStage={orderStageFilter}
          selectedOrder={selectedOrder}
          onSelectOrder={setSelectedOrder}
          onVerifyPayment={actions.verifyOrderPayment}
          onUpdateStatus={actions.updateOrderStatus}
        />
      ) : activeSection === 'operations' ? (
        <OperationsView
          data={data}
          lang={lang}
          initialTab={operationsTab}
          onUpdateWaiterStatus={actions.updateWaiterStatus}
          onRetryPrintJob={actions.retryPrintJob}
        />
      ) : activeSection === 'riders' ? (
        <RidersView
          data={data}
          lang={lang}
          onUpdateRiderStatus={actions.updateRiderStatus}
          onConfirmCod={actions.confirmCodHandover}
          onResolveSos={actions.resolveSos}
        />
      ) : activeSection === 'accounts' ? (
        <AccountsView
          data={data}
          lang={lang}
          onGrantStaff={actions.grantStaffAccess}
          onToggleStaff={actions.toggleStaffAccount}
        />
      ) : activeSection === 'catalog' ? (
        <CatalogView
          data={data}
          lang={lang}
          onToggleMenuAvailability={actions.toggleMenuAvailability}
          onAdjustInventory={actions.adjustInventoryStock}
        />
      ) : (
        <FinanceView
          data={data}
          summary={summary}
          lang={lang}
          onAddExpense={actions.addExpense}
          onSaveSettings={actions.saveSettings}
        />
      )}
    </Shell>
  );
};
