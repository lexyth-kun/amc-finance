import { useState } from 'react';
import { ArrowDownLeft, Check, Flag, Home, Plus, Receipt, Repeat, Users } from 'lucide-react';
import clsx from 'clsx';
import { useStore, useIsPremium, cardUsed, isCreditLike } from '../lib/store';
import { monthKey, monthLabel, MONTHS_ID, shiftMonth, useMoney } from '../lib/format';
import { useUI } from '../lib/ui';
import { AddButton, EmptyState, MonthSwitcher, PageHeader, PremiumLocked, Progress, Segmented } from '../components/ui';

export function BillsPage() {
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [sortBy, setSortBy] = useState<'due' | 'amount'>('due');
  const { bills, categories, update } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();

  if (bills.length === 0) {
    return (
      <div>
        <PageHeader title="Tagihan">
          <AddButton onClick={() => open('bill')} title="Tambah Tagihan" />
        </PageHeader>
        <EmptyState
          icon={Receipt}
          title="Belum ada tagihan"
          desc="Tambahkan tagihan mingguan, bulanan, atau tahunan serta langganan agar tidak pernah terlewat jatuh tempo."
        >
          <button className="btn-primary" onClick={() => open('bill')}>
            <Plus size={16} /> Tambah Tagihan
          </button>
        </EmptyState>
      </div>
    );
  }

  const sorted = [...bills].sort((a, b) => (sortBy === 'due' ? a.dueDay - b.dueDay : b.amount - a.amount));
  const total = bills.reduce((a, b) => a + b.amount, 0);
  const paidSum = bills.filter((b) => b.paidMonths.includes(month)).reduce((a, b) => a + b.amount, 0);
  const leftSum = Math.max(0, total - paidSum);
  const paidPct = total > 0 ? Math.round((paidSum / total) * 100) : 0;

  const prevMonth = shiftMonth(month, -1);
  const prevPaid = bills.filter((b) => b.paidMonths.includes(prevMonth)).reduce((a, b) => a + b.amount, 0);

  const now = new Date();
  const isCurrent = month === monthKey(now);
  const todayDay = now.getDate();

  const togglePaid = (id: string, paidMonths: string[]) => {
    const next = paidMonths.includes(month) ? paidMonths.filter((m) => m !== month) : [...paidMonths, month];
    update('bills', id, { paidMonths: next });
  };

  return (
    <div>
      <PageHeader title="Tagihan">
        <MonthSwitcher value={month} onChange={setMonth} />
        <select
          className="field !w-auto text-sm font-semibold"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'due' | 'amount')}
        >
          <option value="due">Urut Jatuh Tempo</option>
          <option value="amount">Urut Nominal</option>
        </select>
        <AddButton onClick={() => open('bill')} title="Tambah Tagihan" />
      </PageHeader>

      <div className="card mb-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm text-muted">Sisa harus dibayar · {monthLabel(month)}</span>
          <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-success">
            {paidPct}% lunas
          </span>
        </div>
        <div className={clsx('num mt-1 text-4xl font-extrabold', leftSum > 0 ? 'text-danger' : 'text-success')}>
          {money(leftSum)}
        </div>
        <Progress value={paidPct} className="mt-4" />
        <div className="num mt-2.5 flex flex-wrap justify-between gap-2 text-xs text-muted">
          <span>Sudah dibayar <b className="text-success">{money(paidSum)}</b> dari <b className="text-fg">{money(total)}</b></span>
          <span>Bulan lalu lunas: {money(prevPaid)}</span>
        </div>
      </div>

      <div className="space-y-3">
        {sorted.map((b) => {
          const cat = categories.find((c) => c.id === b.categoryId);
          const isPaid = b.paidMonths.includes(month);
          const isOverdue = !isPaid && isCurrent && b.dueDay < todayDay;
          return (
            <div key={b.id} className="card flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
              <div className="flex items-center gap-3.5">
                <button
                  onClick={() => togglePaid(b.id, b.paidMonths)}
                  title={isPaid ? 'Tandai belum dibayar' : 'Tandai sudah lunas'}
                  className={clsx(
                    'grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 transition',
                    isPaid
                      ? 'border-emerald-500 bg-emerald-500 text-white'
                      : isOverdue
                        ? 'border-rose-400 text-transparent hover:border-danger'
                        : 'border-line text-transparent hover:border-emerald-500',
                  )}
                >
                  <Check size={16} />
                </button>
                <button onClick={() => open('bill', b.id)} className="text-left">
                  <div className={clsx('font-bold', isPaid && 'line-through opacity-60')}>
                    {cat?.icon ?? '🧾'} {b.name}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                    <span>Tgl {b.dueDay}</span>
                    {b.autoDebit && <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent-strong">Autodebet</span>}
                    {b.platform && <span>· {b.platform}</span>}
                    {isPaid && <span className="font-semibold text-success">· Lunas</span>}
                    {isOverdue && <span className="font-semibold text-danger">· Terlambat</span>}
                  </div>
                </button>
              </div>
              <button
                onClick={() => open('bill', b.id)}
                className={clsx('num text-right font-extrabold', isPaid ? 'text-success' : 'text-danger')}
              >
                {money(b.amount)}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MortgagePage() {
  const { mortgages, update } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();

  if (mortgages.length === 0) {
    return (
      <div>
        <PageHeader title="KPR">
          <AddButton onClick={() => open('mortgage')} title="Tambah KPR" />
        </PageHeader>
        <EmptyState
          icon={Home}
          title="Belum ada KPR"
          desc="Tambahkan KPR rumah atau apartemen Anda untuk memantau sisa pokok pinjaman dan progres pelunasan."
        >
          <button className="btn-primary" onClick={() => open('mortgage')}>
            <Plus size={16} /> Tambah KPR
          </button>
        </EmptyState>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="KPR">
        <AddButton onClick={() => open('mortgage')} />
      </PageHeader>
      <div className="space-y-4">
        {mortgages.map((m) => {
          const paid = Math.max(0, m.original - m.remaining);
          const pct = m.original > 0 ? Math.round((paid / m.original) * 100) : 0;
          return (
            <div key={m.id} className="card p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <button onClick={() => open('mortgage', m.id)} className="text-left">
                  <h3 className="text-xl font-bold">🏠 {m.name || 'Properti KPR'}</h3>
                  <p className="text-xs text-muted">
                    {m.bank} · Bunga {m.rate}%/thn · Jatuh tempo tgl {m.dueDay}
                  </p>
                </button>
                <div className="text-right">
                  <div className="text-xs text-muted">Angsuran / bulan</div>
                  <div className="num text-xl font-extrabold text-accent-strong">{money(m.monthly)}</div>
                </div>
              </div>

              <div className="mt-5">
                <div className="mb-1.5 flex justify-between text-sm">
                  <span className="text-muted">Sisa pokok: <b className="num text-fg">{money(m.remaining)}</b></span>
                  <span className="num font-semibold text-accent-strong">{pct}% terbayar</span>
                </div>
                <Progress value={pct} />
                <div className="num mt-1.5 flex justify-between text-xs text-muted">
                  <span>Terbayar {money(paid)}</span>
                  <span>Pinjaman awal {money(m.original)}</span>
                </div>
              </div>

              <div className="mt-4 flex justify-end gap-2">
                <button className="btn-ghost !py-2 text-xs" onClick={() => open('mortgage', m.id)}>
                  Ubah Detail
                </button>
                <button
                  className="btn-primary !py-2 text-xs"
                  onClick={() => update('mortgages', m.id, { remaining: Math.max(0, m.remaining - m.monthly) })}
                >
                  Catat Angsuran Bulan Ini
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function InstallmentsPage() {
  const { installments, cards, update } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();

  if (installments.length === 0) {
    return (
      <div>
        <PageHeader title="Cicilan">
          <AddButton onClick={() => open('installment')} title="Tambah Cicilan" />
        </PageHeader>
        <EmptyState
          icon={Repeat}
          title="Belum ada cicilan"
          desc="Catat pembelian cicilan 0% maupun berbunga dari kartu kredit atau paylater selain KPR."
        >
          <button className="btn-primary" onClick={() => open('installment')}>
            <Plus size={16} /> Tambah Cicilan
          </button>
        </EmptyState>
      </div>
    );
  }

  const monthlyTotal = installments
    .filter((i) => i.paidMonths < i.months)
    .reduce((a, i) => a + i.perMonth, 0);

  return (
    <div>
      <PageHeader title="Cicilan">
        <AddButton onClick={() => open('installment')} />
      </PageHeader>

      <div className="card mb-5 p-5">
        <div className="text-sm text-muted">Total Beban Cicilan / Bulan</div>
        <div className="num mt-1 text-3xl font-extrabold">{money(monthlyTotal)}</div>
        <div className="mt-1 text-xs text-muted">{installments.length} cicilan tercatat</div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {installments.map((inst) => {
          const card = cards.find((c) => c.id === inst.cardId);
          const leftMonths = Math.max(0, inst.months - inst.paidMonths);
          const leftAmt = leftMonths * inst.perMonth;
          const pct = inst.months > 0 ? Math.round((inst.paidMonths / inst.months) * 100) : 100;
          return (
            <div key={inst.id} className="card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <button onClick={() => open('installment', inst.id)} className="text-left">
                    <div className="font-bold">{inst.name}</div>
                    <div className="text-xs text-muted">
                      {inst.provider || (card ? card.name : 'Cicilan')} · Tgl {inst.dueDay}
                    </div>
                  </button>
                  <span className="num rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-accent-strong">
                    {inst.paidMonths}/{inst.months} bln
                  </span>
                </div>
                <div className="num mt-3 text-xl font-extrabold">
                  {money(inst.perMonth)} <span className="text-xs font-normal text-muted">/ bulan</span>
                </div>
                <Progress value={pct} className="mt-3" />
                <div className="num mt-1.5 flex justify-between text-xs text-muted">
                  <span>Sisa {money(leftAmt)}</span>
                  <span>Total {money(inst.price)}</span>
                </div>
              </div>
              {leftMonths > 0 && (
                <div className="mt-4 flex justify-end gap-2">
                  <button
                    onClick={() => update('installments', inst.id, { paidMonths: Math.min(inst.months, inst.paidMonths + 1) })}
                    className="btn-ghost !px-3.5 !py-1.5 text-xs"
                  >
                    +1 Bulan Lunas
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

export function PersonLoansPage({ kind }: { kind: 'receivable' | 'borrowed' }) {
  const { loans, update } = useStore();
  const open = useUI((s) => s.open);
  const money = useMoney();
  const isRec = kind === 'receivable';
  const items = loans.filter((l) => l.kind === kind);

  if (items.length === 0) {
    return (
      <div>
        <PageHeader title={isRec ? 'Piutang' : 'Pinjaman'}>
          <AddButton onClick={() => open(kind)} />
        </PageHeader>
        <EmptyState
          icon={isRec ? Users : ArrowDownLeft}
          title={isRec ? 'Belum ada piutang' : 'Belum ada uang pinjaman'}
          desc={
            isRec
              ? 'Catat uang yang Anda pinjamkan ke orang lain dan setiap cicilan pengembaliannya. Sisa piutang dihitung ke kekayaan bersih.'
              : 'Catat uang yang Anda pinjam, dari siapa, dan setiap pembayaran kembali. Sisa pinjaman dihitung di kekayaan bersih.'
          }
        >
          <button className="btn-primary" onClick={() => open(kind)}>
            <Plus size={16} /> {isRec ? 'Catat Piutang' : 'Catat Pinjaman'}
          </button>
        </EmptyState>
      </div>
    );
  }

  const totalOwed = items.reduce((a, l) => a + Math.max(0, l.amount - l.repaid), 0);

  return (
    <div>
      <PageHeader title={isRec ? 'Piutang' : 'Pinjaman'}>
        <AddButton onClick={() => open(kind)} />
      </PageHeader>

      <div className="card mb-5 p-5">
        <div className="text-sm text-muted">{isRec ? 'Masih Harus Diterima (Piutang)' : 'Masih Harus Dibayar (Pinjaman)'}</div>
        <div className={clsx('num mt-1 text-3xl font-extrabold', isRec ? 'text-warn' : 'text-danger')}>
          {money(totalOwed)}
        </div>
        <div className="mt-1 text-xs text-muted">{items.length} catatan</div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {items.map((l) => {
          const left = Math.max(0, l.amount - l.repaid);
          const pct = l.amount > 0 ? Math.round((l.repaid / l.amount) * 100) : 100;
          return (
            <div key={l.id} className="card p-5">
              <div className="flex items-start justify-between">
                <button onClick={() => open(kind, l.id)} className="text-left">
                  <div className="text-lg font-bold">{l.person}</div>
                  <div className="text-xs text-muted">{l.note || 'Tanpa catatan'} {l.dueDate ? `· Jatuh tempo ${l.dueDate}` : ''}</div>
                </button>
                <span className={clsx('num font-extrabold', left === 0 ? 'text-success' : isRec ? 'text-warn' : 'text-danger')}>
                  {money(left)}
                </span>
              </div>
              <Progress value={pct} className="mt-3.5" />
              <div className="num mt-2 flex items-center justify-between text-xs text-muted">
                <span>Kembali {money(l.repaid)} dari {money(l.amount)}</span>
                {left > 0 && (
                  <button
                    onClick={() => update('loans', l.id, { repaid: l.amount })}
                    className="font-semibold text-accent-strong hover:underline"
                  >
                    Tandai Lunas
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PayoffPage() {
  const premium = useIsPremium();
  const [strategy, setStrategy] = useState<'snowball' | 'avalanche'>('avalanche');
  const [extra, setExtra] = useState(1_000_000);
  const { cards, transactions, installments, mortgages, loans } = useStore();
  const money = useMoney();

  if (!premium) {
    return (
      <div>
        <PageHeader title="Rencana Lunas" />
        <PremiumLocked
          title="Rencana Lunas"
          desc="Pilih strategi pelunasan utang tercepat (Snowball atau Avalanche) dan lihat kapan Anda bebas utang."
        />
      </div>
    );
  }

  const debts = [
    ...cards
      .filter(isCreditLike)
      .map((c) => ({
        id: c.id,
        name: c.name || c.bank,
        kind: 'Kartu Kredit',
        balance: cardUsed(c, transactions),
        rate: c.interest || 21,
        minPay: Math.max(250_000, Math.round(cardUsed(c, transactions) * 0.1)),
      }))
      .filter((d) => d.balance > 0),
    ...installments
      .filter((i) => i.paidMonths < i.months)
      .map((i) => ({
        id: i.id,
        name: i.name,
        kind: 'Cicilan',
        balance: (i.months - i.paidMonths) * i.perMonth,
        rate: i.withInterest ? 12 : 0,
        minPay: i.perMonth,
      })),
    ...mortgages
      .filter((m) => m.remaining > 0)
      .map((m) => ({
        id: m.id,
        name: m.name || 'KPR',
        kind: 'KPR',
        balance: m.remaining,
        rate: m.rate || 7,
        minPay: m.monthly,
      })),
    ...loans
      .filter((l) => l.kind === 'borrowed' && l.amount > l.repaid)
      .map((l) => ({
        id: l.id,
        name: `Pinjaman ${l.person}`,
        kind: 'Pinjaman',
        balance: l.amount - l.repaid,
        rate: 0,
        minPay: Math.max(200_000, Math.round((l.amount - l.repaid) / 6)),
      })),
  ];

  const ordered = [...debts].sort((a, b) =>
    strategy === 'snowball' ? a.balance - b.balance : b.rate - a.rate || a.balance - b.balance,
  );

  const totalDebt = ordered.reduce((a, d) => a + d.balance, 0);
  const minMonthly = ordered.reduce((a, d) => a + d.minPay, 0);
  const monthlyPower = minMonthly + extra;
  const estMonths = totalDebt > 0 && monthlyPower > 0 ? Math.ceil(totalDebt / monthlyPower) : 0;
  const freeDate = new Date();
  freeDate.setMonth(freeDate.getMonth() + estMonths);

  return (
    <div>
      <PageHeader title="Rencana Lunas">
        <Segmented
          value={strategy}
          onChange={setStrategy}
          options={[
            { value: 'avalanche', label: 'Avalanche (Hemat Bunga)' },
            { value: 'snowball', label: 'Snowball (Saldo Kecil)' },
          ]}
        />
      </PageHeader>

      {ordered.length === 0 ? (
        <EmptyState
          icon={Flag}
          title="Selamat! Anda bebas utang"
          desc="Tidak ada tagihan kartu kredit aktif, cicilan, KPR, maupun pinjaman yang belum lunas."
        />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="card p-5">
              <div className="text-sm text-muted">Total Sisa Utang</div>
              <div className="num mt-1 text-2xl font-extrabold">{money(totalDebt)}</div>
            </div>
            <div className="card p-5">
              <div className="text-sm text-muted">Estimasi Bebas Utang</div>
              <div className="mt-1 text-2xl font-extrabold text-accent-strong">
                {MONTHS_ID[freeDate.getMonth()]} {freeDate.getFullYear()}
              </div>
              <div className="mt-1 text-xs text-muted">Sekitar {estMonths} bulan lagi</div>
            </div>
            <div className="card p-5">
              <div className="text-sm text-muted">Tambahan Bayar / Bulan</div>
              <input
                type="range"
                min={0}
                max={10_000_000}
                step={250_000}
                value={extra}
                onChange={(e) => setExtra(Number(e.target.value))}
                className="mt-2 w-full accent-sky-500"
              />
              <div className="num text-sm font-bold text-fg">
                + {money(extra)} <span className="font-normal text-muted">(Total {money(monthlyPower)}/bln)</span>
              </div>
            </div>
          </div>

          <div className="card divide-y divide-line overflow-hidden">
            {ordered.map((d, idx) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-3.5">
                  <span
                    className={clsx(
                      'grid h-8 w-8 place-items-center rounded-full text-sm font-bold',
                      idx === 0 ? 'bg-primary text-primary-fg' : 'bg-surface-2 text-muted',
                    )}
                  >
                    {idx + 1}
                  </span>
                  <div>
                    <div className="font-bold">
                      {d.name}{' '}
                      {idx === 0 && (
                        <span className="ml-1.5 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-strong">
                          Fokus Utama
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted">
                      {d.kind} · Bunga {d.rate}%/thn · Min {money(d.minPay)}/bln
                    </div>
                  </div>
                </div>
                <div className="num text-right font-extrabold">{money(d.balance)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
