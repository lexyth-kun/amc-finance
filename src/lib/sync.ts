import {pack,books,project,personal} from './workspaces';
import {partnerView,partnerWrite,type Snapshot} from './sharing';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useEffect } from 'react';
import { useStore } from './store';
import { guessCategoryId } from './receiptParser';
import { applyWorkspaceOps, type FeedOp } from './autoFeed';
import { useAutoNotif } from './autoNotif';
import { countUserRecords, mergeVault, withoutDemo, type VaultData } from './vaultMerge';

export interface AccountUser {
  id: string;
  email: string;
  name: string;
  partnerCode: string;
  sharedVaultId: string;
  isPartnerLinked: boolean;
  createdAt: string;
}

export interface DeviceSession {
  id: string;
  deviceName: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export type SyncDriver = 'd1' | 'kv' | 'local-server' | 'indexeddb' | 'checking';
export type SyncStatus = 'idle' | 'pending' | 'syncing' | 'synced' | 'offline' | 'error';

type VaultSnapshot = VaultData;
export type RegistrationMode = 'open' | 'invite' | 'closed';

function detectDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Perangkat Web';
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X/.test(ua)
        ? 'macOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Perangkat';
  return `${browser} di ${os}`;
}

export function extractStoreSnapshot(): VaultSnapshot {
  const s = useStore.getState();
  return {
    ...pack(s),
    sharedPersonal:s.sharedPersonal, partnerCursor:s.partnerCursor,
    settings: s.settings as unknown as Record<string, unknown>,
    plan: s.plan as unknown as Record<string, unknown>,
    autoCursor: s.autoCursor ?? 0,
  };
}

let isApplyingRemote = false;
/** Naik setiap kali pengguna mengubah data; dipakai untuk tahu apakah ada perubahan baru selama push berjalan. */
let localRevision = 0;

function applyStoreSnapshot(data: unknown) {
  // Pelanggan store dipanggil sinkron di dalam set(), jadi penanda ini cukup hidup selama blok ini.
  isApplyingRemote = true;
  try {
    useStore.getState().restore((data??{}) as never);
  } finally {
    isApplyingRemote = false;
  }
}

/* ---------------- IndexedDB Per-Account Vault (Offline & Fallback Engine) ---------------- */

interface IdbAccountRecord {
  user: AccountUser;
  passwordHash: string;
  salt: string;
}

interface IdbVaultRecord {
  id: string;
  ownerUserId: string;
  data: VaultSnapshot;
  version: number;
  updatedAt: string;
  updatedBy: string;
}

const IDB_NAME = 'amc-account-db-v1';

function openAccountIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('accounts')) db.createObjectStore('accounts', { keyPath: 'user.email' });
      if (!db.objectStoreNames.contains('vaults')) db.createObjectStore('vaults', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(storeName: 'accounts' | 'vaults', key: string): Promise<T | null> {
  const db = await openAccountIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbAllAccounts(): Promise<IdbAccountRecord[]> {
  const db = await openAccountIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('accounts', 'readonly');
    const req = tx.objectStore('accounts').getAll();
    req.onsuccess = () => resolve((req.result as IdbAccountRecord[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(storeName: 'accounts' | 'vaults', val: unknown): Promise<void> {
  const db = await openAccountIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(val);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/* ---------------- Base sinkronisasi & cadangan otomatis ---------------- */

const BASE = 'base:';
const BACKUP = 'backup:';
const MAX_BACKUPS = 5;

/** Isi vault terakhir yang pasti sama dengan server; acuan penggabungan 3 arah. */
const saveBase = (vaultId: string, version: number, data: VaultSnapshot) =>
  idbPut('vaults', { id: BASE + vaultId, ownerUserId: '', data, version, updatedAt: new Date().toISOString(), updatedBy: '' } satisfies IdbVaultRecord).catch(() => undefined);
const loadBase = (vaultId: string) => idbGet<IdbVaultRecord>('vaults', BASE + vaultId).catch(() => null);

async function idbVaults(): Promise<IdbVaultRecord[]> {
  const db = await openAccountIdb();
  return new Promise((resolve, reject) => {
    const req = db.transaction('vaults', 'readonly').objectStore('vaults').getAll();
    req.onsuccess = () => resolve((req.result as IdbVaultRecord[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

export interface LocalBackup {
  id: string;
  createdAt: string;
  reason: string;
  records: number;
  data: VaultSnapshot;
}

function backupOwner() {
  const u=useAuthSync.getState().user;
  return u ? u.id+'@'+u.sharedVaultId : '';
}

export async function listBackups(): Promise<LocalBackup[]> {
  const all = await idbVaults().catch(() => []);
  return all
    .filter((v) => v.id.startsWith(BACKUP) && v.ownerUserId === backupOwner())
    .map((v) => ({ id: v.id, createdAt: v.updatedAt, reason: v.updatedBy, records: countUserRecords(v.data), data: v.data }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Simpan salinan data perangkat ini sebelum diganti oleh data akun. */
async function backupLocal(reason: string): Promise<void> {
  const data = extractStoreSnapshot();
  if (countUserRecords(data) === 0) return;
  const now = new Date().toISOString();
  try {
  await idbPut('vaults', { id: BACKUP + now, ownerUserId: backupOwner(), data, version: 1, updatedAt: now, updatedBy: reason } satisfies IdbVaultRecord);
  const old = (await listBackups()).slice(MAX_BACKUPS);
  if (old.length) {
    const db = await openAccountIdb();
    const store = db.transaction('vaults', 'readwrite').objectStore('vaults');
    for (const b of old) store.delete(b.id);
  }
  } catch {
    // Penyimpanan browser diblokir (mode privat): lanjutkan tanpa cadangan.
  }
}

/** Gabungkan kembali sebuah cadangan ke data sekarang. Tidak menghapus apa pun. */
export function restoreBackup(b: LocalBackup) {
  useStore.getState().restore(mergeVault(null, b.data, extractStoreSnapshot()) as never);
}

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function randomHex(len: number): string {
  const b = new Uint8Array(len);
  crypto.getRandomValues(b);
  return toHex(b);
}

async function hashPwBrowser(pw: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array(saltHex.length / 2);
  for (let i = 0; i < salt.length; i++) salt[i] = parseInt(saltHex.slice(i * 2, i * 2 + 2), 16);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt.buffer as ArrayBuffer, iterations: 60_000 },
    key,
    256,
  );
  return toHex(bits);
}

function makePartnerCodeBrowser(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  let out = 'AMC-';
  for (let i = 0; i < 6; i++) out += chars[b[i] % chars.length];
  return out;
}

/* ---------------- Auth & Sync Zustand Store ---------------- */

interface AuthSyncState {
  token: string | null;
  sessionId: string | null;
  user: AccountUser | null;
  driver: SyncDriver;
  cloudConfigured: boolean;
  customApiUrl: string;
  status: SyncStatus;
  vaultVersion: number;
  lastSyncedAt: string | null;
  lastSyncedBy: string | null;
  dirty: boolean;
  error: string | null;
  sessions: DeviceSession[];
  /** Cara mendaftar akun cloud menurut server. */
  registration: RegistrationMode;
  /** Sesi cloud tidak berlaku lagi; data lokal tetap aman, pengguna perlu masuk ulang. */
  sessionExpired: boolean;

  checkHealth: () => Promise<SyncDriver>;
  setCustomApiUrl: (url: string) => Promise<void>;
  register: (opts: { name: string; email: string; password: string; inviteCode?: string; keepCurrentData?: boolean }) => Promise<void>;
  login: (opts: { email: string; password: string; mergeLocal?: boolean }) => Promise<void>;
  /** Ambil transaksi Auto-Catat yang belum diterapkan. Mengembalikan jumlah transaksi baru. */
  pullAutoFeed: () => Promise<number>;
  logout: (clearWorkspace?: boolean) => Promise<void>;
  pushNow: () => Promise<void>;
  pullNow: () => Promise<void>;
  syncNow: () => Promise<void>;
  fetchSessions: () => Promise<void>;
  revokeSession: (id: string) => Promise<void>;
  joinPartner: (code: string) => Promise<string>;
  leavePartner: () => Promise<void>;
}

export const useAuthSync = create<AuthSyncState>()(
  persist(
    (set, get) => {
      const apiBase = () => get().customApiUrl.trim().replace(/\/+$/, '');

      const apiFetch = async (path: string, init?: RequestInit) => {
        const token = get().token;
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          ...((init?.headers as Record<string, string>) ?? {}),
        };
        if (token) headers.Authorization = `Bearer ${token}`;
        return fetch(`${apiBase()}${path}`, { ...init, headers });
      };

      const probeCloud = async (): Promise<SyncDriver> => {
        try {
          const res = await fetch(`${apiBase()}/api/health`, { cache: 'no-store' });
          if (res.ok) {
            const data = (await res.json()) as { configured?: boolean; driver?: string; registration?: RegistrationMode };
            if (data.configured && (data.driver === 'd1' || data.driver === 'kv' || data.driver === 'local-server')) {
              set({ registration: data.registration ?? 'open' });
              return data.driver;
            }
          }
        } catch {
          // tidak ada jaringan / API: pakai database perangkat
        }
        return 'indexeddb';
      };

      let pushing: Promise<void> | null = null;

      const pushCloud = async () => {
        for (let attempt = 0; attempt < 5; attempt++) {
          const { user, token, vaultVersion } = get();
          if (!user || !token) return;
          const revision = localRevision;
          const snapshot = extractStoreSnapshot();
          let res: Response;
          try {
            res = await apiFetch('/api/sync', { method: 'PUT', body: JSON.stringify({ data: snapshot, vaultId:user.sharedVaultId, baseVersion: vaultVersion }) });
          } catch {
            set({ status: 'offline', dirty: true });
            return;
          }
          const payload = await res.json().catch(() => ({}));
          if (get().token !== token) return; // pengguna keluar / berganti akun selama menunggu

          if (res.ok) {
            await saveBase(user.sharedVaultId, payload.vaultMeta.version, snapshot);
            const changed = localRevision !== revision;
            set({
              status: changed ? 'pending' : 'synced', dirty: changed, error: null, vaultVersion: payload.vaultMeta.version,
              lastSyncedAt: payload.vaultMeta.updatedAt, lastSyncedBy: payload.vaultMeta.updatedBy,
            });
            if (!changed) return;
            continue;
          }
          if (res.status === 409 && payload.vault) {
            // Perangkat lain menyimpan lebih dulu: gabungkan, lalu kirim ulang di atas versi terbaru.
            const base = await loadBase(user.sharedVaultId);
            applyStoreSnapshot(mergeVault(base?.version === vaultVersion ? base.data : null, extractStoreSnapshot(), payload.vault.data, 'local'));
            await saveBase(user.sharedVaultId, payload.vault.version, payload.vault.data);
            set({ vaultVersion: payload.vault.version, dirty: true });
            continue;
          }
          if (res.status === 401) {
            set({ status: 'error', sessionExpired: true, dirty: true, error: 'Sesi berakhir. Masuk lagi untuk melanjutkan sinkronisasi; data di perangkat ini aman.' });
            return;
          }
          set({ status: 'error', dirty: true, error: payload.error ?? 'Gagal menyinkronkan ke server.' });
          return;
        }
      };

      /** Data akun perangkat (IndexedDB) lama dengan email & password yang sama, bila ada. */
      const matchDeviceAccount = async (email: string, password: string) => {
        const acc = await idbGet<IdbAccountRecord>('accounts', email).catch(() => null);
        if (!acc || (await hashPwBrowser(password, acc.salt)) !== acc.passwordHash) return null;
        const vault=await idbGet<IdbVaultRecord>('vaults',acc.user.sharedVaultId);
        if(vault && acc.user.isPartnerLinked) vault.data=partnerView(vault.data as Snapshot) as unknown as VaultData;
        return {acc,vault};
      };

      return {
        token: null,
        sessionId: null,
        user: null,
        registration: 'invite',
        sessionExpired: false,
        driver: 'checking',
        cloudConfigured: false,
        customApiUrl: '',
        status: 'idle',
        vaultVersion: 0,
        lastSyncedAt: null,
        lastSyncedBy: null,
        dirty: false,
        error: null,
        sessions: [],

        checkHealth: async () => {
          const cloud = await probeCloud();
          // Akun perangkat lama tetap memakai database perangkat sampai pengguna memindahkannya ke cloud.
          const driver = get().token?.startsWith('idb_') ? 'indexeddb' : cloud;
          set({ driver, cloudConfigured: cloud !== 'indexeddb' });
          return driver;
        },

        setCustomApiUrl: async (url: string) => {
          set({ customApiUrl: url.trim(), error: null });
          await get().checkHealth();
        },

        register: async ({ name, email, password, inviteCode, keepCurrentData = true }) => {
          set({ status: 'syncing', error: null });
          const cleanEmail = email.trim().toLowerCase();
          const cleanName = name.trim() || cleanEmail.split('@')[0] || 'Pengguna AMC';
          if (!cleanEmail.includes('@')) {
            set({ status: 'error', error: 'Masukkan alamat email yang valid.' });
            throw new Error('Masukkan alamat email yang valid.');
          }
          if (password.length < 6) {
            set({ status: 'error', error: 'Password minimal 6 karakter.' });
            throw new Error('Password minimal 6 karakter.');
          }

          const activeDriver = await probeCloud();
          let initialData = keepCurrentData ? extractStoreSnapshot() : null;

          if (activeDriver !== 'indexeddb') {
            // Akun perangkat lama dengan email yang sama ikut dipindahkan ke cloud.
            const old = keepCurrentData && get().user?.email !== cleanEmail ? await matchDeviceAccount(cleanEmail, password) : null;
            if (old?.vault && initialData) initialData = mergeVault(null, initialData, old.vault.data);
            const res = await apiFetch('/api/auth/register', {
              method: 'POST',
              body: JSON.stringify({
                email: cleanEmail,
                password,
                name: cleanName,
                deviceName: detectDeviceName(),
                inviteCode: inviteCode?.trim(),
                initialData: initialData ?? { space: personal },
              }),
            });
            const payload = await res.json();
            if (!res.ok) {
              set({ status: 'error', error: payload.error ?? 'Gagal mendaftar.' });
              throw new Error(payload.error ?? 'Gagal mendaftar.');
            }
            // Data lokal baru diubah setelah server memastikan akun berhasil dibuat.
            if (!initialData) await backupLocal('Sebelum daftar akun baru');
            applyStoreSnapshot(initialData ?? {});
            await saveBase(payload.user.sharedVaultId, payload.vault.version, extractStoreSnapshot());

            set({
              token: payload.token,
              sessionId: payload.sessionId,
              user: payload.user,
              driver: payload.driver ?? activeDriver,
              cloudConfigured: true,
              status: 'synced',
              vaultVersion: payload.vault.version,
              lastSyncedAt: payload.vault.updatedAt,
              lastSyncedBy: payload.vault.updatedBy,
              dirty: false,
              error: null,
              sessionExpired: false,
            });
            return;
          }

          // Built-in IndexedDB per-account database mode
          const existing = await idbGet<IdbAccountRecord>('accounts', cleanEmail);
          if (existing) {
            const msg = 'Email ini sudah terdaftar di database perangkat ini. Silakan Masuk (Login).';
            set({ status: 'error', error: msg });
            throw new Error(msg);
          }
          if (!initialData) {
            await backupLocal('Sebelum daftar akun baru');
            applyStoreSnapshot({});
            initialData = extractStoreSnapshot();
          }
          const now = new Date().toISOString();
          const userId = 'usr_' + randomHex(8);
          const salt = randomHex(16);
          const passwordHash = await hashPwBrowser(password, salt);
          const user: AccountUser = {
            id: userId,
            email: cleanEmail,
            name: cleanName,
            partnerCode: makePartnerCodeBrowser(),
            sharedVaultId: userId,
            isPartnerLinked: false,
            createdAt: now,
          };
          await idbPut('accounts', { user, passwordHash, salt } satisfies IdbAccountRecord);
          await idbPut('vaults', {
            id: userId,
            ownerUserId: userId,
            data: initialData,
            version: 1,
            updatedAt: now,
            updatedBy: cleanName,
          } satisfies IdbVaultRecord);

          set({
            token: 'idb_' + randomHex(16),
            sessionId: 'ses_local',
            user,
            driver: 'indexeddb',
            status: 'synced',
            vaultVersion: 1,
            lastSyncedAt: now,
            lastSyncedBy: cleanName,
            dirty: false,
            error: null,
          });
        },

        login: async ({ email, password, mergeLocal = true }) => {
          set({ status: 'syncing', error: null });
          const cleanEmail = email.trim().toLowerCase();
          const activeDriver = await probeCloud();

          if (activeDriver !== 'indexeddb') {
            const res = await apiFetch('/api/auth/login', {
              method: 'POST',
              body: JSON.stringify({
                email: cleanEmail,
                password,
                deviceName: detectDeviceName(),
              }),
            });
            const payload = await res.json();
            if (!res.ok) {
              // Belum ada di cloud, tetapi akunnya ada di perangkat ini: tetap bisa masuk, lalu dipindahkan.
              const old = res.status === 401 ? await matchDeviceAccount(cleanEmail, password) : null;
              if (!old) {
                set({ status: 'error', error: payload.error ?? 'Gagal masuk.' });
                throw new Error(payload.error ?? 'Gagal masuk.');
              }
              await backupLocal('Sebelum masuk akun perangkat');
              applyStoreSnapshot(old.vault?.data ?? {});
              set({
                token: 'idb_' + randomHex(16), sessionId: 'ses_local', user: old.acc.user, driver: 'indexeddb', cloudConfigured: true,
                status: 'synced', vaultVersion: old.vault?.version ?? 1, lastSyncedAt: old.vault?.updatedAt ?? null,
                lastSyncedBy: old.vault?.updatedBy ?? old.acc.user.name, dirty: false, error: null, sessionExpired: false,
              });
              return;
            }
            // Data perangkat ini dicadangkan, lalu digabung ke akun (tidak pernah langsung dibuang).
            const remote = payload.vault?.data ?? {};
            const local = withoutDemo(extractStoreSnapshot());
            const base = await loadBase(payload.user.sharedVaultId);
            const resuming = get().user?.id === payload.user.id && get().user?.sharedVaultId===payload.user.sharedVaultId; // masuk ulang setelah sesi berakhir
            const upgrade=!remote.space && !payload.user.isPartnerLinked;
            const merge = resuming || (!get().user && !payload.user.isPartnerLinked && mergeLocal && countUserRecords(local) > 0);
            await backupLocal('Sebelum masuk akun');
            applyStoreSnapshot(
              merge
                ? mergeVault(resuming && base?.version === get().vaultVersion ? base.data : null, local, remote, resuming ? 'local' : 'remote')
                : remote,
            );
            await saveBase(payload.user.sharedVaultId, payload.vault.version, remote);

            set({
              token: payload.token,
              sessionId: payload.sessionId,
              user: payload.user,
              driver: payload.driver ?? activeDriver,
              cloudConfigured: true,
              status: 'synced',
              vaultVersion: payload.vault.version,
              lastSyncedAt: payload.vault.updatedAt,
              lastSyncedBy: payload.vault.updatedBy,
              dirty: merge||upgrade,
              error: null,
              sessionExpired: false,
            });
            if (merge||upgrade) await get().pushNow();
            return;
          }

          // Built-in IndexedDB per-account login
          const acc = await idbGet<IdbAccountRecord>('accounts', cleanEmail);
          if (!acc || (await hashPwBrowser(password, acc.salt)) !== acc.passwordHash) {
            const msg = 'Email atau password salah.';
            set({ status: 'error', error: msg });
            throw new Error(msg);
          }
          const vault = await idbGet<IdbVaultRecord>('vaults', acc.user.sharedVaultId);
          await backupLocal('Sebelum masuk akun');
          applyStoreSnapshot(acc.user.isPartnerLinked ? partnerView((vault?.data??{}) as Snapshot) : vault?.data??{});
          const now = new Date().toISOString();
          set({
            token: 'idb_' + randomHex(16),
            sessionId: 'ses_local',
            user: acc.user,
            driver: 'indexeddb',
            status: 'synced',
            vaultVersion: vault?.version ?? 1,
            lastSyncedAt: vault?.updatedAt ?? now,
            lastSyncedBy: vault?.updatedBy ?? acc.user.name,
            dirty: false,
            error: null,
          });
        },

        logout: async (clearWorkspace = true) => {
          const { token, driver, dirty } = get();
          if (token && dirty) {
            try {
              await get().pushNow();
            } catch {
              // proceed with logout
            }
          }
          if (token && driver !== 'indexeddb') {
            try {
              await apiFetch('/api/auth/logout', { method: 'POST' });
            } catch {
              // ignore network error on logout
            }
          }
          if (clearWorkspace) {
            // Perubahan yang belum sempat terkirim (offline / sesi habis) tidak boleh ikut terhapus.
            if (get().dirty) await backupLocal('Belum tersinkron saat keluar');
            applyStoreSnapshot({});
          }
          useAutoNotif.setState({ reviewCount: 0 });
          set({
            sessionExpired: false,
            token: null,
            sessionId: null,
            user: null,
            status: 'idle',
            vaultVersion: 0,
            lastSyncedAt: null,
            lastSyncedBy: null,
            dirty: false,
            error: null,
            sessions: [],
          });
        },

        pushNow: async () => {
          const { user, token, driver } = get();
          if (!user || !token) return;
          set({ status: 'syncing', error: null });
          if (driver !== 'indexeddb') {
            // Satu push pada satu waktu; perubahan yang masuk selama push diulang di dalam pushCloud.
            pushing ??= pushCloud().finally(() => {
              pushing = null;
            });
            return pushing;
          }

          // IndexedDB per-account save
          const snapshot = extractStoreSnapshot();
          const existing = await idbGet<IdbVaultRecord>('vaults', user.sharedVaultId);
          const nextVer = (existing?.version ?? get().vaultVersion) + 1;
          if(!user.isPartnerLinked && existing && existing.version>get().vaultVersion){
            const merged=mergeVault(null,snapshot,existing.data,'local');
            applyStoreSnapshot(merged);
            Object.assign(snapshot,merged);
          }
          const now = new Date().toISOString();
          await idbPut('vaults', {
            id: user.sharedVaultId,
            ownerUserId: user.sharedVaultId,
            data: user.isPartnerLinked ? partnerWrite((existing?.data??{}) as Snapshot,snapshot as Snapshot) as VaultData : snapshot,
            version: nextVer,
            updatedAt: now,
            updatedBy: user.name,
          } satisfies IdbVaultRecord);
          set({
            status: 'synced',
            vaultVersion: nextVer,
            lastSyncedAt: now,
            lastSyncedBy: user.name,
            dirty: false,
            error: null,
          });
        },

        pullNow: async () => {
          const { user, token, driver } = get();
          if (!user || !token) return;
          set({ status: 'syncing', error: null });

          if (driver !== 'indexeddb') {
            try {
              const res = await apiFetch('/api/sync', { method: 'GET' });
              const payload = await res.json();
              if (!res.ok) {
                set({ status: 'error', sessionExpired: res.status === 401, error: payload.error ?? 'Gagal mengambil data dari cloud.' });
                return;
              }
              if (get().token !== token || payload.vault?.id !== user.sharedVaultId) return;
              if (payload.vault) {
                // Perubahan lokal yang belum terkirim digabung, bukan ditimpa.
                const wasDirty = get().dirty;
                const base = wasDirty ? await loadBase(user.sharedVaultId) : null;
                applyStoreSnapshot(
                  wasDirty
                    ? mergeVault(base?.version === get().vaultVersion ? base.data : null, extractStoreSnapshot(), payload.vault.data, 'local')
                    : payload.vault.data,
                );
                await saveBase(user.sharedVaultId, payload.vault.version, payload.vault.data);
                set({
                  status: wasDirty ? 'pending' : 'synced',
                  vaultVersion: payload.vault.version,
                  lastSyncedAt: payload.vault.updatedAt,
                  lastSyncedBy: payload.vault.updatedBy,
                  dirty: wasDirty,
                  error: null,
                });
                if (wasDirty) await get().pushNow();
              }
              return;
            } catch {
              set({ status: 'offline' });
              return;
            }
          }

          const vault = await idbGet<IdbVaultRecord>('vaults', user.sharedVaultId);
          if (vault) {
            applyStoreSnapshot(user.isPartnerLinked ? partnerView(vault.data as Snapshot) : vault.data);
            set({
              status: 'synced',
              vaultVersion: vault.version,
              lastSyncedAt: vault.updatedAt,
              lastSyncedBy: vault.updatedBy,
              dirty: false,
            });
          }
        },

        pullAutoFeed: async () => {
          let added = 0;
          for (let page = 0; page < 20; page++) {
            const { token, driver } = get();
            if (!token || driver !== 'd1') break;
            const cursor = useStore.getState().autoCursor ?? 0;
            const res = await apiFetch(`/api/v1/notifications/feed?after=${cursor}`).catch(() => null);
            if (!res?.ok || get().token !== token) break;
            const { ops, more, reviewCount,vaultId } = (await res.json()) as { ops: FeedOp[]; more: boolean; reviewCount: number;vaultId?:string };
            if(get().token!==token || (vaultId && vaultId!==get().user?.sharedVaultId))break;
            useAutoNotif.setState({ reviewCount });
            if (ops.length === 0) break;
            useStore.setState((s) => {
              const before=books(s);
              const next=applyWorkspaceOps(before,ops,guessCategoryId);
              const count=(bs:typeof before)=>bs.reduce((n,b)=>n+b.transactions.filter(t=>t.source==='auto'&&t.transferRole!=='fee').length,0);
              added+=count(next)-count(before);
              return {...project(next,s.active.id),autoCursor:ops[ops.length-1].seq};
            });
            if (!more) break;
          }
          return Math.max(0, added);
        },

        syncNow: async () => {
          const { user, token } = get();
          if (!user || !token) return;
          const driver = await get().checkHealth();
          await get().pullAutoFeed();
          const { dirty } = get();

          if (dirty) {
            await get().pushNow();
            return;
          }
          if (driver !== 'indexeddb') {
            try {
              const res = await apiFetch('/api/auth/me');
              if (res.ok) {
                const me = await res.json();
                const remoteVer = me.vaultMeta?.version ?? 0;
                if (remoteVer > get().vaultVersion) {
                  await get().pullNow();
                  return;
                }
              }
            } catch {
              // ignore
            }
            set({ status: 'synced' });
            return;
          }
          await get().pushNow();
        },

        fetchSessions: async () => {
          const { user, token, driver } = get();
          if (!user || !token) return;
          if (driver === 'indexeddb') {
            set({
              sessions: [
                {
                  id: 'ses_local',
                  deviceName: detectDeviceName(),
                  userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
                  createdAt: user.createdAt,
                  lastSeenAt: new Date().toISOString(),
                  current: true,
                },
              ],
            });
            return;
          }
          const res = await apiFetch('/api/sessions');
          if (res.ok) {
            const payload = await res.json();
            set({ sessions: payload.sessions ?? [] });
          }
        },

        revokeSession: async (id: string) => {
          const { driver, sessionId } = get();
          if (driver !== 'indexeddb') {
            await apiFetch(`/api/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
          }
          if (id === sessionId) {
            await get().logout(true);
            return;
          }
          await get().fetchSessions();
        },

        joinPartner: async (code: string) => {
          const { user, driver } = get();
          if (!user) throw new Error('Silakan masuk ke akun terlebih dahulu.');
          const cleanCode = code.trim().toUpperCase();
          if (get().dirty) await get().pushNow();
          if(get().dirty)throw new Error('Sinkronkan perubahan sebelum berpindah vault.');

          if (driver !== 'indexeddb') {
            const res = await apiFetch('/api/partner/join', {
              method: 'POST',
              body: JSON.stringify({ partnerCode: cleanCode }),
            });
            const payload = await res.json();
            if (!res.ok) throw new Error(payload.error ?? 'Gagal menghubungkan Kode Pasangan.');
            if (payload.vault?.data) {
              applyStoreSnapshot(payload.vault.data);
              await saveBase(payload.user.sharedVaultId, payload.vault.version, payload.vault.data);
            }
            set({
              user: payload.user,
              vaultVersion: payload.vault?.version ?? 1,
              lastSyncedAt: payload.vault?.updatedAt ?? new Date().toISOString(),
              lastSyncedBy: payload.vault?.updatedBy ?? payload.partnerName,
              status: 'synced',
              dirty: false,
            });
            return payload.partnerName as string;
          }

          // IndexedDB local multi-account partner link
          const all = await idbAllAccounts();
          const partner = all.find((a) => a.user.partnerCode === cleanCode);
          if (!partner) throw new Error('Kode Pasangan tidak ditemukan.');
          if (partner.user.isPartnerLinked) throw new Error('Gunakan kode pemilik ruang.');
          if (partner.user.id === user.id) throw new Error('Tidak dapat menghubungkan ke kode akun sendiri.');

          const meRec = await idbGet<IdbAccountRecord>('accounts', user.email);
          const updatedUser: AccountUser = {
            ...user,
            sharedVaultId: partner.user.sharedVaultId,
            isPartnerLinked: true,
          };
          if (meRec) await idbPut('accounts', { ...meRec, user: updatedUser });
          const vault = await idbGet<IdbVaultRecord>('vaults', partner.user.sharedVaultId);
          applyStoreSnapshot(partnerView((vault?.data??{}) as Snapshot));
          set({
            user: updatedUser,
            vaultVersion: vault?.version ?? 1,
            lastSyncedAt: vault?.updatedAt ?? new Date().toISOString(),
            lastSyncedBy: vault?.updatedBy ?? partner.user.name,
            status: 'synced',
            dirty: false,
          });
          return partner.user.name;
        },

        leavePartner: async () => {
          if(get().dirty)await get().pushNow();
          if(get().dirty)throw new Error('Sinkronkan perubahan sebelum berpindah vault.');
          const { user, driver } = get();
          if (!user) return;
          if (driver !== 'indexeddb') {
            const res = await apiFetch('/api/partner/leave', { method: 'POST' });
            const payload = await res.json();
            if (!res.ok) throw new Error(payload.error ?? 'Gagal melepas tautan pasangan.');
            if (payload.vault?.data) {
              applyStoreSnapshot(payload.vault.data);
              await saveBase(payload.user.sharedVaultId, payload.vault.version, payload.vault.data);
            }
            set({
              user: payload.user,
              vaultVersion: payload.vault?.version ?? 1,
              lastSyncedAt: payload.vault?.updatedAt ?? new Date().toISOString(),
              status: 'synced',
              dirty: false,
            });
            return;
          }

          const meRec = await idbGet<IdbAccountRecord>('accounts', user.email);
          const updatedUser: AccountUser = { ...user, sharedVaultId: user.id, isPartnerLinked: false };
          if (meRec) await idbPut('accounts', { ...meRec, user: updatedUser });
          const vault = await idbGet<IdbVaultRecord>('vaults', user.id);
          applyStoreSnapshot(vault?.data??{});
          set({ user: updatedUser, vaultVersion: vault?.version ?? 1, status: 'synced', dirty: false });
        },
      };
    },
    {
      name: 'amc-auth-v1',
      partialize: (s) => ({
        token: s.token,
        sessionId: s.sessionId,
        user: s.user,
        customApiUrl: s.customApiUrl,
        vaultVersion: s.vaultVersion,
        lastSyncedAt: s.lastSyncedAt,
        lastSyncedBy: s.lastSyncedBy,
        dirty: s.dirty,
        sessionExpired: s.sessionExpired,
      }),
    },
  ),
);

/** fetch ke API dengan token sesi saat ini. */
export function authedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { token, customApiUrl } = useAuthSync.getState();
  return fetch(`${customApiUrl.trim().replace(/\/+$/, '')}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers as Record<string, string>) },
  });
}

/* ---------------- Background Auto-Sync Hook (Mounted in Layout) ---------------- */

export function useSyncEngine() {
  const token = useAuthSync((s) => s.token);
  const checkHealth = useAuthSync((s) => s.checkHealth);

  // 1. Check server database availability on mount
  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  // 2. Watch store changes -> debounce push to logged-in account's database
  useEffect(() => {
    if (!token) return;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const unsub = useStore.subscribe(() => {
      if (isApplyingRemote || !useAuthSync.getState().token) return;
      localRevision++;
      useAuthSync.setState({ dirty: true, status: 'pending' });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void useAuthSync.getState().pushNow();
      }, 900);
    });

    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [token]);

  // 3. Auto-check remote updates on login, tab focus, reconnect, and 45s interval
  useEffect(() => {
    if (!token) return;

    const checkRemote = async () => {
      const st = useAuthSync.getState();
      if (!st.token || !st.user) return;
      // Pastikan tahu dulu server mana yang aktif; saat baru dibuka driver masih "checking".
      const driver = st.driver === 'checking' ? await st.checkHealth() : st.driver;
      if (driver === 'indexeddb') {
        if (st.dirty) await st.pushNow();
        return;
      }
      if (st.dirty) await st.pushNow();
      try {
        const res = await authedFetch('/api/auth/me', { cache: 'no-store' });
        if (res.status === 401) {
          useAuthSync.setState({ status: 'error', sessionExpired: true, error: 'Sesi berakhir. Masuk lagi untuk melanjutkan sinkronisasi; data di perangkat ini aman.' });
          return;
        }
        if (!res.ok) return;
        const me = await res.json();
        if ((me.vaultMeta?.version ?? 0) > useAuthSync.getState().vaultVersion) await useAuthSync.getState().pullNow();
        if (me.autoNotif) {
          useAutoNotif.setState({ reviewCount: me.autoNotif.reviewCount });
          if (me.autoNotif.feedSeq > (useStore.getState().autoCursor ?? 0)) {
            const added = await useAuthSync.getState().pullAutoFeed();
            if (added > 0) useAutoNotif.getState().announce(added);
          }
        }
      } catch {
        // offline: dicoba lagi pada siklus berikutnya
      }
    };

    void checkRemote();
    const onFocus = () => {
      if (document.visibilityState === 'visible') void checkRemote();
    };
    const onOnline = () => void checkRemote();
    window.addEventListener('visibilitychange', onFocus);
    window.addEventListener('online', onOnline);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void checkRemote();
    }, 45_000);

    return () => {
      window.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('online', onOnline);
      clearInterval(interval);
    };
  }, [token]);
}
