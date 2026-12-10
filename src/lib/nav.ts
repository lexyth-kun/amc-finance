import {
  LayoutGrid, CreditCard, Wallet, Layers, Trophy, LineChart, ArrowUpDown, RotateCcw, History, Gauge, BarChart3,
  Receipt, Home, Repeat, Users, ArrowDownLeft, Target, Landmark, PieChart, TrendingUp, Flag, type LucideIcon,
} from 'lucide-react';

export interface NavItem { label: string; to: string; icon: LucideIcon; premium?: boolean }
export interface NavGroup { title: string | null; items: NavItem[] }

export const NAV: NavGroup[] = [
  { title: null, items: [{ label: 'Ringkasan', to: '/overview', icon: LayoutGrid }] },
  {
    title: 'Dompet',
    items: [
      { label: 'Semua Kartu', to: '/cards', icon: CreditCard },
      { label: 'Kredit', to: '/credit-cards', icon: Wallet },
      { label: 'Debit', to: '/debit', icon: Landmark },
      { label: 'Lainnya', to: '/other', icon: Layers },
      { label: 'Poin & Biaya', to: '/rewards', icon: Trophy },
      { label: 'Forecast', to: '/forecast', icon: LineChart, premium: true },
    ],
  },
  {
    title: 'Pengeluaran',
    items: [
      { label: 'Pengeluaran', to: '/spending', icon: ArrowUpDown },
      { label: 'Reimburse', to: '/spending/reimbursements', icon: RotateCcw },
      { label: 'Berulang', to: '/spending/recurring', icon: History },
      { label: 'Anggaran', to: '/budget', icon: Gauge },
      { label: 'Statistik', to: '/spending/statistics', icon: BarChart3 },
    ],
  },
  {
    title: 'Tagihan',
    items: [
      { label: 'Tagihan', to: '/bills', icon: Receipt },
      { label: 'KPR', to: '/mortgage', icon: Home },
      { label: 'Cicilan', to: '/installments', icon: Repeat },
      { label: 'Piutang', to: '/bills/receivables', icon: Users },
      { label: 'Pinjaman', to: '/bills/borrowed', icon: ArrowDownLeft },
      { label: 'Rencana Lunas', to: '/bills/payoff', icon: Flag, premium: true },
    ],
  },
  {
    title: 'Aset',
    items: [
      { label: 'Aset', to: '/assets', icon: PieChart },
      { label: 'Portofolio', to: '/portfolio', icon: TrendingUp },
      { label: 'Kekayaan Bersih', to: '/net-worth', icon: Landmark },
      { label: 'Target', to: '/goals', icon: Target },
    ],
  },
];

export const ALL_ROUTES = NAV.flatMap((g) => g.items);
