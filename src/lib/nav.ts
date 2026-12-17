import type { ComponentType } from 'react';
import {
  CreditCard, Wallet, Layers, Trophy, LineChart, RotateCcw, History, Gauge, BarChart3,
  BellRing, Home, Repeat, Users, ArrowDownLeft, Target, Landmark, PieChart, TrendingUp, Flag,
} from 'lucide-react';
import {
  SvgBills, SvgChatSpark, SvgHome, SvgReceiptList, SvgScanReceipt,
} from '../components/icons';

export type NavIcon = ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;

export interface NavItem {
  label: string;
  to: string;
  icon: NavIcon;
  premium?: boolean;
  badge?: string;
}
export interface NavGroup { title: string | null; items: NavItem[] }

export const NAV: NavGroup[] = [
  {
    title: null,
    items: [
      { label: 'Ringkasan', to: '/overview', icon: SvgHome },
      { label: 'Scan Struk', to: '/scan', icon: SvgScanReceipt, badge: 'OCR' },
      { label: 'Chat Catat', to: '/chat', icon: SvgChatSpark, badge: 'AI' },
      { label: 'Auto-Catat Notifikasi', to: '/auto-notif', icon: BellRing },
    ],
  },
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
      { label: 'Pengeluaran', to: '/spending', icon: SvgReceiptList },
      { label: 'Reimburse', to: '/spending/reimbursements', icon: RotateCcw },
      { label: 'Berulang', to: '/spending/recurring', icon: History },
      { label: 'Anggaran', to: '/budget', icon: Gauge },
      { label: 'Statistik', to: '/spending/statistics', icon: BarChart3 },
    ],
  },
  {
    title: 'Tagihan',
    items: [
      { label: 'Tagihan', to: '/bills', icon: SvgBills },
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
