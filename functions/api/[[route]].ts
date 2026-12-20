/**
 * AMC Financial Tracker — Cloudflare Pages Functions API (`/api/*`)
 *
 * Supports:
 * 1. Cloudflare D1 SQLite binding (`env.DB`) — auto-creates schema on first request!
 * 2. Cloudflare KV binding (`env.AMC_KV`) — zero-SQL key-value fallback!
 *
 * Endpoints:
 * - GET    /api/health
 * - POST   /api/auth/register
 * - POST   /api/auth/login
 * - POST   /api/auth/logout
 * - GET    /api/auth/me
 * - GET    /api/sync
 * - PUT    /api/sync
 * - GET    /api/sessions
 * - DELETE /api/sessions/:id
 * - POST   /api/partner/join
 * - POST   /api/partner/leave
 * - POST   /api/v1/ingest/{notification,heartbeat}   (HP, HMAC)
 * - *      /api/v1/notifications/*                   (Auto-Catat, butuh sesi)
 *
 * Pengaturan lingkungan:
 * - DB                 binding D1 (wajib untuk Auto-Catat)
 * - INVITE_CODE        secret, kode undangan pendaftaran
 * - REGISTRATION_OPEN  "true" membuka pendaftaran untuk umum
 */

import {
  ApiError, CORS_HEADERS, fromHex, hitThrottle, json, parseJson, randomHex, secretEquals, sha256Hex, throttleCount, toHex,
  type D1Database,
} from '../../server/http.ts';
import { partnerView, partnerWrite, type Snapshot } from '../../src/lib/sharing.ts';

function visible(v: VaultRow, userId: string) {
  const data = JSON.parse(v.data_json);
  return v.id === userId ? data : partnerView(data);
}

import { autoNotifMeta, handleIngest, handleNotifications } from '../../server/notifications.ts';

interface KVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

interface Env {
  DB?: D1Database;
  AMC_KV?: KVNamespace;
  INVITE_CODE?: string;
  REGISTRATION_OPEN?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  salt: string;
  partner_code: string;
  shared_vault_id: string;
  created_at: string;
}

interface SessionRow {
  id: string;
  user_id: string;
  token_hash: string;
  device_name: string;
  user_agent: string;
  created_at: string;
  last_seen_at: string;
}

interface VaultRow {
  id: string;
  owner_user_id: string;
  data_json: string;
  version: number;
  updated_at: string;
  updated_by: string;
}

function makePartnerCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = 'AMC-';
  for (let i = 0; i < 6; i++) code += chars[bytes[i] % chars.length];
  return code;
}

async function hashPassword(password: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations: 100_000 },
    key,
    256,
  );
  return toHex(bits);
}

function publicUser(u: UserRow) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    partnerCode: u.partner_code,
    sharedVaultId: u.shared_vault_id,
    isPartnerLinked: u.shared_vault_id !== u.id,
    createdAt: u.created_at,
  };
}

/* ==================== STORAGE ADAPTER (D1 or KV) ==================== */

interface StorageAdapter {
  driver: 'd1' | 'kv';
  init(): Promise<void>;
  getUserByEmail(email: string): Promise<UserRow | null>;
  getUserById(id: string): Promise<UserRow | null>;
  getUserByPartnerCode(code: string): Promise<UserRow | null>;
  createUser(u: UserRow): Promise<void>;
  updateUserSharedVault(userId: string, vaultId: string): Promise<void>;
  createSession(s: SessionRow): Promise<void>;
  getSessionByTokenHash(tokenHash: string): Promise<SessionRow | null>;
  touchSession(id: string, iso: string): Promise<void>;
  listUserSessions(userId: string): Promise<SessionRow[]>;
  deleteSession(id: string, userId: string): Promise<void>;
  getVault(id: string): Promise<VaultRow | null>;
  /**
   * Simpan vault hanya bila versi di server masih `expected` (0 = belum ada).
   * false berarti perangkat lain sudah menulis lebih dulu; pemanggil wajib menggabungkan dulu.
   */
  saveVault(v: VaultRow, expected: number): Promise<boolean>;
}

let d1Initialized = false;

function createD1Adapter(db: D1Database): StorageAdapter {
  return {
    driver: 'd1',
    async init() {
      if (d1Initialized) return;
      await db.batch([
        db.prepare(
          `CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            partner_code TEXT UNIQUE NOT NULL,
            shared_vault_id TEXT NOT NULL,
            created_at TEXT NOT NULL
          )`,
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            token_hash TEXT UNIQUE NOT NULL,
            device_name TEXT NOT NULL,
            user_agent TEXT NOT NULL,
            created_at TEXT NOT NULL,
            last_seen_at TEXT NOT NULL
          )`,
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS vaults (
            id TEXT PRIMARY KEY,
            owner_user_id TEXT NOT NULL,
            data_json TEXT NOT NULL,
            version INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL,
            updated_by TEXT NOT NULL
          )`,
        ),
        db.prepare(
          `CREATE TABLE IF NOT EXISTS request_throttle (
            key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL
          )`,
        ),
      ]);
      d1Initialized = true;
    },
    getUserByEmail: (email) => db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<UserRow>(),
    getUserById: (id) => db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>(),
    getUserByPartnerCode: (code) => db.prepare('SELECT * FROM users WHERE partner_code = ?').bind(code).first<UserRow>(),
    async createUser(u) {
      await db
        .prepare(
          'INSERT INTO users (id, email, name, password_hash, salt, partner_code, shared_vault_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(u.id, u.email, u.name, u.password_hash, u.salt, u.partner_code, u.shared_vault_id, u.created_at)
        .run();
    },
    async updateUserSharedVault(userId, vaultId) {
      await db.prepare('UPDATE users SET shared_vault_id = ? WHERE id = ?').bind(vaultId, userId).run();
    },
    async createSession(s) {
      await db
        .prepare(
          'INSERT INTO sessions (id, user_id, token_hash, device_name, user_agent, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(s.id, s.user_id, s.token_hash, s.device_name, s.user_agent, s.created_at, s.last_seen_at)
        .run();
    },
    getSessionByTokenHash: (th) => db.prepare('SELECT * FROM sessions WHERE token_hash = ?').bind(th).first<SessionRow>(),
    async touchSession(id, iso) {
      await db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').bind(iso, id).run();
    },
    async listUserSessions(userId) {
      const res = await db
        .prepare('SELECT * FROM sessions WHERE user_id = ? ORDER BY last_seen_at DESC')
        .bind(userId)
        .all<SessionRow>();
      return res.results ?? [];
    },
    async deleteSession(id, userId) {
      await db.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?').bind(id, userId).run();
    },
    getVault: (id) => db.prepare('SELECT * FROM vaults WHERE id = ?').bind(id).first<VaultRow>(),
    async saveVault(v, expected) {
      const bindings = [v.data_json, v.version, v.updated_at, v.updated_by] as const;
      const res =
        expected > 0
          ? await db
              .prepare('UPDATE vaults SET data_json = ?, version = ?, updated_at = ?, updated_by = ? WHERE id = ? AND version = ?')
              .bind(...bindings, v.id, expected)
              .run()
          : await db
              .prepare('INSERT OR IGNORE INTO vaults (data_json, version, updated_at, updated_by, id, owner_user_id) VALUES (?, ?, ?, ?, ?, ?)')
              .bind(...bindings, v.id, v.owner_user_id)
              .run();
      return (res.meta?.changes ?? 0) === 1;
    },
  };
}

function createKVAdapter(kv: KVNamespace): StorageAdapter {
  const getJson = async <T>(key: string): Promise<T | null> => {
    const raw = await kv.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  };
  return {
    driver: 'kv',
    async init() {},
    async getUserByEmail(email) {
      const id = await kv.get(`email:${email}`);
      return id ? getJson<UserRow>(`user:${id}`) : null;
    },
    getUserById: (id) => getJson<UserRow>(`user:${id}`),
    async getUserByPartnerCode(code) {
      const id = await kv.get(`pcode:${code}`);
      return id ? getJson<UserRow>(`user:${id}`) : null;
    },
    async createUser(u) {
      await kv.put(`user:${u.id}`, JSON.stringify(u));
      await kv.put(`email:${u.email}`, u.id);
      await kv.put(`pcode:${u.partner_code}`, u.id);
    },
    async updateUserSharedVault(userId, vaultId) {
      const u = await getJson<UserRow>(`user:${userId}`);
      if (!u) return;
      u.shared_vault_id = vaultId;
      await kv.put(`user:${userId}`, JSON.stringify(u));
    },
    async createSession(s) {
      await kv.put(`sess_th:${s.token_hash}`, JSON.stringify(s));
      const list = (await getJson<string[]>(`user_sess:${s.user_id}`)) ?? [];
      list.unshift(s.token_hash);
      await kv.put(`user_sess:${s.user_id}`, JSON.stringify(list.slice(0, 30)));
    },
    getSessionByTokenHash: (th) => getJson<SessionRow>(`sess_th:${th}`),
    async touchSession(id, iso) {
      // No-op lightweight for KV
      void id;
      void iso;
    },
    async listUserSessions(userId) {
      const hashes = (await getJson<string[]>(`user_sess:${userId}`)) ?? [];
      const out: SessionRow[] = [];
      for (const th of hashes) {
        const s = await getJson<SessionRow>(`sess_th:${th}`);
        if (s) out.push(s);
      }
      return out;
    },
    async deleteSession(id, userId) {
      const hashes = (await getJson<string[]>(`user_sess:${userId}`)) ?? [];
      const keep: string[] = [];
      for (const th of hashes) {
        const s = await getJson<SessionRow>(`sess_th:${th}`);
        if (s && s.id === id) await kv.delete(`sess_th:${th}`);
        else if (s) keep.push(th);
      }
      await kv.put(`user_sess:${userId}`, JSON.stringify(keep));
    },
    getVault: (id) => getJson<VaultRow>(`vault:${id}`),
    async saveVault(v, expected) {
      const cur = await getJson<VaultRow>(`vault:${v.id}`);
      if ((cur?.version ?? 0) !== expected) return false;
      await kv.put(`vault:${v.id}`, JSON.stringify(v));
      return true;
    },
  };
}

/** D1 membatasi satu baris 2 MB; beri pesan jelas sebelum database menolak. */
const MAX_VAULT_CHARS = 1_900_000;

type RegistrationMode = 'open' | 'invite' | 'closed';
const registrationMode = (env: Env): RegistrationMode =>
  env.REGISTRATION_OPEN === 'true' ? 'open' : env.INVITE_CODE ? 'invite' : 'closed';

function getStorage(env: Env): StorageAdapter | null {
  if (env.DB) return createD1Adapter(env.DB);
  if (env.AMC_KV) return createKVAdapter(env.AMC_KV);
  return null;
}

/* ==================== REQUEST HANDLER ==================== */

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const store = getStorage(env);

  if (path === '/api/health') {
    if (!store) {
      return json({
        ok: true,
        configured: false,
        driver: 'unconfigured',
        message: 'Cloudflare D1 belum terhubung. Aktifkan D1 database binding `DB` untuk sinkronisasi cloud lintas perangkat.',
      });
    }
    try {
      await store.init();
    } catch (err) {
      console.error('init failed', err);
      return json({ ok: false, configured: false, driver: 'unconfigured', message: 'Database belum bisa diakses.' }, 503);
    }
    return json({ ok: true, configured: true, driver: store.driver, registration: registrationMode(env), autoNotif: Boolean(env.DB) });
  }

  if (!store) {
    return json(
      {
        error: 'Cloudflare D1 binding `DB` belum terhubung di proyek Pages ini.',
        code: 'DB_UNCONFIGURED',
      },
      503,
    );
  }

  try {
    await store.init();

    // HP pengirim notifikasi memakai tanda tangan HMAC, bukan sesi web
    if (path.startsWith('/api/v1/ingest/')) {
      if (!env.DB) throw new ApiError(503, 'D1_REQUIRED', 'Auto-Catat membutuhkan Cloudflare D1.');
      return await handleIngest(request, env.DB, path);
    }

    const readBody = async <T,>(max: number): Promise<T> => {
      const raw = await request.text();
      if (raw.length > max) throw new ApiError(413, 'TOO_LARGE', 'Data terlalu besar untuk disinkronkan. Kurangi foto kartu yang tersimpan.');
      return parseJson<T>(raw);
    };
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
    const ATTEMPT_WINDOW = 15 * 60_000;
    /** Percobaan gagal per IP / email. Hanya kegagalan yang dihitung. */
    const guardAttempts = async (scope: string, subject: string, max: number) => {
      const key = `${scope}:${(await sha256Hex(subject)).slice(0, 32)}`;
      if (env.DB && (await throttleCount(env.DB, key, ATTEMPT_WINDOW)) >= max) {
        throw new ApiError(429, 'RATE_LIMITED', 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.');
      }
      return async () => {
        if (env.DB) await hitThrottle(env.DB, key, ATTEMPT_WINDOW);
      };
    };

    // Helper: authenticate Bearer token
    const authenticate = async () => {
      const auth = request.headers.get('Authorization') ?? '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!token) return null;
      const th = await sha256Hex(token);
      const sess = await store.getSessionByTokenHash(th);
      if (!sess) return null;
      const user = await store.getUserById(sess.user_id);
      if (!user) return null;
      await store.touchSession(sess.id, new Date().toISOString());
      return { user, sess };
    };

    // POST /api/auth/register
    if (path === '/api/auth/register' && request.method === 'POST') {
      const body = await readBody<{
        email?: string;
        password?: string;
        name?: string;
        deviceName?: string;
        initialData?: unknown;
        inviteCode?: string;
      }>(MAX_VAULT_CHARS);
      const mode = registrationMode(env);
      if (mode === 'closed') return json({ error: 'Pendaftaran akun cloud belum dibuka.', code: 'REGISTRATION_CLOSED' }, 403);
      if (mode === 'invite') {
        const failed = await guardAttempts('invite', ip, 10);
        if (!(await secretEquals((body.inviteCode ?? '').trim(), env.INVITE_CODE!.trim()))) {
          await failed();
          return json({ error: 'Kode undangan salah atau belum diisi.', code: 'BAD_INVITE' }, 403);
        }
      }
      const email = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';
      const name = (body.name ?? '').trim() || email.split('@')[0] || 'Pengguna AMC';
      if (!email || !email.includes('@')) return json({ error: 'Masukkan alamat email yang valid.' }, 400);
      if (password.length < 6) return json({ error: 'Password minimal 6 karakter.' }, 400);

      const existing = await store.getUserByEmail(email);
      if (existing) return json({ error: 'Email ini sudah terdaftar. Silakan masuk (Login).' }, 409);

      const now = new Date().toISOString();
      const userId = 'usr_' + randomHex(10);
      const salt = randomHex(16);
      const passwordHash = await hashPassword(password, salt);
      const partnerCode = makePartnerCode();

      const user: UserRow = {
        id: userId,
        email,
        name,
        password_hash: passwordHash,
        salt,
        partner_code: partnerCode,
        shared_vault_id: userId,
        created_at: now,
      };
      await store.createUser(user);

      const vault: VaultRow = {
        id: userId,
        owner_user_id: userId,
        data_json: JSON.stringify(body.initialData ?? {}),
        version: 1,
        updated_at: now,
        updated_by: name,
      };
      await store.saveVault(vault, 0);

      const rawToken = 'amc_' + randomHex(24);
      const tokenHash = await sha256Hex(rawToken);
      const session: SessionRow = {
        id: 'ses_' + randomHex(8),
        user_id: userId,
        token_hash: tokenHash,
        device_name: (body.deviceName ?? 'Browser Web').slice(0, 80),
        user_agent: (request.headers.get('User-Agent') ?? '').slice(0, 160),
        created_at: now,
        last_seen_at: now,
      };
      await store.createSession(session);

      return json({
        token: rawToken,
        sessionId: session.id,
        driver: store.driver,
        user: publicUser(user),
        vault: {
          id: vault.id,
          version: vault.version,
          updatedAt: vault.updated_at,
          updatedBy: vault.updated_by,
          data: JSON.parse(vault.data_json),
        },
      });
    }

    // POST /api/auth/login
    if (path === '/api/auth/login' && request.method === 'POST') {
      const body = await readBody<{ email?: string; password?: string; deviceName?: string }>(16_384);
      const email = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';
      const failedIp = await guardAttempts('login-ip', ip, 30);
      const failedEmail = await guardAttempts('login-email', email, 10);
      const user = await store.getUserByEmail(email);
      if (!user || !(await secretEquals(await hashPassword(password, user.salt), user.password_hash))) {
        await Promise.all([failedIp(), failedEmail()]);
        return json({ error: 'Email atau password salah.' }, 401);
      }

      const now = new Date().toISOString();
      const rawToken = 'amc_' + randomHex(24);
      const tokenHash = await sha256Hex(rawToken);
      const session: SessionRow = {
        id: 'ses_' + randomHex(8),
        user_id: user.id,
        token_hash: tokenHash,
        device_name: (body.deviceName ?? 'Browser Web').slice(0, 80),
        user_agent: (request.headers.get('User-Agent') ?? '').slice(0, 160),
        created_at: now,
        last_seen_at: now,
      };
      await store.createSession(session);

      let vault = await store.getVault(user.shared_vault_id);
      if (!vault) {
        vault = {
          id: user.shared_vault_id,
          owner_user_id: user.id,
          data_json: '{}',
          version: 1,
          updated_at: now,
          updated_by: user.name,
        };
        await store.saveVault(vault, 0);
      }

      return json({
        token: rawToken,
        sessionId: session.id,
        driver: store.driver,
        user: publicUser(user),
        vault: {
          id: vault.id,
          version: vault.version,
          updatedAt: vault.updated_at,
          updatedBy: vault.updated_by,
          data: visible(vault,user.id),
        },
      });
    }

    // Protected routes below
    const authCtx = await authenticate();
    if (!authCtx) return json({ error: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.' }, 401);
    const { user, sess } = authCtx;
    const owner = { userId: user.id, vaultId: user.shared_vault_id };

    if (path.startsWith('/api/v1/notifications/')) {
      if (!env.DB) throw new ApiError(503, 'D1_REQUIRED', 'Auto-Catat membutuhkan Cloudflare D1.');
      return await handleNotifications(request, env.DB, path, owner);
    }

    // POST /api/auth/logout
    if (path === '/api/auth/logout' && request.method === 'POST') {
      await store.deleteSession(sess.id, user.id);
      return json({ ok: true });
    }

    // GET /api/auth/me
    if (path === '/api/auth/me' && request.method === 'GET') {
      const vault = await store.getVault(user.shared_vault_id);
      return json({
        driver: store.driver,
        sessionId: sess.id,
        user: publicUser(user),
        vaultMeta: vault
          ? { id: vault.id, version: vault.version, updatedAt: vault.updated_at, updatedBy: vault.updated_by }
          : null,
        // Kegagalan bagian ini (mis. migrasi belum dijalankan) tidak boleh mengganggu login & sinkronisasi.
        autoNotif: env.DB ? await autoNotifMeta(env.DB, owner).catch(() => null) : null,
      });
    }

    // GET /api/sync
    if (path === '/api/sync' && request.method === 'GET') {
      const vault = await store.getVault(user.shared_vault_id);
      if (!vault) {
        return json({
          vault: { id: user.shared_vault_id, version: 0, updatedAt: new Date().toISOString(), updatedBy: user.name, data: {} },
        });
      }
      return json({
        vault: {
          id: vault.id,
          version: vault.version,
          updatedAt: vault.updated_at,
          updatedBy: vault.updated_by,
          data: visible(vault,user.id),
        },
      });
    }

    // PUT /api/sync
    if (path === '/api/sync' && request.method === 'PUT') {
      const body = await readBody<{ data?: unknown; baseVersion?: number; vaultId?: string }>(MAX_VAULT_CHARS);
      if (typeof body.data !== 'object' || body.data === null) {
        return json({ error: 'Payload data sinkronisasi tidak valid.' }, 400);
      }
      if (!Number.isInteger(body.baseVersion)) {
        return json({ error: 'Versi aplikasi sudah lama. Muat ulang halaman untuk melanjutkan sinkronisasi.', code: 'CLIENT_OUTDATED' }, 426);
      }
      const existing = await store.getVault(user.shared_vault_id);
      const expected = existing?.version ?? 0;
      const previous = JSON.parse(existing?.data_json ?? '{}') as Snapshot;
      const incoming = body.data as Snapshot;
      const partner = user.id !== user.shared_vault_id;
      if ((body.vaultId && body.vaultId !== user.shared_vault_id) ||
          (partner && incoming.space?.id !== 'shared') || (!partner && incoming.space?.id === 'shared') ||
          (!partner && previous.spaces && !incoming.spaces)) {
        return json({error:'Ruang berubah. Masuk kembali sebelum menyimpan.',code:'VAULT_CHANGED'},426);
      }
      const next = partner ? partnerWrite(previous,incoming) :
        {...incoming,sharedPersonal:previous.sharedPersonal,partnerCursor:previous.partnerCursor};
      const updated: VaultRow = {
        id: user.shared_vault_id,
        owner_user_id: existing?.owner_user_id ?? user.id,
        data_json: JSON.stringify(next),
        version: expected + 1,
        updated_at: new Date().toISOString(),
        updated_by: user.name,
      };
      // Tulis hanya di atas versi yang memang dilihat perangkat ini; selain itu minta perangkat menggabungkan dulu.
      if (body.baseVersion !== expected || !(await store.saveVault(updated, expected))) {
        const cur = await store.getVault(user.shared_vault_id);
        return json(
          {
            error: 'Ada perubahan lebih baru dari perangkat lain.',
            code: 'VERSION_CONFLICT',
            vault: cur && { id: cur.id, version: cur.version, updatedAt: cur.updated_at, updatedBy: cur.updated_by, data: visible(cur,user.id) },
          },
          409,
        );
      }
      return json({
        ok: true,
        vaultMeta: {
          id: updated.id,
          version: updated.version,
          updatedAt: updated.updated_at,
          updatedBy: updated.updated_by,
        },
      });
    }

    // GET /api/sessions
    if (path === '/api/sessions' && request.method === 'GET') {
      const all = await store.listUserSessions(user.id);
      return json({
        sessions: all.map((s) => ({
          id: s.id,
          deviceName: s.device_name,
          userAgent: s.user_agent,
          createdAt: s.created_at,
          lastSeenAt: s.last_seen_at,
          current: s.id === sess.id,
        })),
      });
    }

    // DELETE /api/sessions/:id
    if (path.startsWith('/api/sessions/') && request.method === 'DELETE') {
      const targetId = path.slice('/api/sessions/'.length);
      await store.deleteSession(targetId, user.id);
      return json({ ok: true });
    }

    // POST /api/partner/join
    if (path === '/api/partner/join' && request.method === 'POST') {
      const body = await readBody<{ partnerCode?: string }>(4096);
      const code = (body.partnerCode ?? '').trim().toUpperCase();
      if (!code) return json({ error: 'Masukkan Kode Pasangan (contoh: AMC-XXXXXX).' }, 400);
      const partner = await store.getUserByPartnerCode(code);
      if (!partner) return json({ error: 'Kode Pasangan tidak ditemukan.' }, 404);
      if (partner.id === user.id) return json({ error: 'Tidak dapat menghubungkan ke kode akun sendiri.' }, 400);

      if (partner.id !== partner.shared_vault_id) return json({error:'Gunakan kode pemilik ruang.'},400);
      const current = await store.getVault(partner.id);
      if (current) {
        const data = JSON.parse(current.data_json) as Snapshot;
        if (!data.sharedPersonal && !data.spaces?.some(b=>b.id==='shared')) {
          const created = partnerWrite(data,{});
          if (!(await store.saveVault({...current,data_json:JSON.stringify(created), version:current.version+1},current.version))) {
            return json({error:'Data berubah. Coba lagi.'},409);
          }
        }
      }
      await store.updateUserSharedVault(user.id, partner.shared_vault_id);
      const vault = await store.getVault(partner.shared_vault_id);
      const updatedUser: UserRow = { ...user, shared_vault_id: partner.shared_vault_id };
      return json({
        ok: true,
        partnerName: partner.name,
        user: publicUser(updatedUser),
        vault: vault
          ? {
              id: vault.id,
              version: vault.version,
              updatedAt: vault.updated_at,
              updatedBy: vault.updated_by,
              data: visible(vault,user.id),
            }
          : null,
      });
    }

    // POST /api/partner/leave
    if (path === '/api/partner/leave' && request.method === 'POST') {
      await store.updateUserSharedVault(user.id, user.id);
      const vault = await store.getVault(user.id);
      const updatedUser: UserRow = { ...user, shared_vault_id: user.id };
      return json({
        ok: true,
        user: publicUser(updatedUser),
        vault: vault
          ? {
              id: vault.id,
              version: vault.version,
              updatedAt: vault.updated_at,
              updatedBy: vault.updated_by,
              data: visible(vault,user.id),
            }
          : null,
      });
    }

    return json({ error: 'Endpoint tidak ditemukan.' }, 404);
  } catch (err) {
    if (err instanceof ApiError) return json({ error: err.message, code: err.code }, err.status);
    console.error('api error', path, err);
    if (err instanceof Error && /no such table: (notification_|auto_transaction)/.test(err.message)) {
      return json({ error: 'Tabel Auto-Catat belum dibuat. Jalankan migrasi D1 lebih dulu.', code: 'MIGRATION_REQUIRED' }, 503);
    }
    return json({ error: 'Terjadi kesalahan server.', code: 'INTERNAL' }, 500);
  }
}
