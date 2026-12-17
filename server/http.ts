/** Utilitas bersama untuk Pages Functions (tanpa dependensi). */

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<D1RunResult>;
}
export interface D1RunResult {
  meta?: { changes?: number };
}
export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1RunResult[]>;
}

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
  });
}

/** Galat yang pesannya memang ditujukan untuk pengguna. */
export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function readJson<T>(request: Request, maxBytes: number): Promise<T> {
  const raw = await request.text();
  if (raw.length > maxBytes) throw new ApiError(413, 'TOO_LARGE', 'Data yang dikirim terlalu besar.');
  return parseJson<T>(raw);
}

export function parseJson<T>(raw: string): T {
  try {
    const v = JSON.parse(raw) as unknown;
    if (v && typeof v === 'object') return v as T;
  } catch {
    // jatuh ke galat di bawah
  }
  throw new ApiError(400, 'BAD_JSON', 'Format data tidak valid.');
}

const enc = new TextEncoder();

export function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function randomHex(byteLen: number): string {
  return toHex(crypto.getRandomValues(new Uint8Array(byteLen)));
}

export async function sha256Hex(input: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(input)));
}

const hmacKey = (secret: string, usage: 'sign' | 'verify') =>
  crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);

export async function hmacHex(secret: string, message: string): Promise<string> {
  return toHex(await crypto.subtle.sign('HMAC', await hmacKey(secret, 'sign'), enc.encode(message)));
}

/** Verifikasi waktu-konstan lewat WebCrypto. */
export async function hmacVerify(secret: string, message: string, signatureHex: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/i.test(signatureHex)) return false;
  return crypto.subtle.verify('HMAC', await hmacKey(secret, 'verify'), fromHex(signatureHex), enc.encode(message));
}

/** Bandingkan dua rahasia tanpa membocorkan posisi karakter yang berbeda lewat waktu. */
export async function secretEquals(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

/** Tambah hitungan pada jendela waktu berjalan dan kembalikan totalnya. */
export async function hitThrottle(db: D1Database, key: string, windowMs: number, now = Date.now()): Promise<number> {
  const cutoff = now - windowMs;
  const row = await db
    .prepare(
      `INSERT INTO request_throttle (key, window_start, count) VALUES (?1, ?2, 1)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN window_start <= ?3 THEN 1 ELSE count + 1 END,
         window_start = CASE WHEN window_start <= ?3 THEN ?2 ELSE window_start END
       RETURNING count`,
    )
    .bind(key, now, cutoff)
    .first<{ count: number }>();
  return row?.count ?? 1;
}

export async function throttleCount(db: D1Database, key: string, windowMs: number, now = Date.now()): Promise<number> {
  const row = await db
    .prepare('SELECT count FROM request_throttle WHERE key = ? AND window_start > ?')
    .bind(key, now - windowMs)
    .first<{ count: number }>();
  return row?.count ?? 0;
}
