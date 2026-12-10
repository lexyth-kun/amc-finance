import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, Lock, SlidersHorizontal, Sparkles, ArrowUpRight } from 'lucide-react';
import { useStore, useIsPremium, cardUsed, cardBalance, isCreditLike, netWorth, type TileId } from '../lib/store';
import { daysInMonth, monthKey, monthLabel, pad, useMoney } from '../lib/format';
import { useUI } from '../lib/ui';
import { EARLY_ACCESS } from '../lib/plan';
import { loadDemoData } from '../lib/demo';
import { AddMenu } from '../components/Layout';
import { AreaChart } from '../components/charts';
import { MonthSwitcher, PageHeader, PillBtn, PillGroup, Progress } from '../components/ui';
import { SECTION_LABELS, TILE_META, type TileSection } from './overviewTiles';

export default function Overview() {
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const state = useStore();
  const { transactions, categories, cards, bills, assets, goals, mortgages, installments, loans, budgets, settings, setSettings } = state;
  const premium = useIsPremium();
  const open = useUI((s) => s.open);
  const money = useMoney();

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

  return (
    <div>
      <PageHeader title="Ringkasan">
        <MonthSwitcher value={month} onChange={setMonth} />
        <PillGroup>
          <PillBtn title="Ubah Ringkasan" onClick={() => open('editOverview')}>
            <SlidersHorizontal size={16} />
          </PillBtn>
        </PillGroup>
        <AddMenu />
      </PageHeader>

      {EARLY_ACCESS && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-accent-soft px-4 py-2.5 text-sm">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-accent-strong" />
            <span>
              <b className="text-accent-strong">AMC Early Access:</b> Seluruh fitur Premium terbuka gratis selama masa percobaan awal.
            </span>
          </div>
          <div className="flex items-center gap-3">
            {isEmpty && (
              <button onClick={loadDemoData} className="font-semibold text-accent-strong underline underline-offset-2">
                Muat Contoh Data
              </button>
            )}
            <Link to="/pricing" className="font-semibold text-accent-strong hover:opacity-80">
              Info Lifetime →
            </Link>
          </div>
        </div>
      )}

      {/* Hero Summary Card (links to /spending/statistics just like Worthful) */}
      <div className="card mb-6 p-6 transition hover:shadow-md">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-muted">Terpakai · {monthLabel(month)}</span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setSettings({ hideAmounts: !settings.hideAmounts })}
              className="grid h-8 w-8 place-items-center rounded-full bg-surface-2 text-muted hover:text-fg"
              title="Sembunyikan nominal"
            >
              {settings.hideAmounts ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
            <Link
              to="/spending/statistics"
              className="grid h-8 w-8 place-items-center rounded-full bg-surface-2 text-muted hover:text-fg"
              title="Buka Statistik"
            >
              <ArrowUpRight size={16} />
            </Link>
          </div>
        </div>

        <Link to="/spending/statistics" className="mt-1 block">
          <div className="num text-4xl font-extrabold tracking-tight sm:text-5xl">{money(spent)}</div>
          <div className="num mt-2 text-sm text-muted">
            <span className={settings.colorCode ? 'font-medium text-success' : ''}>{money(income)} masuk</span>
            {' · '}
            <span className={settings.colorCode ? 'font-medium text-danger' : ''}>{money(spent)} keluar</span>
          </div>
        </Link>

        {/* Worthful hero strip: cards left · bills left · safe to spend · net worth */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-line pt-4 sm:grid-cols-4">
          <Link to="/cards" className="rounded-2xl bg-surface-2 px-3.5 py-2.5 hover:bg-accent-soft/60">
            <div className="text-xs text-muted">Sisa Limit Kartu</div>
            <div className="num mt-0.5 font-bold text-accent-strong">{money(totalCardLeft)}</div>
          </Link>
          <Link to="/bills" className="rounded-2xl bg-rose-500/10 px-3.5 py-2.5 hover:bg-rose-500/15">
            <div className="text-xs text-muted">Sisa Tagihan</div>
            <div className={`num mt-0.5 font-bold ${billsLeftAmount > 0 ? 'text-danger' : 'text-success'}`}>
              {money(billsLeftAmount)}
            </div>
          </Link>
          <Link to="/budget" className="rounded-2xl bg-surface-2 px-3.5 py-2.5 hover:bg-accent-soft/60">
            <div className="text-xs text-muted">Aman / Hari</div>
            <div className="num mt-0.5 font-bold">{budgetLimit ? money(safePerDay) : 'Atur'}</div>
          </Link>
          <Link to="/net-worth" className="rounded-2xl bg-emerald-500/10 px-3.5 py-2.5 hover:bg-emerald-500/15">
            <div className="text-xs text-muted">Kekayaan Bersih</div>
            <div className={`num mt-0.5 font-bold ${nw.total >= 0 ? 'text-success' : 'text-danger'}`}>
              {money(nw.total)}
            </div>
          </Link>
        </div>
      </div>

      {/* 3 Sections of Overview Tiles */}
      {sections.map((sec) => {
        const secTiles = activeTiles.filter((t) => TILE_META[t]?.section === sec);
        if (secTiles.length === 0) return null;

        const showBannerHere = !premium && !renderedUpgradeBanner && secTiles.some((t) => !freeSet.has(t));
        if (showBannerHere) renderedUpgradeBanner = true;

        return (
          <section key={sec} className="mb-7">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-lg font-bold">{SECTION_LABELS[sec]}</h2>
              {sec === 'month' && <span className="text-xs font-medium text-muted">{monthLabel(month)}</span>}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {secTiles.map((tid) => {
                const meta = TILE_META[tid];
                const unlocked = premium || freeSet.has(tid);

                if (!unlocked) {
                  return (
                    <Link
                      key={tid}
                      to="/pricing"
                      className="relative min-h-[132px] overflow-hidden rounded-3xl p-5 transition hover:opacity-95"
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
                    className="group flex min-h-[140px] flex-col justify-between rounded-3xl p-5 transition hover:-translate-y-0.5 hover:shadow-md"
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
