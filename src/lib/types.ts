export type ID = string;

export type CardType = 'credit' | 'debit' | 'paylater' | 'loan' | 'cash';

export interface Card {
  notificationKey?: string;
  notificationProvider?: string;
  id: ID;
  type: CardType;
  bank: string;
  name: string;
  last4: string;
  expiry: string;
  currency: string;
  color: string; // key of CARD_COLORS
  limit: number; // credit / paylater / loan
  startingUsed: number; // used limit at creation
  startingBalance: number; // debit / cash
  dueDay: number;
  statementDay: number | null;
  interest: number;
  // rewards & fees
  rewardsEnabled?: boolean;
  points?: number;
  annualFee?: number;
  // premium world card design & custom photo
  designId?: string;
  network?: 'visa' | 'mastercard' | 'amex' | 'jcb' | 'gpn' | 'unionpay';
  photo?: string;
  createdAt: string;
}

export type TxType = 'expense' | 'income';
export type TxSource = 'manual' | 'chat' | 'scan' | 'auto' | 'import';
export type Repeat = 'never' | 'weekly' | 'monthly' | 'yearly';

export interface Transaction {
  test?: boolean;
  id: ID;
  type: TxType;
  amount: number;
  note: string;
  cardId: ID | null; // null = cash / other
  date: string; // YYYY-MM-DD
  categoryId: ID;
  pending: boolean;
  repeat: Repeat;
  exclude: boolean;
  adminFee: number;
  reimbursed: number;
  tags: string[];
  createdAt: string;
  /** Dari mana transaksi ini dicatat. Data lama tidak punya kolom ini (lihat `txSource`). */
  source?: TxSource;
  /** Kunci bank / e-wallet asal, khusus transaksi Auto-Catat. */
  provider?: string;
  /**
   * Pindah saldo antar dompet = dua sisi (`out` + `in`) ber-`exclude`, ditambah `fee` bila ada biaya admin.
   * Saldo kedua dompet berubah, tetapi total bulanan hanya menghitung biayanya.
   */
  transferId?: string;
  transferRole?: 'out' | 'in' | 'fee';
}

export interface Category {
  id: ID;
  name: string;
  kind: 'expense' | 'income';
  color: string;
  icon: string;
}

export type BillFrequency = 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export interface Bill {
  id: ID;
  name: string;
  amount: number;
  frequency: BillFrequency;
  dueDay: number;
  categoryId: ID;
  autoDebit: boolean;
  platform: string;
  notes: string;
  paidMonths: string[]; // YYYY-MM
}

export type AssetCategory = 'cash' | 'savings' | 'investment' | 'stock' | 'crypto' | 'gold' | 'property' | 'vehicle' | 'other';

export interface Asset {
  id: ID;
  name: string;
  value: number;
  currency: string;
  category: AssetCategory;
  notes: string;
  // portfolio (premium: automatic price)
  ticker?: string;
  quantity?: number;
  costBasis?: number;
  history: { date: string; value: number }[];
}

export interface Goal {
  id: ID;
  name: string;
  target: number;
  current: number;
  icon: string;
  color: string;
  targetDate: string | null;
  topUps: { date: string; amount: number }[];
}

export interface Mortgage {
  id: ID;
  name: string;
  bank: string;
  monthly: number;
  original: number;
  remaining: number;
  rate: number;
  term: number;
  dueDay: number;
}

export interface Installment {
  id: ID;
  name: string;
  price: number;
  months: number;
  paidMonths: number;
  perMonth: number;
  withInterest: boolean;
  dueDay: number;
  cardId: ID | null;
  provider: string;
}

export interface PersonLoan {
  id: ID;
  kind: 'receivable' | 'borrowed';
  person: string;
  amount: number;
  repaid: number;
  note: string;
  date: string;
  dueDate: string | null;
  countInNetWorth: boolean;
}

export interface MonthBudget {
  total: number | null;
  categories: Record<ID, number>;
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type TextSize = 'small' | 'default' | 'large' | 'larger';

export interface Settings {
  theme: ThemeMode;
  accent: string;
  currency: string;
  showSymbol: boolean;
  showDecimals: boolean;
  colorCode: boolean;
  startPage: string;
  textSize: TextSize;
  reduceMotion: boolean;
  sidebarCollapsed: boolean;
  hideAmounts: boolean;
  overviewTiles: string[];
  /** Banner Early Access sudah ditutup pengguna. */
  promoBannerHidden?: boolean;
}

export type PlanTier = 'free' | 'lifetime';

export interface Plan {
  tier: PlanTier;
  purchasedAt: string | null;
}
