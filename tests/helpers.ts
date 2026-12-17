import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { onRequest } from '../functions/api/[[route]].ts';
import { hmacHex, type D1Database, type D1PreparedStatement, type D1RunResult } from '../server/http.ts';

/** D1 tiruan di atas SQLite asli, sehingga constraint, indeks unik, dan transaksi batch benar-benar diuji. */
export function createTestDb(): D1Database & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  for (const f of readdirSync('migrations').sort()) raw.exec(readFileSync(`migrations/${f}`, 'utf8'));

  type Stmt = D1PreparedStatement & { exec(): D1RunResult };
  const make = (sql: string, args: SQLInputValue[]): Stmt => ({
    bind: (...v) => make(sql, v.map((x) => (x === undefined ? null : (x as SQLInputValue)))),
    first: async <T,>() => (raw.prepare(sql).get(...args) as T | undefined) ?? null,
    all: async <T,>() => ({ results: raw.prepare(sql).all(...args) as T[] }),
    exec: () => ({ meta: { changes: Number(raw.prepare(sql).run(...args).changes) } }),
    async run() {
      return this.exec();
    },
  });
  return {
    raw,
    prepare: (sql) => make(sql, []),
    async batch(list) {
      raw.exec('BEGIN');
      try {
        const out = (list as Stmt[]).map((s) => s.exec());
        raw.exec('COMMIT');
        return out;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

export interface TestEnv {
  DB: ReturnType<typeof createTestDb>;
  INVITE_CODE?: string;
  REGISTRATION_OPEN?: string;
}

// Respons API diuji per bidang; bentuknya bebas di sini.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export async function call(env: TestEnv, method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string>; raw?: string } = {}) {
  const res = await onRequest({
    env: env as never,
    request: new Request(`https://t.local${path}`, {
      method,
      headers: { ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}), ...opts.headers },
      body: opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
    }),
  });
  return { status: res.status, json: (res.status === 204 ? null : await res.json()) as Json };
}

export async function registerUser(env: TestEnv, email = 'a@b.co', initialData: unknown = {}) {
  const r = await call(env, 'POST', '/api/auth/register', { body: { email, password: 'rahasia1', name: 'Adi', inviteCode: env.INVITE_CODE, initialData } });
  if (r.status !== 200) throw new Error(JSON.stringify(r));
  return r.json as { token: string; user: { id: string; partnerCode: string }; vault: { version: number } };
}

export interface Phone { deviceId: string; secret: string }

export async function pairPhone(env: TestEnv, token: string): Promise<Phone> {
  return (await call(env, 'POST', '/api/v1/notifications/devices', { token, body: { label: 'HP Uji' } })).json;
}

let keySeq = 0;
export async function notify(
  env: TestEnv, phone: Phone, packageName: string, body: string,
  o: { title?: string; at?: number; key?: string; ts?: number; secret?: string; extra?: object; path?: string } = {},
) {
  const raw = JSON.stringify({
    package_name: packageName, title: o.title ?? '', body, notif_key: o.key ?? `k${++keySeq}`, posted_at: o.at ?? Date.now(), tz_offset_min: 420, ...o.extra,
  });
  const ts = String(o.ts ?? Math.floor(Date.now() / 1000));
  return call(env, 'POST', o.path ?? '/api/v1/ingest/notification', {
    raw,
    headers: { 'X-AMC-Device-Id': phone.deviceId, 'X-AMC-Timestamp': ts, 'X-AMC-Signature': await hmacHex(o.secret ?? phone.secret, `${ts}.${raw}`) },
  });
}
