import { cashBalance } from '../lib/finance';
import { WorkspaceRules } from './WorkspaceRules';
import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { books, info, type Kind, type Space } from '../lib/workspaces';
import { useStore, uid } from '../lib/store';
import { useMoney } from '../lib/format';

export function WorkspaceBar() {
  const s = useStore();
  const navigate = useNavigate();
  return (
    <nav
      aria-label="Ruang keuangan"
      className="flex items-center gap-3 border-b border-line bg-surface px-4 text-sm font-bold"
    >
      <select
        aria-label="Pilih ruang"
        className="min-h-11 min-w-0 flex-1 truncate bg-surface"
        value={s.active.id}
        onChange={(e) => {
          s.switchSpace(e.target.value);
          navigate('/overview');
        }}
      >
        {books(s)
          .filter((b) => !b.archived)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((b) => (
            <option key={b.id} value={b.id}>
              {b.icon} {b.name}
            </option>
          ))}
      </select>
      <Link className="grid min-h-11 place-items-center text-accent-strong" to="/workspaces">
        Kelola
      </Link>
      <Link className="grid min-h-11 place-items-center text-accent-strong" to="/reports">
        Laporan
      </Link>
    </nav>
  );
}

function Editor({ space, canArchive }: { space?: Space; canArchive?: boolean }) {
  const save = useStore((s) => s.saveSpace);
  const [error, setError] = useState('');
  return (
    <form
      aria-label={space ? 'Ubah ' + space.name : 'Tambah ruang'}
      className="space-y-3 pb-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const name = String(data.get('name')).trim();
        const icon = String(data.get('icon')).trim();
        if (!name || !icon) return setError('Nama dan ikon wajib diisi.');
        setError('');
        save({ ...space, id: space?.id ?? uid(), name, icon, kind: space?.kind ?? (data.get('kind') as Kind) });
        e.currentTarget.closest('details')?.removeAttribute('open');
        if (!space) e.currentTarget.reset();
      }}
    >
      <div className="flex gap-2">
        <input
          aria-label="Ikon"
          className="field !w-20"
          name="icon"
          maxLength={10}
          defaultValue={space?.icon ?? '📒'}
          required
        />
        <input
          className="field min-w-0"
          name="name"
          aria-label="Nama ruang"
          placeholder="Nama ruang"
          maxLength={40}
          defaultValue={space?.name}
          required
        />
      </div>
      {!space && (
        <select className="field" aria-label="Jenis ruang" name="kind">
          <option value="personal">Personal</option>
          <option value="business">Bisnis</option>
          <option value="freelance">Freelancer</option>
        </select>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary">{space ? 'Simpan' : 'Buat ruang'}</button>
        {space && (canArchive || space.archived) && (
          <button type="button" className="btn-ghost" onClick={() => save({ ...space, archived: !space.archived })}>
            {space.archived ? 'Pulihkan' : 'Arsipkan'}
          </button>
        )}
      </div>
    </form>
  );
}

export function Workspaces() {
  const s = useStore();
  const money = useMoney();
  const all = books(s);
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-bold">Ruang keuangan</h1>
      <p className="text-sm text-muted">
        Saldo tunai dan debit saat ini. Pilih ruang untuk mengubah nama, ikon, atau status arsip.
      </p>
      <p className="num text-xl font-bold">
        Total{' '}
        {money(
          all.reduce((n, b) => n + cashBalance(b), 0),
          { currency: 'IDR', symbol: true, decimals: false },
        )}
      </p>
      <div className="divide-y divide-line">
        {all.map((b) => (
          <details key={b.id}>
            <summary className="cursor-pointer py-4 font-semibold break-words">
              {b.icon} {b.name} {b.archived ? '· Arsip' : ''}
              {(b.id === 'shared' || (b.id === 'personal' && s.sharedPersonal)) && ' · Dibagikan'}
              <span className="num block pl-5 text-accent-strong">
                {money(cashBalance(b), { currency: 'IDR', symbol: true, decimals: false })}
              </span>
            </summary>
            {b.id !== 'shared' && <Editor space={info(b)} canArchive={all.filter((x) => !x.archived).length > 1} />}
            {!b.archived && (
              <Link className="btn-ghost mb-3" to="/overview" onClick={() => s.switchSpace(b.id)}>
                Buka ruang
              </Link>
            )}
          </details>
        ))}
      </div>
      {s.active.id !== 'shared' || s.others.length > 0 ? (
        <details>
          <summary className="cursor-pointer py-3 font-bold text-accent-strong">+ Tambah ruang</summary>
          <Editor />
        </details>
      ) : (
        <p>Mode pasangan. Lepas tautan untuk kembali ke ruang pribadi.</p>
      )}
      <WorkspaceRules />
      <Link className="btn-ghost" to="/cards">
        Rekening dan dompet
      </Link>
    </section>
  );
}
