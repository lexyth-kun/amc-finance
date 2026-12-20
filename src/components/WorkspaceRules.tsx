import { moveWallet } from '../lib/workspaces';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PROVIDERS } from '../lib/notif/providers';
import { useStore, uid } from '../lib/store';

export function WorkspaceRules() {
  const s = useStore();
  const { cards, active, categories, update, rules = [] } = s;
  const privateBook = (id: string) => id !== 'shared' && !(id === 'personal' && s.sharedPersonal);
  const targets = s.others.filter((b) => !b.archived && privateBook(b.id));
  const [notice, setNotice] = useState('');
  const title = (id: string) => categories.find((c) => c.id === id)?.name ?? '';
  const cardName = (id: string) => cards.find((c) => c.id === id)?.name || 'Semua rekening';
  return (
    <details className="border-t border-line py-3 text-sm">
      <summary className="cursor-pointer py-3 text-base font-bold">Auto-Catat · {active.name}</summary>
      <p className="mb-3 text-muted">
        Salin frasa unik yang menunjukkan rekening di notifikasi, misalnya “dari Kantong Bisnis”. Hindari nomor lengkap, PIN
        dan OTP. Tanpa satu kecocokan pasti, periksa di Perlu Konfirmasi.
      </p>
      {!cards.length && (
        <Link to="/cards" className="btn-ghost">
          Tambah dompet dulu
        </Link>
      )}
      {cards.map((c) => (
        <form
          key={c.id}
          aria-label={'Pemetaan ' + c.name}
          className="space-y-2 pb-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const key = String(f.get('key')).trim();
            const provider = String(f.get('provider'));
            if (
              provider &&
              (!key ||
                key.length < 3 ||
                /\d{7}|\b(otp|pin|cvv)\b/i.test(key) ||
                PROVIDERS.some((p) => p.name.toLowerCase() === key.toLowerCase() || p.key === key.toLowerCase()))
            )
              return setNotice('Isi frasa rekening yang unik tanpa data rahasia.');
            update('cards', c.id, { notificationProvider: provider, notificationKey: provider ? key : '' });
            setNotice('Pemetaan ' + c.name + ' disimpan.');
          }}
        >
          <h3 className="font-bold">{c.name || c.bank}</h3>
          {privateBook(active.id) && !!targets.length && (
            <label className="block">
              Ruang rekening
              <select
                className="field"
                value={active.id}
                onChange={(e) => {
                  const target = targets.find((b) => b.id === e.target.value);
                  if (
                    !target ||
                    !window.confirm(
                      'Pindahkan rekening, saldo awal, transaksi, cicilan, dan aturan rekening ke ' + target.name + '?',
                    )
                  )
                    return;
                  const next = moveWallet(s, c.id, target.id);
                  if (!next) return setNotice('Rekening tidak dapat dipindahkan. Periksa data ganda.');
                  useStore.setState(next);
                  setNotice('Rekening dipindahkan ke ' + target.name + '.');
                }}
              >
                <option value={active.id}>{active.name}</option>
                {targets.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <select className="field" name="provider" aria-label="Aplikasi bank" defaultValue={c.notificationProvider}>
            <option value="">Tidak dipetakan</option>
            {PROVIDERS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
              </option>
            ))}
          </select>
          <input
            name="key"
            className="field"
            aria-label="Penanda rekening"
            placeholder="Frasa rekening atau kantong"
            maxLength={80}
            defaultValue={c.notificationKey}
          />
          <button className="btn-ghost">Simpan pemetaan</button>
        </form>
      ))}
      <h3 className="font-bold">Aturan kategori</h3>
      {rules.map((r) => (
        <div key={r.id} className="flex items-center justify-between gap-2 border-b border-line py-2">
          <span className="min-w-0 break-words">
            {[cardName(r.cardId), r.merchant, r.description, title(r.fromCategory)].filter(Boolean).join(' · ')} →{' '}
            {title(r.toCategory)}
          </span>
          <button className="btn-ghost" onClick={() => useStore.setState({ rules: rules.filter((x) => x.id !== r.id) })}>
            Hapus
          </button>
        </div>
      ))}
      <form
        aria-label="Aturan kategori"
        className="mt-3 space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const get = (key: string) => String(f.get(key) ?? '').trim();
          const rule = {
            id: uid(),
            cardId: get('card'),
            merchant: get('merchant'),
            description: get('description'),
            fromCategory: get('from'),
            toCategory: get('to'),
          };
          useStore.setState({ rules: [...rules, rule] });
          e.currentTarget.reset();
          setNotice('Aturan disimpan untuk ' + active.name + '.');
        }}
      >
        <p className="text-muted">
          Semua syarat yang diisi harus cocok. Aturan hanya berlaku di ruang ini setelah rekening teridentifikasi.
        </p>
        <select name="card" className="field" aria-label="Syarat rekening">
          <option value="">Semua rekening</option>
          {cards.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name || c.bank}
            </option>
          ))}
        </select>
        <input
          name="merchant"
          className="field"
          placeholder="Merchant atau klien"
          aria-label="Merchant atau klien"
          maxLength={80}
        />
        <input
          name="description"
          className="field"
          placeholder="Deskripsi mengandung"
          aria-label="Deskripsi mengandung"
          maxLength={100}
        />
        {['from', 'to'].map((key) => (
          <select
            key={key}
            name={key}
            aria-label={key === 'from' ? 'Kategori awal' : 'Kategori hasil'}
            className="field"
            required={key === 'to'}
          >
            <option value="">{key === 'from' ? 'Semua kategori awal' : 'Pilih kategori hasil'}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.kind === 'income' ? 'Masuk' : 'Keluar'} · {c.name}
              </option>
            ))}
          </select>
        ))}
        <button className="btn-primary">Simpan aturan</button>
      </form>
      <p role="status" className="py-2 font-semibold">
        {notice}
      </p>
      <Link className="btn-ghost" to="/auto-notif?tab=review">
        Perlu Konfirmasi
      </Link>
    </details>
  );
}
