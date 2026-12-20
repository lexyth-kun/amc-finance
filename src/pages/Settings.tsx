import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Bell, BellRing, BookOpen, Bot, Calendar, CheckCircle2, Cloud, Coins, Copy, CreditCard, Database, Download, Globe, HardDrive, Info, LogIn, LogOut, Monitor, Moon, Palette, Plus, RefreshCw, Shield, Sun, Tag, Trash2, Upload, User, UserPlus, Users, type LucideIcon,
} from 'lucide-react';
import clsx from 'clsx';
import { useStore } from '../lib/store';
import { extractStoreSnapshot, listBackups, restoreBackup, useAuthSync, type LocalBackup } from '../lib/sync';
import { countUserRecords } from '../lib/vaultMerge';
import { CURRENCIES, formatMoney, todayKey, useMoney } from '../lib/format';
import { ALL_ROUTES } from '../lib/nav';
import { EARLY_ACCESS } from '../lib/plan';
import { loadDemoData } from '../lib/demo';
import { useUI } from '../lib/ui';
import type { TextSize, ThemeMode } from '../lib/types';
import { Logo, PageHeader, Segmented, Toggle, ToggleRow } from '../components/ui';

interface SectionDef {
  id: string;
  label: string;
  icon: LucideIcon;
}

const SECTIONS: SectionDef[] = [
  { id: 'learn', label: 'Pelajari AMC', icon: BookOpen },
  { id: 'account', label: 'Akun', icon: User },
  { id: 'sync', label: 'Sinkronisasi', icon: HardDrive },
  { id: 'sessions', label: 'Keamanan & Sesi', icon: Shield },
  { id: 'partner', label: 'Pasangan', icon: Users },
  { id: 'categories', label: 'Kategori', icon: Tag },
  { id: 'cards', label: 'Daftar Kartu', icon: CreditCard },
  { id: 'data', label: 'Data & Backup', icon: Database },
  { id: 'prices', label: 'Harga Otomatis', icon: Coins },
  { id: 'mcp', label: 'AI & MCP', icon: Bot },
  { id: 'appearance', label: 'Tampilan', icon: Palette },
  { id: 'currency', label: 'Mata Uang', icon: Coins },
  { id: 'language', label: 'Bahasa', icon: Globe },
  { id: 'notifications', label: 'Notifikasi', icon: Bell },
  { id: 'about', label: 'Tentang AMC', icon: Info },
];

const FX_REF: Record<string, string> = {
  IDR: 'Mata uang utama',
  USD: '1 USD ≈ Rp15.850',
  SGD: '1 SGD ≈ Rp11.820',
  EUR: '1 EUR ≈ Rp16.750',
  GBP: '1 GBP ≈ Rp20.100',
  JPY: '1 JPY ≈ Rp104',
  MYR: '1 MYR ≈ Rp3.560',
};

const DRIVER_LABEL: Record<string, string> = {
  d1: 'Cloudflare D1 SQLite (Cloud)',
  kv: 'Cloudflare KV (Cloud)',
  'local-server': 'Database Server Akun',
  indexeddb: 'Database Perangkat Terisolasi',
  checking: 'Memeriksa database...',
};

export default function SettingsPage() {
  const { section } = useParams<{ section?: string }>();
  const active = section ?? 'appearance';
  const state = useStore();
  const { settings, setSettings, cards, bills, transactions, assets, goals, mortgages, installments, loans, categories, add, remove, plan } = state;
  const auth = useAuthSync();
  const open = useUI((s) => s.open);
  const money = useMoney();

  // Auth form state
  const [authTab, setAuthTab] = useState<'login' | 'register'>('register');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [keepLocalData, setKeepLocalData] = useState(true);
  const [inviteCode, setInviteCode] = useState('');
  const [backups, setBackups] = useState<LocalBackup[]>([]);
  const [authBusy, setAuthBusy] = useState(false);
  const [authToast, setAuthToast] = useState('');

  // Partner & Custom endpoint state
  const [partnerInput, setPartnerInput] = useState('');
  const [partnerMsg, setPartnerMsg] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [endpointInput, setEndpointInput] = useState(auth.customApiUrl);
  const [showD1Guide, setShowD1Guide] = useState(false);

  // Categories & Data state
  const [catKind, setCatKind] = useState<'expense' | 'income'>('expense');
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('✨');
  const [newCatColor, setNewCatColor] = useState('#0ea5e9');
  const [copiedMcp, setCopiedMcp] = useState(false);
  const [importMsg, setImportMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (active === 'sessions' && auth.user) {
      void auth.fetchSessions();
    }
  }, [active, auth.user, auth.fetchSessions]);

  useEffect(() => {
    if (active === 'account') void auth.checkHealth();
    if (active === 'data') void listBackups().then(setBackups);
  }, [active, auth.checkHealth]);

  if (!SECTIONS.some((s) => s.id === active)) {
    return <Navigate to="/settings/appearance" replace />;
  }

  const hasDemo = cards.some((c) => c.id.startsWith('demo-')) || transactions.some((t) => t.id.startsWith('demo-'));

  const toggleDemo = (on: boolean) => {
    if (on) loadDemoData();
    else state.reset();
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthToast('');
    try {
      if (authTab === 'register') {
        await auth.register({
          name: authName,
          email: authEmail,
          password: authPassword,
          inviteCode,
          keepCurrentData: keepLocalData,
        });
        setAuthToast('Akun dibuat dan data sudah tersimpan di dalamnya.');
      } else {
        await auth.login({ email: authEmail, password: authPassword, mergeLocal: keepLocalData });
        setAuthToast('Berhasil masuk. Data akun sudah disinkronkan.');
      }
      setAuthPassword('');
    } catch {
      // error is displayed from auth.error
    } finally {
      setAuthBusy(false);
    }
  };

  // Akun lama yang hanya tersimpan di perangkat ini, padahal server cloud sudah aktif.
  const deviceOnlyAccount = Boolean(auth.user && auth.token?.startsWith('idb_') && auth.cloudConfigured);
  const needsInvite = auth.cloudConfigured && auth.registration === 'invite';
  const localRecords = countUserRecords(state as never);

  const moveToCloud = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.user) return;
    setAuthBusy(true);
    setAuthToast('');
    try {
      await auth.register({ name: auth.user.name, email: auth.user.email, password: authPassword, inviteCode, keepCurrentData: true });
      setAuthToast('Akun dan seluruh datanya sudah pindah ke cloud.');
      setAuthPassword('');
    } catch {
      // pesan tampil dari auth.error
    } finally {
      setAuthBusy(false);
    }
  };

  const exportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'AMC Financial Tracker',
      ...extractStoreSnapshot(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `amc-backup-${todayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadCsvTemplate = () => {
    const csv = 'date,type,amount,note,category\n2026-12-09,expense,125000,Makan siang,food\n2026-12-01,income,15000000,Gaji,salary\n';
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'amc-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCalendarIcs = () => {
    const now = new Date();
    const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
    const events = [
      ...bills.map((b) => ({ title: `Tagihan AMC: ${b.name} (${formatMoney(b.amount)})`, day: b.dueDay })),
      ...cards.filter((c) => c.type === 'credit').map((c) => ({ title: `Jatuh Tempo Kartu: ${c.name || c.bank}`, day: c.dueDay })),
    ];
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//AMC Financial Tracker//ID',
      ...events.flatMap((ev, idx) => {
        const dd = String(Math.min(28, ev.day)).padStart(2, '0');
        return [
          'BEGIN:VEVENT',
          `UID:amc-${idx}-${ym}@amc.local`,
          `DTSTART;VALUE=DATE:${ym}${dd}`,
          `SUMMARY:${ev.title}`,
          'RRULE:FREQ=MONTHLY',
          'END:VEVENT',
        ];
      }),
      'END:VCALENDAR',
    ].join('\r\n');
    const blob = new Blob([lines], { type: 'text/calendar' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'amc-jatuh-tempo.ics';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    try {
      if (file.name.endsWith('.json')) {
        const parsed = JSON.parse(text);
        if (parsed.spaces) {
          if ((parsed.space?.id==='shared') !== !!auth.user?.isPartnerLinked) throw new Error('Backup berbeda ruang.');
          state.restore({...parsed,sharedPersonal:state.sharedPersonal});
        } else state.importData(parsed);
        setImportMsg('Backup JSON berhasil dipulihkan.');
      } else {
        const lines = text.trim().split(/\r?\n/).slice(1);
        let count = 0;
        for (const line of lines) {
          const [dt, tp, amt, nt, cat] = line.split(',');
          const num = Number(amt);
          if (!dt || !Number.isSafeInteger(num)||num<=0) continue;
          add('transactions', {
            type: tp === 'income' ? 'income' : 'expense',
            amount: num,
            note: (nt ?? '').replace(/^"|"$/g, ''),
            cardId: null,
            date: dt.trim(),
            categoryId: (cat ?? 'other-exp').trim(),
            pending: false,
            repeat: 'never',
            exclude: false,
            adminFee: 0,
            reimbursed: 0,
            tags: ['impor-csv'],
            source: 'import',
            createdAt: new Date().toISOString(),
          });
          count++;
        }
        setImportMsg(`${count} transaksi CSV berhasil diimpor.`);
      }
    } catch {
      setImportMsg('Format file tidak dikenali. Gunakan JSON backup AMC atau template CSV.');
    }
  };

  const rawStorage = typeof window !== 'undefined' ? localStorage.getItem('amc-data-v1') ?? '' : '';
  const storageBytes = new Blob([rawStorage]).size;
  const totalItems = cards.length + transactions.length + bills.length + assets.length + goals.length + mortgages.length + installments.length + loans.length;

  return (
    <div>
      {section ? (
        <div className="mb-3 flex items-center gap-1">
          <Link to="/settings" aria-label="Kembali ke Pengaturan" className="-ml-2 grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-surface-2">
            <ArrowLeft size={21} />
          </Link>
          <h1 className="text-[22px] font-bold tracking-tight">{SECTIONS.find((s) => s.id === section)?.label}</h1>
        </div>
      ) : (
        <PageHeader title="Pengaturan" />
      )}

      <div>
        {/* Daftar menu; isi bagian tampil di halamannya sendiri */}
        {!section && <div className="card h-fit p-2.5">
          <nav className="space-y-0.5">
            <Link to="/auto-notif" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-fg/85 hover:bg-surface-2">
              <BellRing size={16} />
              <span>Auto-Catat Notifikasi</span>
            </Link>
            {SECTIONS.map((s) => (
              <NavLink
                key={s.id}
                to={`/settings/${s.id}`}
                className={({ isActive }) =>
                  clsx(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition',
                    isActive
                      ? 'bg-nav-active font-semibold text-accent-strong'
                      : 'text-fg/85 hover:bg-surface-2',
                  )
                }
              >
                <s.icon size={16} />
                <span>{s.label}</span>
                {s.id === 'learn' && (
                  <span className="ml-auto rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-bold text-accent-strong">
                    DEMO
                  </span>
                )}
                {s.id === 'account' && auth.user && !auth.sessionExpired && (
                  <span className="ml-auto rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-positive">
                    AKTIF
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>}

        {section && <div className="space-y-5">
          {active === 'learn' && (
            <div className="card space-y-5 p-6">
              <div>
                <h2 className="text-xl font-bold">Pelajari AMC</h2>
                <p className="mt-1 text-sm text-muted">
                  Lihat seluruh fitur AMC dalam sekejap menggunakan data contoh realistis (Kartu asli BCA/Mandiri/Amex/Jenius, Anggaran, Tagihan, Saham BBCA, Kripto, Emas, & KPR).
                </p>
              </div>
              <div className="flex items-center justify-between rounded-2xl bg-surface-2 px-4 py-3.5">
                <div>
                  <div className="font-semibold">Data Contoh (Demo Data)</div>
                  <div className="text-xs text-muted">Isi aplikasi dengan transaksi & portofolio contoh</div>
                </div>
                <Toggle checked={hasDemo} onChange={toggleDemo} />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm">
                <div className="rounded-2xl bg-accent-soft/60 p-4">
                  <div className="font-bold text-accent-strong">1. Database Per Akun</div>
                  <p className="mt-1 text-xs text-muted">Buat akun AMC Anda untuk menyimpan database pribadi secara terisolasi dan menyinkronkannya kapan saja.</p>
                </div>
                <div className="rounded-2xl bg-accent-soft/60 p-4">
                  <div className="font-bold text-accent-strong">2. PWA Siap Install</div>
                  <p className="mt-1 text-xs text-muted">Tambahkan AMC ke layar utama HP atau desktop untuk akses instan secara offline maupun online.</p>
                </div>
              </div>
            </div>
          )}

          {active === 'account' && (
            <div className="space-y-5">
              <div className="card space-y-5 p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold">Akun & Database Pribadi</h2>
                    <p className="mt-1 text-sm text-muted">
                      Setiap akun memiliki database terpisah yang tersimpan otomatis dan dapat dipulihkan saat Anda masuk kembali.
                    </p>
                  </div>
                  <span className="rounded-full bg-accent-soft px-3 py-1 text-xs font-bold text-accent-strong">
                    {DRIVER_LABEL[auth.driver] ?? auth.driver}
                  </span>
                </div>

                {authToast && (
                  <div className="flex items-center gap-2 rounded-2xl bg-emerald-500/12 px-4 py-3 text-sm font-semibold text-positive">
                    <CheckCircle2 size={16} /> {authToast}
                  </div>
                )}

                {deviceOnlyAccount && (
                  <form onSubmit={moveToCloud} className="space-y-3 rounded-2xl bg-accent-soft p-4">
                    <div>
                      <h3 className="font-bold">Pindahkan akun ini ke cloud</h3>
                      <p className="mt-1 text-sm">
                        Akunmu masih tersimpan di perangkat ini saja. Pindahkan supaya datanya bisa dibuka di HP lain dan Auto-Catat bisa dipakai. Data di perangkat ini tetap ada.
                      </p>
                    </div>
                    <input type="password" className="field" aria-label="Password akun" placeholder="Password akun" minLength={6} autoComplete="current-password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} required />
                    {needsInvite && (
                      <input className="field" aria-label="Kode undangan" placeholder="Kode undangan" autoComplete="off" autoCapitalize="none" value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} required />
                    )}
                    {auth.error && <p role="alert" className="text-sm font-medium text-danger">{auth.error}</p>}
                    <button type="submit" disabled={authBusy} className="btn-primary w-full justify-center">{authBusy ? 'Memindahkan...' : 'Pindahkan ke cloud'}</button>
                  </form>
                )}

                {auth.user && auth.sessionExpired && (
                  <p role="alert" className="rounded-2xl bg-amber-500/12 px-4 py-3 text-sm">
                    <b>Sesi berakhir.</b> Masuk lagi sebagai {auth.user.email}. Data di perangkat ini aman dan akan digabung.
                  </p>
                )}

                {auth.user && !auth.sessionExpired ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-surface-2 p-5">
                      <div className="flex items-center gap-3.5">
                        <div className="grid h-12 w-12 place-items-center rounded-2xl bg-primary text-lg font-extrabold text-primary-fg shadow-sm">
                          {auth.user.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="text-base font-extrabold">{auth.user.name}</div>
                          <div className="text-xs text-muted">{auth.user.email}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-bold text-positive">
                              Vault v{auth.vaultVersion} · {auth.dirty ? 'Menunggu sinkron' : 'Tersinkronisasi'}
                            </span>
                            {auth.user.isPartnerLinked && (
                              <span className="rounded-full bg-accent-soft px-2 py-0.5 font-bold text-accent-strong">
                                Database Bersama Pasangan
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void auth.syncNow()}
                          disabled={auth.status === 'syncing'}
                          className="btn-primary !py-2 text-sm"
                        >
                          <RefreshCw size={15} className={clsx(auth.status === 'syncing' && 'animate-spin')} />
                          {auth.status === 'syncing' ? 'Menyinkronkan...' : 'Sinkronkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm('Keluar dari akun ini? Data akun Anda tetap aman di database dan layar perangkat ini akan dibersihkan.')) {
                              void auth.logout(true);
                              setAuthToast('');
                            }
                          }}
                          className="btn-ghost !py-2 text-sm !text-danger"
                        >
                          <LogOut size={15} /> Keluar
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-sm">
                      <div className="rounded-2xl bg-surface-2 p-3.5">
                        <div className="text-xs text-muted">ID Vault Database</div>
                        <div className="mt-0.5 truncate font-mono text-xs font-bold">{auth.user.sharedVaultId}</div>
                      </div>
                      <div className="rounded-2xl bg-surface-2 p-3.5">
                        <div className="text-xs text-muted">Kode Pasangan Anda</div>
                        <div className="mt-0.5 font-mono text-xs font-bold text-accent-strong">{auth.user.partnerCode}</div>
                      </div>
                      <div className="rounded-2xl bg-surface-2 p-3.5">
                        <div className="text-xs text-muted">Sinkronisasi Terakhir</div>
                        <div className="mt-0.5 text-xs font-semibold">
                          {auth.lastSyncedAt ? new Date(auth.lastSyncedAt).toLocaleString('id-ID') : 'Baru saja'}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleAuthSubmit} className="space-y-4">
                    <Segmented
                      value={authTab}
                      onChange={(v) => {
                        setAuthTab(v);
                        useAuthSync.setState({ error: null });
                      }}
                      options={[
                        { value: 'register', label: 'Daftar Akun Baru' },
                        { value: 'login', label: 'Masuk (Login)' },
                      ]}
                    />

                    {auth.error && (
                      <div className="rounded-2xl bg-red-500/12 px-4 py-2.5 text-sm font-medium text-danger">
                        {auth.error}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {authTab === 'register' && (
                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-xs font-semibold text-muted">Nama Lengkap</label>
                          <input
                            className="field"
                            placeholder="Contoh: Budi Santoso"
                            value={authName}
                            onChange={(e) => setAuthName(e.target.value)}
                            required
                          />
                        </div>
                      )}
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-muted">Alamat Email</label>
                        <input
                          type="email"
                          className="field"
                          placeholder="nama@email.com"
                          value={authEmail}
                          onChange={(e) => setAuthEmail(e.target.value)}
                          required
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-muted">Password (min. 6 karakter)</label>
                        <input
                          type="password"
                          className="field"
                          placeholder="••••••••"
                          minLength={6}
                          value={authPassword}
                          onChange={(e) => setAuthPassword(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    {authTab === 'register' && needsInvite && (
                      <div>
                        <label htmlFor="invite" className="mb-1 block text-xs font-semibold text-muted">Kode undangan</label>
                        <input id="invite" className="field" autoComplete="off" autoCapitalize="none" value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} required />
                        <p className="mt-1 px-1 text-xs text-muted">Diberikan oleh pengelola AMC. Tanpa akun, aplikasi tetap bisa dipakai di perangkat ini.</p>
                      </div>
                    )}
                    {authTab === 'register' && auth.cloudConfigured && auth.registration === 'closed' && (
                      <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-muted">Pendaftaran akun cloud sedang ditutup. Aplikasi tetap bisa dipakai di perangkat ini.</p>
                    )}

                    {localRecords > 0 && !auth.sessionExpired && (
                      <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl bg-surface-2 px-4 py-3 text-xs">
                        <input
                          type="checkbox"
                          checked={keepLocalData}
                          onChange={(e) => setKeepLocalData(e.target.checked)}
                          className="h-4 w-4 accent-sky-500"
                        />
                        <span>
                          {authTab === 'register'
                            ? <>Bawa <b>{localRecords} catatan</b> di perangkat ini ke akun baru</>
                            : <>Gabungkan <b>{localRecords} catatan</b> di perangkat ini ke akun</>}
                          <span className="block text-muted">Bila tidak dicentang, catatan ini tetap tersimpan sebagai cadangan di Data & Backup.</span>
                        </span>
                      </label>
                    )}

                    <button type="submit" disabled={authBusy} className="btn-primary w-full justify-center !py-3">
                      {authTab === 'register' ? <UserPlus size={16} /> : <LogIn size={16} />}
                      {authBusy
                        ? 'Memproses...'
                        : authTab === 'register'
                          ? 'Buat Akun & Simpan Database'
                          : 'Masuk & Sinkronkan Data Akun'}
                    </button>
                  </form>
                )}
              </div>

              {/* Package status card */}
              <div className="card space-y-3 p-6">
                <div className="text-xs font-semibold uppercase tracking-wider text-accent-strong">Status Paket Saat Ini</div>
                <div className="text-lg font-extrabold">
                  {plan.tier === 'lifetime'
                    ? 'AMC Lifetime (Aktif Selamanya)'
                    : EARLY_ACCESS
                      ? 'AMC Early Access (Semua Fitur Premium Gratis)'
                      : 'Paket Free'}
                </div>
                <p className="text-xs text-muted">
                  {EARLY_ACCESS
                    ? 'Selama masa percobaan awal AMC, seluruh fitur Premium termasuk 64 Kartu Asli Bank Dunia & Sinkronisasi Database terbuka gratis untuk semua pengguna.'
                    : 'Upgrade ke Lifetime untuk membuka semua fitur tanpa langganan bulanan.'}
                </p>
                <Link to="/pricing" className="btn-ghost !py-2 text-sm">
                  Lihat Detail Paket →
                </Link>
              </div>
            </div>
          )}

          {active === 'sync' && (
            <div className="card space-y-5 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold">Sinkronisasi Database</h2>
                  <p className="mt-1 text-sm text-muted">
                    Setiap perubahan kartu, transaksi, anggaran, tagihan, dan aset otomatis disinkronkan ke database akun yang sedang aktif.
                  </p>
                </div>
                <span
                  className={clsx(
                    'rounded-full px-3 py-1 text-xs font-bold',
                    auth.user
                      ? auth.status === 'error'
                        ? 'bg-red-500/15 text-danger'
                        : 'bg-emerald-500/15 text-positive'
                      : 'bg-surface-2 text-muted',
                  )}
                >
                  {!auth.user
                    ? 'Belum Masuk Akun'
                    : auth.status === 'syncing' || auth.status === 'pending'
                      ? 'Menyinkronkan...'
                      : auth.status === 'offline'
                        ? 'Tersimpan Offline'
                        : 'Tersinkronisasi Otomatis ✓'}
                </span>
              </div>

              {auth.user ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => void auth.syncNow()}
                      disabled={auth.status === 'syncing'}
                      className="btn-primary"
                    >
                      <RefreshCw size={16} className={clsx(auth.status === 'syncing' && 'animate-spin')} />
                      Sinkronkan Sekarang
                    </button>
                    <button
                      type="button"
                      onClick={() => void auth.pushNow()}
                      disabled={auth.status === 'syncing'}
                      className="btn-ghost"
                    >
                      <Upload size={15} /> Unggah Data ke Akun
                    </button>
                    <button
                      type="button"
                      onClick={() => void auth.pullNow()}
                      disabled={auth.status === 'syncing'}
                      className="btn-ghost"
                    >
                      <Download size={15} /> Muat dari Database Akun
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-2xl bg-surface-2 p-3.5">
                      <div className="text-xs text-muted">Akun Aktif</div>
                      <div className="mt-0.5 truncate font-bold text-sm">{auth.user.name}</div>
                    </div>
                    <div className="rounded-2xl bg-surface-2 p-3.5">
                      <div className="text-xs text-muted">Versi Vault</div>
                      <div className="num mt-0.5 font-extrabold text-sm text-accent-strong">v{auth.vaultVersion}</div>
                    </div>
                    <div className="rounded-2xl bg-surface-2 p-3.5">
                      <div className="text-xs text-muted">Total Objek</div>
                      <div className="num mt-0.5 font-extrabold text-sm">{totalItems} item</div>
                    </div>
                    <div className="rounded-2xl bg-surface-2 p-3.5">
                      <div className="text-xs text-muted">Ukuran Snapshot</div>
                      <div className="num mt-0.5 font-extrabold text-sm">{(storageBytes / 1024).toFixed(1)} KB</div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-accent-soft/70 p-4">
                  <div>
                    <div className="font-bold text-accent-strong">Aktifkan Sinkronisasi Akun</div>
                    <div className="text-xs text-muted">
                      Saat ini data ({(storageBytes / 1024).toFixed(1)} KB) hanya tersimpan di browser ini. Masuk atau buat akun untuk menyimpan per akun.
                    </div>
                  </div>
                  <Link to="/settings/account" className="btn-primary !py-2 text-sm">
                    Buat / Masuk Akun
                  </Link>
                </div>
              )}

              <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-4">
                <Cloud size={20} className="shrink-0 text-accent" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-sm">Engine Penyimpanan: {DRIVER_LABEL[auth.driver] ?? auth.driver}</div>
                  <div className="text-xs text-muted">
                    {auth.cloudConfigured
                      ? 'Terhubung langsung ke endpoint API `/api/sync` untuk sinkronisasi akun lintas perangkat.'
                      : 'Database multi-akun terenkripsi aktif di perangkat ini. Hubungkan Cloudflare D1 (`DB`) untuk sinkronisasi cloud lintas HP & laptop.'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowD1Guide((s) => !s)}
                  className="text-xs font-bold text-accent-strong hover:underline"
                >
                  {showD1Guide ? 'Tutup' : 'Konfigurasi Cloud'}
                </button>
              </div>

              {showD1Guide && (
                <div className="space-y-3 rounded-2xl border border-line bg-surface-2/60 p-4 text-xs">
                  <div className="font-bold text-sm text-fg">Koneksi Cloudflare D1 / Custom Sync Server</div>
                  <p className="text-muted">
                    Backend Cloudflare Pages Functions (`functions/api/[[route]].ts`) sudah tertanam otomatis di repo ini. Untuk mengaktifkan database SQLite lintas perangkat gratis di Cloudflare D1:
                  </p>
                  <ol className="list-decimal space-y-1 pl-4 text-muted">
                    <li>Jalankan <b>npx wrangler d1 create amc-finance-db</b>, lalu salin `database_id` ke `wrangler.toml` dengan binding `DB`.</li>
                    <li>Jalankan <b>npm run db:migrate</b> untuk membuat tabelnya.</li>
                    <li>Isi kode undangan: <b>npx wrangler pages secret put INVITE_CODE</b>.</li>
                  </ol>
                  <div className="pt-1">
                    <label className="mb-1 block font-semibold text-muted">URL Server Sinkronisasi Kustom (Opsional — kosongkan untuk domain ini)</label>
                    <div className="flex gap-2">
                      <input
                        className="field !py-2 text-xs"
                        placeholder="https://amc-finance-57x.pages.dev"
                        value={endpointInput}
                        onChange={(e) => setEndpointInput(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => void auth.setCustomApiUrl(endpointInput)}
                        className="btn-primary !py-2 text-xs"
                      >
                        Simpan
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {active === 'sessions' && (
            <div className="card space-y-4 p-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold">Keamanan & Sesi Perangkat</h2>
                  <p className="mt-1 text-sm text-muted">
                    Kelola perangkat yang sedang masuk ke database akun AMC Anda. Password di-hash menggunakan PBKDF2-SHA256.
                  </p>
                </div>
                {auth.user && (
                  <button type="button" onClick={() => void auth.fetchSessions()} className="btn-ghost !py-1.5 text-xs">
                    <RefreshCw size={13} /> Segarkan
                  </button>
                )}
              </div>

              {!auth.user ? (
                <div className="rounded-2xl bg-surface-2 p-4 text-sm">
                  <div className="font-semibold">Sesi Lokal Tanpa Akun · Aktif</div>
                  <div className="mt-0.5 text-xs text-muted">
                    Masuk ke <Link to="/settings/account" className="font-semibold text-accent-strong underline">Akun</Link> untuk memantau sesi login di berbagai perangkat.
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {auth.sessions.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 p-4 text-sm">
                      <div>
                        <div className="flex items-center gap-2 font-semibold">
                          <span>{s.deviceName}</span>
                          {s.current && (
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-positive">
                              Perangkat Ini
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-muted">
                          Aktif terakhir: {new Date(s.lastSeenAt).toLocaleString('id-ID')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void auth.revokeSession(s.id)}
                        className="text-xs font-bold text-danger hover:underline"
                      >
                        {s.current ? 'Keluar' : 'Cabut Akses'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {active === 'partner' && (
            <div className="card space-y-5 p-6">
              <div>
                <h2 className="text-xl font-bold">Sinkronisasi Bersama Pasangan</h2>
                <p className="mt-1 text-sm text-muted">
                  Kode pasangan baru membuka ruang Bersama. Ruang pribadi tetap terpisah. Tautan lama tetap memakai Personal bersama.
                </p>
              </div>

              {auth.user ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-accent-soft p-4">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-accent-strong">Kode Pasangan Akun Anda</div>
                      <div className="mt-0.5 font-mono text-xl font-black tracking-wider text-fg">{auth.user.partnerCode}</div>
                    </div>
                    <button
                      type="button"
                      className="btn-primary !py-2 text-sm"
                      onClick={() => {
                        navigator.clipboard?.writeText(auth.user?.partnerCode ?? '');
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 2000);
                      }}
                    >
                      <Copy size={14} /> {copiedCode ? 'Tersalin ✓' : 'Salin Kode'}
                    </button>
                  </div>

                  {auth.user.isPartnerLinked ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-emerald-500/12 p-4">
                      <div>
                        <div className="font-bold text-positive">Terhubung ke Database Bersama Pasangan</div>
                        <div className="text-xs text-muted">Vault ID: {auth.user.sharedVaultId}</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await auth.leavePartner();
                          setPartnerMsg('Kembali ke database pribadi Anda.');
                        }}
                        className="btn-ghost !py-2 text-xs !text-danger"
                      >
                        Lepas Tautan Pasangan
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <input
                        className="field flex-1 font-mono uppercase"
                        placeholder="Masukkan Kode Pasangan (mis. AMC-8K4P2X)"
                        value={partnerInput}
                        onChange={(e) => setPartnerInput(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={async () => {
                          setPartnerMsg('');
                          try {
                            const pName = await auth.joinPartner(partnerInput);
                            setPartnerInput('');
                            setPartnerMsg(`Berhasil terhubung ke database bersama ${pName}!`);
                          } catch (err) {
                            setPartnerMsg(err instanceof Error ? err.message : 'Gagal menghubungkan.');
                          }
                        }}
                      >
                        Hubungkan
                      </button>
                    </div>
                  )}

                  {partnerMsg && (
                    <div className="rounded-2xl bg-surface-2 px-4 py-2.5 text-xs font-semibold text-accent-strong">
                      {partnerMsg}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl bg-surface-2 p-4 text-sm">
                  <p className="text-muted">
                    Buat atau masuk ke <Link to="/settings/account" className="font-bold text-accent-strong underline">Akun AMC</Link> terlebih dahulu untuk mendapatkan Kode Pasangan, atau bagikan snapshot JSON manual di bawah ini.
                  </p>
                </div>
              )}

              <div className="border-t border-line pt-4">
                <button className="btn-ghost text-sm" onClick={exportJson}>
                  <Download size={16} /> Ekspor Snapshot Data (.json)
                </button>
              </div>
            </div>
          )}

          {active === 'categories' && (
            <div className="card space-y-4 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-bold">Kategori</h2>
                <Segmented
                  value={catKind}
                  onChange={setCatKind}
                  options={[
                    { value: 'expense', label: 'Pengeluaran' },
                    { value: 'income', label: 'Pemasukan' },
                  ]}
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <input
                  className="field !w-16 text-center"
                  value={newCatIcon}
                  onChange={(e) => setNewCatIcon(e.target.value)}
                  placeholder="✨"
                />
                <input
                  className="field flex-1"
                  placeholder="Nama kategori baru..."
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                />
                <input
                  type="color"
                  value={newCatColor}
                  onChange={(e) => setNewCatColor(e.target.value)}
                  className="h-11 w-11 cursor-pointer rounded-full border border-line bg-transparent p-1"
                />
                <button
                  className="btn-primary"
                  onClick={() => {
                    if (!newCatName.trim()) return;
                    add('categories', { name: newCatName.trim(), kind: catKind, icon: newCatIcon || '📦', color: newCatColor });
                    setNewCatName('');
                  }}
                >
                  <Plus size={16} /> Tambah
                </button>
              </div>

              <div className="divide-y divide-line">
                {categories
                  .filter((c) => c.kind === catKind)
                  .map((c) => (
                    <div key={c.id} className="flex items-center justify-between py-2.5">
                      <div className="flex items-center gap-3">
                        <span className="h-3 w-3 rounded-full" style={{ background: c.color }} />
                        <span className="text-lg">{c.icon}</span>
                        <button className="min-h-11 text-left font-medium" title="Ubah nama kategori" onClick={()=>{
                          const name=window.prompt('Nama kategori',c.name)?.trim();
                          if(name)state.update('categories',c.id,{name});
                        }}>{c.name} ✎</button>
                      </div>
                      <button
                        onClick={() => remove('categories', c.id)}
                        className="text-muted hover:text-danger"
                        title="Hapus kategori"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {active === 'cards' && (
            <div className="card space-y-4 p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold">Daftar Kartu</h2>
                <button className="btn-primary !py-2 text-sm" onClick={() => open('card')}>
                  <Plus size={15} /> Tambah Kartu
                </button>
              </div>
              {cards.length === 0 ? (
                <p className="text-sm text-muted">Belum ada kartu yang tersimpan.</p>
              ) : (
                <div className="divide-y divide-line">
                  {cards.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => open('card', c.id)}
                      className="flex w-full items-center justify-between py-3 text-left hover:opacity-80"
                    >
                      <div>
                        <div className="font-semibold">{c.name || c.bank}</div>
                        <div className="text-xs text-muted">{c.bank} {c.last4 ? `· •••• ${c.last4}` : ''}</div>
                      </div>
                      <span className="text-xs font-semibold text-accent-strong">Ubah →</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {active === 'data' && (
            <div className="card space-y-5 p-6">
              <div>
                <h2 className="text-xl font-bold">Data & Backup</h2>
                <p className="mt-1 text-sm text-muted">
                  Ekspor cadangan penuh JSON, impor riwayat transaksi CSV dari bank, atau tambahkan pengingat jatuh tempo ke kalender Anda.
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button className="btn-primary" onClick={exportJson}>
                  <Download size={16} /> Ekspor Data (.json)
                </button>
                <button className="btn-ghost" onClick={() => fileRef.current?.click()}>
                  <Upload size={16} /> Impor JSON / CSV
                </button>
                <input ref={fileRef} type="file" accept=".json,.csv" className="hidden" onChange={handleImportFile} />
                <button className="btn-ghost" onClick={downloadCsvTemplate}>
                  Template CSV
                </button>
                <button className="btn-ghost" onClick={exportCalendarIcs}>
                  <Calendar size={16} /> Ekspor Jatuh Tempo (.ics)
                </button>
              </div>

              {importMsg && (
                <div className="rounded-2xl bg-accent-soft px-4 py-2.5 text-sm font-medium text-accent-strong">
                  {importMsg}
                </div>
              )}

              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Dalam Backup Ini</div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 text-center">
                  {[
                    { label: 'Kartu', val: cards.length },
                    { label: 'Tagihan', val: bills.length },
                    { label: 'Transaksi', val: transactions.length },
                    { label: 'Aset & Target', val: assets.length + goals.length },
                    { label: 'KPR & Cicilan', val: mortgages.length + installments.length + loans.length },
                  ].map((it) => (
                    <div key={it.label} className="rounded-2xl bg-surface-2 p-3">
                      <div className="num text-xl font-extrabold">{it.val}</div>
                      <div className="text-xs text-muted">{it.label}</div>
                    </div>
                  ))}
                </div>
              </div>

              {backups.length > 0 && (
                <div>
                  <h3 className="mb-1 font-bold">Cadangan otomatis di perangkat ini</h3>
                  <p className="mb-2 text-sm text-muted">Dibuat sebelum data di layar diganti data akun. Memulihkan akan menggabungkannya, bukan menimpa.</p>
                  <ul className="divide-y divide-line rounded-2xl border border-line">
                    {backups.map((b) => (
                      <li key={b.id} className="flex items-center gap-3 px-3.5 py-2.5 text-sm">
                        <span className="min-w-0 flex-1">
                          <span className="num block font-semibold">{new Date(b.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                          <span className="num block text-[12.5px] text-muted">{b.reason} · {b.records} catatan</span>
                        </span>
                        <button type="button" className="btn-ghost !py-1.5 text-sm" onClick={() => { restoreBackup(b); setImportMsg(`${b.records} catatan dari cadangan sudah digabungkan.`); }}>
                          Pulihkan
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="border-t border-line pt-4">
                <button
                  onClick={() => {
                    if (window.confirm('Hapus seluruh data ruang ini beserta sisi transfer terkait di ruang lain?')) state.reset();
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-danger hover:underline"
                >
                  <Trash2 size={15} /> Hapus Data Workspace Saat Ini
                </button>
              </div>
            </div>
          )}

          {active === 'prices' && (
            <div className="card space-y-3 p-6">
              <h2 className="text-xl font-bold">Harga Otomatis</h2>
              <p className="text-sm text-muted">
                Aset dengan kode ticker (seperti saham IDX `BBCA.JK`, kripto `BTC`, atau emas `XAU-IDR`) tampil otomatis di halaman Portofolio lengkap dengan perhitungan Unrealized P&L.
              </p>
              <Link to="/portfolio" className="btn-primary">
                Buka Portofolio
              </Link>
            </div>
          )}

          {active === 'mcp' && (
            <div className="card space-y-4 p-6">
              <h2 className="text-xl font-bold">AI & MCP</h2>
              <p className="text-sm text-muted">
                Hubungkan ringkasan keuangan AMC Anda ke asisten AI (Claude, ChatGPT, atau Cursor) secara aman dengan menyalin konteks JSON terstruktur tanpa data sensitif nomor rekening.
              </p>
              <button
                className="btn-primary"
                onClick={() => {
                  const summary = {
                    app: 'AMC',
                    currency: settings.currency,
                    cardsCount: cards.length,
                    billsMonthly: bills.reduce((a, b) => a + b.amount, 0),
                    assetsTotal: assets.reduce((a, x) => a + x.value, 0),
                    recentTransactions: transactions.slice(-10).map((t) => ({
                      date: t.date,
                      type: t.type,
                      amount: t.amount,
                      note: t.note,
                    })),
                  };
                  navigator.clipboard?.writeText(JSON.stringify(summary, null, 2));
                  setCopiedMcp(true);
                  setTimeout(() => setCopiedMcp(false), 2000);
                }}
              >
                {copiedMcp ? 'Konteks AI Tersalin ✓' : 'Salin Konteks Keuangan untuk AI'}
              </button>
            </div>
          )}

          {active === 'appearance' && (
            <div className="card space-y-6 p-6">
              <div>
                <h2 className="text-xl font-bold">Tampilan</h2>
                <p className="mt-1 text-sm text-muted">
                  Nuansa Biru Muda, Cyan, & Sky Blue yang segar, dengan warna asli Hijau untuk Surplus, Merah untuk Tagihan/Pengeluaran, dan Kuning untuk Piutang.
                </p>
              </div>

              {/* Theme visual cards */}
              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Tema</div>
                <div className="grid grid-cols-3 gap-3">
                  {(
                    [
                      { id: 'system', label: 'Sistem', icon: Monitor, preview: 'bg-gradient-to-br from-[#f3faff] via-[#67e8f9] to-[#0b1724]' },
                      { id: 'light', label: 'Terang (Cyan-Sky)', icon: Sun, preview: 'bg-gradient-to-br from-white via-[#bae6fd] to-[#38bdf8]' },
                      { id: 'dark', label: 'Gelap (Cyan-Sky)', icon: Moon, preview: 'bg-gradient-to-br from-[#050c14] via-[#112438] to-[#22d3ee]' },
                    ] as { id: ThemeMode; label: string; icon: LucideIcon; preview: string }[]
                  ).map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setSettings({ theme: t.id })}
                      className={clsx(
                        'flex flex-col items-center gap-2 rounded-2xl border-2 p-3 transition',
                        settings.theme === t.id ? 'border-accent bg-accent-soft/40' : 'border-line hover:bg-surface-2',
                      )}
                    >
                      <div className={clsx('h-14 w-full rounded-xl shadow-inner', t.preview)} />
                      <span className="flex items-center gap-1.5 text-xs font-semibold">
                        <t.icon size={13} /> {t.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Start page */}
              <div>
                <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-muted">Halaman Awal</div>
                <select
                  className="field"
                  value={settings.startPage}
                  onChange={(e) => setSettings({ startPage: e.target.value })}
                >
                  {ALL_ROUTES.map((r) => (
                    <option key={r.to} value={r.to}>
                      {r.label} ({r.to})
                    </option>
                  ))}
                </select>
              </div>

              {/* Text size */}
              <div>
                <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-muted">Ukuran Teks</div>
                <Segmented<TextSize>
                  value={settings.textSize}
                  onChange={(v) => setSettings({ textSize: v })}
                  options={[
                    { value: 'small', label: 'Kecil' },
                    { value: 'default', label: 'Standar' },
                    { value: 'large', label: 'Besar' },
                    { value: 'larger', label: 'Lebih Besar' },
                  ]}
                />
              </div>

              <div className="space-y-3">
                <ToggleRow
                  label="Warnai Nominal"
                  hint="Surplus/pemasukan berwarna hijau, tagihan/pengeluaran merah, dan piutang kuning."
                  checked={settings.colorCode}
                  onChange={(v) => setSettings({ colorCode: v })}
                />
                <ToggleRow
                  label="Kurangi Animasi"
                  checked={settings.reduceMotion}
                  onChange={(v) => setSettings({ reduceMotion: v })}
                />
              </div>
            </div>
          )}

          {active === 'currency' && (
            <div className="card space-y-5 p-6">
              <h2 className="text-xl font-bold">Mata Uang</h2>
              <div>
                <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-muted">Mata Uang Utama</div>
                <select
                  className="field"
                  value={settings.currency}
                  onChange={(e) => setSettings({ currency: e.target.value })}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c} — {FX_REF[c]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-3">
                <ToggleRow
                  label="Tampilkan Simbol Mata Uang"
                  checked={settings.showSymbol}
                  onChange={(v) => setSettings({ showSymbol: v })}
                />
                <ToggleRow
                  label="Tampilkan Nilai Desimal"
                  checked={settings.showDecimals}
                  onChange={(v) => setSettings({ showDecimals: v })}
                />
              </div>

              <div className="rounded-2xl bg-accent-soft p-4">
                <div className="text-xs text-muted">Pratinjau Format</div>
                <div className="num mt-1 text-2xl font-extrabold text-accent-strong">{money(12_485_000)}</div>
              </div>
            </div>
          )}

          {active === 'language' && (
            <div className="card space-y-3 p-6">
              <h2 className="text-xl font-bold">Bahasa</h2>
              <p className="text-sm text-muted">Bahasa antarmuka utama AMC saat ini adalah Bahasa Indonesia.</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 text-sm">
                {['Bahasa Indonesia ✓', 'English', 'Bahasa Melayu', '日本語', '한국어', '简体中文'].map((l, idx) => (
                  <div
                    key={l}
                    className={clsx(
                      'rounded-2xl px-4 py-3 font-medium',
                      idx === 0 ? 'bg-accent-soft font-bold text-accent-strong' : 'bg-surface-2 text-muted',
                    )}
                  >
                    {l}
                  </div>
                ))}
              </div>
            </div>
          )}

          {active === 'notifications' && (
            <div className="card space-y-4 p-6">
              <h2 className="text-xl font-bold">Notifikasi & Jatuh Tempo</h2>
              <Link to="/auto-notif" className="flex items-center gap-3 rounded-2xl bg-accent-soft px-4 py-3">
                <BellRing size={20} className="shrink-0 text-accent-strong" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Auto-Catat Notifikasi</span>
                  <span className="block text-sm text-muted">Catat transaksi otomatis dari notifikasi bank & e-wallet</span>
                </span>
              </Link>
              {bills.length === 0 && cards.length === 0 ? (
                <p className="text-sm text-muted">Semua aman terkendali. Belum ada pengingat jatuh tempo.</p>
              ) : (
                <div className="space-y-2 text-sm">
                  {cards
                    .filter((c) => c.type === 'credit')
                    .map((c) => (
                      <div key={c.id} className="flex items-center justify-between rounded-2xl bg-surface-2 px-4 py-3">
                        <span>💳 Jatuh tempo kartu <b>{c.name || c.bank}</b></span>
                        <span className="font-semibold text-accent-strong">Setiap tanggal {c.dueDay}</span>
                      </div>
                    ))}
                  {bills.map((b) => (
                    <div key={b.id} className="flex items-center justify-between rounded-2xl bg-surface-2 px-4 py-3">
                      <span>🧾 Tagihan <b>{b.name}</b> ({money(b.amount)})</span>
                      <span className="font-semibold text-accent-strong">Setiap tanggal {b.dueDay}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {active === 'about' && (
            <div className="card space-y-4 p-6">
              <Logo />
              <p className="text-sm text-muted">
                <b>AMC Financial Tracker</b> — Kartu, tagihan, anggaran, dan kekayaan bersih dalam satu aplikasi PWA cepat untuk semua orang.
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs text-muted">
                <div className="rounded-2xl bg-surface-2 p-3.5">
                  <b className="text-fg">Database Per Akun & Offline-First</b>
                  <p className="mt-0.5">Tanpa koneksi login rekening bank, data per akun terisolasi aman dan siap disinkronkan.</p>
                </div>
                <div className="rounded-2xl bg-surface-2 p-3.5">
                  <b className="text-fg">Model Jujur</b>
                  <p className="mt-0.5">Gratis di masa percobaan awal, dan ke depannya cukup sekali bayar seumur hidup.</p>
                </div>
              </div>
              <div className="text-xs text-muted">© {new Date().getFullYear()} AMC · Dibangun sebagai Progressive Web App (PWA).</div>
            </div>
          )}
        </div>}
      </div>
    </div>
  );
}
