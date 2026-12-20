import {books} from '../lib/workspaces';
import {WorkspaceRules} from '../components/WorkspaceRules';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight, BatteryCharging, BatteryMedium, Check, ChevronRight, Copy, FlaskConical, Pencil, Plus, RefreshCw, Smartphone, Trash2, X,
} from 'lucide-react';
import clsx from 'clsx';
import qrcode from 'qrcode-generator';
import { useStore } from '../lib/store';
import { useAuthSync } from '../lib/sync';
import { useAutoNotif } from '../lib/autoNotif';
import { autoNotifApi, serverUrl, setupLink, type AutoOverview, type NotifEvent, type NotifRule, type PhoneDevice, type ServerSimResult } from '../lib/autoNotifApi';
import {routeNotification} from '../lib/notif/routing';
import {pack} from '../lib/workspaces';
import { PROVIDERS, isValidPackageName, providerByKey } from '../lib/notif/providers';
import { parseNotification, type Direction } from '../lib/notif/parser';
import { simulate, type EventStatus, type SimStep } from '../lib/notif/engine';
import { REASON_TEXT } from '../lib/notif/reasons';
import { BankLogo } from '../components/BankLogo';
import { guessCategoryId } from '../lib/receiptParser';
import { formatInput, parseAmount, useMoney } from '../lib/format';
import { Label, PageHeader, Segmented, Sheet, Toggle } from '../components/ui';
import { useToast } from '../components/MangaFX';

type Tab = 'hp' | 'apps' | 'review' | 'log' | 'sim';
const TABS: { id: Tab; label: string }[] = [
  { id: 'hp', label: 'HP' },
  { id: 'apps', label: 'Bank & E-wallet' },
  { id: 'review', label: 'Perlu Konfirmasi' },
  { id: 'log', label: 'Log' },
  { id: 'sim', label: 'Simulator' },
];

const WORKFLOW_URL = 'https://github.com/lexyth-kun/amc-finance/actions/workflows/build-android-companion.yml';

/** Nama pendek untuk daftar: "GoPay / Gojek / …" → "GoPay". */
const providerName = (key: string, rules?: NotifRule[]) =>
  (rules?.find((r) => r.providerKey === key)?.displayName ?? providerByKey(key)?.name ?? key).split(/ \/ | \(/)[0];
const when = (ms: number) => new Date(ms).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function ago(ms: number | null): string {
  if (!ms) return 'belum pernah';
  const min = Math.floor((Date.now() - ms) / 60_000);
  if (min < 1) return 'baru saja';
  if (min < 60) return `${min} menit lalu`;
  if (min < 1440) return `${Math.floor(min / 60)} jam lalu`;
  return `${Math.floor(min / 1440)} hari lalu`;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Terjadi kesalahan. Coba lagi.');

/** Sheet dirender di luar area gulir supaya selalu setinggi layar aplikasi. */
function PageSheet({ children }: { children: ReactNode }) {
  const host = document.querySelector('.amc-stage');
  return host ? createPortal(children, host) : <>{children}</>;
}

function ProviderDot({ providerKey, displayName, size = 'lg' }: { providerKey: string; displayName?: string; size?: 'sm' | 'md' | 'lg' }) {
  return <BankLogo providerKey={providerKey} displayName={displayName} size={size} />;
}

export default function AutoNotifPage() {
  const [params, setParams] = useSearchParams();
  const user = useAuthSync((s) => s.user);
  const driver = useAuthSync((s) => s.driver);
  const expired = useAuthSync((s) => s.sessionExpired);
  const cloud = useAuthSync((s) => s.cloudConfigured);
  const reviewCount = useAutoNotif((s) => s.reviewCount);
  const ready = Boolean(user) && driver === 'd1' && !expired;

  const [data, setData] = useState<AutoOverview | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await autoNotifApi.overview();
      setData(d);
      setError('');
      useAutoNotif.setState({ reviewCount: d.reviewCount });
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    void load();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 20_000);
    return () => clearInterval(t);
  }, [ready, load]);

  const wanted = params.get('tab') as Tab | null;
  const tab: Tab = wanted && TABS.some((t) => t.id === wanted) ? wanted : ready || driver === 'checking' ? 'hp' : 'sim';
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true });

  return (
    <div>
      <PageHeader title="Auto-Catat Notifikasi" />
      <div role="tablist" aria-label="Bagian Auto-Catat" className="hscroll -mx-4 mb-4 gap-1.5 px-4">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            ref={tab === t.id ? (el) => el?.scrollIntoView({ block: 'nearest', inline: 'center' }) : undefined}
            onClick={() => setTab(t.id)}
            className={clsx('flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold', tab === t.id ? 'bg-primary text-primary-fg' : 'border border-line bg-surface text-muted')}
          >
            {t.label}
            {t.id === 'review' && reviewCount > 0 && <span className="num grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold text-white dark:text-slate-950">{reviewCount}</span>}
          </button>
        ))}
      </div>

      {tab === 'sim' ? (
        <SimulatorTab canSend={ready} onSent={load} />
      ) : !ready ? (
        <ConnectGate checking={driver === 'checking'} loggedIn={Boolean(user)} expired={expired} cloud={cloud} onSim={() => setTab('sim')} />
      ) : error && !data ? (
        <div className="card p-5 text-center text-sm">
          <p role="alert">{error}</p>
          <button type="button" onClick={() => void load()} className="btn-ghost mt-3"><RefreshCw size={15} /> Coba lagi</button>
        </div>
      ) : !data ? (
        <p className="py-10 text-center text-sm text-muted">Memuat...</p>
      ) : tab === 'hp' ? (
        <DevicesTab data={data} reload={load} onApps={() => setTab('apps')} />
      ) : tab === 'apps' ? (
        <AppsTab rules={data.rules} setRules={(rules) => setData({ ...data, rules })} />
      ) : tab === 'review' ? (
        <ReviewTab key={data.feedSeq + data.reviewCount} rules={data.rules} reload={load} />
      ) : (
        <LogTab rules={data.rules} counts={data.counts} reload={load} />
      )}
    </div>
  );
}

function ConnectGate({ checking, loggedIn, expired, cloud, onSim }: { checking: boolean; loggedIn: boolean; expired: boolean; cloud: boolean; onSim: () => void }) {
  if (checking) return <p className="py-10 text-center text-sm text-muted">Memeriksa server...</p>;
  const text = !cloud
    ? 'Server ini belum terhubung ke database cloud, jadi HP belum punya tempat mengirim notifikasi.'
    : expired
      ? 'Sesi akunmu berakhir. Masuk lagi untuk melanjutkan.'
      : loggedIn
        ? 'Akunmu masih tersimpan di perangkat ini saja. Pindahkan ke cloud supaya HP bisa mengirim notifikasi ke sini.'
        : 'Auto-Catat butuh akun, supaya notifikasi dari HP masuk ke catatanmu saja.';
  return (
    <div className="card p-5">
      <h2 className="text-lg font-bold">Catat transaksi tanpa mengetik</h2>
      <p className="mt-1.5 text-[15px] text-muted">
        Aplikasi pendamping di HP Android membaca notifikasi dari bank dan e-wallet pilihanmu, lalu transaksinya masuk ke sini. {text}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {cloud && <Link to="/settings/account" className="btn-primary">{loggedIn && !expired ? 'Pindahkan akun' : 'Masuk atau daftar'}</Link>}
        <button type="button" onClick={onSim} className="btn-ghost"><FlaskConical size={16} /> Coba simulator</button>
      </div>
    </div>
  );
}

/* ==================== HP ==================== */

function useCopy() {
  const toast = useToast((s) => s.push);
  return async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${label} disalin`, { badge: 'OK', tone: 'success' });
    } catch {
      toast('Tidak bisa menyalin. Tekan lama teksnya, lalu salin.', { badge: 'INFO', tone: 'warn' });
    }
  };
}

function Qr({ text }: { text: string }) {
  const path = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { d, size: n + 8 };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${path.size} ${path.size}`} role="img" aria-label="Kode QR konfigurasi HP" shapeRendering="crispEdges" className="mx-auto w-full max-w-[240px] rounded-2xl bg-white">
      <path d={path.d} fill="#04273d" />
    </svg>
  );
}

function DevicesTab({ data, reload, onApps }: { data: AutoOverview; reload: () => Promise<void>; onApps: () => void }) {
  const toast = useToast((s) => s.push);
  const [label, setLabel] = useState('');
  const [adding, setAdding] = useState(data.devices.length === 0);
  const [busy, setBusy] = useState(false);
  const [creds, setCreds] = useState<{ deviceId: string; secret: string } | null>(null);
  const activeApps = data.rules.filter((r) => r.enabled).length;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      await reload();
    } catch (e) {
      toast(errorText(e), { badge: 'GAGAL', tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {data.devices.map((d) => (
        <DeviceCard
          key={d.deviceId}
          d={d}
          busy={busy}
          onToggle={(on) => void run(async () => { await autoNotifApi.updateDevice(d.deviceId, { enabled: on }); })}
          onRenew={() => {
            if (window.confirm(`Buat Secret baru untuk ${d.label}? Secret lama langsung tidak berlaku dan HP harus disambungkan ulang.`)) {
              void run(async () => setCreds(await autoNotifApi.renewSecret(d.deviceId)));
            }
          }}
          onRemove={() => {
            if (window.confirm(`Putuskan ${d.label}? Transaksi yang sudah tercatat tetap ada.`)) void run(async () => { await autoNotifApi.removeDevice(d.deviceId); });
          }}
        />
      ))}

      {adding ? (
        <form
          className="card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              setCreds(await autoNotifApi.addDevice(label.trim()));
              setAdding(false);
              setLabel('');
            });
          }}
        >
          <h2 className="font-bold">Sambungkan HP Android</h2>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-muted">
            <li>Unduh dan pasang aplikasi pendamping di HP: <a href={WORKFLOW_URL} target="_blank" rel="noreferrer" className="font-semibold text-accent-strong underline underline-offset-2">ambil APK terbaru di GitHub</a>.</li>
            <li>Buat konfigurasi di bawah, lalu scan QR-nya dari aplikasi itu.</li>
            <li>Izinkan Akses Notifikasi saat diminta.</li>
          </ol>
          <div className="mt-3">
            <label htmlFor="hp-name" className="mb-1 block text-[13px] font-semibold text-muted">Nama HP</label>
            <input id="hp-name" className="field" placeholder="Contoh: HP harian" maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <div className="mt-3 flex gap-2">
            <button type="submit" disabled={busy} className="btn-primary flex-1 justify-center">{busy ? 'Membuat...' : 'Buat konfigurasi'}</button>
            {data.devices.length > 0 && <button type="button" onClick={() => setAdding(false)} className="btn-ghost">Batal</button>}
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="btn-ghost w-full justify-center"><Plus size={16} /> Sambungkan HP lain</button>
      )}

      <button type="button" onClick={onApps} className="card flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Bank & e-wallet yang dibaca</span>
          <span className="num block text-sm text-muted">{activeApps} aplikasi aktif</span>
        </span>
        <ChevronRight size={18} className="text-muted" />
      </button>

      <p className="px-1 text-[13px] text-muted">
        Notifikasi berisi OTP, PIN, CVV, atau kode verifikasi dibuang di HP sebelum dikirim, dan ditolak lagi di server tanpa disimpan.
      </p>

      {creds && <PageSheet><SetupSheet creds={creds} onClose={() => setCreds(null)} /></PageSheet>}
    </div>
  );
}

function DeviceCard({ d, busy, onToggle, onRenew, onRemove }: { d: PhoneDevice; busy: boolean; onToggle: (on: boolean) => void; onRenew: () => void; onRemove: () => void }) {
  const status = !d.enabled
    ? { text: 'Dijeda', cls: 'bg-surface-2 text-muted' }
    : d.online
      ? { text: 'Online', cls: 'bg-emerald-500/15 text-success' }
      : d.lastHeartbeatAt
        ? { text: 'Offline', cls: 'bg-red-500/12 text-danger' }
        : { text: 'Menunggu HP', cls: 'bg-amber-500/15 text-warn' };
  return (
    <section className="card p-4" aria-label={d.label}>
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-strong"><Smartphone size={21} /></span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold">{d.label}</div>
          <span className={clsx('mt-0.5 inline-block rounded px-1.5 py-px text-[12px] font-semibold', status.cls)}>{status.text}</span>
        </div>
        <Toggle checked={d.enabled} onChange={onToggle} label={`Terima notifikasi dari ${d.label}`} />
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
        <div><dt className="text-[12px] text-muted">Terakhir aktif</dt><dd className="num font-semibold">{ago(d.lastHeartbeatAt)}</dd></div>
        <div><dt className="text-[12px] text-muted">Notifikasi terakhir</dt><dd className="num font-semibold">{ago(d.lastEventAt)}</dd></div>
        <div>
          <dt className="text-[12px] text-muted">Baterai</dt>
          <dd className="num flex items-center gap-1 font-semibold">
            {d.batteryLevel === null ? '-' : <>{d.charging ? <BatteryCharging size={16} /> : <BatteryMedium size={16} />}{d.batteryLevel}%</>}
          </dd>
        </div>
      </dl>
      {d.enabled && !d.online && d.lastHeartbeatAt && (
        <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-[13px] text-muted">
          HP tidak memberi kabar lebih dari 40 menit. Buka aplikasi pendamping dan pastikan optimasi baterai dimatikan. Notifikasi yang tertunda akan menyusul saat HP tersambung lagi.
        </p>
      )}
      <div className="mt-3 flex gap-4 border-t border-line pt-2.5 text-sm font-semibold">
        <button type="button" disabled={busy} onClick={onRenew} className="py-1 text-accent-strong">Sambungkan ulang</button>
        <button type="button" disabled={busy} onClick={onRemove} className="ml-auto flex items-center gap-1 py-1 text-danger"><Trash2 size={14} /> Putuskan</button>
      </div>
    </section>
  );
}

function SetupSheet({ creds, onClose }: { creds: { deviceId: string; secret: string }; onClose: () => void }) {
  const copy = useCopy();
  const link = setupLink(creds.deviceId, creds.secret);
  const isAndroid = /android/i.test(navigator.userAgent);
  const rows = [
    { label: 'URL Server', value: serverUrl() },
    { label: 'Device ID', value: creds.deviceId },
    { label: 'Secret', value: creds.secret },
  ];
  return (
    <Sheet title="Sambungkan HP" onClose={onClose}>
      <p className="mb-3 text-center text-sm text-muted">Scan dari aplikasi pendamping. Secret hanya tampil sekali, jadi selesaikan dulu sebelum menutup.</p>
      <Qr text={link} />
      {isAndroid && <a href={link} className="btn-primary mt-4 w-full justify-center">Buka di aplikasi pendamping</a>}
      <div className="mt-4 divide-y divide-line rounded-2xl border border-line">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center gap-2 py-2 pl-3.5 pr-1.5">
            <div className="min-w-0 flex-1">
              <div className="text-[12px] text-muted">{r.label}</div>
              <div className="break-all font-mono text-[12.5px]">{r.value}</div>
            </div>
            <button type="button" aria-label={`Salin ${r.label}`} onClick={() => void copy(r.value, r.label)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-accent-strong"><Copy size={17} /></button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => void copy(link, 'Konfigurasi')} className="btn-ghost mt-3 w-full justify-center"><Copy size={15} /> Salin semua sekaligus</button>
    </Sheet>
  );
}

/* ==================== BANK & E-WALLET ==================== */

function AppsTab({ rules, setRules }: { rules: NotifRule[]; setRules: (r: NotifRule[]) => void }) {
  const cards = books(useStore()).flatMap(b=>b.cards);
  const toast = useToast((s) => s.push);
  const [editing, setEditing] = useState<NotifRule | null>(null);

  const save = async (r: NotifRule) => {
    try {
      setRules((await autoNotifApi.saveRule(r)).rules);
      return true;
    } catch (e) {
      toast(errorText(e), { badge: 'GAGAL', tone: 'danger' });
      return false;
    }
  };

  return (
    <div>
      <p className="mb-3 text-sm text-muted">Hanya aplikasi yang aktif di sini yang dibaca. Aplikasi lain di HP-mu tidak pernah disentuh.</p>
      <WorkspaceRules/>
      <ul className="card divide-y divide-line overflow-hidden">
        {rules.map((r) => {
          const n=cards.filter(c=>c.notificationProvider===r.providerKey).length;
          return (
            <li key={r.providerKey} className="flex items-center gap-3 px-3.5 py-2.5">
              <button type="button" onClick={() => setEditing(r)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-label={`Atur ${r.displayName}`}>
                <ProviderDot providerKey={r.providerKey} displayName={r.displayName} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{r.displayName}</span>
                  <span className="block truncate text-[12.5px] text-muted">
                    {r.mode === 'auto_post' ? 'Otomatis catat' : 'Review dulu'} · {n} rekening
                  </span>
                </span>
              </button>
              <Toggle
                checked={r.enabled}
                label={`Baca notifikasi ${r.displayName}`}
                onChange={(on) => {
                  setRules(rules.map((x) => (x.providerKey === r.providerKey ? { ...x, enabled: on } : x)));
                  void save({ ...r, enabled: on }).then((ok) => { if (!ok) setRules(rules); });
                }}
              />
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className="btn-ghost mt-3 w-full justify-center"
        onClick={() => setEditing({ providerKey: '', displayName: '', packages: [], enabled: true, mode: 'review_first', accountId: null, categoryId: null })}
      >
        <Plus size={16} /> Tambah aplikasi lain
      </button>
      {editing && (
        <PageSheet>
          <RuleSheet
            rule={editing}
            onClose={() => setEditing(null)}
            onSave={async (r) => { if (await save(r)) setEditing(null); }}
            onRemove={async (key) => {
              try {
                setRules((await autoNotifApi.removeRule(key)).rules);
                setEditing(null);
              } catch (e) {
                toast(errorText(e), { badge: 'GAGAL', tone: 'danger' });
              }
            }}
          />
        </PageSheet>
      )}
    </div>
  );
}

function RuleSheet({ rule, onClose, onSave, onRemove }: { rule: NotifRule; onClose: () => void; onSave: (r: NotifRule) => Promise<void>; onRemove: (key: string) => Promise<void> }) {

  const categories = useStore((s) => s.categories);
  const builtin = providerByKey(rule.providerKey);
  const isNew = !rule.providerKey;
  const [r, setR] = useState(rule);
  const [pkg, setPkg] = useState('');
  const [error, setError] = useState('');


  const withPkg = (): string[] | null => {
    const v = pkg.trim();
    if (!v) return r.packages;
    if (!isValidPackageName(v)) {
      setError('Package ID belum benar. Contohnya id.co.bank.app');
      return null;
    }
    return r.packages.includes(v) ? r.packages : [...r.packages, v];
  };
  const save = () => {
    const packages = withPkg();
    if (!packages) return;
    const displayName = r.displayName.trim();
    if (!displayName) return setError('Isi nama aplikasinya.');
    if (packages.length === 0) return setError('Isi package ID aplikasinya.');
    const providerKey = r.providerKey || `custom-${packages[0].toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`;
    void onSave({ ...r, displayName, packages, providerKey });
  };

  return (
    <Sheet title={isNew ? 'Tambah aplikasi' : r.displayName} onClose={onClose} onSave={save}>
      <div className="space-y-4">
        {!builtin && (
          <div>
            <Label>Nama aplikasi</Label>
            <input className="field" placeholder="Contoh: wondr by BNI" maxLength={60} value={r.displayName} onChange={(e) => { setR({ ...r, displayName: e.target.value }); setError(''); }} />
          </div>
        )}
        <div>
          <Label>Setelah notifikasi terbaca</Label>
          {builtin ? (
            <div className="space-y-2">
              {([['auto_post', 'Otomatis catat', 'Langsung masuk bila formatnya dikenali. Yang meragukan tetap minta konfirmasi.'], ['review_first', 'Masuk review dulu', 'Semua transaksi menunggu persetujuanmu.']] as const).map(([v, t, d]) => (
                <button key={v} type="button" aria-pressed={r.mode === v} onClick={() => setR({ ...r, mode: v })} className={clsx('flex w-full items-start gap-3 rounded-2xl border p-3 text-left', r.mode === v ? 'border-accent bg-accent-soft' : 'border-line')}>
                  <span className={clsx('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border', r.mode === v ? 'border-transparent bg-primary text-primary-fg' : 'border-muted')}>{r.mode === v && <Check size={12} strokeWidth={3} />}</span>
                  <span><span className="block font-semibold">{t}</span><span className="block text-[13px] text-muted">{d}</span></span>
                </button>
              ))}
            </div>
          ) : (
            <p className="rounded-2xl bg-surface-2 px-3.5 py-3 text-sm text-muted">Aplikasi tambahan selalu masuk review dulu, karena format kalimatnya belum dikenal.</p>
          )}
        </div>
        <div>
          <Label>Kategori bawaan</Label>
          <select className="field" value={r.categoryId ?? ''} onChange={(e) => setR({ ...r, categoryId: e.target.value || null })}>
            <option value="">Otomatis dari isi transaksi</option>
            {categories.filter((c) => c.kind === 'expense').map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
          </select>
        </div>
        <div>
          <Label>Package ID Android</Label>
          <ul className="space-y-1.5">
            {r.packages.map((p) => (
              <li key={p} className="flex min-h-10 items-center gap-2 rounded-xl bg-surface-2 pl-3 pr-1">
                <span className="min-w-0 flex-1 break-all font-mono text-[12.5px]">{p}</span>
                {!builtin?.packages.includes(p) && (
                  <button type="button" aria-label={`Hapus ${p}`} onClick={() => setR({ ...r, packages: r.packages.filter((x) => x !== p) })} className="grid h-9 w-9 place-items-center text-muted"><X size={15} /></button>
                )}
              </li>
            ))}
          </ul>
          <input className="field mt-2 font-mono text-sm" placeholder="Tambah package ID" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={pkg} onChange={(e) => { setPkg(e.target.value); setError(''); }} />
          <p className="mt-1.5 px-1 text-[13px] text-muted">Lebih mudah dari HP: buka aplikasi pendamping, lalu pilih aplikasinya dari daftar yang terpasang.</p>
        </div>
        {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
        <button type="button" onClick={save} className="btn-primary h-12 w-full justify-center">Simpan</button>
        {!isNew && !builtin && <button type="button" onClick={() => void onRemove(r.providerKey)} className="mx-auto flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-danger"><Trash2 size={15} /> Hapus aplikasi ini</button>}
      </div>
    </Sheet>
  );
}

/* ==================== REVIEW ==================== */

function Amount({ direction, amount }: { direction: Direction | null; amount: number | null }) {
  const money = useMoney();
  if (amount === null) return <span className="shrink-0 text-sm font-semibold text-warn">Nominal?</span>;
  return (
    <span className={clsx('num shrink-0 text-[15px] font-bold', direction === 'income' ? 'text-success' : direction === 'expense' ? 'text-danger' : 'text-fg')}>
      {direction ? money(direction === 'expense' ? -amount : amount, { sign: true }) : money(amount)}
    </span>
  );
}

function EventHead({ ev, rules }: { ev: NotifEvent; rules: NotifRule[] }) {
  return (
    <div className="flex items-start gap-3">
      <ProviderDot providerKey={ev.provider} displayName={providerName(ev.provider, rules)} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold">{ev.counterparty || ev.title || providerName(ev.provider, rules)}</div>
        <div className="num truncate text-[12.5px] text-muted">{providerName(ev.provider, rules)} · {when(ev.postedAt)}{ev.deviceId === 'simulator' ? ' · Simulasi' : ''}</div>
      </div>
      <Amount direction={ev.direction} amount={ev.amount} />
    </div>
  );
}

const EventText = ({ ev }: { ev: NotifEvent }) =>
  ev.body ? <p className="mt-2.5 whitespace-pre-line break-words rounded-xl bg-surface-2 px-3 py-2 text-[13.5px]">{ev.title ? <b className="block">{ev.title}</b> : null}{ev.body}</p> : null;

function useEventAction(after: () => Promise<void>) {
  const toast = useToast((s) => s.push);
  const [busyId, setBusyId] = useState('');
  return {
    busyId,
    run: async (id: string, fn: () => Promise<unknown>, done: string) => {
      setBusyId(id);
      try {
        await fn();
        toast(done, { badge: 'OK', tone: 'success' });
        await after();
        return true;
      } catch (e) {
        toast(errorText(e), { badge: 'GAGAL', tone: 'danger' });
        return false;
      } finally {
        setBusyId('');
      }
    },
  };
}

function ReviewTab({ rules, reload }: { rules: NotifRule[]; reload: () => Promise<void> }) {
  const [items, setItems] = useState<NotifEvent[] | null>(null);
  const [pairs, setPairs] = useState<{ ev: NotifEvent; peer: NotifEvent }[]>([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<NotifEvent | null>(null);
  const money = useMoney();

  const load = useCallback(async () => {
    try {
      const [review, posted] = await Promise.all([autoNotifApi.events('review'), autoNotifApi.events('posted')]);
      setItems(review.events);
      const byId = new Map(posted.events.map((e) => [e.id, e]));
      // Dua transaksi yang mirip pindah saldo, tetapi buktinya belum cukup untuk digabung otomatis.
      setPairs(
        posted.events.flatMap((e) => {
          const peer = e.transferPeerId ? byId.get(e.transferPeerId) : undefined;
          return e.status === 'auto_posted' && e.direction === 'expense' && peer?.status === 'auto_posted' ? [{ ev: e, peer }] : [];
        }),
      );
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => void load(), [load]);

  const { busyId, run } = useEventAction(async () => { await Promise.all([load(), reload()]); });

  if (error) return <p role="alert" className="card p-5 text-center text-sm">{error}</p>;
  if (!items) return <p className="py-10 text-center text-sm text-muted">Memuat...</p>;

  return (
    <div className="space-y-3">
      {pairs.map(({ ev, peer }) => (
        <section key={ev.id} className="card p-4" aria-label="Kemungkinan pindah saldo">
          <h2 className="flex items-center gap-2 font-bold"><ArrowLeftRight size={17} className="text-accent-strong" /> Ini pindah saldo sendiri?</h2>
          <p className="mt-1 text-sm text-muted">
            {providerName(ev.provider, rules)} keluar <b className="num text-fg">{money(ev.amount ?? 0)}</b>, lalu {providerName(peer.provider, rules)} masuk <b className="num text-fg">{money(peer.amount ?? 0)}</b> dalam waktu berdekatan.
          </p>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={busyId !== ''} onClick={() => void run(ev.id, () => autoNotifApi.merge(ev.id), 'Digabung jadi pindah saldo')} className="btn-primary flex-1 justify-center">Ya, gabungkan</button>
            <button type="button" disabled={busyId !== ''} onClick={() => void run(ev.id, () => autoNotifApi.keepSeparate(ev.id), 'Tetap dua transaksi')} className="btn-ghost flex-1 justify-center">Bukan</button>
          </div>
        </section>
      ))}

      {items.length === 0 && pairs.length === 0 && (
        <div className="card px-5 py-10 text-center">
          <h2 className="font-bold">Tidak ada yang perlu dikonfirmasi</h2>
          <p className="mt-1 text-sm text-muted">Notifikasi yang meragukan akan menunggu di sini dan belum mengubah saldo.</p>
        </div>
      )}

      {items.map((ev) => {
        const complete = !!ev.workspaceId && ev.direction !== null && ev.amount !== null;
        return (
          <section key={ev.id} className="card p-4" data-testid="review-item">
            <EventHead ev={ev} rules={rules} />
            <EventText ev={ev} />
            <p className="mt-2 text-[13px] font-medium text-warn">{ev.reason==='ambiguous_workspace'?'Pilih ruang dan rekening tujuan.':REASON_TEXT[ev.reason] ?? 'Perlu dicek'}</p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={busyId !== ''}
                onClick={() => (complete ? void run(ev.id, () => autoNotifApi.approve(ev.id), 'Transaksi dicatat') : setEditing(ev))}
                className="btn-primary flex-1 justify-center !px-3"
              >
                <Check size={16} /> {complete ? 'Setujui' : 'Lengkapi'}
              </button>
              {complete && <button type="button" disabled={busyId !== ''} onClick={() => setEditing(ev)} className="btn-ghost justify-center !px-3.5"><Pencil size={15} /> Edit</button>}
              <button type="button" disabled={busyId !== ''} onClick={() => void run(ev.id, () => autoNotifApi.dismiss(ev.id), 'Notifikasi diabaikan')} className="btn-ghost justify-center !px-3.5">Abaikan</button>
            </div>
          </section>
        );
      })}

      {editing && (
        <PageSheet>
          <ApproveSheet
            ev={editing}
            rules={rules}
            onClose={() => setEditing(null)}
            onApprove={async (o) => { if (await run(editing.id, () => autoNotifApi.approve(editing.id, o), 'Transaksi dicatat')) setEditing(null); }}
          />
        </PageSheet>
      )}
    </div>
  );
}

function ApproveSheet({ ev, rules, onClose, onApprove }: { ev: NotifEvent; rules: NotifRule[]; onClose: () => void; onApprove: (o: { workspaceId:string; direction: Direction; amount: number; fee: number; note: string; categoryId: string; accountId: string | null; date: string }) => Promise<void> }) {
  const all=books(useStore()).filter(b=>!b.archived);
  const [space,setSpace]=useState(ev.workspaceId??'');
  const target=all.find(b=>b.id===space);
  const cards=target?.cards??[], categories=target?.categories??[];
  const [direction, setDirection] = useState<Direction>(ev.direction ?? 'expense');
  const [amount, setAmount] = useState(ev.amount ?? 0);
  const [fee, setFee] = useState(ev.fee);
  const [note, setNote] = useState(ev.counterparty ?? providerName(ev.provider, rules));
  const [accountId, setAccountId] = useState(ev.accountId ?? '');
  const [categoryId, setCategoryId] = useState(ev.categoryId ?? '');
  const [date,setDate]=useState(new Date(ev.postedAt+7*3600000).toISOString().slice(0,10));
  const [error, setError] = useState('');
  const options = categories.filter((c) => c.kind === direction);
  const chosen = options.some((c) => c.id === categoryId) ? categoryId : guessCategoryId(note, direction, categories);

  const save = () => {
    if (amount <= 0) return setError('Isi nominalnya dulu.');
    if(!target)return setError('Pilih ruang tujuan.');
    void onApprove({ workspaceId:space, direction, amount, fee: direction === 'expense' ? fee : 0, note: note.trim(), categoryId: chosen, accountId: accountId || null, date });
  };

  return (
    <Sheet title="Periksa transaksi" onClose={onClose} onSave={save}>
      <EventText ev={ev} />
      <div className="mt-4 space-y-4">
        <div className="flex justify-center">
          <Segmented value={direction} onChange={setDirection} options={[{ value: 'expense', label: 'Uang keluar' }, { value: 'income', label: 'Uang masuk' }]} />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <label><Label>Nominal (Rp)</Label><input className="field num" inputMode="numeric" value={formatInput(amount)} placeholder="0" onChange={(e) => { setAmount(parseAmount(e.target.value)); setError(''); }} /></label>
          {direction === 'expense' && <label><Label>Biaya admin (Rp)</Label><input className="field num" inputMode="numeric" value={formatInput(fee)} placeholder="0" onChange={(e) => setFee(parseAmount(e.target.value))} /></label>}
        </div>
        <label className="block"><Label>Catatan</Label><input className="field" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <label className="block"><Label>Ruang tujuan</Label>
          <select className="field" value={space} onChange={e=>{setSpace(e.target.value);setAccountId('');setCategoryId('')}}>
            <option value="">Pilih ruang</option>{all.map(b=><option key={b.id} value={b.id}>{b.icon} {b.name}</option>)}
          </select></label>
        <label className="block"><Label>Dompet</Label>
          <select className="field" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Tanpa dompet</option>
            {cards.map((c) => <option key={c.id} value={c.id}>{c.name || c.bank}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="min-w-0"><Label>Kategori</Label>
            <select className="field" value={chosen} onChange={(e) => setCategoryId(e.target.value)}>{options.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}</select>
          </label>
          <label className="min-w-0"><Label>Tanggal</Label><input type="date" className="field" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
        </div>
        {error && <p role="alert" className="text-sm font-semibold text-danger">{error}</p>}
        <button type="button" onClick={save} className="btn-primary h-12 w-full justify-center">Catat transaksi</button>
      </div>
    </Sheet>
  );
}

/* ==================== LOG ==================== */

const STATUS: Record<EventStatus, { label: string; cls: string }> = {
  received: { label: 'Diproses', cls: 'bg-surface-2 text-muted' },
  auto_posted: { label: 'Tercatat', cls: 'bg-emerald-500/15 text-success' },
  transfer_matched: { label: 'Pindah saldo', cls: 'bg-accent-soft text-accent-strong' },
  needs_review: { label: 'Perlu konfirmasi', cls: 'bg-amber-500/15 text-warn' },
  duplicate_suppressed: { label: 'Duplikat diblokir', cls: 'bg-amber-500/15 text-warn' },
  ignored_non_tx: { label: 'Bukan transaksi', cls: 'bg-surface-2 text-muted' },
  rejected: { label: 'Ditolak', cls: 'bg-surface-2 text-muted' },
};

type LogList = 'duplicates' | 'posted' | 'ignored' | 'all';

function LogTab({ rules, counts, reload }: { rules: NotifRule[]; counts: AutoOverview['counts']; reload: () => Promise<void> }) {
  const [list, setList] = useState<LogList>('duplicates');
  const [items, setItems] = useState<NotifEvent[] | null>(null);
  const [more, setMore] = useState(false);
  const [openId, setOpenId] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async (which: LogList, before?: number) => {
    try {
      const r = await autoNotifApi.events(which, before);
      setItems((prev) => (before ? [...(prev ?? []), ...r.events] : r.events));
      setMore(r.more);
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => {
    setItems(null);
    void load(list);
  }, [list, load]);

  const { busyId, run } = useEventAction(async () => { await Promise.all([load(list), reload()]); });
  const filters: { id: LogList; label: string; n: number }[] = [
    { id: 'duplicates', label: 'Duplikat diblokir', n: counts.duplicate_suppressed ?? 0 },
    { id: 'posted', label: 'Tercatat', n: (counts.auto_posted ?? 0) + (counts.transfer_matched ?? 0) },
    { id: 'ignored', label: 'Diabaikan', n: (counts.ignored_non_tx ?? 0) + (counts.rejected ?? 0) },
    { id: 'all', label: 'Semua', n: 0 },
  ];

  return (
    <div>
      <div className="hscroll -mx-4 mb-3 gap-1.5 px-4">
        {filters.map((f) => (
          <button key={f.id} type="button" aria-pressed={list === f.id} onClick={() => setList(f.id)} className={clsx('num shrink-0 rounded-full border px-3 py-1.5 text-[13px] font-semibold', list === f.id ? 'border-accent bg-accent-soft text-accent-strong' : 'border-line bg-surface text-muted')}>
            {f.label}{f.n > 0 ? ` ${f.n}` : ''}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="card mb-3 p-4 text-center text-sm">{error}</p>}
      {!items ? (
        !error && <p className="py-10 text-center text-sm text-muted">Memuat...</p>
      ) : items.length === 0 ? (
        <div className="card px-5 py-10 text-center text-sm text-muted">
          {list === 'duplicates' ? 'Belum ada duplikat. Bila satu transaksi memicu dua notifikasi, yang kedua tampil di sini.' : 'Belum ada catatan.'}
        </div>
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {items.map((ev) => {
            const st = STATUS[ev.status];
            const opened = openId === ev.id;
            return (
              <li key={ev.id} className="px-3.5 py-3" data-testid="log-item">
                <button type="button" aria-expanded={opened} onClick={() => setOpenId(opened ? '' : ev.id)} className="block w-full text-left">
                  <EventHead ev={ev} rules={rules} />
                  <span className="mt-1.5 flex items-center gap-2 pl-[52px] text-[12.5px] text-muted">
                    <span className={clsx('shrink-0 rounded px-1.5 py-px text-[11.5px] font-semibold', st.cls)}>{st.label}</span>
                    <span className="truncate">{REASON_TEXT[ev.reason] ?? ''}</span>
                  </span>
                </button>
                {opened && (
                  <div className="pl-[52px]">
                    <EventText ev={ev} />
                    {!ev.body && <p className="mt-2 text-[13px] text-muted">Isi notifikasi tidak disimpan.</p>}
                    {ev.refId && <p className="num mt-2 break-all text-[12.5px] text-muted">No. referensi {ev.refId}</p>}
                  </div>
                )}
                {ev.status === 'duplicate_suppressed' && (
                  <button type="button" disabled={busyId !== ''} onClick={() => void run(ev.id, () => autoNotifApi.separate(ev.id), 'Dicatat sebagai transaksi terpisah')} className="btn-ghost ml-[52px] mt-2.5 !py-2 text-left text-[13.5px]">
                    Bukan Duplikat — Catat Terpisah
                  </button>
                )}
                {ev.status === 'transfer_matched' && opened && (
                  <button type="button" disabled={busyId !== ''} onClick={() => void run(ev.id, () => autoNotifApi.split(ev.id), 'Dipisah jadi dua transaksi')} className="btn-ghost ml-[52px] mt-2.5 !py-2 text-[13.5px]">
                    Bukan pindah saldo, pisahkan
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {more && items && <button type="button" onClick={() => void load(list, items[items.length - 1].seq)} className="btn-ghost mt-3 w-full justify-center">Muat lebih banyak</button>}
    </div>
  );
}

/* ==================== SIMULATOR ==================== */

interface SimItem { providerKey: string; text: string; offset: number }

const GOPAY_TWICE: SimItem[] = [
  { providerKey: 'gopay', text: 'Pembayaran berhasil\nKamu membayar Rp35.000 ke Warung Sederhana', offset: 0 },
  { providerKey: 'gopay', text: 'Transaksi sukses\nPembayaran Rp35.000 ke WARUNG SEDERHANA berhasil. Saldo GoPay kamu Rp112.500', offset: 5 },
];
const EXAMPLES: { label: string; items: SimItem[] }[] = [
  { label: 'Pindah saldo', items: [
    { providerKey: 'bca', text: 'Transfer berhasil\nTransfer Rp102.500 ke GOPAY berhasil', offset: 0 },
    { providerKey: 'gopay', text: 'Top up berhasil\nSaldo GoPay bertambah Rp100.000 dari BCA', offset: 20 },
  ] },
  { label: 'Uang masuk', items: [{ providerKey: 'seabank', text: 'Transfer Masuk\nKamu menerima transfer Rp1.250.000 dari BUDI SANTOSO. Saldo Rp3.400.000', offset: 0 }] },
  { label: 'Promo', items: [{ providerKey: 'shopeepay', text: 'Cashback s.d. Rp50.000!\nBayar pakai ShopeePay hari ini, klaim vouchernya sekarang', offset: 0 }] },
  { label: 'OTP', items: [{ providerKey: 'mandiri', text: 'Kode OTP kamu 123456. Jangan berikan ke siapa pun.', offset: 0 }] },
];

const splitText = (text: string) => {
  const [first, ...rest] = text.trim().split('\n');
  return rest.length ? { title: first, body: rest.join('\n') } : { title: '', body: first };
};
const packageOf = (key: string) => PROVIDERS.find((p) => p.key === key)!.packages[0];

function SimulatorTab({ canSend, onSent }: { canSend: boolean; onSent: () => Promise<void> }) {
  const vault=pack(useStore());
  const toast = useToast((s) => s.push);
  const [items, setItems] = useState<SimItem[]>([{ providerKey: 'gopay', text: '', offset: 0 }]);
  const [steps, setSteps] = useState<SimStep[] | null>(null);
  const [server, setServer] = useState<ServerSimResult[] | null>(null);
  const [busy, setBusy] = useState(false);

  const change = (i: number, patch: Partial<SimItem>) => {
    setItems(items.map((x, n) => (n === i ? { ...x, ...patch } : x)));
    setSteps(null);
    setServer(null);
  };
  const test = (list: SimItem[]) => {
    const now = Math.floor(Date.now() / 1000);
    setItems(list);
    setServer(null);
    setSteps(
      simulate(
        list.filter(x=>x.text.trim()).map(x=>{
          const parsed=parseNotification({packageName:packageOf(x.providerKey),...splitText(x.text)});
          const route=routeNotification(vault,{family:parsed.family,direction:parsed.direction,text:x.text,merchant:parsed.counterparty??'',categoryId:null});
          return {parsed,postedAt:now+x.offset,accountId:route?.accountId,mode:route?'auto_post':'review_first'};
        }),
      ),
    );
  };
  const send = async () => {
    setBusy(true);
    try {
      setServer(await autoNotifApi.simulate(items.filter((x) => x.text.trim()).map((x) => ({ packageName: packageOf(x.providerKey), ...splitText(x.text), offsetMs: x.offset * 1000 }))));
      await onSent();
    } catch (e) {
      toast(errorText(e), { badge: 'GAGAL', tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const hasText = items.some((x) => x.text.trim());

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-3 text-sm text-muted">Tempel teks notifikasi untuk melihat bagaimana AMC membacanya. Tes di sini tidak mengubah catatanmu.</p>
        <button type="button" onClick={() => test(GOPAY_TWICE)} className="btn-primary w-full justify-center"><FlaskConical size={16} /> Tes Simulasi GoPay 2x Notif</button>
        <div className="hscroll -mx-4 mt-2.5 gap-1.5 px-4">
          {EXAMPLES.map((e) => <button key={e.label} type="button" onClick={() => test(e.items)} className="shrink-0 rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-semibold">Contoh {e.label.toLowerCase().replace('otp', 'OTP')}</button>)}
        </div>
      </div>

      {items.map((it, i) => (
        <div key={i} className="card space-y-2.5 p-3.5">
          <div className="flex items-center gap-2">
            <ProviderDot providerKey={it.providerKey} size="md" />
            <select aria-label={`Aplikasi notifikasi ${i + 1}`} className="field min-w-0 flex-1" value={it.providerKey} onChange={(e) => change(i, { providerKey: e.target.value })}>
              {PROVIDERS.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
            </select>
            {i > 0 && (
              <>
                <label className="num flex shrink-0 items-center gap-1 text-[13px] text-muted">
                  +<input aria-label="Jeda detik" inputMode="numeric" className="field !w-14 !px-2 text-center" value={it.offset} onChange={(e) => change(i, { offset: Math.min(600, Number(e.target.value.replace(/\D/g, '')) || 0) })} /> dtk
                </label>
                <button type="button" aria-label={`Hapus notifikasi ${i + 1}`} onClick={() => { setItems(items.filter((_, n) => n !== i)); setSteps(null); setServer(null); }} className="grid h-10 w-8 shrink-0 place-items-center text-muted"><X size={17} /></button>
              </>
            )}
          </div>
          <textarea aria-label={`Teks notifikasi ${i + 1}`} rows={3} className="field !rounded-2xl" placeholder="Tempel teks notifikasi di sini" value={it.text} onChange={(e) => change(i, { text: e.target.value })} />
        </div>
      ))}
      <div className="flex gap-2">
        <button type="button" disabled={!hasText} onClick={() => test(items)} className="btn-primary flex-1 justify-center">Baca notifikasi</button>
        {items.length < 5 && <button type="button" onClick={() => setItems([...items, { providerKey: items[items.length - 1].providerKey, text: '', offset: items[items.length - 1].offset + 5 }])} className="btn-ghost"><Plus size={16} /> Tambah</button>}
      </div>

      {steps && <SimResult steps={steps} />}
      {steps && canSend && (
        <div className="card p-4">
          <h3 className="font-bold">Uji lewat server juga</h3>
          <p className="mt-1 text-sm text-muted">Mengirim teks ini ke akunmu seperti dari HP. Yang lolos akan <b className="text-fg">benar-benar tercatat</b>, dan bisa kamu hapus dari Transaksi.</p>
          <button type="button" disabled={busy} onClick={() => void send()} className="btn-ghost mt-3">{busy ? 'Mengirim...' : 'Kirim ke akunku'}</button>
          {server && (
            <ul className="mt-3 space-y-1.5 text-sm" data-testid="server-result">
              {server.map((r, i) => <li key={i}><b>Notifikasi {i + 1}:</b> {r.status === 'ignored_disabled' ? 'Aplikasi nonaktif' : STATUS[r.status].label}. {r.message}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function SimResult({ steps }: { steps: SimStep[] }) {
  const posted = steps.filter((s) => s.event.status === 'auto_posted').length + (steps.some((s) => s.event.status === 'transfer_matched') ? 1 : 0);
  const count = (st: EventStatus) => steps.filter((s) => s.event.status === st).length;
  const parts = [
    `${posted} transaksi tercatat`,
    count('duplicate_suppressed') ? `${count('duplicate_suppressed')} duplikat diblokir` : '',
    count('needs_review') ? `${count('needs_review')} perlu konfirmasi` : '',
    count('ignored_non_tx') + count('rejected') ? `${count('ignored_non_tx') + count('rejected')} ditolak` : '',
  ].filter(Boolean);
  return (
    <section className="card overflow-hidden" aria-live="polite" data-testid="sim-result">
      <h3 className="num border-b border-line bg-accent-soft px-4 py-3 font-bold">{parts.join(', ')}</h3>
      <ol className="divide-y divide-line">
        {steps.map((s, i) => {
          const st = STATUS[s.event.status];
          const p = s.parsed;
          return (
            <li key={s.event.id} className="px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">Notifikasi {i + 1}</span>
                <span className={clsx('rounded px-1.5 py-px text-[12px] font-semibold', st.cls)}>{st.label}</span>
                <span className="ml-auto">{p.amount !== null && <Amount direction={p.direction} amount={p.amount} />}</span>
              </div>
              <p className="mt-1 text-[13.5px] text-muted">
                {s.event.status === 'transfer_matched' ? 'Digabung jadi satu pindah saldo, tidak dihitung sebagai belanja atau pemasukan.' : s.decision.message}
                {p.counterparty && s.event.status !== 'rejected' ? ` Pihak: ${p.counterparty}.` : ''}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
