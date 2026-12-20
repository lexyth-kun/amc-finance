import Finance from './pages/Finance';
import {Workspaces} from './components/Workspaces';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useStore } from './lib/store';
import Layout from './components/Layout';
import Overview from './pages/Overview';
import SmartCapturePage from './pages/SmartCapture';
import ChatCapturePage from './pages/ChatCapture';
import { CardsPage, ForecastPage, RewardsPage } from './pages/Wallet';
import { BudgetPage, RecurringPage, ReimbursementsPage, SpendingPage, StatisticsPage } from './pages/Spending';
import { BillsPage, InstallmentsPage, MortgagePage, PayoffPage, PersonLoansPage } from './pages/Bills';
import { AssetsPage, GoalsPage, NetWorthPage, PortfolioPage } from './pages/Assets';
import SettingsPage from './pages/Settings';
import PricingPage from './pages/Pricing';
import AutoNotifPage from './pages/AutoNotif';

function RootRedirect() {
  const startPage = useStore((s) => s.settings.startPage) || '/overview';
  return <Navigate to={startPage} replace />;
}

function Dashboard(){
 const kind=useStore(s=>s.active.kind);
 return kind==='business'||kind==='freelance'?<Finance dashboard/>:<Overview/>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<RootRedirect />} />
          <Route path="/workspaces" element={<Workspaces />} />
          <Route path="/reports" element={<Finance />} />
          <Route path="/overview" element={<Dashboard />} />

          {/* Smart Capture: Scan Struk & Chat Catat */}
          <Route path="/scan" element={<SmartCapturePage />} />
          <Route path="/chat" element={<ChatCapturePage />} />
          <Route path="/auto-notif" element={<AutoNotifPage />} />

          {/* Dompet / Wallet */}
          <Route path="/cards" element={<CardsPage filter="all" />} />
          <Route path="/credit-cards" element={<CardsPage filter="credit" />} />
          <Route path="/debit" element={<CardsPage filter="debit" />} />
          <Route path="/other" element={<CardsPage filter="other" />} />
          <Route path="/rewards" element={<RewardsPage />} />
          <Route path="/forecast" element={<ForecastPage />} />

          {/* Pengeluaran / Spending */}
          <Route path="/spending" element={<SpendingPage />} />
          <Route path="/spending/reimbursements" element={<ReimbursementsPage />} />
          <Route path="/spending/recurring" element={<RecurringPage />} />
          <Route path="/budget" element={<BudgetPage />} />
          <Route path="/spending/statistics" element={<StatisticsPage />} />

          {/* Tagihan / Bills */}
          <Route path="/bills" element={<BillsPage />} />
          <Route path="/mortgage" element={<MortgagePage />} />
          <Route path="/installments" element={<InstallmentsPage />} />
          <Route path="/bills/receivables" element={<PersonLoansPage kind="receivable" />} />
          <Route path="/bills/borrowed" element={<PersonLoansPage kind="borrowed" />} />
          <Route path="/bills/payoff" element={<PayoffPage />} />

          {/* Aset / Assets */}
          <Route path="/assets" element={<AssetsPage />} />
          <Route path="/portfolio" element={<PortfolioPage />} />
          <Route path="/net-worth" element={<NetWorthPage />} />
          <Route path="/goals" element={<GoalsPage />} />

          {/* Pengaturan & Paket */}
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/:section" element={<SettingsPage />} />
          <Route path="/pricing" element={<PricingPage />} />

          <Route path="*" element={<Navigate to="/overview" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
