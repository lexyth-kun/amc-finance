import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3, CalendarDays, Check, Download, Gauge, GitFork, History, MessageSquarePlus, PieChart, PiggyBank, Plus, RotateCcw, Search, Trash2,
} from 'lucide-react';
import clsx from 'clsx';
import { useStore } from '../lib/store';
import { dayLabel, daysInMonth, monthKey, monthLabel, MONTHS_ID, pad, shiftMonth, todayKey, useMoney } from '../lib/format';
import { useUI } from '../lib/ui';
import type { TxType } from '../lib/types';
import { Bars, Donut, MonthHeatmap, YearHeatmap } from '../components/charts';
import { AddButton, EmptyState, MonthSwitcher, PageHeader, PillBtn, PillGroup, Progress, Segmented } from '../components/ui';
import { SvgChatSpark, SvgScanReceipt } from '../components/icons';

type ChartKind = 'donut' | 'heatmap' | 'bar' | 'flow';

export function SpendingPage() {
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [kind, setKind] = useState<TxType>('expense');
  const [chart, setChart] = useState<ChartKind>('donut');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'newest' | 'amount' | 'oldest'>('newest');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const { transactions, categories, cards, remove, settings } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();

  const monthAll = useMemo(
    () => transactions.filter((t) => t.date.startsWith(month)),
    [transactions, month],
  );
  const activeTxs = useMemo(
    () => monthAll.filter((t) => t.type === kind && !t.exclude && !t.pending),
    [monthAll, kind],
  );

  const total = activeTxs.reduce((a, t) => a + t.amount + (t.adminFee || 0) - (t.reimbursed || 0), 0);
  const monthIncome = monthAll
    .filter((t) => t.type === 'income' && !t.exclude && !t.pending)
    .reduce((a, t) => a + t.amount, 0);
  const monthExpense = monthAll
    .filter((t) => t.type === 'expense' && !t.exclude && !t.pending)
    .reduce((a, t) => a + t.amount + (t.adminFee || 0) - (t.reimbursed || 0), 0);

  // Category aggregation
  const catTotals = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of activeTxs) {
      const val = t.amount + (t.adminFee || 0) - (t.reimbursed || 0);
      m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + val);
    }
    return [...m.entries()]
      .map(([id, value]) => {
        const cat = categories.find((c) => c.id === id);
        return { id, value, name: cat?.name ?? 'Lainnya', icon: cat?.icon ?? '📦', color: cat?.color ?? '#0ea5e9' };
      })
      .sort((a, b) => b.value - a.value);
  }, [activeTxs, categories]);

  // Daily bars 1..dim
  const dim = daysInMonth(month);
  const dailyValues = Array.from({ length: dim }, (_, i) => {
    const dk = `${month}-${pad(i + 1)}`;
    return activeTxs
      .filter((t) => t.date === dk)
      .reduce((a, t) => a + t.amount + (t.adminFee || 0) - (t.reimbursed || 0), 0);
  });
  const [yr, mo] = month.split('-').map(Number);
  const firstWeekday = new Date(yr, mo - 1, 1).getDay();

  // 12-month YearHeatmap
  const yearMonths = useMemo(() => {
    return Array.from({ length: 12 }, (_, idx) => {
      const mKey = `${yr}-${pad(idx + 1)}`;
      const dCount = daysInMonth(mKey);
      const days = Array.from({ length: dCount }, (__, di) => {
        const dk = `${mKey}-${pad(di + 1)}`;
        return transactions
          .filter((t) => t.type === kind && !t.exclude && !t.pending && t.date === dk)
          .reduce((a, t) => a + t.amount, 0);
      });
      return { label: `${MONTHS_ID[idx]}`, days };
    });
  }, [transactions, yr, kind]);

  // Today & 7-day mini-chart
  const today = todayKey();
  const todayList = activeTxs.filter((t) => t.date === today);
  const todaySum = todayList.reduce((a, t) => a + t.amount, 0);
  const activeDaysElapsed = month === monthKey(new Date()) ? new Date().getDate() : dim;
  const dailyAvg = activeDaysElapsed > 0 ? Math.round(total / activeDaysElapsed) : 0;

  const last7 = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - idx));
    const dk = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const v = transactions
      .filter((t) => t.type === kind && !t.exclude && t.date === dk)
      .reduce((a, t) => a + t.amount, 0);
    return { v, label: ['M', 'S', 'S', 'R', 'K', 'J', 'S'][d.getDay()] };
  });

  // 6-month comparison
  const sixMonths = Array.from({ length: 6 }, (_, idx) => {
    const mk = shiftMonth(month, idx - 5);
    const [, mNum] = mk.split('-').map(Number);
    const inc = transactions
      .filter((t) => t.type === 'income' && !t.exclude && t.date.startsWith(mk))
      .reduce((a, t) => a + t.amount, 0);
    const exp = transactions
      .filter((t) => t.type === 'expense' && !t.exclude && t.date.startsWith(mk))
      .reduce((a, t) => a + t.amount, 0);
    return { mk, label: MONTHS_ID[mNum - 1], inc, exp };
  });

  // Filtered history list
  const historyList = useMemo(() => {
    const arr = monthAll.filter((t) => {
      if (!search) return true;
      const cat = categories.find((c) => c.id === t.categoryId);
      const q = search.toLowerCase();
      return (
        t.note.toLowerCase().includes(q) ||
        (cat?.name.toLowerCase().includes(q) ?? false) ||
        t.tags.some((tg) => tg.toLowerCase().includes(q))
      );
    });
    if (sort === 'amount') return [...arr].sort((a, b) => b.amount - a.amount);
    if (sort === 'oldest') return [...arr].sort((a, b) => a.date.localeCompare(b.date));
    return [...arr].sort((a, b) => b.date.localeCompare(a.date));
  }, [monthAll, search, sort, categories]);

  const groupedHistory = historyList.reduce<Record<string, typeof historyList>>((acc, t) => {
    (acc[t.date] ??= []).push(t);
    return acc;
  }, {});

  const toggleSelect = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const deleteSelected = () => {
    for (const id of selectedIds) remove('transactions', id);
    setSelectedIds([]);
    setSelectMode(false);
  };

  return (
    <div>
      <PageHeader title="Pengeluaran">
        <MonthSwitcher
          value={month}
          onChange={setMonth}
          suffix={
            <button
              onClick={() => setKind((k) => (k === 'expense' ? 'income' : 'expense'))}
              className="ml-1.5 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-accent-strong"
            >
              {kind === 'expense' ? 'Pengeluaran ▾' : 'Pemasukan ▾'}
            </button>
          }
        />
        <PillGroup>
          <PillBtn active={chart === 'donut'} onClick={() => setChart('donut')} title="Donut chart">
            <PieChart size={15} />
          </PillBtn>
          <PillBtn active={chart === 'heatmap'} onClick={() => setChart('heatmap')} title="Kalender Heatmap">
            <CalendarDays size={15} />
          </PillBtn>
          <PillBtn active={chart === 'bar'} onClick={() => setChart('bar')} title="Bar kategori">
            <BarChart3 size={15} />
          </PillBtn>
          <PillBtn active={chart === 'flow'} onClick={() => setChart('flow')} title="Arus Pemasukan → Pengeluaran">
            <GitFork size={15} />
          </PillBtn>
        </PillGroup>
        <Link to="/scan" className="icon-btn text-accent-strong" title="Foto / Scan Struk">
          <SvgScanReceipt size={18} />
        </Link>
        <Link to="/chat" className="icon-btn text-accent-strong" title="Catat via Chat">
          <SvgChatSpark size={18} />
        </Link>
        <button className="icon-btn" title="Quick Add (Tempel SMS Bank)" onClick={() => open('quickAdd')}>
          <MessageSquarePlus size={17} />
        </button>
        <AddButton onClick={() => open('tx')} title="Tambah Transaksi" />
      </PageHeader>

      {transactions.length === 0 ? (
        <EmptyState
          icon={PiggyBank}
          title="Belum ada pengeluaran atau pemasukan"
          desc="Catat pengeluaran dan pemasukan Anda dengan scan struk, chat santai, atau input manual."
        >
          <Link to="/scan" className="btn-primary">
            <SvgScanReceipt size={17} /> Scan Struk
          </Link>
          <Link to="/chat" className="btn-ghost">
            <SvgChatSpark size={17} className="text-accent" /> Catat via Chat
          </Link>
          <button className="btn-ghost" onClick={() => open('tx')}>
            <Plus size={16} /> Tambah Manual
          </button>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Visualizations */}
          <div className="space-y-5 lg:col-span-6">
            <div className="card p-6">
              {chart === 'donut' && (
                <div>
                  <div className="flex flex-col items-center">
                    <Donut
                      size={210}
                      thickness={28}
                      data={catTotals.length ? catTotals : [{ value: 1, color: 'var(--surface-2)' }]}
                      center={
                        <div>
                          <div className="text-xs text-muted">Total</div>
                          <div className="num text-xl font-extrabold">{money(total)}</div>
                        </div>
                      }
                    />
                  </div>
                  {catTotals.length > 0 && (
                    <div className="mt-5 space-y-2">
                      <div className="flex items-center justify-between rounded-2xl bg-accent-soft px-4 py-2.5 text-sm">
                        <span>
                          Terbesar: <b>{catTotals[0].icon} {catTotals[0].name}</b>
                        </span>
                        <span className="num font-bold text-accent-strong">
                          {money(catTotals[0].value)} ({Math.round((catTotals[0].value / Math.max(1, total)) * 100)}%)
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {catTotals.map((c) => (
                          <span key={c.id} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1 text-xs">
                            <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                            {c.icon} {c.name} · <b className="num">{money(c.value)}</b>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {chart === 'heatmap' && (
                <div className="space-y-5">
                  <div className="flex items-baseline justify-between">
                    <div>
                      <div className="text-xs text-muted">Total {monthLabel(month)}</div>
                      <div className="num text-2xl font-extrabold">{money(total)}</div>
                    </div>
                    <span className="text-xs text-muted">1 kotak = 1 hari</span>
                  </div>
                  <MonthHeatmap values={dailyValues} firstWeekday={firstWeekday} />
                  <div className="border-t border-line pt-4">
                    <div className="mb-2 text-xs font-semibold text-muted">Sepanjang Tahun {yr}</div>
                    <YearHeatmap months={yearMonths} />
                  </div>
                </div>
              )}

              {chart === 'bar' && (
                <div className="space-y-3">
                  <div className="num mb-2 text-2xl font-extrabold">{money(total)}</div>
                  {catTotals.length === 0 ? (
                    <p className="text-sm text-muted">Belum ada data di bulan ini.</p>
                  ) : (
                    catTotals.map((c) => {
                      const pct = total > 0 ? (c.value / total) * 100 : 0;
                      return (
                        <div key={c.id}>
                          <div className="mb-1 flex justify-between text-sm">
                            <span className="font-medium">{c.icon} {c.name}</span>
                            <span className="num text-muted">
                              <b className="text-fg">{money(c.value)}</b> ({pct.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
                            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: c.color }} />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {chart === 'flow' && (
                <div>
                  <div className="mb-3 font-bold">Arus Pemasukan → Pengeluaran</div>
                  {monthIncome === 0 ? (
                    <p className="py-6 text-center text-sm text-muted">
                      Tambahkan pemasukan bulan ini untuk melihat ke mana uang Anda mengalir.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between rounded-2xl bg-accent-soft p-3.5">
                        <span className="text-sm font-semibold">Pemasukan</span>
                        <span className="num font-extrabold text-accent-strong">{money(monthIncome)}</span>
                      </div>
                      <div className="space-y-2 pl-3 border-l-2 border-accent">
                        {catTotals.map((c) => (
                          <div key={c.id} className="flex items-center justify-between rounded-xl bg-surface-2 px-3.5 py-2 text-sm">
                            <span>{c.icon} {c.name}</span>
                            <span className="num font-semibold">
                              {money(c.value)} ({Math.round((c.value / monthIncome) * 100)}%)
                            </span>
                          </div>
                        ))}
                        {monthIncome > monthExpense && (
                          <div className="flex items-center justify-between rounded-xl bg-emerald-500/12 px-3.5 py-2 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                            <span>💰 Sisa / Tabungan Bersih</span>
                            <span className="num">{money(monthIncome - monthExpense)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Today / Daily average / This week */}
            <div className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
              <div className="space-y-3">
                <div>
                  <div className="text-xs text-muted">Hari ini</div>
                  <div className="num text-xl font-extrabold">{money(todaySum)}</div>
                  <div className="text-xs text-muted">{todayList.length} transaksi</div>
                </div>
                <div>
                  <div className="text-xs text-muted">Rata-rata harian</div>
                  <div className="num text-lg font-bold">{money(dailyAvg)}</div>
                  <div className="text-xs text-muted">Selama {activeDaysElapsed} hari</div>
                </div>
              </div>
              <div>
                <div className="mb-2 text-xs font-semibold text-muted">7 Hari Terakhir</div>
                <Bars values={last7.map((d) => d.v)} labels={last7.map((d) => d.label)} height={96} highlight={6} />
              </div>
            </div>

            {/* Daily spending 1..31 */}
            <div className="card p-5">
              <div className="mb-3 flex items-baseline justify-between">
                <span className="font-bold">Harian ({monthLabel(month)})</span>
                <span className="num text-xs text-muted">Rata-rata {money(dailyAvg)} / hari</span>
              </div>
              <Bars
                values={dailyValues}
                labels={dailyValues.map((_, i) => ((i + 1) % 5 === 1 ? String(i + 1) : ''))}
                height={110}
              />
            </div>

            {/* 6-month Income vs Expense */}
            <div className="card p-5">
              <div className="mb-3 font-bold">Pemasukan vs Pengeluaran (6 Bulan)</div>
              <div className="grid grid-cols-6 gap-2">
                {sixMonths.map((m) => {
                  const mx = Math.max(1, ...sixMonths.flatMap((x) => [x.inc, x.exp]));
                  return (
                    <div key={m.mk} className="flex flex-col items-center">
                      <div className="flex h-24 w-full items-end justify-center gap-1">
                        <div
                          className="w-2.5 rounded-t bg-emerald-500"
                          style={{ height: `${Math.max(4, (m.inc / mx) * 100)}%` }}
                          title={`Masuk: ${money(m.inc)}`}
                        />
                        <div
                          className="w-2.5 rounded-t bg-red-500"
                          style={{ height: `${Math.max(4, (m.exp / mx) * 100)}%` }}
                          title={`Keluar: ${money(m.exp)}`}
                        />
                      </div>
                      <span className="mt-1.5 text-[11px] text-muted">{m.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Transaction History */}
          <div className="space-y-4 lg:col-span-6">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1">
                <Search size={15} className=" absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  className="field !pl-9"
                  placeholder="Cari catatan, kategori, tag..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                className="field !w-auto text-sm font-medium"
                value={sort}
                onChange={(e) => setSort(e.target.value as typeof sort)}
              >
                <option value="newest">Terbaru</option>
                <option value="amount">Nominal terbesar</option>
                <option value="oldest">Terlama</option>
              </select>
              <button
                onClick={() => {
                  setSelectMode((s) => !s);
                  setSelectedIds([]);
                }}
                className={clsx('btn-ghost !py-2 text-sm', selectMode && '!border-accent !text-accent-strong')}
              >
                {selectMode ? 'Batal' : 'Pilih'}
              </button>
            </div>

            {selectMode && selectedIds.length > 0 && (
              <div className="flex items-center justify-between rounded-2xl bg-rose-500/12 px-4 py-2.5 text-sm">
                <span className="font-semibold">{selectedIds.length} dipilih</span>
                <button onClick={deleteSelected} className="inline-flex items-center gap-1 font-bold text-danger">
                  <Trash2 size={14} /> Hapus
                </button>
              </div>
            )}

            {Object.keys(groupedHistory).length === 0 ? (
              <div className="card p-10 text-center text-sm text-muted">
                Tidak ada transaksi pada {monthLabel(month)}.
              </div>
            ) : (
              Object.entries(groupedHistory).map(([dt, list]) => {
                const dayNet = list.reduce((a, t) => a + (t.type === 'income' ? t.amount : -t.amount), 0);
                return (
                  <div key={dt}>
                    <div className="mb-1.5 flex justify-between px-1 text-xs font-semibold text-muted">
                      <span>{dayLabel(dt)}</span>
                      <span className="num">{money(dayNet, { sign: true })}</span>
                    </div>
                    <div className="card divide-y divide-line overflow-hidden">
                      {list.map((t) => {
                        const cat = categories.find((c) => c.id === t.categoryId);
                        const card = cards.find((c) => c.id === t.cardId);
                        const checked = selectedIds.includes(t.id);
                        return (
                          <button
                            key={t.id}
                            onClick={() => (selectMode ? toggleSelect(t.id) : open('tx', t.id))}
                            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-surface-2"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              {selectMode ? (
                                <span
                                  className={clsx(
                                    'grid h-6 w-6 shrink-0 place-items-center rounded-full border',
                                    checked ? 'border-accent bg-accent text-white' : 'border-line',
                                  )}
                                >
                                  {checked && <Check size={13} />}
                                </span>
                              ) : (
                                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-surface-2 text-lg">
                                  {cat?.icon ?? '💸'}
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="truncate text-[15px] font-semibold">
                                  {t.note || cat?.name || 'Transaksi'}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                                  <span>{cat?.name}</span>
                                  <span>· {card ? card.name || card.bank : 'Tunai'}</span>
                                  {t.pending && <span className="rounded bg-amber-500/15 px-1.5 text-[10px] font-semibold text-warn">Pending</span>}
                                  {t.reimbursed > 0 && <span className="rounded bg-accent-soft px-1.5 text-[10px] font-semibold text-accent-strong">Reimburse</span>}
                                  {t.tags.map((tg) => (
                                    <span key={tg} className="rounded bg-surface-2 px-1.5 text-[10px]">#{tg}</span>
                                  ))}
                                </div>
                              </div>
                            </div>
                            <div
                              className={clsx(
                                'num shrink-0 text-[15px] font-bold',
                                settings.colorCode
                                  ? t.type === 'expense'
                                    ? 'text-danger'
                                    : 'text-success'
                                  : '',
                              )}
                            >
                              {money(t.type === 'expense' ? -(t.amount + (t.adminFee || 0)) : t.amount, { sign: true })}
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
        </div>
      )}
    </div>
  );
}

export function ReimbursementsPage() {
  const { transactions, categories, update } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();
  const items = transactions.filter((t) => t.reimbursed > 0);

  if (items.length === 0) {
    return (
      <div>
        <PageHeader title="Reimburse">
          <AddButton onClick={() => open('tx')} />
        </PageHeader>
        <EmptyState
          icon={RotateCcw}
          title="Tidak ada yang menunggu reimburse"
          desc="Tambahkan nominal Reimburse saat mencatat pengeluaran kantor atau talangan untuk melacaknya di sini."
        >
          <button className="btn-primary" onClick={() => open('tx')}>
            <Plus size={16} /> Tambah Transaksi
          </button>
        </EmptyState>
      </div>
    );
  }

  const totalWaiting = items.reduce((a, t) => a + t.reimbursed, 0);

  return (
    <div>
      <PageHeader title="Reimburse">
        <AddButton onClick={() => open('tx')} />
      </PageHeader>
      <div className="card mb-5 p-5">
        <div className="text-sm text-muted">Total Menunggu Penggantian</div>
        <div className="num mt-1 text-3xl font-extrabold">{money(totalWaiting)}</div>
        <div className="mt-1 text-xs text-muted">{items.length} pengeluaran</div>
      </div>
      <div className="card divide-y divide-line overflow-hidden">
        {items.map((t) => {
          const cat = categories.find((c) => c.id === t.categoryId);
          return (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <button onClick={() => open('tx', t.id)} className="flex items-center gap-3 text-left">
                <span className="grid h-10 w-10 place-items-center rounded-2xl bg-surface-2 text-lg">{cat?.icon ?? '🧾'}</span>
                <div>
                  <div className="font-semibold">{t.note || cat?.name}</div>
                  <div className="text-xs text-muted">{dayLabel(t.date)} · Total {money(t.amount)}</div>
                </div>
              </button>
              <div className="flex items-center gap-3">
                <span className="num font-bold text-accent-strong">{money(t.reimbursed)}</span>
                <button
                  onClick={() => update('transactions', t.id, { reimbursed: 0 })}
                  className="btn-ghost !px-3 !py-1.5 text-xs"
                >
                  Tandai Cair
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function RecurringPage() {
  const { transactions, categories } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();
  const items = transactions.filter((t) => t.repeat !== 'never');

  if (items.length === 0) {
    return (
      <div>
        <PageHeader title="Berulang">
          <AddButton onClick={() => open('tx')} />
        </PageHeader>
        <EmptyState
          icon={History}
          title="Belum ada transaksi berulang"
          desc="Pilih Ulangi (Mingguan, Bulanan, atau Tahunan) saat menambah transaksi untuk melihat jadwalnya di sini."
        >
          <button className="btn-primary" onClick={() => open('tx')}>
            <Plus size={16} /> Tambah Transaksi
          </button>
        </EmptyState>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Berulang">
        <AddButton onClick={() => open('tx')} />
      </PageHeader>
      <div className="card divide-y divide-line overflow-hidden">
        {items.map((t) => {
          const cat = categories.find((c) => c.id === t.categoryId);
          const freqLabel = { weekly: 'Mingguan', monthly: 'Bulanan', yearly: 'Tahunan', never: '' }[t.repeat];
          return (
            <button
              key={t.id}
              onClick={() => open('tx', t.id)}
              className="flex w-full items-center justify-between px-5 py-4 text-left hover:bg-surface-2"
            >
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-2xl bg-surface-2 text-lg">{cat?.icon ?? '🔁'}</span>
                <div>
                  <div className="font-semibold">{t.note || cat?.name}</div>
                  <div className="text-xs text-muted">{freqLabel} · Terakhir {dayLabel(t.date)}</div>
                </div>
              </div>
              <div className={clsx('num font-bold', t.type === 'expense' ? 'text-danger' : 'text-success')}>
                {money(t.type === 'expense' ? -t.amount : t.amount, { sign: true })}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function BudgetPage() {
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const { budgets, categories, transactions } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();

  const mb = budgets[month];
  const catSum = mb ? Object.values(mb.categories).reduce((a, b) => a + b, 0) : 0;
  const totalBudget = mb ? (mb.total ?? catSum) : 0;

  if (!mb || totalBudget <= 0) {
    return (
      <div>
        <PageHeader title="Anggaran">
          <MonthSwitcher value={month} onChange={setMonth} />
          <AddButton onClick={() => open('tx')} />
        </PageHeader>
        <EmptyState
          icon={Gauge}
          title="Belum ada anggaran bulanan"
          desc="Atur batas anggaran per kategori. AMC menghitung sisa dan nominal aman dibelanjakan setiap hari."
        >
          <button className="btn-primary" onClick={() => open('budget', null, { month })}>
            Atur Anggaran
          </button>
        </EmptyState>
      </div>
    );
  }

  const expTxs = transactions.filter((t) => t.date.startsWith(month) && t.type === 'expense' && !t.exclude && !t.pending);
  const spent = expTxs.reduce((a, t) => a + t.amount + (t.adminFee || 0) - (t.reimbursed || 0), 0);
  const left = Math.max(0, totalBudget - spent);
  const dim = daysInMonth(month);
  const now = new Date();
  const curDay = month === monthKey(now) ? now.getDate() : dim;
  const daysLeft = Math.max(1, dim - curDay + 1);
  const safePerDay = Math.floor(left / daysLeft);
  const onPace = spent <= (curDay / dim) * totalBudget * 1.05;

  const expCats = categories.filter((c) => c.kind === 'expense');

  return (
    <div>
      <PageHeader title="Anggaran">
        <MonthSwitcher value={month} onChange={setMonth} />
        <button className="btn-ghost !py-2 text-sm" onClick={() => open('budget', null, { month })}>
          Ubah Anggaran
        </button>
        <AddButton onClick={() => open('tx')} />
      </PageHeader>

      {/* Worthful Budget Hero: Know what's left before you spend + Safe to spend/day */}
      <div className="card mb-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-muted">Tersisa untuk dibelanjakan</span>
          <span
            className={clsx(
              'rounded-full px-3 py-1 text-xs font-semibold',
              onPace ? 'bg-accent-soft text-accent-strong' : 'bg-rose-500/15 text-danger',
            )}
          >
            {onPace ? 'Sesuai rencana' : 'Terlalu cepat'} · {daysLeft} hari tersisa
          </span>
        </div>
        <div className="num mt-1 text-4xl font-extrabold">{money(left)}</div>
        <Progress value={(spent / totalBudget) * 100} className="mt-4" />
        <div className="num mt-2.5 flex flex-wrap justify-between gap-2 text-sm text-muted">
          <span>Terpakai <b className="text-fg">{money(spent)}</b> dari <b className="text-fg">{money(totalBudget)}</b></span>
          <span>Aman dibelanjakan: <b className="text-accent-strong">{money(safePerDay)} / hari</b></span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {expCats
          .filter((c) => (mb.categories[c.id] ?? 0) > 0 || expTxs.some((t) => t.categoryId === c.id))
          .map((c) => {
            const limit = mb.categories[c.id] ?? 0;
            const cSpent = expTxs
              .filter((t) => t.categoryId === c.id)
              .reduce((a, t) => a + t.amount + (t.adminFee || 0) - (t.reimbursed || 0), 0);
            const cLeft = limit - cSpent;
            const pct = limit > 0 ? Math.round((cSpent / limit) * 100) : 100;
            return (
              <div key={c.id} className="card p-5">
                <div className="flex items-center justify-between">
                  <span className="font-bold">{c.icon} {c.name}</span>
                  <span className={clsx('num text-sm font-bold', cLeft < 0 ? 'text-danger' : 'text-fg')}>
                    {limit > 0 ? (cLeft >= 0 ? `${money(cLeft)} sisa` : `Lewat ${money(Math.abs(cLeft))}`) : money(cSpent)}
                  </span>
                </div>
                <Progress value={pct} className="mt-3" />
                <div className="num mt-2 flex justify-between text-xs text-muted">
                  <span>{money(cSpent)} terpakai</span>
                  <span>{limit > 0 ? `Batas ${money(limit)} (${pct}%)` : 'Tanpa batas kategori'}</span>
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
}

export function StatisticsPage() {
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [range, setRange] = useState<'monthly' | 'quarterly' | 'yearly'>('monthly');
  const { transactions, categories, cards } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();

  const [yr] = month.split('-').map(Number);
  const activeMonths = useMemo(() => {
    if (range === 'monthly') return [month];
    if (range === 'quarterly') return [shiftMonth(month, -2), shiftMonth(month, -1), month];
    return Array.from({ length: 12 }, (_, i) => `${yr}-${pad(i + 1)}`);
  }, [month, range, yr]);

  const list = transactions.filter(
    (t) => !t.exclude && !t.pending && activeMonths.some((m) => t.date.startsWith(m)),
  );
  const inc = list.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0);
  const exp = list
    .filter((t) => t.type === 'expense')
    .reduce((a, t) => a + t.amount + (t.adminFee || 0) - (t.reimbursed || 0), 0);
  const net = inc - exp;

  // Dual series points
  const dim = daysInMonth(month);
  const incPts =
    range === 'monthly'
      ? Array.from({ length: dim }, (_, i) =>
          list.filter((t) => t.type === 'income' && t.date === `${month}-${pad(i + 1)}`).reduce((a, t) => a + t.amount, 0),
        )
      : activeMonths.map((mk) =>
          list.filter((t) => t.type === 'income' && t.date.startsWith(mk)).reduce((a, t) => a + t.amount, 0),
        );
  const expPts =
    range === 'monthly'
      ? Array.from({ length: dim }, (_, i) =>
          list.filter((t) => t.type === 'expense' && t.date === `${month}-${pad(i + 1)}`).reduce((a, t) => a + t.amount, 0),
        )
      : activeMonths.map((mk) =>
          list.filter((t) => t.type === 'expense' && t.date.startsWith(mk)).reduce((a, t) => a + t.amount, 0),
        );

  const maxPt = Math.max(1, ...incPts, ...expPts);
  const toPath = (arr: number[]) =>
    arr
      .map((v, i) => {
        const x = arr.length === 1 ? 150 : (i / (arr.length - 1)) * 300;
        const y = 110 - (v / maxPt) * 96;
        return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  // Card usage
  const cardUsage = useMemo(() => {
    const m = new Map<string, { count: number; sum: number }>();
    for (const t of list.filter((x) => x.type === 'expense')) {
      const k = t.cardId ?? 'cash';
      const prev = m.get(k) ?? { count: 0, sum: 0 };
      m.set(k, { count: prev.count + 1, sum: prev.sum + t.amount });
    }
    return [...m.entries()]
      .map(([k, v]) => {
        const c = cards.find((x) => x.id === k);
        return { id: k, label: c ? c.name || c.bank : 'Tunai / Lainnya', ...v };
      })
      .sort((a, b) => b.sum - a.sum);
  }, [list, cards]);

  // Most frequent categories
  const freqCats = useMemo(() => {
    const m = new Map<string, { count: number; sum: number }>();
    for (const t of list.filter((x) => x.type === 'expense')) {
      const prev = m.get(t.categoryId) ?? { count: 0, sum: 0 };
      m.set(t.categoryId, { count: prev.count + 1, sum: prev.sum + t.amount });
    }
    return [...m.entries()]
      .map(([id, v]) => {
        const cat = categories.find((c) => c.id === id);
        return { id, name: cat?.name ?? 'Lainnya', icon: cat?.icon ?? '📦', ...v };
      })
      .sort((a, b) => b.count - a.count);
  }, [list, categories]);

  const downloadCsv = () => {
    const rows = [
      ['Tanggal', 'Tipe', 'Nominal', 'Kategori', 'Kartu', 'Catatan'].join(','),
      ...list.map((t) => {
        const cat = categories.find((c) => c.id === t.categoryId)?.name ?? '';
        const card = cards.find((c) => c.id === t.cardId)?.name ?? 'Tunai';
        return [t.date, t.type, t.amount, `"${cat}"`, `"${card}"`, `"${t.note.replace(/"/g, '""')}"`].join(',');
      }),
    ].join('\n');
    const blob = new Blob([rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `amc-statistik-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader title="Statistik">
        <MonthSwitcher value={month} onChange={setMonth} />
        <Segmented
          value={range}
          onChange={setRange}
          options={[
            { value: 'monthly', label: 'Bulanan' },
            { value: 'quarterly', label: 'Kuartal' },
            { value: 'yearly', label: 'Tahunan' },
          ]}
        />
        <button className="btn-ghost !py-2 text-sm" onClick={downloadCsv}>
          <Download size={15} /> Unduh Laporan
        </button>
        <AddButton onClick={() => open('tx')} />
      </PageHeader>

      {list.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="Belum ada statistik untuk periode ini"
          desc="Tambahkan transaksi untuk melihat grafik pemasukan vs pengeluaran, pemakaian kartu, dan insight otomatis."
        >
          <button className="btn-primary" onClick={() => open('tx')}>
            <Plus size={16} /> Tambah Transaksi
          </button>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <div className="card p-6">
              <div className="text-sm text-muted">Selisih Bersih (Net)</div>
              <div className={clsx('num mt-1 text-4xl font-extrabold', net >= 0 ? 'text-success' : 'text-danger')}>
                {money(net, { sign: true })}
              </div>
              <div className="num mt-3 flex gap-5 text-sm">
                <span className="font-semibold text-success">↓ Pemasukan {money(inc)}</span>
                <span className="font-semibold text-danger">↑ Pengeluaran {money(exp)}</span>
              </div>
            </div>

            <div className="card p-6">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-bold">Pemasukan vs. Pengeluaran</span>
                <div className="flex items-center gap-3 text-xs text-muted">
                  <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-500" /> Masuk</span>
                  <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-red-500" /> Keluar</span>
                </div>
              </div>
              <svg viewBox="0 0 300 120" className="h-40 w-full">
                <path d={toPath(incPts)} fill="none" stroke="var(--success)" strokeWidth="2.4" strokeLinecap="round" />
                <path d={toPath(expPts)} fill="none" stroke="var(--danger)" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            </div>

            <div className="card p-6">
              <div className="mb-3 font-bold">Insight Otomatis</div>
              <ul className="space-y-2 text-sm text-muted">
                {freqCats[0] && (
                  <li>
                    • Kategori paling sering dicatat adalah <b className="text-fg">{freqCats[0].icon} {freqCats[0].name}</b> ({freqCats[0].count}x, total {money(freqCats[0].sum)}).
                  </li>
                )}
                {cardUsage[0] && (
                  <li>
                    • Sumber pembayaran utama Anda: <b className="text-fg">{cardUsage[0].label}</b> ({Math.round((cardUsage[0].sum / Math.max(1, exp)) * 100)}% dari pengeluaran).
                  </li>
                )}
                <li>
                  • Total {list.length} transaksi tercatat pada periode ini.
                </li>
              </ul>
            </div>
          </div>

          <div className="space-y-5 lg:col-span-5">
            <div className="card p-6">
              <div className="mb-4 font-bold">Penggunaan Kartu & Dompet</div>
              <div className="space-y-3.5">
                {cardUsage.map((u) => {
                  const pct = exp > 0 ? Math.round((u.sum / exp) * 100) : 0;
                  return (
                    <div key={u.id}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span className="font-semibold">{u.label}</span>
                        <span className="num text-muted">{u.count} tx · <b className="text-fg">{money(u.sum)}</b> ({pct}%)</span>
                      </div>
                      <Progress value={pct} />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card p-6">
              <div className="mb-3 font-bold">Kategori Paling Sering</div>
              <div className="divide-y divide-line">
                {freqCats.map((c) => (
                  <div key={c.id} className="flex items-center justify-between py-2.5 text-sm">
                    <span>{c.icon} <b>{c.name}</b> <span className="text-xs text-muted">({c.count}x)</span></span>
                    <span className="num font-semibold">{money(c.sum)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
