import {routeNotification} from '../src/lib/notif/routing.ts';
import {partnerView,type Snapshot} from '../src/lib/sharing.ts';
/**
 * Alur satu notifikasi: parse → simpan sekali → putuskan (catat / tinjau / duplikat) → cocokkan transfer.
 *
 * Aman terhadap dua kiriman bersamaan: event ditulis lebih dulu dengan nomor urut dari database,
 * lalu duplikat hanya dinilai terhadap event yang urutannya lebih kecil. Jadi dari dua notifikasi
 * kembar yang tiba pada milidetik yang sama, tepat satu yang menjadi transaksi.
 */
import {
  DUPLICATE_WINDOW_S, SAME_REF_WINDOW_S, TRANSFER_WINDOW_S,
  decide, findTransferMatch, matchTransfer,
  type EngineEvent, type EventStatus, type RuleMode, type TransferMatch,
} from '../src/lib/notif/engine.ts';
import { normalizeText, parseNotification, sanitizeBody, type Direction, type TxKind } from '../src/lib/notif/parser.ts';
import { PROVIDERS, providerByKey, providerByPackage } from '../src/lib/notif/providers.ts';
import { ApiError, randomHex, sha256Hex, type D1Database, type D1PreparedStatement } from './http.ts';

export interface RuleRow {
  provider_key: string;
  display_name: string;
  package_names_json: string;
  enabled: number;
  mode: RuleMode;
  default_account_id: string | null;
  default_category_id: string | null;
}

export interface EventRow {
  seq: number;
  event_id: string;
  user_id: string;
  vault_id: string;
  device_id: string;
  package_name: string;
  provider_family: string;
  title: string;
  body_sanitized: string;
  posted_at: number;
  tz_offset_min: number;
  received_at: number;
  parsed_direction: Direction | null;
  parsed_amount: number | null;
  parsed_fee: number;
  parsed_counterparty: string | null;
  parsed_ref_id: string | null;
  parsed_kind: TxKind;
  mentions_json: string;
  confidence: string;
  status: EventStatus;
  reason: string;
  workspace_id?:string|null;
  account_id: string | null;
  category_id: string | null;
  linked_transaction_id: string | null;
  duplicate_of_event_id: string | null;
  transfer_group_id: string | null;
  transfer_peer_event_id: string | null;
  no_transfer: number;
  resolution: string | null;
  resolved_at: number | null;
}

export interface Owner {
  userId: string;
  vaultId: string;
}

export interface IngestInput {
  deviceId: string;
  packageName: string;
  notifKey: string;
  title: string;
  body: string;
  postedAt: number;
  tzOffsetMin: number;
}

export interface IngestResult {
  stored: boolean;
  status: EventStatus | 'ignored_disabled';
  reason: string;
  message: string;
  eventId: string | null;
  transactionId: string | null;
  duplicateOf: string | null;
}

export interface ResolvedRule {
  providerKey: string;
  displayName: string;
  packages: string[];
  enabled: boolean;
  mode: RuleMode;
  accountId: string | null;
  categoryId: string | null;
}

/* ==================== ATURAN ==================== */

const parsePackages = (raw: string): string[] => {
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

/** Semua aturan pengguna: bawaan + perubahan tersimpan. Paket kustom ditambahkan ke paket bawaan. */
export async function loadRules(db: D1Database, userId: string): Promise<ResolvedRule[]> {
  const { results } = await db.prepare('SELECT * FROM notification_rules WHERE user_id = ?').bind(userId).all<RuleRow>();
  const saved = new Map(results.map((r) => [r.provider_key, r]));
  const builtin = PROVIDERS.map((p): ResolvedRule => {
    const r = saved.get(p.key);
    saved.delete(p.key);
    return {
      providerKey: p.key,
      displayName: r?.display_name || p.name,
      packages: [...new Set([...p.packages, ...(r ? parsePackages(r.package_names_json) : [])])],
      enabled: r ? r.enabled === 1 : true,
      mode: r?.mode ?? 'auto_post',
      accountId: r?.default_account_id ?? null,
      categoryId: r?.default_category_id ?? null,
    };
  });
  const custom = [...saved.values()].map((r): ResolvedRule => ({
    providerKey: r.provider_key, displayName: r.display_name, packages: parsePackages(r.package_names_json),
    // Aplikasi tanpa aturan baca khusus tidak pernah boleh mencatat otomatis.
    enabled: r.enabled === 1, mode: 'review_first', accountId: r.default_account_id, categoryId: r.default_category_id,
  }));
  return [...builtin, ...custom];
}

export function ruleForPackage(rules: ResolvedRule[], pkg: string): ResolvedRule | undefined {
  const want = pkg.toLowerCase();
  const matches = rules.filter((r) => r.packages.some((x) => x.toLowerCase() === want));
  // Pemetaan kustom pengguna menang atas pemetaan bawaan.
  return matches.find((r) => providerByPackage(pkg)?.key !== r.providerKey) ?? matches[0];
}

/* ==================== TRANSAKSI & OPERASI ==================== */

/** Tanggal kalender di zona waktu HP. */
export function localDate(ms: number, tzOffsetMin: number): string {
  return new Date(ms + tzOffsetMin * 60_000).toISOString().slice(0, 10);
}

const KIND_NOTE: Record<TxKind, [expense: string, income: string]> = {
  purchase: ['Pembayaran', 'Pembayaran diterima'],
  transfer: ['Transfer keluar', 'Transfer masuk'],
  topup: ['Top up', 'Isi saldo'],
  withdraw: ['Tarik tunai', 'Setor tunai'],
  refund: ['Pengembalian', 'Pengembalian dana'],
  salary: ['Gaji', 'Gaji'],
  other: ['Transaksi', 'Uang masuk'],
};

export function buildTransaction(e: EventRow, patch: Partial<{ note: string; date: string }> = {}) {
  const direction = e.parsed_direction!;
  const provider = providerByKey(e.provider_family);
  const label = KIND_NOTE[e.parsed_kind]?.[direction === 'expense' ? 0 : 1] ?? 'Transaksi';
  return {
    id: e.linked_transaction_id ?? `auto-${e.event_id}`,
    type: direction,
    amount: e.parsed_amount!,
    note: patch.note || e.parsed_counterparty || `${label}${provider ? ` ${provider.name.split(' / ')[0]}` : ''}`,
    cardId: e.account_id, workspaceId:e.workspace_id??undefined,
    date: patch.date ?? localDate(e.posted_at, e.workspace_id?420:e.tz_offset_min),
    test:e.device_id==='simulator'||undefined,
    categoryId: e.category_id ?? '',
    pending: false,
    repeat: 'never',
    exclude: false,
    adminFee: direction === 'expense' ? e.parsed_fee : 0,
    reimbursed: 0,
    tags: ['auto'],
    source: 'auto',
    provider: e.provider_family,
    createdAt: new Date(e.posted_at).toISOString(),
  };
}

interface Op {
  key: string;
  op: 'upsert' | 'patch' | 'delete';
  txId: string;
  payload?: unknown;
}

/** Operasi hanya ikut tertulis bila klaim status di batch yang sama berhasil untuk `claims` event. */
function opStatement(db: D1Database, vaultId: string, o: Op, token: string, claims: number, now: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT OR IGNORE INTO auto_transaction_ops (vault_id, op_key, op, transaction_id, payload_json, created_at, actor_id)
       SELECT ?, ?, ?, ?, ?, ?, (SELECT user_id FROM notification_ingest_events WHERE claim_token = ? LIMIT 1) WHERE (SELECT COUNT(*) FROM notification_ingest_events WHERE claim_token = ?) = ?`,
    )
    .bind(vaultId, o.key, o.op, o.txId, JSON.stringify(o.payload ?? {}), now, token, token, claims);
}

export const getEvent = (db: D1Database, eventId: string, userId: string) =>
  db.prepare('SELECT * FROM notification_ingest_events WHERE event_id = ? AND user_id = ?').bind(eventId, userId).first<EventRow>();

export function toEngine(r: EventRow): EngineEvent {
  let mentions: string[] = [];
  try {
    mentions = JSON.parse(r.mentions_json) as string[];
  } catch {
    // baris lama tanpa mentions
  }
  return {
    id: r.event_id, seq: r.seq, family: r.provider_family, direction: r.parsed_direction, amount: r.parsed_amount,
    fee: r.parsed_fee, refId: r.parsed_ref_id, kind: r.parsed_kind, mentions, accountId: r.account_id,
    postedAt: Math.floor(r.posted_at / 1000), status: r.status,
  };
}

/* ==================== TRANSFER ANTAR DOMPET ==================== */

async function mergeTransfer(db: D1Database, m: TransferMatch, vaultId: string, resolution: string | null, now: number): Promise<boolean> {
  const token = randomHex(12);
  const group = `trf-${token}`;
  const ids = [m.expense.id, m.income.id];
  const txOut = `auto-${m.expense.id}`;
  const txIn = `auto-${m.income.id}`;
  const shared = { exclude: true, transferId: group };
  const ops: Op[] = [
    // Biaya admin dipisah sebagai pengeluaran sungguhan; pokok transfer tidak dihitung di total bulanan.
    { key: `${group}:out`, op: 'patch', txId: txOut, payload: { ...shared, transferRole: 'out', amount: m.income.amount, adminFee: 0 } },
    { key: `${group}:in`, op: 'patch', txId: txIn, payload: { ...shared, transferRole: 'in' } },
  ];
  if (m.fee > 0) {
    const exp = await db.prepare('SELECT * FROM notification_ingest_events WHERE event_id = ?').bind(m.expense.id).first<EventRow>();
    if (exp) {
      ops.push({
        key: `${group}:fee`, op: 'upsert', txId: `fee-${group}`,
        payload: {
          ...buildTransaction(exp, { note: 'Biaya admin transfer' }), id: `fee-${group}`, amount: m.fee, adminFee: 0, categoryId: '',
          transferId: group, transferRole: 'fee',
        },
      });
    }
  }
  const peer = `CASE event_id WHEN ?3 THEN ?4 ELSE ?3 END`;
  const [claim] = await db.batch([
    db
      .prepare(
        `UPDATE notification_ingest_events
         SET status = 'transfer_matched', transfer_group_id = ?1, claim_token = ?2, transfer_peer_event_id = ${peer},
             resolution = COALESCE(?5, resolution), resolved_at = CASE WHEN ?5 IS NULL THEN resolved_at ELSE ?6 END
         WHERE event_id IN (?3, ?4)
           AND (SELECT COUNT(*) FROM notification_ingest_events WHERE event_id IN (?3, ?4) AND status = 'auto_posted') = 2`,
      )
      .bind(group, token, ids[0], ids[1], resolution, now),
    ...ops.map((o) => opStatement(db, vaultId, o, token, 2, now)),
  ]);
  return (claim.meta?.changes ?? 0) === 2;
}

/** Setelah sebuah event tercatat: gabungkan otomatis bila yakin, atau simpan sebagai tawaran bila ragu. */
async function tryTransfer(db: D1Database, ev: EventRow, now: number): Promise<'merged' | 'suggested' | null> {
  const span = TRANSFER_WINDOW_S * 1000;
  const { results } = await db
    .prepare(
      `SELECT * FROM notification_ingest_events
       WHERE vault_id = ? AND user_id = ? AND event_id <> ? AND status = 'auto_posted' AND no_transfer = 0
         AND parsed_direction = ? AND posted_at BETWEEN ? AND ? LIMIT 50`,
    )
    .bind(ev.vault_id, ev.user_id, ev.event_id, ev.parsed_direction === 'expense' ? 'income' : 'expense', ev.posted_at - span, ev.posted_at + span)
    .all<EventRow>();
  const match = findTransferMatch({ ...toEngine(ev), status: 'auto_posted' }, results.map(toEngine));
  if (!match) return null;
  if (match.strength === 'strong') return (await mergeTransfer(db, match, ev.vault_id, null, now)) ? 'merged' : null;

  const other = match.expense.id === ev.event_id ? match.income.id : match.expense.id;
  const link = 'UPDATE notification_ingest_events SET transfer_peer_event_id = ? WHERE event_id = ? AND status = \'auto_posted\' AND transfer_peer_event_id IS NULL';
  await db.batch([db.prepare(link).bind(other, ev.event_id), db.prepare(link).bind(ev.event_id, other)]);
  return 'suggested';
}

/* ==================== INGEST ==================== */

/** Kategori abaikan yang isinya bisa berupa percakapan pribadi: teksnya tidak disimpan sama sekali. */
const PRIVATE_REASONS = new Set(['chat', 'login', 'no_amount']);

export async function ingestNotification(db: D1Database, owner: Owner, input: IngestInput, now = Date.now()): Promise<IngestResult> {
  const none = { eventId: null, transactionId: null, duplicateOf: null };
  const rules = await loadRules(db, owner.userId);
  const rule = ruleForPackage(rules, input.packageName);
  if (!rule?.enabled) {
    return { stored: false, status: 'ignored_disabled', reason: 'package_disabled', message: 'Aplikasi ini tidak diaktifkan untuk Auto-Catat.', ...none };
  }

  const parsed = parseNotification({ packageName: input.packageName, providerKey: rule.providerKey, title: input.title, body: input.body });
  // OTP / PIN / kode rahasia: berhenti di sini, tidak ada satu huruf pun yang ditulis ke database.
  if (parsed.verdict === 'sensitive') {
    return { stored: false, status: 'rejected', reason: 'sensitive', message: parsed.message, ...none };
  }

  const stored=await db.prepare('SELECT data_json FROM vaults WHERE id=?').bind(owner.vaultId).first<{data_json:string}>();
  const raw=JSON.parse(stored?.data_json??'{}') as Snapshot;
  const vault=owner.userId===owner.vaultId?raw:partnerView(raw);
  const scoped=!!(vault.space||vault.spaces);
  const route=scoped?routeNotification(vault,{family:parsed.family,direction:parsed.direction,
    text:input.title+' '+input.body,merchant:parsed.counterparty??'',categoryId:rule.categoryId}):null;
  const bodyHash = await sha256Hex(normalizeText(input.title, input.body));
  const eventId = (await sha256Hex([input.deviceId, input.packageName, input.notifKey, input.postedAt, bodyHash].join('\n'))).slice(0, 24);
  const keepText = !(parsed.verdict === 'ignored' && PRIVATE_REASONS.has(parsed.reason));
  const semantic = parsed.direction && parsed.amount ? `${parsed.family}|${parsed.direction}|${parsed.amount}` : null;

  await db
    .prepare(
      `INSERT OR IGNORE INTO notification_ingest_events (
         event_id, user_id, vault_id, device_id, package_name, provider_family, notif_key, title, body_sanitized, body_hash,
         posted_at, tz_offset_min, received_at, parsed_direction, parsed_amount, parsed_fee, parsed_counterparty, parsed_ref_id,
         parsed_kind, mentions_json, semantic_hash, confidence, status, reason, account_id, category_id, workspace_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'received', '', ?, ?, ?)`,
    )
    .bind(
      eventId, owner.userId, owner.vaultId, input.deviceId, input.packageName, parsed.family, input.notifKey,
      keepText ? sanitizeBody(normalizeText(input.title)).slice(0, 120) : '', keepText ? sanitizeBody(normalizeText(input.body)) : '', bodyHash,
      input.postedAt, input.tzOffsetMin, now, parsed.direction, parsed.amount, parsed.fee, parsed.counterparty, parsed.refId,
      parsed.kind, JSON.stringify(parsed.mentions), semantic ? (await sha256Hex(semantic)).slice(0, 24) : null, parsed.confidence,
      scoped?route?.accountId??null:rule.accountId, scoped?route?.categoryId??null:rule.categoryId,route?.workspaceId??null,
    )
    .run();

  const row = await getEvent(db, eventId, owner.userId);
  if (!row) throw new ApiError(500, 'EVENT_LOST', 'Notifikasi gagal disimpan.');
  if (row.status !== 'received') {
    // Kiriman ulang notifikasi yang sama persis (mis. jawaban server hilang di jaringan).
    return {
      stored: true, status: row.status, reason: 'exact_duplicate', message: 'Notifikasi ini sudah pernah diterima.',
      eventId, transactionId: row.linked_transaction_id, duplicateOf: row.duplicate_of_event_id,
    };
  }

  const span = DUPLICATE_WINDOW_S * 2 * 1000; // 2x jendela: event terdekat bisa jadi duplikat dari event sebelumnya lagi
  const { results } = await db
    .prepare(
      `SELECT * FROM notification_ingest_events
       WHERE user_id = ?1 AND provider_family = ?2 AND seq < ?3
         AND (posted_at BETWEEN ?4 AND ?5 OR (parsed_ref_id = ?6 AND posted_at > ?7))
       ORDER BY seq LIMIT 200`,
    )
    .bind(owner.userId, row.provider_family, row.seq, row.posted_at - span, row.posted_at + span, row.parsed_ref_id, row.posted_at - SAME_REF_WINDOW_S * 1000)
    .all<EventRow>();

  const decision = decide(parsed, toEngine(row), results.map(toEngine), rule.mode);
  if(scoped&&!route&&decision.status==='auto_posted'){
    decision.status='needs_review';
    decision.reason='ambiguous_workspace';
    decision.message='Periksa rekening dan ruang tujuan.';
  }
  const token = randomHex(12);
  const txId = decision.status === 'auto_posted' ? `auto-${eventId}` : null;
  const statements = [
    db
      .prepare(
        `UPDATE notification_ingest_events
         SET status = ?, reason = ?, duplicate_of_event_id = ?, linked_transaction_id = ?, claim_token = ?
         WHERE event_id = ? AND status = 'received'`,
      )
      .bind(decision.status, decision.reason, decision.duplicateOf, txId, token, eventId),
  ];
  if (txId) {
    statements.push(opStatement(db, owner.vaultId, { key: `${eventId}:post`, op: 'upsert', txId, payload: buildTransaction(row) }, token, 1, now));
  }
  await db.batch(statements);

  let status: EventStatus = decision.status;
  let message = decision.message;
  if (txId) {
    const t = await tryTransfer(db, { ...row, status: 'auto_posted', linked_transaction_id: txId }, now);
    if (t === 'merged') {
      status = 'transfer_matched';
      message = 'Dikenali sebagai transfer antar dompet sendiri, tidak dihitung dua kali.';
    }
  }
  return { stored: true, status, reason: decision.reason, message, eventId, transactionId: txId, duplicateOf: decision.duplicateOf };
}

/* ==================== TINDAKAN PENGGUNA ==================== */

export interface PostOverrides {
  direction?: Direction;
  amount?: number;
  fee?: number;
  note?: string;
  workspaceId?:string;
  categoryId?: string | null;
  accountId?: string | null;
  date?: string;
}

/** Catat event dari Kotak Masuk Review, atau duplikat yang ternyata transaksi berbeda. */
export async function postEvent(db: D1Database, ev: EventRow, o: PostOverrides, resolution: 'approved' | 'separate', now = Date.now()) {
  const from = resolution === 'approved' ? 'needs_review' : 'duplicate_suppressed';
  if (ev.status !== from) throw new ApiError(409, 'ALREADY_RESOLVED', 'Notifikasi ini sudah diproses.');
  const direction = o.direction ?? ev.parsed_direction;
  const amount = o.amount ?? ev.parsed_amount;
  if (direction !== 'expense' && direction !== 'income') throw new ApiError(400, 'NEED_DIRECTION', 'Pilih dulu: pengeluaran atau pemasukan.');
  if (!amount || !Number.isSafeInteger(amount) || amount <= 0) throw new ApiError(400, 'NEED_AMOUNT', 'Isi nominal transaksinya dulu.');
  const fee = direction === 'expense' ? Math.max(0, Math.round(o.fee ?? ev.parsed_fee)) : 0;
  if(!Number.isSafeInteger(fee))throw new ApiError(400,"BAD_FEE","Biaya tidak valid.");
  if (o.date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) throw new ApiError(400, 'BAD_DATE', 'Tanggal tidak valid.');

  const txId = `auto-${ev.event_id}`;
  const next: EventRow = {
    ...ev, parsed_direction: direction, parsed_amount: amount, parsed_fee: fee, linked_transaction_id: txId,
    workspace_id:o.workspaceId??ev.workspace_id,
    account_id: o.accountId === undefined ? ev.account_id : o.accountId,
    category_id: o.categoryId === undefined ? ev.category_id : o.categoryId,
  };
  const tx = buildTransaction(next, { note: o.note?.trim().slice(0, 120), date: o.date });
  const token = randomHex(12);
  const [claim] = await db.batch([
    db
      .prepare(
        `UPDATE notification_ingest_events
         SET status = 'auto_posted', resolution = ?, resolved_at = ?, claim_token = ?, linked_transaction_id = ?,
             parsed_direction = ?, parsed_amount = ?, parsed_fee = ?, account_id = ?, category_id = ?, workspace_id = ?
         WHERE event_id = ? AND status = ?`,
      )
      .bind(resolution, now, token, txId, direction, amount, fee, next.account_id, next.category_id,next.workspace_id??null, ev.event_id, from),
    opStatement(db, ev.vault_id, { key: `${ev.event_id}:post`, op: 'upsert', txId, payload: tx }, token, 1, now),
  ]);
  if ((claim.meta?.changes ?? 0) !== 1) throw new ApiError(409, 'ALREADY_RESOLVED', 'Notifikasi ini sudah diproses.');
  await tryTransfer(db, { ...next, status: 'auto_posted' }, now);
  return tx;
}

export async function dismissEvent(db: D1Database, ev: EventRow, now = Date.now()) {
  const r = await db
    .prepare("UPDATE notification_ingest_events SET status = 'rejected', reason = 'dismissed', resolution = 'dismissed', resolved_at = ? WHERE event_id = ? AND status = 'needs_review'")
    .bind(now, ev.event_id)
    .run();
  if ((r.meta?.changes ?? 0) !== 1) throw new ApiError(409, 'ALREADY_RESOLVED', 'Notifikasi ini sudah diproses.');
}

/** Pengguna menerima tawaran "Gabungkan sebagai transfer". */
export async function acceptTransfer(db: D1Database, ev: EventRow, now = Date.now()) {
  const peer = ev.transfer_peer_event_id && (await getEvent(db, ev.transfer_peer_event_id, ev.user_id));
  const match = peer ? matchTransfer(toEngine(ev), toEngine(peer)) : null;
  if (!match || !(await mergeTransfer(db, match, ev.vault_id, 'merged', now))) {
    throw new ApiError(409, 'NOT_MERGEABLE', 'Pasangan transfer ini sudah tidak bisa digabung.');
  }
}

/** "Bukan transfer": kembalikan dua transaksi terpisah seperti semula. */
export async function splitTransfer(db: D1Database, ev: EventRow, now = Date.now()) {
  if (ev.status !== 'transfer_matched' || !ev.transfer_group_id) throw new ApiError(409, 'NOT_TRANSFER', 'Transaksi ini tidak sedang digabung.');
  const { results } = await db
    .prepare('SELECT * FROM notification_ingest_events WHERE transfer_group_id = ? AND vault_id = ?')
    .bind(ev.transfer_group_id, ev.vault_id)
    .all<EventRow>();
  const token = randomHex(12);
  const ops: Op[] = results.map((r) => ({
    key: `${token}:${r.event_id}`, op: 'patch', txId: `auto-${r.event_id}`,
    payload: {
      exclude: false, transferId: null, transferRole: null, amount: r.parsed_amount,
      adminFee: r.parsed_direction === 'expense' ? r.parsed_fee : 0,
    },
  }));
  ops.push({ key: `${token}:fee`, op: 'delete', txId: `fee-${ev.transfer_group_id}` });
  const [claim] = await db.batch([
    db
      .prepare(
        `UPDATE notification_ingest_events
         SET status = 'auto_posted', no_transfer = 1, transfer_group_id = NULL, transfer_peer_event_id = NULL,
             resolution = 'not_transfer', resolved_at = ?, claim_token = ?
         WHERE transfer_group_id = ? AND vault_id = ? AND status = 'transfer_matched'`,
      )
      .bind(now, token, ev.transfer_group_id, ev.vault_id),
    ...ops.map((o) => opStatement(db, ev.vault_id, o, token, results.length, now)),
  ]);
  if ((claim.meta?.changes ?? 0) !== results.length) throw new ApiError(409, 'NOT_TRANSFER', 'Transaksi ini sudah dipisah.');
}

/** Pengguna menolak tawaran penggabungan: kedua transaksi tetap terpisah dan tidak ditawarkan lagi. */
export async function declineTransfer(db: D1Database, ev: EventRow, now = Date.now()) {
  if (!ev.transfer_peer_event_id) return;
  await db
    .prepare(
      `UPDATE notification_ingest_events SET no_transfer = 1, transfer_peer_event_id = NULL, resolution = 'not_transfer', resolved_at = ?
       WHERE event_id IN (?, ?) AND user_id = ? AND status = 'auto_posted'`,
    )
    .bind(now, ev.event_id, ev.transfer_peer_event_id, ev.user_id)
    .run();
}
