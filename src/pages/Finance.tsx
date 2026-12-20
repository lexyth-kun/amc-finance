import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Eye, EyeOff, Plus } from 'lucide-react';
import { useStore } from '../lib/store';
import { useMoney } from '../lib/format';
import { useUI } from '../lib/ui';
import { useAutoNotif } from '../lib/autoNotif';
import { books } from '../lib/workspaces';
import { csv, jakartaDate, range, report, type Period, type Group } from '../lib/finance';
import { TxRow } from '../components/TxRow';

const periods = { day: 'Hari ini', week: 'Minggu ini', month: 'Bulan ini', year: 'Tahun ini', custom: 'Pilih tanggal' };
const groups = { day: 'Harian', week: 'Mingguan', month: 'Bulanan' };
const labels = {
  stock: 'Pembelian stok',
  operations: 'Biaya operasional',
  refund: 'Refund',
  deposit: 'Deposit pelanggan',
  capital: 'Setoran owner',
  draw: 'Penarikan owner',
};
function Bar({ amount, total, out = false }: { amount: number; total: number; out?: boolean }) {
  return (
    <div aria-hidden className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2">
      <div
        className={out ? 'h-full bg-orange-500' : 'h-full bg-accent-strong'}
        style={{ width: (total ? (100 * amount) / total : 0) + '%' }}
      />
    </div>
  );
}
export default function Finance({ dashboard = false }: { dashboard?: boolean }) {
  const s = useStore();
  const all = books(s);
  const open = useUI((u) => u.open);
  const format = useMoney();
  const money = (n: number) => format(n, { currency: 'IDR', symbol: true, decimals: false });
  const reviews = useAutoNotif((u) => u.reviewCount);
  const [period, setPeriod] = useState<Period>('month');
  const [group, setGroup] = useState<Group>('day');
  const [custom, setCustom] = useState({ from: jakartaDate().slice(0, 7) + '-01', to: jakartaDate() });
  const [combined, setCombined] = useState(false);
  const [limit, setLimit] = useState(dashboard ? 5 : 30);
  const dates = range(period, custom);
  const valid = dates.from && dates.to && dates.from <= dates.to;
  const scope = combined ? 'all' : s.active.id;
  const result = report(all, scope, dates, group);
  const { balance, totals, net, series, expenses, rows } = result;
  const business = !combined && s.active.kind === 'business';
  const freelance = !combined && s.active.kind === 'freelance';
  const max = Math.max(1, ...series.map(([, v]) => Math.abs(v.income - v.expense)));
  const compare = Math.max(1, totals.income, totals.expense);
  function download() {
    const link = document.createElement('a');
    link.download = 'utuh-' + scope + '-' + dates.from + '-' + dates.to + '.csv';
    link.href = URL.createObjectURL(new Blob([csv(result)], { type: 'text/csv;charset=utf-8' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const amountRow = (label: string, value: number) => (
    <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5 text-sm">
      <span>{label}</span>
      <strong className="num break-all">{money(value)}</strong>
    </div>
  );
  return (
    <div className="space-y-5 pb-8">
      <header className="flex items-center justify-between gap-2">
        <h1 className="min-w-0 break-words text-xl font-bold">{dashboard ? s.active.name : 'Laporan kas'}</h1>
        {dashboard ? (
          <button className="btn-primary shrink-0" onClick={() => open('quick')}>
            <Plus size={16} />
            Catat
          </button>
        ) : (
          <button className="btn-ghost shrink-0" disabled={!valid || !rows.length} onClick={download}>
            <Download size={16} />
            CSV
          </button>
        )}
      </header>
      <div className="space-y-2">
        {!dashboard && (
          <select
            className="field !appearance-auto"
            aria-label="Cakupan laporan"
            value={combined ? 'all' : 'one'}
            onChange={(e) => setCombined(e.target.value === 'all')}
          >
            <option value="one">{s.active.name}</option>
            <option value="all">Semua ruang termasuk arsip</option>
          </select>
        )}
        <div className="flex gap-2 text-sm">
          <select
            className="field !appearance-auto min-w-0 flex-1"
            aria-label="Periode"
            value={period}
            onChange={(e) => setPeriod(e.target.value as Period)}
          >
            {Object.entries(periods).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <select
            className="field !appearance-auto min-w-0 flex-1"
            aria-label="Kelompok waktu"
            value={group}
            onChange={(e) => setGroup(e.target.value as Group)}
          >
            {Object.entries(groups).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
        {period === 'custom' && (
          <div className="grid grid-cols-2 gap-2 text-sm">
            {(['from', 'to'] as const).map((k) => (
              <label className="min-w-0" key={k}>
                {k === 'from' ? 'Mulai' : 'Sampai'}
                <input
                  type="date"
                  className="field min-w-0 !px-2"
                  value={custom[k]}
                  onChange={(e) => setCustom({ ...custom, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
        )}
        {valid ? (
          <p className="text-xs text-muted">
            {dates.from} – {dates.to} · WIB
          </p>
        ) : (
          <p role="alert">Lengkapi tanggal dan periksa urutannya.</p>
        )}
      </div>
      {valid && (
        <>
          <section className="card space-y-3 p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Saldo kas saat ini</h2>
              <button
                className="grid size-11 place-items-center"
                aria-label={s.settings.hideAmounts ? 'Tampilkan saldo' : 'Sembunyikan saldo'}
                onClick={() => s.setSettings({ hideAmounts: !s.settings.hideAmounts })}
              >
                {s.settings.hideAmounts ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <p className="num break-all text-3xl font-bold tracking-tight">{money(balance)}</p>
            <p className="text-xs text-muted">Tunai, debit, dan mutasi tanpa dompet</p>
            <div className="border-t border-line pt-2">
              {amountRow('Uang masuk', totals.income)}
              <Bar amount={totals.income} total={compare} />
              {amountRow('Uang keluar', totals.expense)}
              <Bar out amount={totals.expense} total={compare} />
            </div>
            <div className="border-t border-line text-accent-strong">{amountRow('Arus kas bersih', net)}</div>
          </section>
          {dashboard && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-accent-strong">
              <Link className="py-3" to="/cards">
                Rekening & dompet
              </Link>
              <Link className="py-3" to="/auto-notif?tab=review">
                Perlu Konfirmasi · {reviews} di akun
              </Link>
            </div>
          )}
          {(business || freelance) && (
            <section>
              <h2 className="mb-2 text-lg font-bold">{business ? 'Aktivitas bisnis' : 'Aktivitas proyek'}</h2>
              <div className="divide-y divide-line">
                {amountRow(business ? 'Pendapatan penjualan' : 'Pendapatan proyek', totals.sales)}
                {business
                  ? Object.entries(labels).map(([k, label]) => amountRow(label, totals[k as keyof typeof labels]))
                  : amountRow('Biaya proyek dan operasional', totals.operations)}
                {!!totals.tests && amountRow('Arus kas uji', totals.tests)}
              </div>
              {business && (
                <p className="mt-2 text-sm text-muted">
                  Laba belum dihitung. Perlu HPP barang terjual. Pembelian stok dicatat saat kas keluar. Deposit dan
                  transaksi uji dikecualikan dari omzet.
                </p>
              )}
              {!!totals.unknown && (
                <p className="mt-2 text-sm font-semibold">{totals.unknown} transaksi belum diklasifikasi</p>
              )}
            </section>
          )}
          {!!series.length && (
            <section>
              <h2 className="font-bold">Arus kas bersih · {groups[group]}</h2>
              <div className="mt-3 flex h-28 items-center gap-px border-y border-line" aria-hidden>
                {series.map(([key, { income, expense }]) => (
                  <div key={key} className="relative h-full min-w-0 flex-1">
                    <div className="absolute top-1/2 w-full border-t border-line" />
                    <div
                      className={
                        'absolute left-0 w-full rounded-sm ' +
                        (income >= expense ? 'bottom-1/2 bg-accent-strong' : 'top-1/2 bg-orange-500')
                      }
                      style={{ height: (Math.abs(income - expense) / max) * 48 + '%' }}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-1 flex justify-between text-xs text-muted">
                <span>{series[0][0]}</span>
                <span>{series.at(-1)?.[0]}</span>
              </div>
              <details>
                <summary className="cursor-pointer py-3 text-sm font-semibold text-accent-strong">
                  Rincian per {group === 'day' ? 'hari' : group === 'week' ? 'Senin' : 'bulan'}
                </summary>
                {series.map(([key, v]) => (
                  <div key={key} className="border-t border-line py-2">
                    {amountRow(key, v.income - v.expense)}
                    <p className="text-xs text-muted">
                      Masuk {money(v.income)} · Keluar {money(v.expense)}
                    </p>
                  </div>
                ))}
              </details>
            </section>
          )}
          {!!expenses.length && (
            <section className="space-y-2">
              <h2 className="font-bold">Distribusi uang keluar</h2>
              {expenses.map(([key, v]) => (
                <div key={key}>
                  {amountRow(key, v)}
                  <Bar amount={v} total={totals.expense} />
                </div>
              ))}
            </section>
          )}
          <details>
            <summary className="cursor-pointer py-3 font-bold">Arus kas per kategori</summary>
            {result.categories.map(([key, v]) => amountRow(key, v))}
          </details>
          <section>
            <h2 className="mb-2 font-bold">{dashboard ? 'Mutasi terbaru' : 'Riwayat transaksi'}</h2>
            {!rows.length && <p className="py-4 text-sm text-muted">Belum ada transaksi di periode ini.</p>}
            <div className="divide-y divide-line">
              {rows.slice(0, limit).map(({ book, category, t, spaceId }) =>
                combined ? (
                  <div key={spaceId + t.id} className="py-2">
                    {amountRow(t.note || category, t.type === 'income' ? t.amount : -t.amount - t.adminFee)}
                    <p className="text-xs text-muted">
                      {t.date} · {book} · {category}
                      {t.test ? ' · Uji' : ''}
                      {t.pending ? ' · Pending' : ''}
                    </p>
                  </div>
                ) : (
                  <TxRow key={t.id} t={t} showDate />
                ),
              )}
            </div>
            {rows.length > limit && (
              <button className="btn-ghost" onClick={() => setLimit(limit + 30)}>
                Tampilkan lagi
              </button>
            )}
          </section>
          {dashboard && (
            <button className="btn-ghost" disabled={!rows.length} onClick={download}>
              Ekspor CSV periode ini
            </button>
          )}
        </>
      )}
    </div>
  );
}
