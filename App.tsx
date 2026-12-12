import {useState} from 'react';
import {AdminLayout} from './components/AdminLayout';
import {CustomersView} from './components/CustomersView';
import {DailyReportsView} from './components/DailyReportsView';
import {DashboardView} from './components/DashboardView';
import {ErrorBoundary} from './components/ErrorBoundary';
import {FinanceView} from './components/FinanceView';
import {InventoryView} from './components/InventoryView';
import {KdsAndPrintView} from './components/KdsAndPrintView';
import {LoginScreen} from './components/LoginScreen';
import {MenuAndMigrationView} from './components/MenuAndMigrationView';
import {OrdersView} from './components/OrdersView';
import {PosView} from './components/PosView';
import {AiManagerView, ReportsView} from './components/ReportsAndAiView';
import {SettingsView} from './components/SettingsView';
import {RidersView, StaffView} from './components/StaffAndRidersView';
import {WhatsAppOrderBotView} from './components/WhatsAppOrderBotView';
import {AdminDataProvider, useAdminData} from './context/AdminDataContext';
import type {AdminTab} from './types';

function AdminAppShell() {
  const {authReady, isAuthorizedAdmin} = useAdminData();
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#060913] text-slate-200 flex items-center justify-center p-6">
        <div className="glass-panel rounded-2xl px-6 py-5 text-sm font-medium flex items-center gap-3">
          <span className="w-3 h-3 rounded-full bg-cyan-400 animate-pulse" />
          <span>Connecting to Dera Shanwari Admin workspace...</span>
        </div>
      </div>
    );
  }

  if (!isAuthorizedAdmin) {
    return <LoginScreen />;
  }

  const renderTab = () => {
    switch (activeTab) {
      case 'dashboard':
        return <DashboardView onNavigate={setActiveTab} />;
      case 'pos':
        return <PosView />;
      case 'orders':
        return <OrdersView />;
      case 'whatsapp_bot':
        return <WhatsAppOrderBotView onNavigate={setActiveTab} />;
      case 'kds':
        return <KdsAndPrintView />;
      case 'menu':
        return <MenuAndMigrationView />;
      case 'inventory':
        return <InventoryView />;
      case 'finance':
        return <FinanceView />;
      case 'staff':
        return <StaffView />;
      case 'riders':
        return <RidersView />;
      case 'customers':
        return <CustomersView />;
      case 'reports':
        return <ReportsView />;
      case 'daily_reports':
        return <DailyReportsView onNavigate={setActiveTab} />;
      case 'ai_manager':
        return <AiManagerView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView onNavigate={setActiveTab} />;
    }
  };

  return (
    <AdminLayout activeTab={activeTab} onSelectTab={setActiveTab}>
      {renderTab()}
    </AdminLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AdminDataProvider>
        <AdminAppShell />
      </AdminDataProvider>
    </ErrorBoundary>
  );
}
