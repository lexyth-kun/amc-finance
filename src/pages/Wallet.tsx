import { useMemo, useState } from 'react';
import {
  AlertTriangle, ChevronRight, CreditCard, Eye, EyeOff, LayoutGrid, LineChart, Pencil, Plus, Repeat, Rows3, Search, Trophy, Wallet as WalletIcon,
} from 'lucide-react';
import clsx from 'clsx';
import { useStore, useIsPremium, cardBalance, cardUsed, isCreditLike } from '../lib/store';
import { dayLabel, monthKey, MONTHS_ID, todayKey, useMoney } from '../lib/format';
import { useUI } from '../lib/ui';
import type { Card } from '../lib/types';
import { CARD_TYPE_LABEL, CardVisual } from '../components/CardVisual';
import { BankLogo } from '../components/BankLogo';
import { AreaChart } from '../components/charts';
import { AddButton, EmptyState, MonthSwitcher, PageHeader, PillBtn, PillGroup, PremiumLocked, Progress, Segmented } from '../components/ui';

export type WalletFilter = 'all' | 'credit' | 'debit' | 'other';

const TITLES: Record<WalletFilter, string> = {
  all: 'Semua Kartu',
  credit: 'Kartu Kredit',
  debit: 'Kartu Debit',
  other: 'Dompet Lainnya',
};

function matchesFilter(c: Card, filter: WalletFilter) {
  if (filter === 'all') return true;
  if (filter === 'credit') return c.type === 'credit';
  if (filter === 'debit') return c.type === 'debit';
  return c.type === 'paylater' || c.type === 'loan' || c.type === 'cash';
}

export function CardsPage({ filter = 'all' }: { filter?: WalletFilter }) {
  const { cards, transactions, categories, settings, setSettings, add } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();

  const filtered = useMemo(() => cards.filter((c) => matchesFilter(c, filter)), [cards, filter]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [gridView, setGridView] = useState(false);
  const [search, setSearch] = useState('');
  const [showSearch, setShowSearch] = useState(false);

  const selected = filtered.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  if (filtered.length === 0) {
    return (
      <div>
        <PageHeader title={TITLES[filter]}>
          <AddButton onClick={() => open('card')} title="Tambah Kartu" />
        </PageHeader>
        <EmptyState
          icon={CreditCard}
          title="Belum ada kartu"
          desc="Tambahkan kartu kredit, kartu debit, paylater, atau pinjaman pertama Anda untuk melacak sisa limit dan jatuh tempo."
        >
          <button className="btn-primary" onClick={() => open('card')}>
            <Plus size={16} /> Tambah Kartu
          </button>
          {filter === 'other' && (
            <button
              className="btn-ghost"
              onClick={() => {
                add('cards', {
                  type: 'cash',
                  bank: 'Dompet',
                  name: 'Uang Tunai',
                  last4: '',
                  expiry: '',
                  currency: settings.currency,
                  color: 'emerald',
                  limit: 0,
                  startingUsed: 0,
                  startingBalance: 500_000,
                  dueDay: 1,
                  statementDay: null,
                  interest: 0,
                  createdAt: new Date().toISOString(),
                });
              }}
            >
              <WalletIcon size={16} /> Tambah Tunai
            </button>
          )}
        </EmptyState>
      </div>
    );
  }

  const creditGroup = filtered.filter(isCreditLike);
  const debitGroup = filtered.filter((c) => !isCreditLike(c));

  const totalCreditLimit = creditGroup.reduce((a, c) => a + c.limit, 0);
  const totalCreditUsed = creditGroup.reduce((a, c) => a + cardUsed(c, transactions), 0);
  const totalCreditLeft = Math.max(0, totalCreditLimit - totalCreditUsed);
  const creditPct = totalCreditLimit > 0 ? Math.round((totalCreditUsed / totalCreditLimit) * 100) : 0;

  const totalDebitBal = debitGroup.reduce((a, c) => a + cardBalance(c, transactions), 0);
  const heroTotal = filter === 'debit' ? totalDebitBal : creditGroup.length > 0 ? totalCreditLeft : totalDebitBal;

  // Selected card stats
  const selIsCredit = selected ? isCreditLike(selected) : false;
  const selUsed = selected && selIsCredit ? cardUsed(selected, transactions) : 0;
  const selLeft = selected && selIsCredit ? Math.max(0, selected.limit - selUsed) : 0;
  const selPct = selected && selIsCredit && selected.limit > 0 ? Math.round((selUsed / selected.limit) * 100) : 0;
  const selBal = selected && !selIsCredit ? cardBalance(selected, transactions) : 0;

  const now = new Date();
  const dueDiff = selected ? selected.dueDay - now.getDate() : 0;
  const daysLeftBadge = dueDiff >= 0 ? `${dueDiff}h lagi` : `Lewat ${Math.abs(dueDiff)}h`;

  const cardTxs = selected
    ? transactions
        .filter((t) => t.cardId === selected.id && t.date.startsWith(month))
        .filter((t) => !search || t.note.toLowerCase().includes(search.toLowerCase()))
        .sort((a, b) => b.date.localeCompare(a.date))
    : [];

  const groupedTxs = cardTxs.reduce<Record<string, typeof cardTxs>>((acc, t) => {
    (acc[t.date] ??= []).push(t);
    return acc;
  }, {});

  const payEarly = () => {
    if (!selected || !selIsCredit || selUsed <= 0) return;
    add('transactions', {
      type: 'income',
      amount: selUsed,
      note: `Pembayaran tagihan ${selected.name || selected.bank}`,
      cardId: selected.id,
      date: todayKey(),
      categoryId: 'other-inc',
      pending: false,
      repeat: 'never',
      exclude: true,
      adminFee: 0,
      reimbursed: 0,
      tags: ['bayar-kartu'],
      createdAt: new Date().toISOString(),
    });
  };

  return (
    <div>
      <PageHeader title={TITLES[filter]}>
        <PillGroup>
          <PillBtn active={!gridView} onClick={() => setGridView(false)} title="Tampilan Daftar">
            <Rows3 size={16} />
          </PillBtn>
          <PillBtn active={gridView} onClick={() => setGridView(true)} title="Tampilan Grid">
            <LayoutGrid size={16} />
          </PillBtn>
        </PillGroup>
        <AddButton onClick={() => open('card')} title="Tambah Kartu" />
      </PageHeader>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Master Pane */}
        <div className="space-y-5 lg:col-span-5">
          <div className="card p-5">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted">
                {filter === 'debit' ? 'Total Saldo' : creditGroup.length > 0 ? 'Sisa Limit' : 'Total Saldo'}
              </span>
              <button
                onClick={() => setSettings({ hideAmounts: !settings.hideAmounts })}
                className="grid h-8 w-8 place-items-center rounded-full bg-surface-2 text-muted hover:text-fg"
              >
                {settings.hideAmounts ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            <div className="num mt-1 text-3xl font-extrabold">{money(heroTotal)}</div>

            <div className="mt-4 space-y-2.5 border-t border-line pt-3.5 text-sm">
              {creditGroup.length > 0 && (
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-surface-2 text-muted">
                      <CreditCard size={16} />
                    </span>
                    <div>
                      <div className="font-semibold">Kredit & Paylater</div>
                      <div className="text-xs text-muted">{creditGroup.length} kartu</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="num font-bold">{money(totalCreditLeft)}</div>
                    <div className="text-xs text-muted">tersisa · {creditPct}% terpakai</div>
                  </div>
                </div>
              )}
              {debitGroup.length > 0 && (
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-surface-2 text-muted">
                      <WalletIcon size={16} />
                    </span>
                    <div>
                      <div className="font-semibold">Debit & Tunai</div>
                      <div className="text-xs text-muted">{debitGroup.length} akun</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="num font-bold">{money(totalDebitBal)}</div>
                    <div className="text-xs text-muted">saldo tersedia</div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {creditGroup.length > 0 && (
            <div>
              <div className="mb-2.5 px-1 text-sm font-bold">
                Kredit <span className="font-normal text-muted">{creditGroup.length}</span>
              </div>
              <div className={clsx('grid gap-3.5', gridView ? 'grid-cols-2' : 'grid-cols-1')}>
                {creditGroup.map((c) => (
                  <CardVisual
                    key={c.id}
                    card={c}
                    small={gridView}
                    amount={Math.max(0, c.limit - cardUsed(c, transactions))}
                    active={selected?.id === c.id}
                    onClick={() => setSelectedId(c.id)}
                  />
                ))}
              </div>
            </div>
          )}

          {debitGroup.length > 0 && (
            <div>
              <div className="mb-2.5 px-1 text-sm font-bold">
                Debit & Tunai <span className="font-normal text-muted">{debitGroup.length}</span>
              </div>
              <div className={clsx('grid gap-3.5', gridView ? 'grid-cols-2' : 'grid-cols-1')}>
                {debitGroup.map((c) => (
                  <CardVisual
                    key={c.id}
                    card={c}
                    small={gridView}
                    amount={cardBalance(c, transactions)}
                    active={selected?.id === c.id}
                    onClick={() => setSelectedId(c.id)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Detail Pane */}
        {selected && (
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-14 shrink-0">
                  <div
                    className="h-9 w-14 rounded-lg shadow-sm"
                    style={{ background: `var(--accent)` }}
                  />
                </div>
                <div>
                  <h2 className="text-xl font-bold">{selected.name || selected.bank}</h2>
                  <p className="text-xs text-muted">
                    {CARD_TYPE_LABEL[selected.type]}
                    {selected.bank ? ` · ${selected.bank}` : ''}
                    {selected.last4 ? ` · •••• ${selected.last4}` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button className="icon-btn" onClick={() => setShowSearch((s) => !s)} title="Cari transaksi">
                  <Search size={16} />
                </button>
                <button className="icon-btn" onClick={() => open('card', selected.id)} title="Ubah kartu">
                  <Pencil size={16} />
                </button>
              </div>
            </div>

            {showSearch && (
              <input
                className="field"
                placeholder="Cari transaksi di kartu ini..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            )}

            <div>
              <MonthSwitcher value={month} onChange={setMonth} />
            </div>

            {selIsCredit ? (
              <>
                <div className="card p-5">
                  <div className="text-sm text-muted">Sisa Limit</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2.5">
                    <span className="num text-3xl font-extrabold">{money(selLeft)}</span>
                    <span className="rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-muted">
                      {selPct}% terpakai
                    </span>
                  </div>
                  <Progress value={selPct} className="mt-3.5" />
                  <div className="num mt-2 flex justify-between text-xs text-muted">
                    <span><b className="text-fg">{money(selUsed)}</b> terpakai</span>
                    <span>dari <b className="text-fg">{money(selected.limit)}</b></span>
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-2xl bg-surface-2 p-4">
                    <div>
                      <div className="text-xs text-muted">Tagihan Berjalan</div>
                      <div className="num mt-0.5 text-lg font-bold">{money(selUsed)}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold">
                        Jatuh tempo {selected.dueDay} {MONTHS_ID[now.getMonth()]}
                      </div>
                      <span
                        className={clsx(
                          'mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold',
                          dueDiff < 0 && selUsed > 0
                            ? 'bg-rose-500/15 text-danger'
                            : 'bg-amber-500/15 text-warn',
                        )}
                      >
                        {daysLeftBadge}
                      </span>
                    </div>
                  </div>
                </div>

                {dueDiff < 0 && selUsed > 0 && (
                  <div className="flex items-start gap-3 rounded-2xl bg-amber-500/12 p-4 text-sm">
                    <AlertTriangle size={18} className="mt-0.5 shrink-0 text-warn" />
                    <div>
                      <div className="font-semibold">Tagihan melewati tanggal jatuh tempo</div>
                      <div className="text-muted">
                        Segera bayar {money(selUsed)} untuk menghindari bunga {selected.interest || 21}%/thn.
                      </div>
                    </div>
                  </div>
                )}

                <button
                  onClick={() => open('installment')}
                  className="card flex w-full items-center justify-between px-5 py-3.5 text-left text-sm font-semibold hover:bg-surface-2"
                >
                  <span className="flex items-center gap-2.5">
                    <Repeat size={16} className="text-accent" /> Konversi Limit ke Cicilan
                  </span>
                  <ChevronRight size={16} className="text-muted" />
                </button>
              </>
            ) : (
              <div className="card p-5">
                <div className="text-sm text-muted">Saldo Tersedia</div>
                <div className="num mt-1 text-3xl font-extrabold">{money(selBal)}</div>
                <p className="mt-1 text-xs text-muted">Saldo awal {money(selected.startingBalance)} + mutasi transaksi</p>
              </div>
            )}

            {/* Transactions on this card */}
            <div className="space-y-3">
              {Object.keys(groupedTxs).length === 0 ? (
                <div className="card p-6 text-center text-sm text-muted">
                  Belum ada transaksi di kartu ini pada bulan terpilih.
                </div>
              ) : (
                Object.entries(groupedTxs).map(([dt, list]) => {
                  const daySum = list.reduce((a, t) => a + (t.type === 'expense' ? -t.amount : t.amount), 0);
                  return (
                    <div key={dt}>
                      <div className="mb-1.5 flex justify-between px-1 text-xs font-semibold text-muted">
                        <span>{dayLabel(dt)}</span>
                        <span className="num">{money(daySum, { sign: true })}</span>
                      </div>
                      <div className="card divide-y divide-line overflow-hidden">
                        {list.map((t) => {
                          const cat = categories.find((c) => c.id === t.categoryId);
                          return (
                            <button
                              key={t.id}
                              onClick={() => open('tx', t.id)}
                              className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-surface-2"
                            >
                              <div className="flex items-center gap-3">
                                <span className="grid h-9 w-9 place-items-center rounded-xl bg-surface-2 text-base">
                                  {cat?.icon ?? '💳'}
                                </span>
                                <div>
                                  <div className="text-sm font-semibold">{t.note || cat?.name || 'Transaksi'}</div>
                                  <div className="text-xs text-muted">{cat?.name}</div>
                                </div>
                              </div>
                              <div
                                className={clsx(
                                  'num text-sm font-bold',
                                  t.type === 'expense' ? 'text-danger' : 'text-success',
                                )}
                              >
                                {money(t.type === 'expense' ? -t.amount : t.amount, { sign: true })}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Action pills */}
            <div className="flex items-center gap-2 pt-1">
              {selIsCredit && (
                <button
                  onClick={payEarly}
                  disabled={selUsed <= 0}
                  className="btn-primary flex-1 justify-center whitespace-nowrap py-2.5 text-sm disabled:opacity-45"
                >
                  Bayar Tagihan
                </button>
              )}
              <button
                onClick={() => open('card', selected.id)}
                className="btn-ghost flex-1 justify-center whitespace-nowrap py-2.5 text-sm"
              >
                {selIsCredit ? 'Ubah Limit' : 'Ubah Saldo'}
              </button>
              <button
                onClick={() => open('tx', null, { cardId: selected.id })}
                className="icon-btn !h-11 !w-11 shrink-0"
                title="Tambah Transaksi ke Kartu Ini"
              >
                <Plus size={19} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function RewardsPage() {
  const { cards } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();
  const rewardCards = cards.filter((c) => c.rewardsEnabled);

  if (rewardCards.length === 0) {
    return (
      <div>
        <PageHeader title="Poin & Biaya">
          <AddButton onClick={() => open('card')} />
        </PageHeader>
        <EmptyState
          icon={Trophy}
          title="Belum ada poin atau biaya tahunan"
          desc="Aktifkan pelacakan poin reward dan biaya tahunan saat menambah atau mengubah kartu kredit."
        >
          <button className="btn-primary" onClick={() => open('card')}>
            <Plus size={16} /> Tambah Kartu
          </button>
        </EmptyState>
      </div>
    );
  }

  const totalPoints = rewardCards.reduce((a, c) => a + (c.points ?? 0), 0);
  const totalFees = rewardCards.reduce((a, c) => a + (c.annualFee ?? 0), 0);

  return (
    <div>
      <PageHeader title="Poin & Biaya">
        <AddButton onClick={() => open('card')} />
      </PageHeader>

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="card p-5">
          <div className="text-sm text-muted">Total Poin Terkumpul</div>
          <div className="num mt-1 text-3xl font-extrabold">{totalPoints.toLocaleString('id-ID')} pts</div>
          <div className="mt-1 text-xs text-muted">Dari {rewardCards.length} kartu kredit</div>
        </div>
        <div className="card p-5">
          <div className="text-sm text-muted">Total Biaya Tahunan</div>
          <div className="num mt-1 text-3xl font-extrabold">{money(totalFees)}</div>
          <div className="mt-1 text-xs text-muted">Per tahun (annual fee)</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {rewardCards.map((c) => (
          <button
            key={c.id}
            onClick={() => open('card', c.id)}
            className="card flex items-center justify-between p-5 text-left hover:shadow-md"
          >
            <div className="flex items-start gap-3">
              <BankLogo card={c} size="md" className="mt-0.5" />
              <div>
                <div className="font-bold">{c.name || c.bank}</div>
                <div className="text-xs text-muted">{c.bank} {c.last4 ? `· •••• ${c.last4}` : ''}</div>
                <div className="mt-2 text-xs text-muted">Biaya tahunan: <b className="num text-fg">{money(c.annualFee ?? 0)}</b></div>
              </div>
            </div>
            <div className="text-right">
              <div className="num text-xl font-extrabold text-accent-strong">{(c.points ?? 0).toLocaleString('id-ID')}</div>
              <div className="text-xs text-muted">poin</div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ForecastPage() {
  const premium = useIsPremium();
  const [horizon, setHorizon] = useState<'30' | '60' | '90'>('30');
  const { cards, transactions, bills, mortgages, installments, assets } = useStore();
  const money = useMoney();

  if (!premium) {
    return (
      <div>
        <PageHeader title="Forecast" />
        <PremiumLocked
          title="Forecast"
          desc="Lihat proyeksi titik saldo terendah setiap dompet Anda dalam 30, 60, atau 90 hari ke depan."
        />
      </div>
    );
  }

  const days = Number(horizon);
  const debitCards = cards.filter((c) => !isCreditLike(c));
  const liquidStart =
    debitCards.reduce((a, c) => a + cardBalance(c, transactions), 0) +
    assets.filter((a) => a.category === 'cash' || a.category === 'savings').reduce((a, x) => a + x.value, 0);

  // Average daily non-bill expense & recurring monthly income
  const recurringIncome = transactions
    .filter((t) => t.type === 'income' && t.repeat === 'monthly')
    .reduce((a, t) => a + t.amount, 0);
  const avgDailySpend =
    transactions.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount, 0) / 30;

  const series: number[] = [];
  let bal = liquidStart;
  let lowest = bal;
  let lowestDay = 0;
  const start = new Date();

  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const dom = d.getDate();
    if (dom === 1 && i > 0) bal += recurringIncome;
    for (const b of bills) if (b.dueDay === dom) bal -= b.amount;
    for (const m of mortgages) if (m.dueDay === dom) bal -= m.monthly;
    for (const inst of installments) if (inst.dueDay === dom && inst.paidMonths < inst.months) bal -= inst.perMonth;
    bal -= avgDailySpend * 0.5;
    series.push(Math.round(bal));
    if (bal < lowest) {
      lowest = bal;
      lowestDay = i + 1;
    }
  }

  return (
    <div>
      <PageHeader title="Forecast">
        <Segmented
          value={horizon}
          onChange={setHorizon}
          options={[
            { value: '30', label: '30 Hari' },
            { value: '60', label: '60 Hari' },
            { value: '90', label: '90 Hari' },
          ]}
        />
      </PageHeader>

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <div className="text-sm text-muted">Saldo Likuid Saat Ini</div>
          <div className="num mt-1 text-2xl font-extrabold">{money(liquidStart)}</div>
        </div>
        <div className="card p-5">
          <div className="text-sm text-muted">Titik Terendah ({horizon}h)</div>
          <div className={clsx('num mt-1 text-2xl font-extrabold', lowest < 0 ? 'text-danger' : 'text-accent-strong')}>
            {money(Math.round(lowest))}
          </div>
          <div className="mt-1 text-xs text-muted">{lowestDay === 0 ? 'Hari ini' : `Hari ke-${lowestDay}`}</div>
        </div>
        <div className="card p-5">
          <div className="text-sm text-muted">Saldo Akhir Hari ke-{horizon}</div>
          <div className="num mt-1 text-2xl font-extrabold">{money(series[series.length - 1] ?? liquidStart)}</div>
        </div>
      </div>

      <div className="card p-6">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold">
            <LineChart size={18} className="text-accent" /> Proyeksi Saldo Kas & Debit
          </div>
          <span className="text-xs text-muted">Termasuk tagihan rutin, KPR, & cicilan</span>
        </div>
        <AreaChart values={series.map((v) => Math.max(0, v))} height={180} />
      </div>
    </div>
  );
}
