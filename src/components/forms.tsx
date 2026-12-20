import {books,moveEntry} from '../lib/workspaces';
import { useRef, useState, type ReactNode } from 'react';
import { Lock, Plus, Trash2, Minus, ChevronUp, ChevronDown, ImagePlus, Globe, Search, X } from 'lucide-react';
import clsx from 'clsx';
import { useUI } from '../lib/ui';
import { useStore, canAdd, useIsPremium, ALL_TILES, type TileId } from '../lib/store';
import { CURRENCIES, formatInput, parseAmount, todayKey, monthKey, monthLabel, useMoney } from '../lib/format';
import type { AssetCategory, BillFrequency, Card, CardType, Repeat, TxType } from '../lib/types';
import { CARD_NETWORKS, CARD_REGIONS, WORLD_CARD_DESIGNS, type CardRegion, type WorldCardDesign } from '../lib/cardDesigns';
import { Label, Segmented, Sheet, ToggleRow } from './ui';
import { CARD_COLORS, CardVisual } from './CardVisual';
import { TILE_META } from '../pages/overviewTiles';
import { useToast } from './MangaFX';
import { CategorySheet, QuickEntry } from './QuickEntry';

/* ---------------- field helpers ---------------- */

function AmountInput({ value, onChange, autoFocus = true }: { value: number; onChange: (n: number) => void; autoFocus?: boolean }) {
  return (
    <input autoFocus={autoFocus} inputMode="numeric" value={formatInput(value)} placeholder="0"
      onChange={(e) => onChange(parseAmount(e.target.value))}
      className="num my-2 w-full bg-transparent text-center text-5xl font-bold outline-none placeholder:text-muted/50" />
  );
}
function Text({ label, value, onChange, placeholder, type = 'text' }: { label?: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return <div>{label && <Label>{label}</Label>}<input type={type} className="field" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /></div>;
}
function Num({ label, value, onChange, placeholder }: { label: string; value: number; onChange: (v: number) => void; placeholder?: string }) {
  return <div><Label>{label}</Label><input inputMode="numeric" className="field num" value={formatInput(value)} placeholder={placeholder ?? '0'} onChange={(e) => onChange(parseAmount(e.target.value))} /></div>;
}
function Decimal({ label, value, onChange, placeholder }: { label: string; value: number; onChange: (v: number) => void; placeholder?: string }) {
  return <div><Label>{label}</Label><input inputMode="decimal" className="field num" value={value || ''} placeholder={placeholder ?? '0'} onChange={(e) => onChange(Number(e.target.value.replace(',', '.')) || 0)} /></div>;
}
function Select<T extends string | number>({ label, value, onChange, options }: { label?: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div>{label && <Label>{label}</Label>}
      <select className="field" value={String(value)} onChange={(e) => {
        const o = options.find((x) => String(x.value) === e.target.value);
        if (o) onChange(o.value);
      }}>
        {options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
      </select>
    </div>
  );
}
const DAY_OPTS = Array.from({ length: 31 }, (_, i) => ({ value: i + 1, label: `Tanggal ${i + 1}` }));
const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>;
const Stack = ({ children }: { children: ReactNode }) => <div className="space-y-3">{children}</div>;
function DeleteBtn({ onClick }: { onClick: () => void }) {
  return <button onClick={onClick} className="mx-auto mt-4 flex items-center gap-1.5 text-sm font-semibold text-danger"><Trash2 size={15} />Hapus</button>;
}
function LockedChip({ label, feature }: { label: string; feature: string }) {
  const premium = useIsPremium();
  const show = useUI((s) => s.showUpgrade);
  if (premium) return null;
  return <button type="button" className="chip-dashed" onClick={() => show('feature', feature)}><Lock size={12} />{label}</button>;
}

/* ---------------- Transaction ---------------- */

function TransactionForm() {
  const { editId, preset, close, showUpgrade } = useUI();
  const state=useStore();
  const {transactions,add,update,remove}=state;
  const spaces=books(state).filter(b=>!b.archived);
  const [destination,setDestination]=useState(state.active.id);
  const {cards,categories}=spaces.find(b=>b.id===destination)??state;
  const [moveError,setMoveError]=useState('');
  const toast = useToast((s) => s.push);
  const premium = useIsPremium();
  const ex = transactions.find((t) => t.id === editId);
  const [type, setType] = useState<TxType>(ex?.type ?? (preset.type as TxType) ?? 'expense');
  const [amount, setAmount] = useState(ex?.amount ?? (preset.amount as number) ?? 0);
  const [note, setNote] = useState(ex?.note ?? (preset.note as string) ?? '');
  const [cardId, setCardId] = useState<string>(ex?.cardId ?? (preset.cardId as string) ?? '');
  const [date, setDate] = useState(ex?.date ?? (preset.date as string) ?? todayKey());
  const [categoryId, setCategoryId] = useState(ex?.categoryId ?? (preset.categoryId as string) ?? '');
  const [test,setTest]=useState(ex?.test??Boolean(preset.test));
  const [pending, setPending] = useState(ex?.pending ?? false);
  const [repeat, setRepeat] = useState<Repeat>(ex?.repeat ?? 'never');
  const [exclude, setExclude] = useState(ex?.exclude ?? false);
  const [adminFee, setAdminFee] = useState(ex?.adminFee ?? 0);
  const [reimbursed, setReimbursed] = useState(ex?.reimbursed ?? 0);
  const [tags, setTags] = useState((ex?.tags ?? []).join(', '));
  const [showFee, setShowFee] = useState(!!ex?.adminFee);
  const [showReimb, setShowReimb] = useState(!!ex?.reimbursed);
  const [showTags, setShowTags] = useState(!!ex?.tags?.length);
  const cats = categories.filter((c) => c.kind === type);

  const save = () => {
    if (!Number.isSafeInteger(amount)||!amount||!Number.isSafeInteger(adminFee))return setMoveError("Periksa nominal dan biaya.");
    if (!ex && !canAdd('transactionsPerMonth')) return showUpgrade('transactionsPerMonth');
    const data = {
      test,type, amount, note, cardId: cardId || null, date, categoryId: categoryId || cats.find(c=>c.id===(type==='income'?'other-inc':'other-exp'))?.id || '',
      pending, repeat, exclude, adminFee: type === 'expense' ? adminFee : 0, reimbursed: type === 'expense' ? reimbursed : 0,
      tags: tags.split(',').map((t) => t.trim()).filter(Boolean), createdAt: ex?.createdAt ?? new Date().toISOString(),
    };
    if (ex) {
      if(destination!==state.active.id){
        if((destination==='shared'||(state.sharedPersonal&&destination==='personal'))&&!window.confirm('Transaksi ini akan terlihat oleh pasangan. Lanjutkan?'))return;
        const next=moveEntry(state,ex.id,destination,data);
        if(!next)return setMoveError('Periksa ruang dan rekening tujuan.');
        useStore.setState(next);
      }else update('transactions', ex.id, data);
      toast('Transaksi diperbarui!', { badge: 'UPDATE!', tone: 'sky' });
    } else {
      add('transactions', { ...data, source: 'manual' });
      toast('Transaksi baru tersimpan!', { badge: 'SAVED!', tone: 'success' });
    }
    close();
  };

  return (
    <Sheet onClose={close} onSave={save}
      title={<Segmented value={type} onChange={(v) => { setType(v); setCategoryId(''); }} options={[{ value: 'expense', label: '↑ Pengeluaran' }, { value: 'income', label: '↓ Pemasukan' }]} />}>
      <AmountInput value={amount} onChange={setAmount} />
      <Stack>
        {ex&&<label>Ruang transaksi<select className="field" value={destination} onChange={e=>{setDestination(e.target.value);setCardId('');setCategoryId('')}}>{spaces.map(b=><option key={b.id} value={b.id}>{b.icon} {b.name}</option>)}</select></label>}
        {destination!==state.active.id&&<p className="text-sm text-muted">Pilih rekening dan kategori baru. Saldo rekening asal akan dikoreksi.</p>}
        {moveError&&<p role="alert">{moveError}</p>}
        <input className="field text-center" placeholder={type === 'expense' ? 'Belanja mingguan' : 'Gaji bulanan'} value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="grid grid-cols-2 gap-2">
          <Select value={cardId} onChange={setCardId} options={[{ value: '', label: 'Tunai / lainnya' }, ...cards.map((c) => ({ value: c.id, label: c.name || c.bank }))]} />
          <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <Label>Kategori</Label>
          <div className="flex flex-wrap gap-1.5">
            {cats.map((c) => (
              <button key={c.id} type="button" onClick={() => setCategoryId(c.id)}
                className={clsx('rounded-full px-3 py-1.5 text-sm', categoryId === c.id ? 'bg-primary text-primary-fg' : 'bg-surface-2')}>
                {c.icon} {c.name}
              </button>
            ))}
          </div>
        </div>
        <ToggleRow label="Transaksi uji" hint="Tetap mengubah kas, dikecualikan dari omzet." checked={test} onChange={setTest} />
        <ToggleRow label="Pending" hint="Tidak dihitung sampai ditandai sudah ditagih." checked={pending} onChange={setPending} />
        <Select label="Ulangi" value={repeat} onChange={setRepeat} options={[
          { value: 'never', label: 'Tidak pernah' }, { value: 'weekly', label: 'Mingguan' }, { value: 'monthly', label: 'Bulanan' }, { value: 'yearly', label: 'Tahunan' },
        ]} />
        <ToggleRow label="Kecualikan dari laporan bulanan" hint="Saldo & riwayat ter-update tanpa memengaruhi total bulanan." checked={exclude} onChange={setExclude} />
        {showFee && <Num label="Biaya admin" value={adminFee} onChange={setAdminFee} />}
        {showReimb && <Num label="Jumlah di-reimburse" value={reimbursed} onChange={setReimbursed} />}
        {showTags && <Text label="Tag (pisahkan dengan koma)" value={tags} onChange={setTags} placeholder="kantor, liburan" />}
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          {type === 'expense' && !showFee && <button type="button" className="chip-dashed" onClick={() => setShowFee(true)}><Plus size={13} />Biaya Admin</button>}
          {type === 'expense' && !showReimb && <button type="button" className="chip-dashed" onClick={() => setShowReimb(true)}><Plus size={13} />Reimburse</button>}
          {type === 'expense' && (premium ? <button type="button" className="chip-dashed" title="Segera hadir"><Plus size={13} />Split</button> : <LockedChip label="Split" feature="Split transaksi" />)}
          {!showTags && <button type="button" className="chip-dashed" onClick={() => setShowTags(true)}><Plus size={13} />Tag</button>}
        </div>
      </Stack>
      {ex && <DeleteBtn onClick={() => { remove('transactions', ex.id); close(); }} />}
    </Sheet>
  );
}

/* ---------------- Quick Add (parse bank SMS / notification) ---------------- */

function QuickAddForm() {
  const { close, open } = useUI();
  const [text, setText] = useState('');
  const parse = () => {
    const m = text.match(/(?:rp|idr)\s*\.?\s*([\d.,]+)/i) ?? text.match(/([\d]{1,3}(?:[.,]\d{3})+)/);
    const amount = m ? parseAmount(m[1].replace(/[.,]\d{2}$/, '')) : 0;
    const merchant = text.match(/(?:di|at|ke|merchant)\s+([A-Za-z0-9 &'.-]{2,30})/i)?.[1]?.trim() ?? '';
    const income = /(masuk|diterima|credited|transfer dari|received)/i.test(text);
    open('tx', null, { amount, note: merchant, type: income ? 'income' : 'expense' });
  };
  return (
    <Sheet title="Quick Add" onClose={close}>
      <Label>Pesan yang ditempel</Label>
      <textarea className="field min-h-36 !rounded-2xl" placeholder="Tempel SMS, notifikasi, atau email bank di sini" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn-primary mt-4 w-full justify-center" onClick={parse}>Tambah Transaksi</button>
      <p className="mt-2 text-center text-xs text-muted">Dibaca di perangkat ini. Tidak ada yang diunggah.</p>
    </Sheet>
  );
}

/* ---------------- Card ---------------- */

function CardForm() {
  const { editId, preset, close, showUpgrade } = useUI();
  const { cards, add, update, remove, settings } = useStore();
  const premium = useIsPremium();
  const ex = cards.find((c) => c.id === editId);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [showGallery, setShowGallery] = useState(false);
  const [regionFilter, setRegionFilter] = useState<'all' | CardRegion>('all');
  const [designQuery, setDesignQuery] = useState('');

  const [f, setF] = useState({
    type: ex?.type ?? (preset.type as CardType) ?? ('credit' as CardType),
    bank: ex?.bank ?? (preset.bank as string) ?? '',
    name: ex?.name ?? (preset.name as string) ?? '',
    last4: ex?.last4 ?? '',
    expiry: ex?.expiry ?? '',
    currency: ex?.currency ?? settings.currency,
    color: ex?.color ?? 'sky',
    designId: ex?.designId ?? (undefined as string | undefined),
    network: ex?.network ?? (undefined as Card['network']),
    photo: ex?.photo ?? (undefined as string | undefined),
    limit: ex?.limit ?? 0,
    startingUsed: ex?.startingUsed ?? 0,
    startingBalance: ex?.startingBalance ?? 0,
    dueDay: ex?.dueDay ?? 25,
    statementDay: ex?.statementDay ?? (null as number | null),
    interest: ex?.interest ?? 0,
    rewardsEnabled: ex?.rewardsEnabled ?? false,
    points: ex?.points ?? 0,
    annualFee: ex?.annualFee ?? 0,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const credit = f.type === 'credit' || f.type === 'paylater' || f.type === 'loan';

  const applyWorldDesign = (d: WorldCardDesign) => {
    setF((p) => ({
      ...p,
      designId: d.id,
      photo: undefined,
      bank: d.bank,
      name: d.name,
      network: d.network,
      type: d.defaultType,
      currency: CURRENCIES.includes(d.currency) ? d.currency : p.currency,
    }));
    setShowGallery(false);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 404;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const scale = Math.max(canvas.width / img.width, canvas.height / img.height);
        const nw = img.width * scale;
        const nh = img.height * scale;
        ctx.drawImage(img, (canvas.width - nw) / 2, (canvas.height - nh) / 2, nw, nh);
        setF((p) => ({ ...p, photo: canvas.toDataURL('image/jpeg', 0.82), designId: undefined }));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const filteredDesigns = WORLD_CARD_DESIGNS.filter((d) => {
    if (regionFilter !== 'all' && d.region !== regionFilter) return false;
    if (!designQuery.trim()) return true;
    const q = designQuery.toLowerCase();
    return d.bank.toLowerCase().includes(q) || d.name.toLowerCase().includes(q) || d.network.toLowerCase().includes(q);
  });

  const save = () => {
    if (!ex && f.type !== 'cash' && !canAdd('cards')) return showUpgrade('cards');
    if (ex) update('cards', ex.id, f);
    else add('cards', { ...f, createdAt: new Date().toISOString() });
    close();
  };

  return (
    <Sheet title={ex ? 'Ubah Kartu' : 'Tambah Kartu'} onClose={close} onSave={save} wide={showGallery}>
      <div className="mx-auto mb-4 max-w-[310px]">
        <CardVisual card={f} amount={credit ? f.limit - f.startingUsed : f.startingBalance} />
      </div>
      <Stack>
        <div>
          <Label>Tampilan & Desain Kartu Dunia</Label>
          <div className="flex flex-wrap items-center gap-2">
            {Object.entries(CARD_COLORS).map(([k, c]) => (
              <button
                key={k}
                type="button"
                title={c.label}
                onClick={() => setF((p) => ({ ...p, color: k, designId: undefined, photo: undefined }))}
                className={clsx(
                  'h-8 w-8 rounded-full ring-offset-2 ring-offset-surface',
                  !f.designId && !f.photo && f.color === k && 'ring-2 ring-accent',
                )}
                style={{ background: c.bg }}
              />
            ))}
            {premium ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowGallery((s) => !s)}
                  className={clsx(
                    'chip-dashed !border-solid',
                    showGallery || f.designId ? '!border-accent bg-accent-soft !text-accent-strong font-semibold' : '',
                  )}
                >
                  <Globe size={13} /> Desain Dunia ({WORLD_CARD_DESIGNS.length})
                </button>
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className={clsx('chip-dashed', f.photo && '!border-accent bg-accent-soft !text-accent-strong font-semibold')}
                >
                  <ImagePlus size={13} /> {f.photo ? 'Ganti Foto' : 'Foto Kartu'}
                </button>
                {f.photo && (
                  <button
                    type="button"
                    onClick={() => set('photo', undefined)}
                    className="chip-dashed !text-danger"
                    title="Hapus foto kartu"
                  >
                    <X size={13} />
                  </button>
                )}
                <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
              </>
            ) : (
              <>
                <LockedChip label="Desain Dunia" feature="Desain kartu bank seluruh dunia" />
                <LockedChip label="Foto Kartu" feature="Foto kartu fisik sendiri" />
              </>
            )}
          </div>
        </div>

        {/* Interactive World Bank Card Design Picker */}
        {showGallery && premium && (
          <div className="rounded-3xl bg-surface-2 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-accent-strong">
                Pilih Kartu Bank Dunia (BCA, Mandiri, Amex, Chase, DBS, Wise...)
              </span>
              <button type="button" onClick={() => setShowGallery(false)} className="text-xs font-semibold text-muted hover:text-fg">
                Tutup
              </button>
            </div>
            <div className="relative">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                className="field !bg-surface !py-2 !pl-9 text-sm"
                placeholder="Cari BCA, Mandiri, American Express, Chase, DBS, Wise, JCB..."
                value={designQuery}
                onChange={(e) => setDesignQuery(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CARD_REGIONS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRegionFilter(r.id)}
                  className={clsx(
                    'rounded-full px-2.5 py-1 text-xs font-semibold transition',
                    regionFilter === r.id ? 'bg-primary text-primary-fg' : 'bg-surface text-muted hover:text-fg',
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <div className="grid max-h-72 grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3">
              {filteredDesigns.map((d) => (
                <div key={d.id} className="space-y-1">
                  <CardVisual
                    small
                    active={f.designId === d.id}
                    onClick={() => applyWorldDesign(d)}
                    card={{
                      bank: d.bank,
                      name: d.name,
                      type: d.defaultType,
                      last4: '',
                      color: 'sky',
                      designId: d.id,
                      network: d.network,
                    }}
                  />
                  <div className="truncate px-0.5 text-[11px] font-semibold text-fg/85" title={`${d.bank} — ${d.name}`}>
                    {d.name}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <Segmented
          value={f.type}
          onChange={(v) => set('type', v)}
          options={[
            { value: 'credit', label: 'Kredit' },
            { value: 'debit', label: 'Debit' },
            { value: 'paylater', label: 'Paylater' },
            { value: 'loan', label: 'Pinjaman' },
            { value: 'cash', label: 'Tunai' },
          ]}
        />
        <Grid>
          <Text label="Bank / Penerbit" value={f.bank} onChange={(v) => set('bank', v)} placeholder="BCA / American Express" />
          <Text label="Nama Produk" value={f.name} onChange={(v) => set('name', v)} placeholder="Everyday / Platinum" />
          <Text label="4 Digit Terakhir" value={f.last4} onChange={(v) => set('last4', v.replace(/\D/g, '').slice(0, 4))} placeholder="1234" />
          <Text label="Masa Berlaku" value={f.expiry} onChange={(v) => set('expiry', v)} placeholder="MM/YY" />
          <Select label="Mata Uang" value={f.currency} onChange={(v) => set('currency', v)} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
          <Select
            label="Jaringan Kartu"
            value={f.network ?? ''}
            onChange={(v) => set('network', (v || undefined) as Card['network'])}
            options={[{ value: '', label: 'Tanpa Logo' }, ...CARD_NETWORKS.map((n) => ({ value: n.id, label: n.label }))]}
          />
        </Grid>
        {credit ? (
          <Grid>
            <Num label="Limit kredit" value={f.limit} onChange={(v) => set('limit', v)} />
            <Num label="Limit terpakai" value={f.startingUsed} onChange={(v) => set('startingUsed', v)} />
            <Select label="Jatuh Tempo" value={f.dueDay} onChange={(v) => set('dueDay', v)} options={DAY_OPTS} />
            <Select label="Tanggal Cetak Tagihan" value={f.statementDay ?? 0} onChange={(v) => set('statementDay', v || null)} options={[{ value: 0, label: 'Belum diatur' }, ...DAY_OPTS]} />
            <Decimal label="Bunga (% per tahun)" value={f.interest} onChange={(v) => set('interest', v)} />
          </Grid>
        ) : (
          <Num label="Saldo awal" value={f.startingBalance} onChange={(v) => set('startingBalance', v)} />
        )}
        {f.type === 'credit' && (
          <>
            <ToggleRow label="Lacak poin & biaya tahunan" checked={f.rewardsEnabled} onChange={(v) => set('rewardsEnabled', v)} />
            {f.rewardsEnabled && <Grid><Num label="Poin" value={f.points} onChange={(v) => set('points', v)} /><Num label="Biaya tahunan" value={f.annualFee} onChange={(v) => set('annualFee', v)} /></Grid>}
          </>
        )}
      </Stack>
      {ex && <DeleteBtn onClick={() => { remove('cards', ex.id); close(); }} />}
    </Sheet>
  );
}

/* ---------------- Bill ---------------- */

function BillForm() {
  const { editId, close, showUpgrade } = useUI();
  const { bills, categories, add, update, remove, settings } = useStore();
  const ex = bills.find((b) => b.id === editId);
  const [f, setF] = useState({
    name: ex?.name ?? '', amount: ex?.amount ?? 0, frequency: ex?.frequency ?? ('monthly' as BillFrequency), dueDay: ex?.dueDay ?? 1,
    categoryId: ex?.categoryId ?? 'bills', autoDebit: ex?.autoDebit ?? false, platform: ex?.platform ?? '', notes: ex?.notes ?? '',
    paidMonths: ex?.paidMonths ?? [],
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const save = () => {
    if (!f.name || !f.amount) return;
    if (!ex && !canAdd('bills')) return showUpgrade('bills');
    if (ex) update('bills', ex.id, f); else add('bills', f);
    close();
  };
  return (
    <Sheet title={ex ? 'Ubah Tagihan' : 'Tambah Tagihan'} onClose={close} onSave={save}>
      <AmountInput value={f.amount} onChange={(v) => set('amount', v)} />
      <p className="-mt-1 mb-3 text-center text-sm text-muted">{settings.currency} · {{ weekly: 'Mingguan', biweekly: 'Tiap 2 minggu', monthly: 'Bulanan', yearly: 'Tahunan' }[f.frequency]}</p>
      <Stack>
        <Text label="Nama Tagihan" value={f.name} onChange={(v) => set('name', v)} placeholder="Listrik" />
        <Segmented value={f.frequency} onChange={(v) => set('frequency', v)} options={[
          { value: 'weekly', label: 'Mingguan' }, { value: 'biweekly', label: '2 Minggu' }, { value: 'monthly', label: 'Bulanan' }, { value: 'yearly', label: 'Tahunan' },
        ]} />
        <div>
          <Label>Jatuh tempo (tanggal)</Label>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <button key={d} type="button" onClick={() => set('dueDay', d)}
                className={clsx('aspect-square rounded-xl text-sm', f.dueDay === d ? 'bg-primary font-semibold text-primary-fg' : 'bg-surface-2')}>{d}</button>
            ))}
          </div>
        </div>
        <Select label="Kategori" value={f.categoryId} onChange={(v) => set('categoryId', v)} options={categories.filter((c) => c.kind === 'expense').map((c) => ({ value: c.id, label: `${c.icon} ${c.name}` }))} />
        <ToggleRow label="Autodebet" checked={f.autoDebit} onChange={(v) => set('autoDebit', v)} />
        <Grid>
          <Text label="Platform" value={f.platform} onChange={(v) => set('platform', v)} placeholder="PLN Mobile" />
          <Text label="Catatan" value={f.notes} onChange={(v) => set('notes', v)} />
        </Grid>
      </Stack>
      {ex && <DeleteBtn onClick={() => { remove('bills', ex.id); close(); }} />}
    </Sheet>
  );
}

/* ---------------- Asset ---------------- */

export const ASSET_CATS: { value: AssetCategory; label: string; icon: string }[] = [
  { value: 'cash', label: 'Tunai', icon: '💵' }, { value: 'savings', label: 'Tabungan', icon: '🏦' }, { value: 'investment', label: 'Investasi', icon: '📈' },
  { value: 'stock', label: 'Saham', icon: '📊' }, { value: 'crypto', label: 'Kripto', icon: '🪙' }, { value: 'gold', label: 'Emas', icon: '🥇' },
  { value: 'property', label: 'Properti', icon: '🏠' }, { value: 'vehicle', label: 'Kendaraan', icon: '🚗' }, { value: 'other', label: 'Lainnya', icon: '📦' },
];

function AssetForm() {
  const { editId, close, showUpgrade } = useUI();
  const { assets, add, update, remove, settings } = useStore();
  const premium = useIsPremium();
  const ex = assets.find((a) => a.id === editId);
  const [mode, setMode] = useState<'manual' | 'market'>(ex?.ticker ? 'market' : 'manual');
  const [f, setF] = useState({
    name: ex?.name ?? '', value: ex?.value ?? 0, currency: ex?.currency ?? settings.currency, category: ex?.category ?? ('savings' as AssetCategory),
    notes: ex?.notes ?? '', ticker: ex?.ticker ?? '', quantity: ex?.quantity ?? 0, costBasis: ex?.costBasis ?? 0,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const save = () => {
    if (!ex && !canAdd('assets')) return showUpgrade('assets');
    const today = todayKey();
    const history = [...(ex?.history ?? []).filter((h) => h.date !== today), { date: today, value: f.value }];
    const data = { ...f, ticker: mode === 'market' ? f.ticker : undefined, history };
    if (ex) update('assets', ex.id, data); else add('assets', data);
    close();
  };
  return (
    <Sheet title={<Segmented value={mode} onChange={(v) => (v === 'market' && !premium ? showUpgrade('feature', 'Harga pasar otomatis') : setMode(v))}
      options={[{ value: 'manual', label: 'Manual' }, { value: 'market', label: <span className="inline-flex items-center gap-1">{!premium && <Lock size={11} />}Harga pasar</span> }]} />}
      onClose={close} onSave={save}>
      <AmountInput value={f.value} onChange={(v) => set('value', v)} />
      <Stack>
        <Grid>
          <Text label="Nama" value={f.name} onChange={(v) => set('name', v)} placeholder="Rekening Tabungan" />
          <Select label="Mata Uang" value={f.currency} onChange={(v) => set('currency', v)} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
        </Grid>
        {mode === 'market' && (
          <Grid>
            <Text label="Kode / Ticker" value={f.ticker} onChange={(v) => set('ticker', v.toUpperCase())} placeholder="BBCA / BTC" />
            <Decimal label="Jumlah unit" value={f.quantity} onChange={(v) => set('quantity', v)} />
            <Num label="Total modal" value={f.costBasis} onChange={(v) => set('costBasis', v)} />
          </Grid>
        )}
        <div>
          <Label>Kategori</Label>
          <div className="flex flex-wrap gap-1.5">
            {ASSET_CATS.map((c) => (
              <button key={c.value} type="button" onClick={() => set('category', c.value)}
                className={clsx('rounded-full px-3 py-1.5 text-sm', f.category === c.value ? 'bg-primary text-primary-fg' : 'bg-surface-2')}>{c.icon} {c.label}</button>
            ))}
          </div>
        </div>
        <Text label="Catatan" value={f.notes} onChange={(v) => set('notes', v)} />
      </Stack>
      {ex && <DeleteBtn onClick={() => { remove('assets', ex.id); close(); }} />}
    </Sheet>
  );
}

/* ---------------- Goal ---------------- */

export const GOAL_ICONS = ['🎯', '🛡️', '✈️', '🚗', '🏠', '💻', '📱', '❤️', '🎓', '🎁', '🏖️', '💵'];
export const GOAL_COLORS = ['#0ea5e9', '#0369a1', '#22c55e', '#f59e0b', '#ef4444', '#a855f7', '#ec4899', '#64748b'];

function GoalForm() {
  const { editId, close, showUpgrade } = useUI();
  const { goals, add, update, remove } = useStore();
  const ex = goals.find((g) => g.id === editId);
  const y = new Date().getFullYear();
  const [f, setF] = useState({
    name: ex?.name ?? '', target: ex?.target ?? 0, current: ex?.current ?? 0, icon: ex?.icon ?? '🎯', color: ex?.color ?? GOAL_COLORS[0],
    targetDate: ex?.targetDate ?? (null as string | null), topUps: ex?.topUps ?? [],
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const save = () => {
    if (!f.name || !f.target) return;
    if (!ex && !canAdd('goals')) return showUpgrade('goals');
    if (ex) update('goals', ex.id, f); else add('goals', f);
    close();
  };
  return (
    <Sheet title={ex ? 'Ubah Target' : 'Tambah Target'} onClose={close} onSave={save}>
      <AmountInput value={f.target} onChange={(v) => set('target', v)} />
      <Stack>
        <Text label="Nama" value={f.name} onChange={(v) => set('name', v)} placeholder="Dana Darurat" />
        <div><Label>Ikon</Label><div className="flex flex-wrap gap-1.5">{GOAL_ICONS.map((i) => (
          <button key={i} type="button" onClick={() => set('icon', i)} className={clsx('grid h-10 w-10 place-items-center rounded-xl text-lg', f.icon === i ? 'bg-accent-soft ring-2 ring-accent' : 'bg-surface-2')}>{i}</button>
        ))}</div></div>
        <div><Label>Warna</Label><div className="flex gap-2">{GOAL_COLORS.map((c) => (
          <button key={c} type="button" onClick={() => set('color', c)} className={clsx('h-8 w-8 rounded-full ring-offset-2 ring-offset-surface', f.color === c && 'ring-2 ring-accent')} style={{ background: c }} />
        ))}</div></div>
        <Grid>
          <Select label="Tanggal target" value={f.targetDate ?? ''} onChange={(v) => set('targetDate', v || null)}
            options={[{ value: '', label: 'Tanpa tanggal' }, ...[1, 2, 3, 5].map((n) => ({ value: `${y + n}-12`, label: `Des ${y + n}` }))]} />
          <Num label="Jumlah saat ini" value={f.current} onChange={(v) => set('current', v)} />
        </Grid>
      </Stack>
      {ex && <DeleteBtn onClick={() => { remove('goals', ex.id); close(); }} />}
    </Sheet>
  );
}

/* ---------------- Mortgage ---------------- */

function MortgageForm() {
  const { editId, close, showUpgrade } = useUI();
  const { mortgages, add, update, remove } = useStore();
  const ex = mortgages.find((m) => m.id === editId);
  const [f, setF] = useState({
    name: ex?.name ?? '', bank: ex?.bank ?? '', monthly: ex?.monthly ?? 0, original: ex?.original ?? 0, remaining: ex?.remaining ?? 0,
    rate: ex?.rate ?? 0, term: ex?.term ?? 180, dueDay: ex?.dueDay ?? 1,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const save = () => {
    if (!ex && !canAdd('mortgages')) return showUpgrade('mortgages');
    if (ex) update('mortgages', ex.id, f); else add('mortgages', f);
    close();
  };
  return (
    <Sheet title={ex ? 'Ubah KPR' : 'Tambah KPR'} onClose={close} onSave={save}>
      <Label>Angsuran per bulan</Label>
      <AmountInput value={f.monthly} onChange={(v) => set('monthly', v)} />
      <Grid>
        <Text label="Nama Properti" value={f.name} onChange={(v) => set('name', v)} placeholder="Rumah Utama" />
        <Text label="Bank" value={f.bank} onChange={(v) => set('bank', v)} placeholder="BTN" />
        <Num label="Pinjaman awal" value={f.original} onChange={(v) => set('original', v)} />
        <Num label="Sisa pokok" value={f.remaining} onChange={(v) => set('remaining', v)} />
        <Decimal label="Bunga (%/tahun, opsional)" value={f.rate} onChange={(v) => set('rate', v)} placeholder="7.5" />
        <Num label="Tenor (bulan)" value={f.term} onChange={(v) => set('term', v)} />
        <Select label="Jatuh tempo" value={f.dueDay} onChange={(v) => set('dueDay', v)} options={DAY_OPTS} />
      </Grid>
      {ex && <DeleteBtn onClick={() => { remove('mortgages', ex.id); close(); }} />}
    </Sheet>
  );
}

/* ---------------- Installment ---------------- */

function InstallmentForm() {
  const { editId, close, showUpgrade } = useUI();
  const { installments, cards, add, update, remove } = useStore();
  const money = useMoney();
  const ex = installments.find((m) => m.id === editId);
  const [f, setF] = useState({
    name: ex?.name ?? '', price: ex?.price ?? 0, months: ex?.months ?? 12, paidMonths: ex?.paidMonths ?? 0, perMonth: ex?.perMonth ?? 0,
    withInterest: ex?.withInterest ?? false, dueDay: ex?.dueDay ?? 1, cardId: ex?.cardId ?? (null as string | null), provider: ex?.provider ?? '',
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const per = f.withInterest ? f.perMonth : Math.ceil(f.price / Math.max(1, f.months));
  const save = () => {
    if (!f.name || !f.price) return;
    if (!ex && !canAdd('installments')) return showUpgrade('installments');
    const data = { ...f, perMonth: per };
    if (ex) update('installments', ex.id, data); else add('installments', data);
    close();
  };
  return (
    <Sheet title={ex ? 'Ubah Cicilan' : 'Tambah Cicilan'} onClose={close} onSave={save}>
      <Label>Harga</Label>
      <AmountInput value={f.price} onChange={(v) => set('price', v)} />
      <Stack>
        <Text label="Nama Cicilan" value={f.name} onChange={(v) => set('name', v)} placeholder="Cicilan Laptop" />
        <Segmented value={f.withInterest ? 'y' : 'n'} onChange={(v) => set('withInterest', v === 'y')} options={[{ value: 'n', label: 'Bunga 0%' }, { value: 'y', label: 'Dengan bunga' }]} />
        <div>
          <Label>Tenor (bulan)</Label>
          <div className="flex flex-wrap gap-1.5">
            {[3, 6, 12, 24, 36].map((m) => (
              <button key={m} type="button" onClick={() => set('months', m)} className={clsx('rounded-full px-3 py-1.5 text-sm', f.months === m ? 'bg-primary text-primary-fg' : 'bg-surface-2')}>{m} bln</button>
            ))}
            <input inputMode="numeric" className="field !w-24" value={f.months} onChange={(e) => set('months', parseAmount(e.target.value))} />
          </div>
        </div>
        {f.withInterest ? <Num label="Per bulan" value={f.perMonth} onChange={(v) => set('perMonth', v)} /> : (
          <div className="rounded-2xl bg-accent-soft px-4 py-3 text-sm">Per bulan <b className="num float-right">{money(per)}</b></div>
        )}
        <div className="flex items-center justify-between rounded-2xl bg-surface-2 px-4 py-2.5">
          <span>Sudah dibayar</span>
          <div className="flex items-center gap-3">
            <button type="button" className="icon-btn !h-8 !w-8" onClick={() => set('paidMonths', Math.max(0, f.paidMonths - 1))}><Minus size={14} /></button>
            <span className="num w-12 text-center font-semibold">{f.paidMonths} bln</span>
            <button type="button" className="icon-btn !h-8 !w-8" onClick={() => set('paidMonths', Math.min(f.months, f.paidMonths + 1))}><Plus size={14} /></button>
          </div>
        </div>
        <Grid>
          <Select label="Jatuh tempo" value={f.dueDay} onChange={(v) => set('dueDay', v)} options={DAY_OPTS} />
          <Select label="Ditagihkan ke kartu (opsional)" value={f.cardId ?? ''} onChange={(v) => set('cardId', v || null)}
            options={[{ value: '', label: 'Tidak ada' }, ...cards.filter((c) => c.type === 'credit').map((c) => ({ value: c.id, label: c.name || c.bank }))]} />
          <Text label="Penyedia" value={f.provider} onChange={(v) => set('provider', v)} placeholder="Kredivo / Akulaku" />
        </Grid>
      </Stack>
      {ex && <DeleteBtn onClick={() => { remove('installments', ex.id); close(); }} />}
    </Sheet>
  );
}

/* ---------------- Receivable / Borrowed ---------------- */

function LoanForm({ kind }: { kind: 'receivable' | 'borrowed' }) {
  const { editId, close } = useUI();
  const { loans, add, update, remove } = useStore();
  const ex = loans.find((l) => l.id === editId);
  const [f, setF] = useState({
    person: ex?.person ?? '', amount: ex?.amount ?? 0, repaid: ex?.repaid ?? 0, note: ex?.note ?? '', date: ex?.date ?? todayKey(),
    dueDate: ex?.dueDate ?? (null as string | null), countInNetWorth: ex?.countInNetWorth ?? true,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const save = () => {
    if (!f.person || !f.amount) return;
    if (ex) update('loans', ex.id, f); else add('loans', { ...f, kind });
    close();
  };
  const r = kind === 'receivable';
  return (
    <Sheet title={ex ? 'Ubah' : r ? 'Piutang Baru' : 'Pinjaman Baru'} onClose={close} onSave={save}>
      <AmountInput value={f.amount} onChange={(v) => set('amount', v)} />
      <Stack>
        <Grid>
          <Text label={r ? 'Siapa (peminjam)' : 'Dari siapa'} value={f.person} onChange={(v) => set('person', v)} placeholder="Nama" />
          <Text label="Untuk apa? (opsional)" value={f.note} onChange={(v) => set('note', v)} />
          <Text type="date" label="Tanggal" value={f.date} onChange={(v) => set('date', v)} />
          <Text type="date" label="Jatuh tempo" value={f.dueDate ?? ''} onChange={(v) => set('dueDate', v || null)} />
          {ex && <Num label="Sudah dibayar kembali" value={f.repaid} onChange={(v) => set('repaid', v)} />}
        </Grid>
        {r ? <p className="text-sm text-muted">Bukan pengeluaran. Yang masih terutang menambah kekayaan bersih.</p>
          : <ToggleRow label="Hitung di kekayaan bersih" checked={f.countInNetWorth} onChange={(v) => set('countInNetWorth', v)} />}
      </Stack>
      {ex && <DeleteBtn onClick={() => { remove('loans', ex.id); close(); }} />}
    </Sheet>
  );
}

/* ---------------- Budget ---------------- */

function BudgetForm() {
  const { preset, close } = useUI();
  const { budgets, categories, setBudget } = useStore();
  const month = (preset.month as string) ?? monthKey(new Date());
  const ex = budgets[month];
  const [total, setTotal] = useState(ex?.total ?? 0);
  const [cats, setCats] = useState<Record<string, number>>(ex?.categories ?? {});
  const save = () => { setBudget(month, { total: total || null, categories: cats }); close(); };
  return (
    <Sheet title={`Anggaran ${monthLabel(month)}`} onClose={close} onSave={save}>
      <Num label="Total anggaran" value={total} onChange={setTotal} />
      <p className="mb-4 mt-1 px-1 text-xs text-muted">Kosongkan untuk memakai jumlah dari kategori.</p>
      <div className="space-y-2">
        {categories.filter((c) => c.kind === 'expense').map((c) => (
          <div key={c.id} className="flex items-center gap-3">
            <span className="w-40 truncate text-sm">{c.icon} {c.name}</span>
            <input inputMode="numeric" className="field num" placeholder="0" value={formatInput(cats[c.id] ?? 0)}
              onChange={(e) => setCats((p) => ({ ...p, [c.id]: parseAmount(e.target.value) }))} />
          </div>
        ))}
      </div>
    </Sheet>
  );
}

/* ---------------- Edit Overview ---------------- */

function EditOverviewForm() {
  const { close } = useUI();
  const { settings, setSettings } = useStore();
  const premium = useIsPremium();
  const [tiles, setTiles] = useState<string[]>(settings.overviewTiles);
  const hidden = ALL_TILES.filter((t) => !tiles.includes(t));
  const move = (i: number, d: number) => setTiles((p) => {
    const n = [...p]; const j = i + d; if (j < 0 || j >= n.length) return p;
    [n[i], n[j]] = [n[j], n[i]]; return n;
  });
  return (
    <Sheet title="Ubah Ringkasan" onClose={close} onSave={() => { setSettings({ overviewTiles: tiles }); close(); }}>
      {!premium && <p className="mb-3 rounded-2xl bg-accent-soft px-4 py-3 text-sm">2 tile pertama gratis. Urutkan untuk memilihnya.</p>}
      <div className="space-y-1.5">
        {tiles.map((t, i) => (
          <div key={t} className="flex items-center gap-2 rounded-2xl bg-surface-2 px-3 py-2">
            <span className="flex-1 text-sm font-medium">{TILE_META[t as TileId].title}</span>
            {!premium && i >= 2 && <Lock size={13} className="text-muted" />}
            <button onClick={() => move(i, -1)} className="text-muted"><ChevronUp size={16} /></button>
            <button onClick={() => move(i, 1)} className="text-muted"><ChevronDown size={16} /></button>
            <button onClick={() => setTiles((p) => p.filter((x) => x !== t))} className="text-muted"><Minus size={16} /></button>
          </div>
        ))}
      </div>
      {hidden.length > 0 && (
        <div className="mt-4">
          <Label>Tersembunyi</Label>
          <div className="flex flex-wrap gap-1.5">{hidden.map((t) => (
            <button key={t} className="chip-dashed" onClick={() => setTiles((p) => [...p, t])}><Plus size={12} />{TILE_META[t].title}</button>
          ))}</div>
        </div>
      )}
    </Sheet>
  );
}

/* ---------------- Host ---------------- */

export function SheetHost() {
  const sheet = useUI((s) => s.sheet);
  const key = useUI((s) => `${s.sheet}-${s.editId}-${JSON.stringify(s.preset)}`);
  // Pindah saldo diedit utuh (kedua sisi sekaligus), dari halaman mana pun baris ini dibuka.
  const isTransfer = useUI((s) => s.sheet === 'tx' && s.editId !== null && Boolean(useStore.getState().transactions.find((t) => t.id === s.editId)?.transferId));
  switch (isTransfer ? 'quick' : sheet) {
    case 'quick': return <QuickEntry key={key} />;
    case 'category': return <CategorySheet key={key} />;
    case 'tx': return <TransactionForm key={key} />;
    case 'quickAdd': return <QuickAddForm key={key} />;
    case 'card': return <CardForm key={key} />;
    case 'bill': return <BillForm key={key} />;
    case 'asset': return <AssetForm key={key} />;
    case 'goal': return <GoalForm key={key} />;
    case 'mortgage': return <MortgageForm key={key} />;
    case 'installment': return <InstallmentForm key={key} />;
    case 'receivable': return <LoanForm key={key} kind="receivable" />;
    case 'borrowed': return <LoanForm key={key} kind="borrowed" />;
    case 'budget': return <BudgetForm key={key} />;
    case 'editOverview': return <EditOverviewForm key={key} />;
    default: return null;
  }
}
