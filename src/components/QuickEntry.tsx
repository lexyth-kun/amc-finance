import {books} from '../lib/workspaces';
import { useMemo, useState } from 'react';
import { ArrowDown, SlidersHorizontal, Trash2 } from 'lucide-react';
import clsx from 'clsx';
import { canAdd, cardBalance, isCreditLike, useStore } from '../lib/store';
import { useUI } from '../lib/ui';
import { dayLabel, formatInput, parseAmount, todayKey, useMoney } from '../lib/format';
import { byNewest } from '../lib/wallets';
import { BankLogo } from './BankLogo';
import { saveTransfer } from '../lib/transfer';
import { useViewport } from '../lib/viewport';
import type { Card } from '../lib/types';
import { Sheet } from './ui';
import { useToast } from './MangaFX';

type Tab = 'expense' | 'income' | 'transfer';
const TABS: { id: Tab; label: string }[] = [
  { id: 'expense', label: 'Pengeluaran' },
  { id: 'income', label: 'Pemasukan' },
  { id: 'transfer', label: 'Pindah Saldo' },
];
const NOMINALS = [10_000, 20_000, 50_000, 100_000];
const ADMIN_FEES = [0, 1000, 2500, 6500];
const LAST_WALLET_KEY = 'amc-quick-wallet';

const lastWallet = () => {
  try {
    return localStorage.getItem(LAST_WALLET_KEY) ?? '';
  } catch {
    return '';
  }
};

function WalletDot({ card }: { card: Pick<Card, 'bank' | 'name' | 'type'> }) {
  return <BankLogo card={card} size="sm" priority="low" />;
}

function WalletPicker({ label, value, onChange, cards, allowNone, exclude }: {
  label: string; value: string; onChange: (id: string) => void; cards: Card[]; allowNone?: boolean; exclude?: string;
}) {
  const list = cards.filter((c) => c.id !== exclude);
  const chip = (on: boolean) =>
    clsx('flex shrink-0 items-center gap-1.5 rounded-full border py-1.5 pl-1.5 pr-3 text-sm font-semibold', on ? 'border-accent bg-accent-soft text-accent-strong' : 'border-line bg-surface');
  return (
    <fieldset>
      <legend className="mb-1.5 text-[13px] font-semibold text-muted">{label}</legend>
      <div className="hscroll -mx-4 gap-2 px-4">
        {list.map((c) => (
          <button key={c.id} type="button" aria-pressed={value === c.id} onClick={() => onChange(c.id)} className={chip(value === c.id)}>
            <WalletDot card={c} /> {c.name || c.bank}
          </button>
        ))}
        {allowNone && (
          <button type="button" aria-pressed={value === ''} onClick={() => onChange('')} className={clsx(chip(value === ''), '!pl-3')}>
            Tanpa dompet
          </button>
        )}
      </div>
    </fieldset>
  );
}

/** Catat cepat: nominal → dompet → kategori → simpan. Juga dipakai untuk mengedit pindah saldo. */
export function QuickEntry() {
  const { editId, preset, close, open, showUpgrade } = useUI();
  const state=useStore();
  const { transactions, cards, categories, add, remove,others }=state;
  const all=books(state);
  const transferWallets=all.filter(b=>!b.archived||b.transactions.some(t=>t.transferId&&t.transferId===transactions.find(x=>x.id===editId)?.transferId)).flatMap(b=>b.cards.map(c=>({...c,name:b.name+' · '+(c.name||c.bank)})));
  const [test,setTest]=useState(false);
  const toast = useToast((s) => s.push);
  const money = useMoney();
  const keyboardOpen = useViewport((s) => s.keyboardOpen);

  const group = useMemo(() => {
    const id = transactions.find((t) => t.id === editId)?.transferId;
    if (!id) return null;
    const rows = [...transactions,...others.flatMap(b=>b.transactions)].filter((t) => t.transferId === id);
    return { id, out: rows.find((r) => r.transferRole === 'out'), in: rows.find((r) => r.transferRole === 'in'), fee: rows.find((r) => r.transferRole === 'fee') };
  }, [editId, transactions,others]);

  // Dompet tunai & debit dulu, kartu kredit belakangan.
  const wallets = useMemo(() => [...cards].sort((a, b) => Number(isCreditLike(a)) - Number(isCreditLike(b))), [cards]);
  const exists = (id: unknown) => wallets.some((c) => c.id === id);

  const [tab, setTab] = useState<Tab>(group ? 'transfer' : ((preset.tab as Tab) ?? 'expense'));
  const [amount, setAmount] = useState(group?.out?.amount ?? group?.in?.amount ?? (preset.amount as number) ?? 0);
  const [note, setNote] = useState(group?.out?.note ?? (preset.note as string) ?? '');
  const [walletId, setWalletId] = useState<string>(() => {
    const want = (preset.cardId as string | undefined) ?? lastWallet();
    return exists(want) ? want : (wallets[0]?.id ?? '');
  });
  const [toId, setToId] = useState<string>(() => group?.in?.cardId ?? '');
  const [fromId, setFromId] = useState<string>(() => group?.out?.cardId ?? walletId);
  const [fee, setFee] = useState(group?.fee?.amount ?? 0);
  const [date, setDate] = useState(group?.out?.date ?? todayKey());
  const [categoryId, setCategoryId] = useState('');
  const [error, setError] = useState('');

  // Kategori yang paling sering dipakai belakangan ini muncul paling depan.
  const cats = useMemo(() => {
    const recent = [...transactions].sort(byNewest).slice(0, 60);
    const rank = new Map<string, number>();
    for (const t of recent) rank.set(t.categoryId, (rank.get(t.categoryId) ?? 0) + 1);
    return categories.filter((c) => c.kind === tab).sort((a, b) => (rank.get(b.id) ?? 0) - (rank.get(a.id) ?? 0));
  }, [categories, transactions, tab]);
  const chosenCat = categoryId || cats.find(c=>c.id===(tab==='income'?'other-inc':'other-exp')&&c.name==='Belum diklasifikasi')?.id || cats[0]?.id || '';

  const save = () => {
    if (!Number.isSafeInteger(amount)||amount <= 0) return setError('Isi nominalnya dulu.');
    if (tab === 'transfer') {
      if (!fromId || !toId) return setError('Pilih dompet asal dan tujuan.');
      if (fromId === toId) return setError('Dompet asal dan tujuan harus berbeda.');
      if([fromId,toId].some(id=>transferWallets.filter(c=>c.id===id).length!==1))return setError('Periksa rekening asal dan tujuan.');
      saveTransfer({ fromId, toId, amount, fee, note, date }, group?.id);
      toast(group ? 'Pindah saldo diperbarui' : `Pindah saldo ${money(amount)} tersimpan`, { badge: 'OK', tone: 'success' });
      return close();
    }
    if (!canAdd('transactionsPerMonth')) return showUpgrade('transactionsPerMonth');
    add('transactions', {
      test,type: tab, amount, note: note.trim(), cardId: walletId || null, date, categoryId: chosenCat, pending: false, repeat: 'never',
      exclude: false, adminFee: 0, reimbursed: 0, tags: [], createdAt: new Date().toISOString(), source: 'manual',
    });
    try {
      localStorage.setItem(LAST_WALLET_KEY, walletId);
    } catch {
      // penyimpanan penuh / diblokir: pilihan dompet terakhir tidak diingat
    }
    toast(`${tab === 'income' ? 'Pemasukan' : 'Pengeluaran'} ${money(amount)} tersimpan`, { badge: 'OK', tone: 'success' });
    close();
  };

  const from = cards.find((c) => c.id === fromId);

  return (
    <Sheet title={group ? 'Ubah pindah saldo' : 'Catat transaksi'} onClose={close} onSave={save}>
      {!group && (
        <div role="tablist" className="mb-1 grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => { setTab(t.id); setCategoryId(''); setError(''); }}
              className={clsx('rounded-xl py-2 text-[13.5px] font-semibold', tab === t.id ? 'bg-surface text-fg shadow-sm' : 'text-muted')}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      <label className="flex items-baseline justify-center gap-1.5 py-2">
        <span className="text-2xl font-bold text-muted">Rp</span>
        <input
          autoFocus
          inputMode="numeric"
          enterKeyHint="done"
          aria-label="Nominal"
          value={formatInput(amount)}
          placeholder="0"
          onChange={(e) => { setAmount(parseAmount(e.target.value)); setError(''); }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          style={{ width: `${Math.min(13, Math.max(2, formatInput(amount).length + 0.5))}ch` }}
          className={clsx(
            'num min-w-0 max-w-full bg-transparent text-[40px] font-bold leading-tight outline-none placeholder:text-muted/60',
            tab === 'income' ? 'text-success' : tab === 'expense' ? 'text-danger' : 'text-fg',
          )}
        />
      </label>
      <div className="mb-3 flex justify-center gap-2">
        {NOMINALS.map((n) => (
          <button key={n} type="button" onClick={() => { setAmount((a) => a + n); setError(''); }} className="num rounded-full bg-surface-2 px-3 py-1.5 text-[13px] font-semibold text-accent-strong">
            +{n / 1000}rb
          </button>
        ))}
      </div>

      <div className="space-y-3.5">
        {tab === 'transfer' ? (
          transferWallets.length < 2 ? (
            <div className="rounded-2xl bg-surface-2 p-4 text-sm">
              <p className="text-muted">Pindah saldo butuh minimal dua dompet, misalnya bank dan e-wallet.</p>
              <button type="button" onClick={() => open('card')} className="mt-2 font-semibold text-accent-strong">Tambah dompet</button>
            </div>
          ) : (
            <>
              <WalletPicker label="Dari dompet" value={fromId} onChange={setFromId} cards={transferWallets} exclude={toId} />
              {from && !isCreditLike(from) && <p className="num !mt-1 text-[12.5px] text-muted">Saldo {money(cardBalance(from, transactions))}</p>}
              <div className="!my-1 flex justify-center text-muted"><ArrowDown size={18} aria-hidden /></div>
              <WalletPicker label="Ke dompet" value={toId} onChange={setToId} cards={transferWallets} exclude={fromId} />
              <fieldset>
                <legend className="mb-1.5 text-[13px] font-semibold text-muted">Biaya admin</legend>
                <div className="flex flex-wrap gap-2">
                  {[...new Set([...ADMIN_FEES, fee])].sort((a, b) => a - b).map((f) => (
                    <button key={f} type="button" aria-pressed={fee === f} onClick={() => setFee(f)}
                      className={clsx('num rounded-full border px-3 py-1.5 text-[13px] font-semibold', fee === f ? 'border-accent bg-accent-soft text-accent-strong' : 'border-line')}>
                      {f ? `Rp${f.toLocaleString('id-ID')}` : 'Gratis'}
                    </button>
                  ))}
                </div>
              </fieldset>
            </>
          )
        ) : (
          <>
            <WalletPicker label={tab === 'income' ? 'Masuk ke' : 'Bayar pakai'} value={walletId} onChange={setWalletId} cards={wallets} allowNone />
            <fieldset>
              <legend className="mb-1.5 text-[13px] font-semibold text-muted">Kategori</legend>
              <div className="grid grid-cols-3 gap-1.5">
                {cats.map((c) => (
                  <button key={c.id} type="button" aria-pressed={chosenCat === c.id} onClick={() => setCategoryId(c.id)}
                    className={clsx('flex min-w-0 flex-col items-center gap-0.5 rounded-xl border px-1 py-2', chosenCat === c.id ? 'border-accent bg-accent-soft' : 'border-transparent bg-surface-2')}>
                    <span className="text-xl leading-none">{c.icon}</span>
                    <span className="flex min-h-[2.1em] w-full items-center justify-center text-center text-[11.5px] font-medium leading-[1.05]">{c.name}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          </>
        )}

        {tab!=='transfer'&&<label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={test} onChange={e=>setTest(e.target.checked)}/>Transaksi uji</label>}
        <div className="flex gap-2">
          <input className="field min-w-0 flex-1" aria-label="Catatan" placeholder="Catatan (opsional)" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
          <label className="relative flex shrink-0 items-center rounded-full bg-surface-2 px-4 text-sm font-semibold">
            {date === todayKey() ? 'Hari ini' : dayLabel(date)}
            <input type="date" aria-label="Tanggal" value={date} max="2099-12-31" onChange={(e) => e.target.value && setDate(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
          </label>
        </div>
      </div>

      <div className="sheet-footer">
        {error && <p role="alert" className="mb-2 text-center text-sm font-semibold text-danger">{error}</p>}
        <button type="button" onClick={save} className="btn-primary h-12 w-full justify-center text-[15px]">
          {group ? 'Simpan perubahan' : amount > 0 ? `Simpan ${money(amount)}` : 'Simpan'}
        </button>
        <div className={clsx('mt-1 flex justify-center', keyboardOpen && 'hidden')}>
          {group ? (
            <button type="button" onClick={() => { if (editId) remove('transactions', editId); close(); }} className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-danger">
              <Trash2 size={15} /> Hapus pindah saldo
            </button>
          ) : tab !== 'transfer' && (
            <button type="button" onClick={() => open('tx', null, { test,type: tab, amount, note, cardId: walletId, categoryId: chosenCat, date })} className="flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-accent-strong">
              <SlidersHorizontal size={15} /> Opsi lengkap
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** Ganti kategori satu transaksi dalam satu ketukan. */
export function CategorySheet() {
  const { editId, close, open } = useUI();
  const { transactions, categories, update } = useStore();
  const toast = useToast((s) => s.push);
  const t = transactions.find((x) => x.id === editId);
  if (!t) return null;
  return (
    <Sheet title="Ganti kategori" onClose={close}>
      <p className="mb-3 truncate text-center text-sm text-muted">{t.note || 'Transaksi'}</p>
      <div className="grid grid-cols-3 gap-2">
        {categories.filter((c) => c.kind === t.type).map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c.id === t.categoryId}
            onClick={() => {
              update('transactions', t.id, { categoryId: c.id });
              toast(`Kategori diubah ke ${c.name}`, { badge: 'OK', tone: 'success' });
              close();
            }}
            className={clsx('flex min-w-0 flex-col items-center gap-1 rounded-2xl border px-2 py-3', c.id === t.categoryId ? 'border-accent bg-accent-soft' : 'border-transparent bg-surface-2')}
          >
            <span className="text-2xl leading-none">{c.icon}</span>
            <span className="w-full truncate text-center text-[13px] font-medium">{c.name}</span>
          </button>
        ))}
      </div>
      <button type="button" onClick={() => open('tx', t.id)} className="mx-auto mt-3 block px-3 py-2 text-sm font-semibold text-accent-strong">Edit transaksi lengkap</button>
    </Sheet>
  );
}
