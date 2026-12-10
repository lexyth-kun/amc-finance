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
 */

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
}

interface KVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

interface Env {
  DB?: D1Database;
  AMC_KV?: KVNamespace;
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

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
  });
}

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function randomHex(byteLen: number): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

function makePartnerCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = 'AMC-';
  for (let i = 0; i < 6; i++) code += chars[bytes[i] % chars.length];
  return code;
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toHex(digest);
}

async function hashPassword(password: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const saltBytes = fromHex(saltHex);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes.buffer as ArrayBuffer, iterations: 100_000 },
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
  upsertVault(v: VaultRow): Promise<void>;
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
    async upsertVault(v) {
      await db
        .prepare(
          `INSERT INTO vaults (id, owner_user_id, data_json, version, updated_at, updated_by)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             data_json = excluded.data_json,
             version = excluded.version,
             updated_at = excluded.updated_at,
             updated_by = excluded.updated_by`,
        )
        .bind(v.id, v.owner_user_id, v.data_json, v.version, v.updated_at, v.updated_by)
        .run();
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
    async upsertVault(v) {
      await kv.put(`vault:${v.id}`, JSON.stringify(v));
    },
  };
}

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
    await store.init();
    return json({ ok: true, configured: true, driver: store.driver });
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
      const body = (await request.json()) as {
        email?: string;
        password?: string;
        name?: string;
        deviceName?: string;
        initialData?: unknown;
      };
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
      await store.upsertVault(vault);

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
      const body = (await request.json()) as {
        email?: string;
        password?: string;
        deviceName?: string;
      };
      const email = (body.email ?? '').trim().toLowerCase();
      const password = body.password ?? '';
      const user = await store.getUserByEmail(email);
      if (!user) return json({ error: 'Email atau password salah.' }, 401);

      const computed = await hashPassword(password, user.salt);
      if (computed !== user.password_hash) return json({ error: 'Email atau password salah.' }, 401);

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
        await store.upsertVault(vault);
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
          data: JSON.parse(vault.data_json),
        },
      });
    }

    // Protected routes below
    const authCtx = await authenticate();
    if (!authCtx) return json({ error: 'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.' }, 401);
    const { user, sess } = authCtx;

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
          data: JSON.parse(vault.data_json),
        },
      });
    }

    // PUT /api/sync
    if (path === '/api/sync' && request.method === 'PUT') {
      const body = (await request.json()) as { data?: unknown };
      if (!body || typeof body.data !== 'object' || body.data === null) {
        return json({ error: 'Payload data sinkronisasi tidak valid.' }, 400);
      }
      const existing = await store.getVault(user.shared_vault_id);
      const nextVersion = (existing?.version ?? 0) + 1;
      const now = new Date().toISOString();
      const updated: VaultRow = {
        id: user.shared_vault_id,
        owner_user_id: existing?.owner_user_id ?? user.id,
        data_json: JSON.stringify(body.data),
        version: nextVersion,
        updated_at: now,
        updated_by: user.name,
      };
      await store.upsertVault(updated);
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
      const body = (await request.json()) as { partnerCode?: string };
      const code = (body.partnerCode ?? '').trim().toUpperCase();
      if (!code) return json({ error: 'Masukkan Kode Pasangan (contoh: AMC-XXXXXX).' }, 400);
      const partner = await store.getUserByPartnerCode(code);
      if (!partner) return json({ error: 'Kode Pasangan tidak ditemukan.' }, 404);
      if (partner.id === user.id) return json({ error: 'Tidak dapat menghubungkan ke kode akun sendiri.' }, 400);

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
              data: JSON.parse(vault.data_json),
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
              data: JSON.parse(vault.data_json),
            }
          : null,
      });
    }

    return json({ error: 'Endpoint tidak ditemukan.' }, 404);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Terjadi kesalahan server.';
    return json({ error: msg }, 500);
  }
}
