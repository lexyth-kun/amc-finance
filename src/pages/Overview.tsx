import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, BellRing, ChevronRight, Eye, EyeOff, Lock, Plus, SlidersHorizontal, X } from 'lucide-react';
import { useStore, useIsPremium, cardUsed, cardBalance, isCreditLike, netWorth, type TileId } from '../lib/store';
import { daysInMonth, monthKey, monthLabel, pad, useMoney } from '../lib/format';
import { useUI } from '../lib/ui';
import { useAutoNotif } from '../lib/autoNotif';
import { NAV } from '../lib/nav';
import { byNewest, onBrand, walletBrand } from '../lib/wallets';
import { TxRow } from '../components/TxRow';
import { SvgChatSpark, SvgPlusCircle, SvgScanReceipt } from '../components/icons';
import type { Card } from '../lib/types';
import { EARLY_ACCESS } from '../lib/plan';
import { loadDemoData } from '../lib/demo';
import { AddMenu } from '../components/Layout';
import { AreaChart } from '../components/charts';
import { MonthSwitcher, PageHeader, Progress } from '../components/ui';
import { SECTION_LABELS, TILE_META, type TileSection } from './overviewTiles';

const WALLET_KIND = { bank: 'Bank', ewallet: 'E-wallet', cash: 'Tunai', credit: 'Tagihan' } as const;

/** Dompet yang paling sering dipakai, untuk pengguna yang belum punya satu pun. */
const WALLET_PRESETS: { name: string; type: Card['type'] }[] = [
  { name: 'Tunai', type: 'cash' }, { name: 'GoPay', type: 'debit' }, { name: 'BCA', type: 'debit' }, { name: 'SeaBank', type: 'debit' },
  { name: 'Bank Jago', type: 'debit' }, { name: 'BRI', type: 'debit' }, { name: 'Mandiri', type: 'debit' }, { name: 'OVO', type: 'debit' },
  { name: 'ShopeePay', type: 'debit' }, { name: 'DANA', type: 'debit' }, { name: 'Superbank', type: 'debit' }, { name: 'Qita', type: 'debit' },
];

const MODULE_PATHS = ['/budget', '/bills', '/installments', '/mortgage', '/bills/receivables', '/forecast', '/portfolio', '/goals'];
const MODULES = MODULE_PATHS.map((to) => NAV.flatMap((g) => g.items).find((i) => i.to === to)!);

export default function Overview() {
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const state = useStore();
  const { transactions, categories, cards, bills, assets, goals, mortgages, installments, loans, budgets, settings, setSettings } = state;
  const premium = useIsPremium();
  const open = useUI((s) => s.open);
  const money = useMoney();
  const reviewCount = useAutoNotif((s) => s.reviewCount);

  const monthTxs = transactions.filter((t) => t.date.startsWith(month) && !t.pending && !t.exclude);
  const spent = monthTxs.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount + (t.adminFee || 0) - (t.reimbursed || 0), 0);
  const income = monthTxs.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0);

  const dim = daysInMonth(month);
  const now = new Date();
  const isCurrentMonth = month === monthKey(now);
  const currentDay = isCurrentMonth ? now.getDate() : dim;
  const daysLeft = Math.max(1, dim - currentDay + 1);

  const dailySpend = Array.from({ length: dim }, (_, i) => {
    const dk = `${month}-${pad(i + 1)}`;
    return monthTxs
      .filter((t) => t.type === 'expense' && t.date === dk)
      .reduce((a, t) => a + t.amount + (t.adminFee || 0) - (t.reimbursed || 0), 0);
  });
  const cumulative = dailySpend.reduce<number[]>((acc, v, i) => {
    acc.push((acc[i - 1] ?? 0) + v);
    return acc;
  }, []);

  // Category totals
  const byCat = new Map<string, number>();
  for (const t of monthTxs) {
    if (t.type !== 'expense') continue;
    const val = t.amount + (t.adminFee || 0) - (t.reimbursed || 0);
    byCat.set(t.categoryId, (byCat.get(t.categoryId) ?? 0) + val);
  }
  const sortedCats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
  const topCatEntry = sortedCats[0];
  const topCat = topCatEntry ? categories.find((c) => c.id === topCatEntry[0]) : null;
  const topCatPct = topCatEntry && spent > 0 ? Math.round((topCatEntry[1] / spent) * 100) : 0;

  // Budget
  const mb = budgets[month];
  const catBudgetSum = mb ? Object.values(mb.categories).reduce((a, b) => a + b, 0) : 0;
  const budgetLimit = mb ? (mb.total ?? catBudgetSum) : 0;
  const budgetLeft = Math.max(0, budgetLimit - spent);
  const safePerDay = budgetLimit > 0 ? Math.floor(budgetLeft / daysLeft) : 0;
  const expectedPace = budgetLimit > 0 ? (currentDay / dim) * budgetLimit : 0;
  const onPace = spent <= expectedPace * 1.05;

  // Bills
  const unpaidBills = bills.filter((b) => !b.paidMonths.includes(month));
  const billsLeftAmount = unpaidBills.reduce((a, b) => a + b.amount, 0);
  const billsTotal = bills.reduce((a, b) => a + b.amount, 0);
  const billsPaidPct = billsTotal > 0 ? Math.round(((billsTotal - billsLeftAmount) / billsTotal) * 100) : 0;

  // Cards
  const creditCards = cards.filter(isCreditLike);
  const totalCardLeft = creditCards.reduce((a, c) => a + Math.max(0, c.limit - cardUsed(c, transactions)), 0);
  const totalCardUsed = creditCards.reduce((a, c) => a + cardUsed(c, transactions), 0);

  // Debit & cash
  const cashDebitCards = cards.filter((c) => !isCreditLike(c));
  const cashAssets = assets.filter((a) => a.category === 'cash' || a.category === 'savings');
  const liquidCashTotal = cashDebitCards.reduce((a, c) => a + cardBalance(c, transactions), 0) + cashAssets.reduce((a, x) => a + x.value, 0);

  // Net worth & Portfolio
  const nw = netWorth(state);
  const portfolioAssets = assets.filter((a) => ['stock', 'crypto', 'gold', 'investment'].includes(a.category) || a.ticker);
  const portfolioTotal = portfolioAssets.reduce((a, x) => a + x.value, 0);
  const portfolioCost = portfolioAssets.reduce((a, x) => a + (x.costBasis || x.value), 0);
  const portfolioGain = portfolioTotal - portfolioCost;

  const isEmpty = cards.length === 0 && transactions.length === 0 && bills.length === 0 && assets.length === 0 && goals.length === 0;

  const activeTiles = settings.overviewTiles as TileId[];
  const freeSet = new Set(activeTiles.slice(0, 2));

  function renderTileBody(id: TileId) {
    switch (id) {
      case 'trend':
        if (spent === 0) return <p className="mt-2 text-sm text-muted">{TILE_META.trend.emptyHint}</p>;
        return (
          <div className="mt-2">
            <div className="num text-2xl font-bold">{money(spent)}</div>
            <div className="mt-2 -mx-1"><AreaChart values={cumulative.slice(0, Math.max(2, currentDay))} height={72} /></div>
          </div>
        );

      case 'topCategory':
        if (!topCat || !topCatEntry) return <p className="mt-2 text-sm text-muted">{TILE_META.topCategory.emptyHint}</p>;
        return (
          <div className="mt-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-lg font-bold">{topCat.icon} {topCat.name}</span>
              <span className="num text-sm font-semibold text-accent-strong">{topCatPct}%</span>
            </div>
            <div className="num mt-0.5 text-xl font-bold">{money(topCatEntry[1])}</div>
            <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
              {sortedCats.slice(0, 4).map(([cid, val]) => {
                const cat = categories.find((c) => c.id === cid);
                return (
                  <div
                    key={cid}
                    style={{ width: `${(val / spent) * 100}%`, background: cat?.color ?? 'var(--accent)' }}
                    title={cat?.name}
                  />
                );
              })}
            </div>
          </div>
        );

      case 'budget':
        if (!budgetLimit) return <p className="mt-2 text-sm text-muted">{TILE_META.budget.emptyHint}</p>;
        return (
          <div className="mt-2">
            <div className="num text-2xl font-bold">{money(budgetLeft)} <span className="text-sm font-medium text-muted">tersisa</span></div>
            <div className="mt-1 flex items-center justify-between text-xs text-muted">
              <span className="num font-semibold text-fg">{money(safePerDay)} / hari aman</span>
              <span className={onPace ? 'font-semibold text-accent-strong' : 'font-semibold text-danger'}>
                {onPace ? 'Sesuai rencana' : 'Terlalu cepat'} · {daysLeft}h lagi
              </span>
            </div>
            <Progress value={(spent / budgetLimit) * 100} className="mt-3" />
          </div>
        );

      case 'moneyFlow': {
        if (income === 0 && spent === 0) return <p className="mt-2 text-sm text-muted">{TILE_META.moneyFlow.emptyHint}</p>;
        const diff = income - spent;
        return (
          <div className="mt-2 space-y-1.5">
            <div className={`num text-2xl font-bold ${diff >= 0 ? 'text-success' : 'text-danger'}`}>
              {money(diff, { sign: true })}
            </div>
            <div className="flex justify-between text-xs">
              <span className="num font-semibold text-success">↓ {money(income)} masuk</span>
              <span className="num font-semibold text-danger">↑ {money(spent)} keluar</span>
            </div>
            <Progress value={income > 0 ? Math.min(100, (spent / income) * 100) : 100} className="mt-2" />
          </div>
        );
      }

      case 'savingsRate': {
        if (income <= 0) return <p className="mt-2 text-sm text-muted">{TILE_META.savingsRate.emptyHint}</p>;
        const rate = Math.round(((income - spent) / income) * 100);
        return (
          <div className="mt-2">
            <div className={`num text-3xl font-bold ${rate >= 0 ? 'text-success' : 'text-danger'}`}>{rate}%</div>
            <p className="mt-1 text-xs text-muted">Surplus ditabung {money(Math.max(0, income - spent))} bulan ini</p>
          </div>
        );
      }

      case 'forecast': {
        const projectedLow = liquidCashTotal - billsLeftAmount - totalCardUsed * 0.3;
        return (
          <div className="mt-2">
            <div className="num text-2xl font-bold">{money(projectedLow)}</div>
            <p className="mt-1 text-xs text-muted">Estimasi titik terendah 30 hari setelah tagihan</p>
          </div>
        );
      }

      case 'upcoming':
        if (bills.length === 0) return <p className="mt-2 text-sm text-muted">{TILE_META.upcoming.emptyHint}</p>;
        return (
          <div className="mt-2">
            <div className={`num text-2xl font-bold ${billsLeftAmount > 0 ? 'text-danger' : 'text-success'}`}>
              {money(billsLeftAmount)} <span className="text-sm font-normal text-muted">tersisa</span>
            </div>
            <p className="mt-1 text-xs text-muted">{billsPaidPct}% tagihan lunas · {unpaidBills.length} belum dibayar</p>
            <Progress value={billsPaidPct} className="mt-2.5" />
          </div>
        );

      case 'cardBills':
        if (creditCards.length === 0) return <p className="mt-2 text-sm text-muted">{TILE_META.cardBills.emptyHint}</p>;
        return (
          <div className="mt-2">
            <div className="num text-2xl font-bold text-danger">{money(totalCardUsed)} <span className="text-sm font-normal text-muted">tagihan</span></div>
            <p className="mt-1 text-xs text-muted">Sisa limit {money(totalCardLeft)} di {creditCards.length} kartu</p>
          </div>
        );

      case 'subscriptions': {
        const recurCount = transactions.filter((t) => t.repeat !== 'never').length + bills.length;
        const recurSum = bills.reduce((a, b) => a + b.amount, 0);
        if (recurCount === 0) return <p className="mt-2 text-sm text-muted">{TILE_META.subscriptions.emptyHint}</p>;
        return (
          <div className="mt-2">
            <div className="num text-2xl font-bold text-danger">{money(recurSum)}</div>
            <p className="mt-1 text-xs text-muted">{recurCount} tagihan & langganan aktif</p>
          </div>
        );
      }

      case 'netWorth':
        return (
          <div className="mt-2">
            <div className={`num text-2xl font-bold ${nw.total >= 0 ? 'text-success' : 'text-danger'}`}>{money(nw.total)}</div>
            <p className="mt-1 text-xs text-muted">Aset {money(nw.liquid + nw.nonLiquid)} · Utang {money(nw.liabilities)}</p>
          </div>
        );

      case 'cashDebit':
        return (
          <div className="mt-2">
            <div className="num text-2xl font-bold">{money(liquidCashTotal)}</div>
            <p className="mt-1 text-xs text-muted">{cashDebitCards.length} kartu debit/tunai & {cashAssets.length} tabungan</p>
          </div>
        );

      case 'portfolio':
        if (portfolioAssets.length === 0) return <p className="mt-2 text-sm text-muted">{TILE_META.portfolio.emptyHint}</p>;
        return (
          <div className="mt-2">
            <div className="num text-2xl font-bold">{money(portfolioTotal)}</div>
            <p className={`num mt-1 text-xs font-semibold ${portfolioGain >= 0 ? 'text-success' : 'text-danger'}`}>
              {money(portfolioGain, { sign: true })} unrealized ({portfolioAssets.length} aset)
            </p>
          </div>
        );

      case 'goals': {
        if (goals.length === 0) return <p className="mt-2 text-sm text-muted">{TILE_META.goals.emptyHint}</p>;
        const gCurr = goals.reduce((a, g) => a + g.current, 0);
        const gTarg = goals.reduce((a, g) => a + g.target, 0);
        const pct = gTarg > 0 ? Math.round((gCurr / gTarg) * 100) : 0;
        return (
          <div className="mt-2">
            <div className="num text-2xl font-bold text-success">{pct}% <span className="text-sm font-normal text-muted">tercapai</span></div>
            <p className="num mt-1 text-xs text-muted">{money(gCurr)} dari {money(gTarg)}</p>
            <Progress value={pct} className="mt-2.5" />
          </div>
        );
      }

      case 'rewards': {
        const rewardCards = cards.filter((c) => c.rewardsEnabled);
        const pts = rewardCards.reduce((a, c) => a + (c.points ?? 0), 0);
        if (rewardCards.length === 0) return <p className="mt-2 text-sm text-muted">{TILE_META.rewards.emptyHint}</p>;
        return (
          <div className="mt-2">
            <div className="num text-2xl font-bold">{pts.toLocaleString('id-ID')} pts</div>
            <p className="mt-1 text-xs text-muted">Dari {rewardCards.length} kartu reward aktif</p>
          </div>
        );
      }

      case 'receivables': {
        const recs = loans.filter((l) => l.kind === 'receivable');
        const owed = recs.reduce((a, l) => a + Math.max(0, l.amount - l.repaid), 0);
        if (recs.length === 0) return <p className="mt-2 text-sm text-muted">{TILE_META.receivables.emptyHint}</p>;
        return (
          <div className="mt-2">
            <div className="num text-2xl font-bold text-warn">{money(owed)}</div>
            <p className="mt-1 text-xs text-muted">{recs.length} catatan piutang belum kembali</p>
          </div>
        );
      }

      case 'debtPayoff': {
        const totalDebt = totalCardUsed + mortgages.reduce((a, m) => a + m.remaining, 0) +
          installments.reduce((a, i) => a + Math.max(0, (i.months - i.paidMonths) * i.perMonth), 0) +
          loans.filter((l) => l.kind === 'borrowed').reduce((a, l) => a + Math.max(0, l.amount - l.repaid), 0);
        if (totalDebt === 0) return <p className="mt-2 text-sm font-semibold text-success">Bebas utang! Tidak ada pinjaman aktif.</p>;
        return (
          <div className="mt-2">
            <div className="num text-2xl font-bold text-danger">{money(totalDebt)}</div>
            <p className="mt-1 text-xs text-muted">Total sisa pokok tagihan, kartu & cicilan</p>
          </div>
        );
      }
    }
  }

  const sections: TileSection[] = ['month', 'upcoming', 'money'];
  let renderedUpgradeBanner = false;

  const recent = [...transactions].sort(byNewest).slice(0, 6);
  const net = income - spent;
  const wallets = [...cards].sort((a, b) => Number(isCreditLike(a)) - Number(isCreditLike(b)));
  const actionCls = 'flex min-w-0 flex-col items-center gap-1.5 rounded-xl py-1';
  const actionIcon = 'grid h-12 w-12 place-items-center rounded-2xl bg-accent-soft text-accent-strong';

  return (
    <div>
      <PageHeader title="Ringkasan">
        <button type="button" className="icon-btn" aria-label="Atur tampilan ringkasan" onClick={() => open('editOverview')}>
          <SlidersHorizontal size={17} />
        </button>
        <AddMenu />
      </PageHeader>

      {EARLY_ACCESS && !settings.promoBannerHidden && (
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-accent-soft py-1 pl-3.5 pr-1 text-[13px]">
          <p className="min-w-0 flex-1 leading-snug">
            Semua fitur Premium gratis selama Early Access.{' '}
            <Link to="/pricing" className="whitespace-nowrap font-semibold text-accent-strong underline underline-offset-2">Info Lifetime</Link>
          </p>
          <button type="button" aria-label="Tutup info Early Access" onClick={() => setSettings({ promoBannerHidden: true })} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-muted hover:text-fg">
            <X size={16} />
          </button>
        </div>
      )}

      {/* Saldo & arus kas */}
      <section aria-label="Ringkasan saldo dan arus kas" className="card mb-4 overflow-hidden">
        <div className="bg-[#38bdf8] px-4 pb-4 pt-3 text-[#04273d]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-semibold">Total saldo dompet</span>
            <button
              type="button"
              onClick={() => setSettings({ hideAmounts: !settings.hideAmounts })}
              aria-label={settings.hideAmounts ? 'Tampilkan nominal' : 'Sembunyikan nominal'}
              aria-pressed={settings.hideAmounts}
              className="-mr-2 grid h-10 w-10 place-items-center rounded-full hover:bg-white/25"
            >
              {settings.hideAmounts ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
          <div className="num break-words text-[32px] font-bold leading-tight" data-testid="total-balance">{money(liquidCashTotal)}</div>
        </div>
        <div className="px-4 pt-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13.5px] font-semibold text-muted">Arus kas bulan ini</h2>
            <MonthSwitcher value={month} onChange={setMonth} />
          </div>
          <Link to="/spending/statistics" className="mt-2 grid grid-cols-2 divide-x divide-line">
            <div className="min-w-0 pr-3">
              <div className="flex items-center gap-1 text-[12.5px] text-muted"><ArrowDownLeft size={14} className="text-success" /> Pemasukan</div>
              <div className="num truncate text-[17px] font-bold text-success">{money(income)}</div>
            </div>
            <div className="min-w-0 pl-3">
              <div className="flex items-center gap-1 text-[12.5px] text-muted"><ArrowUpRight size={14} className="text-danger" /> Pengeluaran</div>
              <div className="num truncate text-[17px] font-bold text-danger">{money(spent)}</div>
            </div>
          </Link>
          <p className="num mt-2 text-[12.5px] text-muted">
            {net >= 0 ? 'Sisa' : 'Lebih besar pengeluaran'} <b className={net >= 0 ? 'text-success' : 'text-danger'}>{money(Math.abs(net))}</b>
            {budgetLimit > 0 && <> · aman belanja <b className="text-fg">{money(safePerDay)}</b>/hari</>}
          </p>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1 border-t border-line px-2 py-3">
          <button type="button" onClick={() => open('quick')} className={actionCls}>
            <span className={actionIcon}><SvgPlusCircle size={22} /></span>
            <span className="text-center text-[12px] font-semibold leading-tight">Catat Manual</span>
          </button>
          <Link to="/chat" className={actionCls}>
            <span className={actionIcon}><SvgChatSpark size={22} /></span>
            <span className="text-center text-[12px] font-semibold leading-tight">Chat Catat</span>
          </Link>
          <Link to="/scan" className={actionCls}>
            <span className={actionIcon}><SvgScanReceipt size={22} /></span>
            <span className="text-center text-[12px] font-semibold leading-tight">Scan Struk</span>
          </Link>
          <Link to="/auto-notif" className={actionCls}>
            <span className={`${actionIcon} relative`}>
              <BellRing size={21} />
              {reviewCount > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold text-white dark:text-slate-950">{reviewCount}</span>}
            </span>
            <span className="text-center text-[12px] font-semibold leading-tight">Auto-Notif</span>
          </Link>
        </div>
      </section>

      {reviewCount > 0 && (
        <Link to="/auto-notif?tab=review" className="mb-4 flex items-center gap-3 rounded-2xl bg-amber-500/12 px-4 py-3 text-sm">
          <span className="min-w-0 flex-1"><b>{reviewCount} notifikasi perlu konfirmasi.</b> Belum masuk saldo sampai kamu setujui.</span>
          <ChevronRight size={18} className="shrink-0 text-warn" />
        </Link>
      )}

      {/* Dompet */}
      <section className="mb-5" aria-labelledby="h-wallets">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="h-wallets" className="text-base font-bold">Dompet</h2>
          {wallets.length > 0 && <Link to="/cards" className="py-1 text-sm font-semibold text-accent-strong">Lihat semua</Link>}
        </div>
        {wallets.length === 0 ? (
          <div className="card p-4">
            <p className="text-sm text-muted">Pilih dompet pertamamu. Saldonya bisa diisi setelah ini.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {WALLET_PRESETS.map((w) => {
                const b = walletBrand({ bank: w.name, name: w.name, type: w.type });
                return (
                <button key={w.name} type="button" onClick={() => open('card', null, { type: w.type, bank: w.name, name: w.name })} className="flex items-center gap-1.5 rounded-full border border-line py-1.5 pl-1.5 pr-3 text-sm font-semibold">
                  <span aria-hidden className="grid h-6 min-w-6 place-items-center rounded-full px-1 text-[10px] font-bold" style={{ background: b.color, color: onBrand(b.color) }}>
                    {b.short}
                  </span>
                  {w.name}
                </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="hscroll -mx-4 snap-x scroll-px-4 gap-2.5 px-4 pb-1" data-testid="wallet-carousel">
            {wallets.map((c) => {
              const b = walletBrand(c);
              const credit = isCreditLike(c);
              return (
                <Link key={c.id} to={credit ? '/credit-cards' : c.type === 'debit' ? '/debit' : '/cards'} className="card w-[156px] shrink-0 snap-start p-3">
                  <div className="flex items-center gap-2">
                    <span className="grid h-9 min-w-9 shrink-0 place-items-center rounded-full px-1.5 text-[11px] font-bold" style={{ background: b.color, color: onBrand(b.color) }}>{b.short}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px] font-semibold leading-tight">{c.name || c.bank}</span>
                      <span className="block truncate text-[11.5px] text-muted">{WALLET_KIND[b.kind]}{c.last4 ? ` •${c.last4}` : ''}</span>
                    </span>
                  </div>
                  <div className={`num mt-2.5 truncate text-[15px] font-bold ${credit ? 'text-danger' : ''}`}>
                    {money(credit ? cardUsed(c, transactions) : cardBalance(c, transactions))}
                  </div>
                </Link>
              );
            })}
            <button type="button" onClick={() => open('card')} className="grid w-[104px] shrink-0 snap-start place-items-center content-center gap-1 rounded-[1.25rem] border border-dashed border-accent text-[13px] font-semibold text-accent-strong">
              <Plus size={20} /> Tambah
            </button>
          </div>
        )}
      </section>

      {/* Mutasi terbaru */}
      <section className="mb-5" aria-labelledby="h-recent">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="h-recent" className="text-base font-bold">Mutasi Terbaru</h2>
          {recent.length > 0 && <Link to="/spending" className="py-1 text-sm font-semibold text-accent-strong">Lihat semua</Link>}
        </div>
        <div className="card divide-y divide-line overflow-hidden">
          {recent.length > 0 ? (
            recent.map((t) => <TxRow key={t.id} t={t} showDate />)
          ) : (
            <div className="px-4 py-6 text-center">
              <p className="text-sm text-muted">Belum ada transaksi. Catat yang pertama, atau lihat dulu dengan data contoh.</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <button type="button" onClick={() => open('quick')} className="btn-primary text-sm">Catat transaksi</button>
                {isEmpty && <button type="button" onClick={loadDemoData} className="btn-ghost text-sm">Muat data contoh</button>}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Angka penting lain */}
      <div className="mb-5 grid grid-cols-2 gap-2.5">
        {[
          { to: '/cards', label: 'Sisa limit kartu', value: money(totalCardLeft), cls: '' },
          { to: '/bills', label: 'Sisa tagihan', value: money(billsLeftAmount), cls: billsLeftAmount > 0 ? 'text-danger' : 'text-success' },
          { to: '/budget', label: 'Aman per hari', value: budgetLimit ? money(safePerDay) : 'Atur anggaran', cls: '' },
          { to: '/net-worth', label: 'Kekayaan bersih', value: money(nw.total), cls: nw.total >= 0 ? 'text-success' : 'text-danger' },
        ].map((x) => (
          <Link key={x.to} to={x.to} className="card min-w-0 px-3.5 py-3">
            <div className="text-[12.5px] text-muted">{x.label}</div>
            <div className={`num mt-0.5 truncate text-[15px] font-bold ${x.cls}`}>{x.value}</div>
          </Link>
        ))}
      </div>

      {/* Modul lanjutan */}
      <section className="mb-6" aria-labelledby="h-modules">
        <h2 id="h-modules" className="mb-2 text-base font-bold">Kelola keuangan</h2>
        <div className="card grid grid-cols-4 gap-x-1 gap-y-3 px-2 py-3.5">
          {MODULES.map((m) => (
            <Link key={m.to} to={m.to} className="flex min-w-0 flex-col items-center gap-1.5">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-surface-2 text-accent-strong"><m.icon size={20} /></span>
              <span className="w-full truncate text-center text-[12px] font-medium">{m.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* 3 Sections of Overview Tiles */}
      {sections.map((sec) => {
        const secTiles = activeTiles.filter((t) => TILE_META[t]?.section === sec);
        if (secTiles.length === 0) return null;

        const showBannerHere = !premium && !renderedUpgradeBanner && secTiles.some((t) => !freeSet.has(t));
        if (showBannerHere) renderedUpgradeBanner = true;

        return (
          <section key={sec} className="mb-7">
            <div className="mb-2 flex items-baseline justify-between">
              <h2 className="text-base font-bold">{SECTION_LABELS[sec]}</h2>
              {sec === 'month' && <span className="text-xs font-medium text-muted">{monthLabel(month)}</span>}
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {secTiles.map((tid) => {
                const meta = TILE_META[tid];
                const unlocked = premium || freeSet.has(tid);

                if (!unlocked) {
                  return (
                    <Link
                      key={tid}
                      to="/pricing"
                      className="relative min-h-[132px] overflow-hidden rounded-[1.25rem] p-4 transition hover:opacity-95"
                      style={{ background: meta.bg }}
                    >
                      <div className="text-[15px] font-bold">{meta.title}</div>
                      <div className="mt-2 select-none blur-[5px] opacity-60">
                        <div className="text-2xl font-bold">Rp12.450.000</div>
                        <div className="mt-1 text-xs">Pratinjau tile AMC Premium</div>
                      </div>
                      <div className="absolute inset-0 grid place-items-center">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface/90 px-3.5 py-1.5 text-xs font-semibold shadow-sm">
                          <Lock size={12} /> Premium
                        </span>
                      </div>
                    </Link>
                  );
                }

                return (
                  <Link
                    key={tid}
                    to={meta.to}
                    className="group flex flex-col justify-between rounded-[1.25rem] p-4"
                    style={{ background: meta.bg }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[15px] font-bold">{meta.title}</span>
                      <ArrowUpRight size={16} className="opacity-40 transition group-hover:opacity-100" />
                    </div>
                    {renderTileBody(tid)}
                  </Link>
                );
              })}
            </div>

            {showBannerHere && (
              <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-2xl bg-accent-soft text-accent-strong">
                    <Lock size={17} />
                  </div>
                  <div>
                    <div className="font-semibold">14 tile tambahan dengan Premium</div>
                    <div className="text-sm text-muted">Forecast, tagihan, kekayaan bersih, portofolio, target, dan lainnya di satu halaman.</div>
                  </div>
                </div>
                <Link to="/pricing" className="btn-primary">Lihat Premium</Link>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
