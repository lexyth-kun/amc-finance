import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useEffect } from 'react';
import { useStore } from './store';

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

interface VaultSnapshot {
  cards: unknown[];
  transactions: unknown[];
  categories: unknown[];
  bills: unknown[];
  assets: unknown[];
  goals: unknown[];
  mortgages: unknown[];
  installments: unknown[];
  loans: unknown[];
  budgets: Record<string, unknown>;
  settings: Record<string, unknown>;
  plan: Record<string, unknown>;
}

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
    cards: s.cards,
    transactions: s.transactions,
    categories: s.categories,
    bills: s.bills,
    assets: s.assets,
    goals: s.goals,
    mortgages: s.mortgages,
    installments: s.installments,
    loans: s.loans,
    budgets: s.budgets as unknown as Record<string, unknown>,
    settings: s.settings as unknown as Record<string, unknown>,
    plan: s.plan as unknown as Record<string, unknown>,
  };
}

let isApplyingRemote = false;

function applyStoreSnapshot(data: unknown) {
  isApplyingRemote = true;
  try {
    useStore.getState().reset();
    if (data && typeof data === 'object' && Object.keys(data as Record<string, unknown>).length > 0) {
      useStore.getState().importData(data as Parameters<ReturnType<typeof useStore.getState>['importData']>[0]);
    }
  } finally {
    setTimeout(() => {
      isApplyingRemote = false;
    }, 50);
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

  checkHealth: () => Promise<SyncDriver>;
  setCustomApiUrl: (url: string) => Promise<void>;
  register: (opts: { name: string; email: string; password: string; keepCurrentData?: boolean }) => Promise<void>;
  login: (opts: { email: string; password: string }) => Promise<void>;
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

      return {
        token: null,
        sessionId: null,
        user: null,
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
          try {
            const res = await fetch(`${apiBase()}/api/health`, { cache: 'no-store' });
            if (res.ok) {
              const data = (await res.json()) as { configured?: boolean; driver?: string };
              if (data.configured && (data.driver === 'd1' || data.driver === 'kv' || data.driver === 'local-server')) {
                set({ driver: data.driver, cloudConfigured: true });
                return data.driver;
              }
            }
          } catch {
            // fallback to indexeddb
          }
          set({ driver: 'indexeddb', cloudConfigured: false });
          return 'indexeddb';
        },

        setCustomApiUrl: async (url: string) => {
          set({ customApiUrl: url.trim(), error: null });
          await get().checkHealth();
        },

        register: async ({ name, email, password, keepCurrentData = true }) => {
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

          if (!keepCurrentData) {
            applyStoreSnapshot({});
          }
          const initialData = extractStoreSnapshot();
          const activeDriver = await get().checkHealth();

          if (activeDriver !== 'indexeddb') {
            const res = await apiFetch('/api/auth/register', {
              method: 'POST',
              body: JSON.stringify({
                email: cleanEmail,
                password,
                name: cleanName,
                deviceName: detectDeviceName(),
                initialData,
              }),
            });
            const payload = await res.json();
            if (!res.ok) {
              set({ status: 'error', error: payload.error ?? 'Gagal mendaftar.' });
              throw new Error(payload.error ?? 'Gagal mendaftar.');
            }
            // Mirror vault locally in IndexedDB as offline cache
            await idbPut('vaults', {
              id: payload.vault.id,
              ownerUserId: payload.user.id,
              data: initialData,
              version: payload.vault.version,
              updatedAt: payload.vault.updatedAt,
              updatedBy: payload.user.name,
            } satisfies IdbVaultRecord);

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

        login: async ({ email, password }) => {
          set({ status: 'syncing', error: null });
          const cleanEmail = email.trim().toLowerCase();
          const activeDriver = await get().checkHealth();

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
              set({ status: 'error', error: payload.error ?? 'Gagal masuk.' });
              throw new Error(payload.error ?? 'Gagal masuk.');
            }
            applyStoreSnapshot(payload.vault?.data ?? {});
            await idbPut('vaults', {
              id: payload.vault.id,
              ownerUserId: payload.user.id,
              data: payload.vault?.data ?? extractStoreSnapshot(),
              version: payload.vault.version,
              updatedAt: payload.vault.updatedAt,
              updatedBy: payload.vault.updatedBy,
            } satisfies IdbVaultRecord);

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
            });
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
          applyStoreSnapshot(vault?.data ?? {});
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
            applyStoreSnapshot({});
          }
          set({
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
          const snapshot = extractStoreSnapshot();

          if (driver !== 'indexeddb') {
            try {
              const res = await apiFetch('/api/sync', {
                method: 'PUT',
                body: JSON.stringify({ data: snapshot }),
              });
              const payload = await res.json();
              if (!res.ok) {
                set({ status: 'error', error: payload.error ?? 'Gagal menyinkronkan ke server.' });
                return;
              }
              await idbPut('vaults', {
                id: payload.vaultMeta.id,
                ownerUserId: user.id,
                data: snapshot,
                version: payload.vaultMeta.version,
                updatedAt: payload.vaultMeta.updatedAt,
                updatedBy: payload.vaultMeta.updatedBy,
              } satisfies IdbVaultRecord);

              set({
                status: 'synced',
                vaultVersion: payload.vaultMeta.version,
                lastSyncedAt: payload.vaultMeta.updatedAt,
                lastSyncedBy: payload.vaultMeta.updatedBy,
                dirty: false,
                error: null,
              });
              return;
            } catch {
              // Save offline in IndexedDB and mark offline
              const now = new Date().toISOString();
              await idbPut('vaults', {
                id: user.sharedVaultId,
                ownerUserId: user.id,
                data: snapshot,
                version: get().vaultVersion + 1,
                updatedAt: now,
                updatedBy: user.name,
              } satisfies IdbVaultRecord);
              set({ status: 'offline', dirty: true, lastSyncedAt: now });
              return;
            }
          }

          // IndexedDB per-account save
          const existing = await idbGet<IdbVaultRecord>('vaults', user.sharedVaultId);
          const nextVer = (existing?.version ?? get().vaultVersion) + 1;
          const now = new Date().toISOString();
          await idbPut('vaults', {
            id: user.sharedVaultId,
            ownerUserId: user.id,
            data: snapshot,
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
                set({ status: 'error', error: payload.error ?? 'Gagal mengambil data dari cloud.' });
                return;
              }
              if (payload.vault) {
                applyStoreSnapshot(payload.vault.data);
                await idbPut('vaults', {
                  id: payload.vault.id,
                  ownerUserId: user.id,
                  data: payload.vault.data,
                  version: payload.vault.version,
                  updatedAt: payload.vault.updatedAt,
                  updatedBy: payload.vault.updatedBy,
                } satisfies IdbVaultRecord);
                set({
                  status: 'synced',
                  vaultVersion: payload.vault.version,
                  lastSyncedAt: payload.vault.updatedAt,
                  lastSyncedBy: payload.vault.updatedBy,
                  dirty: false,
                  error: null,
                });
              }
              return;
            } catch {
              set({ status: 'offline' });
              return;
            }
          }

          const vault = await idbGet<IdbVaultRecord>('vaults', user.sharedVaultId);
          if (vault) {
            applyStoreSnapshot(vault.data);
            set({
              status: 'synced',
              vaultVersion: vault.version,
              lastSyncedAt: vault.updatedAt,
              lastSyncedBy: vault.updatedBy,
              dirty: false,
            });
          }
        },

        syncNow: async () => {
          const { user, token, dirty, driver } = get();
          if (!user || !token) return;
          await get().checkHealth();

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

          if (driver !== 'indexeddb') {
            const res = await apiFetch('/api/partner/join', {
              method: 'POST',
              body: JSON.stringify({ partnerCode: cleanCode }),
            });
            const payload = await res.json();
            if (!res.ok) throw new Error(payload.error ?? 'Gagal menghubungkan Kode Pasangan.');
            if (payload.vault?.data) applyStoreSnapshot(payload.vault.data);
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
          if (partner.user.id === user.id) throw new Error('Tidak dapat menghubungkan ke kode akun sendiri.');

          const meRec = await idbGet<IdbAccountRecord>('accounts', user.email);
          const updatedUser: AccountUser = {
            ...user,
            sharedVaultId: partner.user.sharedVaultId,
            isPartnerLinked: true,
          };
          if (meRec) await idbPut('accounts', { ...meRec, user: updatedUser });
          const vault = await idbGet<IdbVaultRecord>('vaults', partner.user.sharedVaultId);
          if (vault) applyStoreSnapshot(vault.data);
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
          const { user, driver } = get();
          if (!user) return;
          if (driver !== 'indexeddb') {
            const res = await apiFetch('/api/partner/leave', { method: 'POST' });
            const payload = await res.json();
            if (!res.ok) throw new Error(payload.error ?? 'Gagal melepas tautan pasangan.');
            if (payload.vault?.data) applyStoreSnapshot(payload.vault.data);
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
          if (vault) applyStoreSnapshot(vault.data);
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
      }),
    },
  ),
);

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
      if (st.dirty) {
        await st.pushNow();
        return;
      }
      if (st.driver === 'indexeddb') return;
      try {
        const base = st.customApiUrl.trim().replace(/\/+$/, '');
        const res = await fetch(`${base}/api/auth/me`, {
          headers: { Authorization: `Bearer ${st.token}` },
          cache: 'no-store',
        });
        if (res.ok) {
          const me = await res.json();
          const remoteVer = me.vaultMeta?.version ?? 0;
          if (remoteVer > useAuthSync.getState().vaultVersion && !useAuthSync.getState().dirty) {
            await useAuthSync.getState().pullNow();
          }
        }
      } catch {
        // offline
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
