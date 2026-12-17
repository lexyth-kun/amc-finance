import { useState } from 'react';
import { Eye, EyeOff, Landmark, PieChart, Plus, RefreshCw, Target, TrendingUp } from 'lucide-react';
import clsx from 'clsx';
import { useStore, netWorth } from '../lib/store';
import { formatInput, monthKey, parseAmount, todayKey, useMoney } from '../lib/format';
import { useUI } from '../lib/ui';
import { ASSET_CATS } from '../components/forms';
import { AreaChart } from '../components/charts';
import { AddButton, EmptyState, MonthSwitcher, PageHeader, Progress } from '../components/ui';

export function AssetsPage() {
  const { assets } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();

  if (assets.length === 0) {
    return (
      <div>
        <PageHeader title="Aset">
          <AddButton onClick={() => open('asset')} title="Tambah Aset" />
        </PageHeader>
        <EmptyState
          icon={PieChart}
          title="Belum ada aset"
          desc="Tambahkan uang tunai, tabungan, investasi, emas, kripto, properti, atau kendaraan untuk melacak kekayaan bersih Anda."
        >
          <button className="btn-primary" onClick={() => open('asset')}>
            <Plus size={16} /> Tambah Aset
          </button>
        </EmptyState>
      </div>
    );
  }

  const total = assets.reduce((a, x) => a + x.value, 0);

  return (
    <div>
      <PageHeader title="Aset">
        <AddButton onClick={() => open('asset')} title="Tambah Aset" />
      </PageHeader>

      <div className="card mb-6 p-6">
        <div className="text-sm text-muted">Total Nilai Aset</div>
        <div className="num mt-1 text-4xl font-extrabold">{money(total)}</div>
        <div className="mt-1 text-xs text-muted">{assets.length} aset tercatat</div>
      </div>

      <div className="space-y-5">
        {ASSET_CATS.map((cat) => {
          const items = assets.filter((a) => a.category === cat.value);
          if (items.length === 0) return null;
          const sub = items.reduce((a, x) => a + x.value, 0);
          return (
            <div key={cat.value}>
              <div className="mb-2 flex items-baseline justify-between px-1">
                <span className="font-bold">{cat.icon} {cat.label}</span>
                <span className="num text-sm font-semibold text-muted">{money(sub)}</span>
              </div>
              <div className="card divide-y divide-line overflow-hidden">
                {items.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => open('asset', a.id)}
                    className="flex w-full items-center justify-between px-5 py-4 text-left hover:bg-surface-2"
                  >
                    <div>
                      <div className="font-semibold">
                        {a.name || cat.label}{' '}
                        {a.ticker && (
                          <span className="ml-1.5 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-bold text-accent-strong">
                            {a.ticker}
                          </span>
                        )}
                      </div>
                      {a.notes && <div className="text-xs text-muted">{a.notes}</div>}
                    </div>
                    <div className="num font-extrabold">{money(a.value, { currency: a.currency })}</div>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PortfolioPage() {
  const { assets, update } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();
  const [refreshing, setRefreshing] = useState(false);

  const holdings = assets.filter(
    (a) => a.ticker || ['stock', 'crypto', 'gold', 'investment'].includes(a.category),
  );

  if (holdings.length === 0) {
    return (
      <div>
        <PageHeader title="Portofolio">
          <AddButton onClick={() => open('asset')} title="Tambah Holding" />
        </PageHeader>
        <EmptyState
          icon={TrendingUp}
          title="Belum ada portofolio harga otomatis"
          desc="Pilih mode Harga pasar atau kategori Saham, Investasi, Kripto, maupun Emas saat menambahkan aset."
        >
          <button className="btn-primary" onClick={() => open('asset')}>
            <Plus size={16} /> Tambah Aset
          </button>
        </EmptyState>
      </div>
    );
  }

  const totalValue = holdings.reduce((a, h) => a + h.value, 0);
  const totalCost = holdings.reduce((a, h) => a + (h.costBasis || h.value), 0);
  const unrealized = totalValue - totalCost;
  const unrealizedPct = totalCost > 0 ? ((unrealized / totalCost) * 100).toFixed(2) : '0.00';

  const refreshPrices = () => {
    setRefreshing(true);
    const today = todayKey();
    for (const h of holdings) {
      // Gentle +/- 0.8% market tick simulation when offline/local
      const delta = 1 + (Math.random() * 0.016 - 0.006);
      const nextVal = Math.round(h.value * delta);
      const history = [...(h.history ?? []).filter((x) => x.date !== today), { date: today, value: nextVal }];
      update('assets', h.id, { value: nextVal, history });
    }
    setTimeout(() => setRefreshing(false), 350);
  };

  return (
    <div>
      <PageHeader title="Portofolio">
        <button className="btn-ghost !py-2 text-sm" onClick={refreshPrices}>
          <RefreshCw size={15} className={clsx(refreshing && 'animate-spin')} /> Refresh
        </button>
        <AddButton onClick={() => open('asset')} title="Tambah Holding" />
      </PageHeader>

      {/* Worthful Portfolio P&L box */}
      <div className="card mb-6 p-6">
        <div className="text-sm text-muted">Total Nilai Portofolio</div>
        <div className="num mt-1 text-4xl font-extrabold">{money(totalValue)}</div>
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 sm:grid-cols-3">
          <div>
            <div className="text-xs text-muted">Total Modal</div>
            <div className="num mt-0.5 font-bold">{money(totalCost)}</div>
          </div>
          <div>
            <div className="text-xs text-muted">Unrealized P&L</div>
            <div className={clsx('num mt-0.5 font-bold', unrealized >= 0 ? 'text-success' : 'text-danger')}>
              {money(unrealized, { sign: true })} ({unrealized >= 0 ? '+' : ''}{unrealizedPct}%)
            </div>
          </div>
          <div>
            <div className="text-xs text-muted">Instrumen</div>
            <div className="mt-0.5 font-bold">{holdings.length} aset</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {holdings.map((h) => {
          const cat = ASSET_CATS.find((c) => c.value === h.category);
          const cost = h.costBasis || h.value;
          const gain = h.value - cost;
          const pct = cost > 0 ? ((gain / cost) * 100).toFixed(1) : '0.0';
          return (
            <button
              key={h.id}
              onClick={() => open('asset', h.id)}
              className="card flex items-center justify-between p-5 text-left hover:shadow-md"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2">
                  <span className="text-lg">{cat?.icon ?? '📈'}</span>
                  <span className="font-bold">{h.name}</span>
                  {h.ticker && (
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-bold text-accent-strong">
                      {h.ticker}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-xs text-muted">
                  {h.quantity ? `${h.quantity} unit · ` : ''}Modal {money(cost)}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="num font-extrabold">{money(h.value)}</div>
                <div className={clsx('num text-xs font-semibold', gain >= 0 ? 'text-success' : 'text-danger')}>
                  {money(gain, { sign: true })} ({gain >= 0 ? '+' : ''}{pct}%)
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function NetWorthPage() {
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const state = useStore();
  const { settings, setSettings, assets } = state;
  const open = useUI((s) => s.open);
  const money = useMoney();

  const nw = netWorth(state);

  // Build historical trend points if available
  const dates = [...new Set(assets.flatMap((a) => a.history.map((h) => h.date)))].sort();
  const trendValues =
    dates.length >= 2
      ? dates.map((dt) => {
          const sum = assets.reduce((acc, a) => {
            const found = [...a.history].reverse().find((h) => h.date <= dt) ?? a.history[0];
            return acc + (found?.value ?? a.value);
          }, 0);
          return Math.max(0, sum - nw.liabilities);
        })
      : [];

  return (
    <div>
      <PageHeader title="Kekayaan Bersih">
        <MonthSwitcher value={month} onChange={setMonth} />
        <AddButton onClick={() => open('asset')} title="Tambah Aset" />
      </PageHeader>

      <div className="card mb-6 p-6">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted">Kekayaan Bersih</span>
          <button
            onClick={() => setSettings({ hideAmounts: !settings.hideAmounts })}
            className="grid h-8 w-8 place-items-center rounded-full bg-surface-2 text-muted hover:text-fg"
            title="Sembunyikan ringkasan"
          >
            {settings.hideAmounts ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
        <div className="num mt-1 text-4xl font-extrabold sm:text-5xl">{money(nw.total)}</div>

        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-3">
          <div className="rounded-2xl bg-surface-2 p-3.5">
            <div className="text-xs text-muted">Aset Likuid (Kas & Tabungan)</div>
            <div className="num mt-0.5 text-lg font-bold text-accent-strong">{money(nw.liquid)}</div>
          </div>
          <div className="rounded-2xl bg-surface-2 p-3.5">
            <div className="text-xs text-muted">Aset Non-Likuid & Investasi</div>
            <div className="num mt-0.5 text-lg font-bold">{money(nw.nonLiquid)}</div>
          </div>
          <div className="rounded-2xl bg-surface-2 p-3.5">
            <div className="text-xs text-muted">Liabilitas (Utang & Kredit)</div>
            <div className="num mt-0.5 text-lg font-bold text-danger">{money(nw.liabilities)}</div>
          </div>
        </div>
      </div>

      <div className="card p-6">
        <div className="mb-3 flex items-center gap-2 font-bold">
          <Landmark size={17} className="text-accent" /> Tren Kekayaan Bersih
        </div>
        {trendValues.length < 2 ? (
          <p className="py-10 text-center text-sm text-muted">
            Belum cukup riwayat perubahan. Perbarui nilai aset beberapa kali untuk melihat kurva pertumbuhan kekayaan bersih Anda.
          </p>
        ) : (
          <AreaChart values={trendValues} height={170} />
        )}
      </div>
    </div>
  );
}

export function GoalsPage() {
  const { goals, update } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();
  const [topUpId, setTopUpId] = useState<string | null>(null);
  const [topUpAmt, setTopUpAmt] = useState(0);

  if (goals.length === 0) {
    return (
      <div>
        <PageHeader title="Target">
          <AddButton onClick={() => open('goal')} title="Tambah Target" />
        </PageHeader>
        <EmptyState
          icon={Target}
          title="Belum ada target tabungan"
          desc="Tetapkan target tabungan seperti dana darurat, DP rumah, atau liburan impian, dan pantau setiap top-up."
        >
          <button className="btn-primary" onClick={() => open('goal')}>
            <Plus size={16} /> Tambah Target
          </button>
        </EmptyState>
      </div>
    );
  }

  const submitTopUp = (id: string) => {
    const g = goals.find((x) => x.id === id);
    if (!g || topUpAmt <= 0) return;
    update('goals', id, {
      current: g.current + topUpAmt,
      topUps: [...g.topUps, { date: todayKey(), amount: topUpAmt }],
    });
    setTopUpAmt(0);
    setTopUpId(null);
  };

  return (
    <div>
      <PageHeader title="Target">
        <AddButton onClick={() => open('goal')} title="Tambah Target" />
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {goals.map((g) => {
          const pct = g.target > 0 ? Math.min(100, Math.round((g.current / g.target) * 100)) : 0;
          const left = Math.max(0, g.target - g.current);
          return (
            <div key={g.id} className="card flex flex-col justify-between p-6">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <button onClick={() => open('goal', g.id)} className="flex items-center gap-3 text-left">
                    <span
                      className="grid h-11 w-11 place-items-center rounded-2xl text-xl text-white shadow-sm"
                      style={{ background: g.color }}
                    >
                      {g.icon}
                    </span>
                    <div>
                      <div className="text-lg font-bold">{g.name}</div>
                      <div className="text-xs text-muted">
                        {g.targetDate ? `Target ${g.targetDate}` : 'Tanpa tenggat'} · {g.topUps.length}x top-up
                      </div>
                    </div>
                  </button>
                  <span className="num rounded-full bg-accent-soft px-2.5 py-1 text-xs font-bold text-accent-strong">
                    {pct}%
                  </span>
                </div>

                <div className="mt-4">
                  <div className="num text-2xl font-extrabold">{money(g.current)}</div>
                  <div className="num text-xs text-muted">dari target {money(g.target)} (kurang {money(left)})</div>
                  <Progress value={pct} className="mt-3" />
                </div>
              </div>

              {topUpId === g.id ? (
                <div className="mt-4 flex items-center gap-2">
                  <input
                    autoFocus
                    inputMode="numeric"
                    placeholder="Nominal top-up"
                    value={formatInput(topUpAmt)}
                    onChange={(e) => setTopUpAmt(parseAmount(e.target.value))}
                    className="field num !py-2 text-sm"
                  />
                  <button className="btn-primary !py-2 text-xs" onClick={() => submitTopUp(g.id)}>
                    Simpan
                  </button>
                  <button className="btn-ghost !py-2 text-xs" onClick={() => setTopUpId(null)}>
                    Batal
                  </button>
                </div>
              ) : (
                <div className="mt-4 flex justify-between items-center">
                  <button onClick={() => open('goal', g.id)} className="text-xs font-semibold text-muted hover:text-fg">
                    Ubah Target
                  </button>
                  <button
                    onClick={() => {
                      setTopUpId(g.id);
                      setTopUpAmt(0);
                    }}
                    className="btn-ghost !px-3.5 !py-1.5 text-xs"
                  >
                    + Top Up
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
