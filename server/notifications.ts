import {books,unpack} from '../src/lib/workspaces.ts';
import {partnerView,type Snapshot} from '../src/lib/sharing.ts';
/**
 * Endpoint Auto-Catat Notifikasi.
 *
 * HP (HMAC):   POST /api/v1/ingest/notification, /heartbeat, /rule
 * Web (sesi):  /api/v1/notifications/*
 */
import { isValidPackageName, providerByKey } from '../src/lib/notif/providers.ts';
import { parseNotification } from '../src/lib/notif/parser.ts';
import type { EventStatus } from '../src/lib/notif/engine.ts';
import { ApiError, hitThrottle, hmacVerify, json, parseJson, randomHex, readJson, type D1Database } from './http.ts';
import {
  acceptTransfer, declineTransfer, dismissEvent, getEvent, ingestNotification, loadRules, postEvent, ruleForPackage, splitTransfer,
  type EventRow, type Owner, type PostOverrides, type ResolvedRule,
} from './ingest.ts';

const REPLAY_WINDOW_MS = 5 * 60_000;
const MAX_BODY = 16 * 1024;
/** Antrean offline HP boleh menyusul sampai 7 hari. */
const MAX_AGE_MS = 7 * 24 * 3600_000;
const MAX_PER_MINUTE = 240;
const MAX_RULES = 60;
/** HP dianggap online bila detak terakhir kurang dari 40 menit (WorkManager minimal 15 menit). */
export const ONLINE_WINDOW_MS = 40 * 60_000;

interface DeviceRow {
  device_id: string;
  user_id: string;
  label: string;
  hmac_secret: string;
  enabled: number;
  last_heartbeat_at: number | null;
  last_event_at: number | null;
  battery_level: number | null;
  charging: number | null;
  app_version: string | null;
  created_at: number;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/* ==================== SISI HP ==================== */

async function authenticateDevice(request: Request, db: D1Database, raw: string, now: number): Promise<{ device: DeviceRow; owner: Owner }> {
  const deviceId = request.headers.get('X-AMC-Device-Id') ?? '';
  const ts = request.headers.get('X-AMC-Timestamp') ?? '';
  const signature = request.headers.get('X-AMC-Signature') ?? '';
  if (!deviceId || !/^\d{10,13}$/.test(ts) || !signature) throw new ApiError(401, 'UNSIGNED', 'Tanda tangan perangkat tidak lengkap.');

  const device = await db.prepare('SELECT * FROM notification_devices WHERE device_id = ?').bind(deviceId).first<DeviceRow>();
  // Pesan sama untuk perangkat tak dikenal dan tanda tangan salah: tidak membocorkan ID yang valid.
  if (!device || !(await hmacVerify(device.hmac_secret, `${ts}.${raw}`, signature))) {
    throw new ApiError(401, 'BAD_SIGNATURE', 'Device ID atau Secret tidak cocok.');
  }
  const tsMs = ts.length > 10 ? Number(ts) : Number(ts) * 1000;
  if (Math.abs(now - tsMs) > REPLAY_WINDOW_MS) {
    throw new ApiError(401, 'STALE_TIMESTAMP', 'Jam HP berbeda lebih dari 5 menit. Aktifkan tanggal & waktu otomatis.');
  }
  if (device.enabled !== 1) throw new ApiError(403, 'DEVICE_DISABLED', 'HP ini dinonaktifkan dari halaman Auto-Catat.');
  const user = await db.prepare('SELECT shared_vault_id FROM users WHERE id = ?').bind(device.user_id).first<{ shared_vault_id: string }>();
  if (!user) throw new ApiError(401, 'BAD_SIGNATURE', 'Device ID atau Secret tidak cocok.');
  return { device, owner: { userId: device.user_id, vaultId: user.shared_vault_id } };
}

/** Simpan aturan. `packages` hanya berisi paket tambahan; paket bawaan sudah ada di kode. */
async function saveRule(db: D1Database, userId: string, r: ResolvedRule, now: number) {
  await db
    .prepare(
      `INSERT INTO notification_rules (user_id, provider_key, display_name, package_names_json, enabled, mode, default_account_id, default_category_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, provider_key) DO UPDATE SET
         display_name = excluded.display_name, package_names_json = excluded.package_names_json, enabled = excluded.enabled,
         mode = excluded.mode, default_account_id = excluded.default_account_id, default_category_id = excluded.default_category_id,
         updated_at = excluded.updated_at`,
    )
    .bind(userId, r.providerKey, r.displayName, JSON.stringify(r.packages), r.enabled ? 1 : 0, r.mode, r.accountId, r.categoryId, now)
    .run();
}

async function deviceConfig(db: D1Database, userId: string) {
  const rules = await loadRules(db, userId);
  return rules.map((r) => ({ key: r.providerKey, name: r.displayName, packages: r.packages, enabled: r.enabled }));
}

export async function handleIngest(request: Request, db: D1Database, path: string, now = Date.now()): Promise<Response> {
  if (request.method !== 'POST') throw new ApiError(405, 'METHOD', 'Gunakan POST.');
  const raw = await request.text();
  if (raw.length > MAX_BODY) throw new ApiError(413, 'TOO_LARGE', 'Notifikasi terlalu panjang.');
  const { device, owner } = await authenticateDevice(request, db, raw, now);
  if ((await hitThrottle(db, `dev:${device.device_id}`, 60_000, now)) > MAX_PER_MINUTE) {
    throw new ApiError(429, 'RATE_LIMITED', 'Terlalu banyak kiriman. Coba lagi sebentar.');
  }
  const body = parseJson<Record<string, unknown>>(raw);

  if (path === '/api/v1/ingest/heartbeat') {
    const battery = Number(body.battery_level);
    await db
      .prepare('UPDATE notification_devices SET last_heartbeat_at = ?, battery_level = ?, charging = ?, app_version = ? WHERE device_id = ?')
      .bind(
        now, Number.isInteger(battery) && battery >= 0 && battery <= 100 ? battery : null,
        typeof body.charging === 'boolean' ? Number(body.charging) : null, str(body.app_version, 40) || null, device.device_id,
      )
      .run();
    // Log "diabaikan" hanya berguna untuk penelusuran singkat; jangan menumpuk selamanya.
    await db
      .prepare("DELETE FROM notification_ingest_events WHERE user_id = ? AND status = 'ignored_non_tx' AND received_at < ?")
      .bind(device.user_id, now - 30 * 24 * 3600_000)
      .run();
    return json({ ok: true, server_time: now, label: device.label, providers: await deviceConfig(db, device.user_id) });
  }

  // Checklist aplikasi di HP: nyalakan / matikan aplikasi, atau tambahkan aplikasi terpasang yang belum ada di daftar.
  if (path === '/api/v1/ingest/rule') {
    const rules = await loadRules(db, device.user_id);
    const packageName = str(body.package_name, 120).trim();
    const enabled = body.enabled !== false;
    let rule = rules.find((r) => r.providerKey === body.provider_key);
    if (!rule) {
      if (!isValidPackageName(packageName)) throw new ApiError(400, 'BAD_PACKAGE', 'package_name tidak valid.');
      rule = ruleForPackage(rules, packageName);
    }
    if (rule) {
      const builtin = providerByKey(rule.providerKey);
      await saveRule(db, device.user_id, { ...rule, packages: rule.packages.filter((x) => !builtin?.packages.includes(x)), enabled }, now);
    } else {
      if (rules.length >= MAX_RULES) throw new ApiError(400, 'TOO_MANY_RULES', 'Daftar aplikasi sudah penuh. Hapus yang tidak dipakai dari web.');
      await saveRule(
        db, device.user_id,
        {
          providerKey: `custom-${packageName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`, displayName: str(body.display_name, 60).trim() || packageName,
          packages: [packageName], enabled, mode: 'review_first', accountId: null, categoryId: null,
        },
        now,
      );
    }
    return json({ ok: true, providers: await deviceConfig(db, device.user_id) });
  }

  if (path === '/api/v1/ingest/notification') {
    const packageName = str(body.package_name, 120);
    const text = str(body.body, 4000);
    const title = str(body.title, 300);
    if (!isValidPackageName(packageName)) throw new ApiError(400, 'BAD_PACKAGE', 'package_name tidak valid.');
    if (!text && !title) throw new ApiError(400, 'EMPTY', 'Isi notifikasi kosong.');

    if (body.dry_run === true) {
      const rule = ruleForPackage(await loadRules(db, device.user_id), packageName);
      const p = parseNotification({ packageName, providerKey: rule?.providerKey, title, body: text });
      return json({ ok: true, dry_run: true, status: p.verdict, message: p.message, direction: p.direction, amount: p.amount });
    }

    const posted = Number(body.posted_at);
    if (!Number.isFinite(posted) || posted <= 0) throw new ApiError(400, 'BAD_TIME', 'posted_at tidak valid.');
    if (now - posted > MAX_AGE_MS) return json({ ok: true, stored: false, status: 'rejected', reason: 'too_old', message: 'Notifikasi lebih dari 7 hari.' });
    const tz = Number(body.tz_offset_min);
    const result = await ingestNotification(
      db, owner,
      {
        deviceId: device.device_id, packageName, notifKey: str(body.notif_key, 300) || 'no-key', title, body: text,
        postedAt: Math.min(Math.trunc(posted), now + REPLAY_WINDOW_MS),
        tzOffsetMin: Number.isInteger(tz) && Math.abs(tz) <= 14 * 60 ? tz : 420,
      },
      now,
    );
    await db.prepare('UPDATE notification_devices SET last_event_at = ? WHERE device_id = ?').bind(now, device.device_id).run();
    return json({ ok: true, ...result });
  }
  throw new ApiError(404, 'NOT_FOUND', 'Endpoint tidak ditemukan.');
}

/* ==================== SISI WEB ==================== */

const publicDevice = (d: DeviceRow, now: number) => ({
  deviceId: d.device_id, label: d.label, enabled: d.enabled === 1,
  online: d.enabled === 1 && d.last_heartbeat_at !== null && now - d.last_heartbeat_at < ONLINE_WINDOW_MS,
  lastHeartbeatAt: d.last_heartbeat_at, lastEventAt: d.last_event_at, batteryLevel: d.battery_level,
  charging: d.charging === null ? null : d.charging === 1, appVersion: d.app_version, createdAt: d.created_at,
});

const publicEvent = (e: EventRow) => ({
  id: e.event_id, seq: e.seq, deviceId: e.device_id, packageName: e.package_name, provider: e.provider_family, title: e.title, body: e.body_sanitized,
  postedAt: e.posted_at, receivedAt: e.received_at, direction: e.parsed_direction, amount: e.parsed_amount, fee: e.parsed_fee,
  counterparty: e.parsed_counterparty, refId: e.parsed_ref_id, kind: e.parsed_kind, confidence: e.confidence, status: e.status,
  workspaceId:e.workspace_id,reason: e.reason, accountId: e.account_id, categoryId: e.category_id, transactionId: e.linked_transaction_id,
  duplicateOf: e.duplicate_of_event_id, transferPeerId: e.transfer_peer_event_id, resolution: e.resolution,
});

/** Ringkasan ringan untuk lonceng di bilah atas & deteksi transaksi baru. */
export async function autoNotifMeta(db: D1Database, owner: Owner) {
  const [ops, review] = await Promise.all([
    db.prepare('SELECT MAX(seq) AS seq FROM auto_transaction_ops WHERE vault_id = ? AND COALESCE(actor_id,vault_id) = ?').bind(owner.vaultId,owner.userId).first<{ seq: number | null }>(),
    db.prepare("SELECT COUNT(*) AS n FROM notification_ingest_events WHERE user_id = ? AND vault_id = ? AND status = 'needs_review'").bind(owner.userId,owner.vaultId).first<{ n: number }>(),
  ]);
  return { feedSeq: ops?.seq ?? 0, reviewCount: review?.n ?? 0 };
}

const LISTS: Record<string, EventStatus[]> = {
  review: ['needs_review'],
  duplicates: ['duplicate_suppressed'],
  posted: ['auto_posted', 'transfer_matched'],
  ignored: ['ignored_non_tx', 'rejected'],
  all: ['auto_posted', 'needs_review', 'duplicate_suppressed', 'transfer_matched', 'ignored_non_tx', 'rejected'],
};

export async function handleNotifications(request: Request, db: D1Database, path: string, owner: Owner, now = Date.now()): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method;
  const parts = path.slice('/api/v1/notifications/'.length).split('/').map(decodeURIComponent);
  const [area, id, action] = parts;

  if (area === 'overview' && method === 'GET') {
    const [devices, rules, meta, counts] = await Promise.all([
      db.prepare('SELECT * FROM notification_devices WHERE user_id = ? ORDER BY created_at').bind(owner.userId).all<DeviceRow>(),
      loadRules(db, owner.userId),
      autoNotifMeta(db, owner),
      db.prepare('SELECT status, COUNT(*) AS n FROM notification_ingest_events WHERE user_id = ? AND vault_id = ? GROUP BY status').bind(owner.userId,owner.vaultId).all<{ status: EventStatus; n: number }>(),
    ]);
    return json({
      devices: devices.results.map((d) => publicDevice(d, now)), rules, ...meta,
      counts: Object.fromEntries(counts.results.map((c) => [c.status, c.n])),
    });
  }

  if (area === 'feed' && method === 'GET') {
    const after = Math.max(0, Number(url.searchParams.get('after')) || 0);
    const { results } = await db
      .prepare('SELECT seq, op, transaction_id, payload_json FROM auto_transaction_ops WHERE vault_id = ? AND COALESCE(actor_id,vault_id) = ? AND seq > ? ORDER BY seq LIMIT 500')
      .bind(owner.vaultId, owner.userId, after)
      .all<{ seq: number; op: string; transaction_id: string; payload_json: string }>();
    return json({
      vaultId:owner.vaultId,
      ops: results.map((r) => ({ seq: r.seq, op: r.op, txId: r.transaction_id, payload: JSON.parse(r.payload_json) as unknown })),
      more: results.length === 500,
      ...(await autoNotifMeta(db, owner)),
    });
  }

  if (area === 'devices') {
    if (!id && method === 'POST') {
      const body = await readJson<{ label?: string }>(request, MAX_BODY);
      const count = await db.prepare('SELECT COUNT(*) AS n FROM notification_devices WHERE user_id = ?').bind(owner.userId).first<{ n: number }>();
      if ((count?.n ?? 0) >= 10) throw new ApiError(400, 'TOO_MANY_DEVICES', 'Maksimal 10 HP per akun. Hapus yang tidak dipakai dulu.');
      const deviceId = `hp-${randomHex(6)}`;
      const secret = randomHex(32);
      await db
        .prepare('INSERT INTO notification_devices (device_id, user_id, label, hmac_secret, enabled, created_at) VALUES (?, ?, ?, ?, 1, ?)')
        .bind(deviceId, owner.userId, str(body.label, 60).trim() || 'HP Android', secret, now)
        .run();
      // Secret hanya dikirim di sini dan saat dibuat ulang; tidak pernah muncul di daftar perangkat.
      return json({ deviceId, secret }, 201);
    }
    const device = await db.prepare('SELECT * FROM notification_devices WHERE device_id = ? AND user_id = ?').bind(id ?? '', owner.userId).first<DeviceRow>();
    if (!device) throw new ApiError(404, 'NOT_FOUND', 'HP tidak ditemukan.');
    if (method === 'DELETE') {
      await db.prepare('DELETE FROM notification_devices WHERE device_id = ? AND user_id = ?').bind(device.device_id, owner.userId).run();
      return json({ ok: true });
    }
    if (action === 'secret' && method === 'POST') {
      const secret = randomHex(32);
      await db.prepare('UPDATE notification_devices SET hmac_secret = ? WHERE device_id = ? AND user_id = ?').bind(secret, device.device_id, owner.userId).run();
      return json({ deviceId: device.device_id, secret });
    }
    if (!action && method === 'PATCH') {
      const body = await readJson<{ label?: string; enabled?: boolean }>(request, MAX_BODY);
      await db
        .prepare('UPDATE notification_devices SET label = ?, enabled = ? WHERE device_id = ? AND user_id = ?')
        .bind(str(body.label, 60).trim() || device.label, typeof body.enabled === 'boolean' ? Number(body.enabled) : device.enabled, device.device_id, owner.userId)
        .run();
      return json({ ok: true });
    }
  }

  if (area === 'rules' && id && method === 'PUT') {
    if (!/^[a-z0-9_-]{2,40}$/.test(id)) throw new ApiError(400, 'BAD_KEY', 'Kunci aplikasi tidak valid.');
    const body = await readJson<{
      displayName?: string; packages?: string[]; enabled?: boolean; mode?: string; accountId?: string | null; categoryId?: string | null;
    }>(request, MAX_BODY);
    const builtin = providerByKey(id);
    const packages = [...new Set((Array.isArray(body.packages) ? body.packages : []).map((x) => String(x).trim()))].filter(Boolean);
    const bad = packages.find((x) => !isValidPackageName(x));
    if (bad) throw new ApiError(400, 'BAD_PACKAGE', `"${bad.slice(0, 60)}" bukan package ID Android yang valid (contoh: id.co.bank.app).`);
    if (packages.length > 12) throw new ApiError(400, 'TOO_MANY_PACKAGES', 'Maksimal 12 package ID per aplikasi.');
    const custom = packages.filter((x) => !builtin?.packages.includes(x));
    if (!builtin && custom.length === 0) throw new ApiError(400, 'NEED_PACKAGE', 'Isi package ID aplikasinya.');
    const existing = await loadRules(db, owner.userId);
    if (!existing.some((r) => r.providerKey === id) && existing.length >= MAX_RULES) throw new ApiError(400, 'TOO_MANY_RULES', `Maksimal ${MAX_RULES} aplikasi.`);
    await saveRule(
      db, owner.userId,
      {
        providerKey: id, displayName: str(body.displayName, 60).trim() || builtin?.name || id, packages: custom, enabled: body.enabled !== false,
        mode: builtin && body.mode !== 'review_first' ? 'auto_post' : 'review_first',
        accountId: str(body.accountId, 80) || null, categoryId: str(body.categoryId, 80) || null,
      },
      now,
    );
    return json({ ok: true, rules: await loadRules(db, owner.userId) });
  }
  if (area === 'rules' && id && method === 'DELETE') {
    await db.prepare('DELETE FROM notification_rules WHERE user_id = ? AND provider_key = ?').bind(owner.userId, id).run();
    return json({ ok: true, rules: await loadRules(db, owner.userId) });
  }

  if (area === 'events' && !id && method === 'GET') {
    const statuses = LISTS[url.searchParams.get('list') ?? 'all'] ?? LISTS.all;
    const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
    const { results } = await db
      .prepare(
        `SELECT * FROM notification_ingest_events
         WHERE user_id = ? AND vault_id = ? AND status IN (${statuses.map(() => '?').join(', ')}) AND seq < ? ORDER BY seq DESC LIMIT 50`,
      )
      .bind(owner.userId,owner.vaultId, ...statuses, before)
      .all<EventRow>();
    return json({ events: results.map(publicEvent), more: results.length === 50 });
  }
  if (area === 'events' && id && action && method === 'POST') {
    const ev = await getEvent(db, id, owner.userId);
    if (!ev) throw new ApiError(404, 'NOT_FOUND', 'Notifikasi tidak ditemukan.');
    if(ev.vault_id!==owner.vaultId)throw new ApiError(409,'VAULT_CHANGED','Kembali ke ruang asal notifikasi.');
    switch (action) {
      case 'approve':
      case 'separate': {
        const patch = action==='approve'?await readJson<PostOverrides>(request,MAX_BODY):{};
        const row=await db.prepare('SELECT data_json FROM vaults WHERE id=?').bind(owner.vaultId).first<{data_json:string}>();
        const raw=JSON.parse(row?.data_json??'{}') as Snapshot;
        const data=owner.vaultId===owner.userId?raw:partnerView(raw);
        if(data.space||data.spaces){
          const id=patch.workspaceId??ev.workspace_id;
          const target=books(unpack(data,[])).find(book=>book.id===id);
          const card=patch.accountId===undefined?ev.account_id:patch.accountId;
          if(!target||target.archived||(card&&!target.cards?.some(c=>c.id===card))){
            if(action==='separate'){
              await db.prepare("UPDATE notification_ingest_events SET status='needs_review',reason='ambiguous_workspace' WHERE event_id=? AND status='duplicate_suppressed'").bind(ev.event_id).run();
              break;
            }
            throw new ApiError(400,'WORKSPACE_REQUIRED','Pilih ruang dan rekening yang sesuai.');
          }
        }
        await postEvent(db,ev,patch,action==='approve'?'approved':'separate',now);
        break;
      }
      case 'dismiss':
        await dismissEvent(db, ev, now);
        break;
      case 'merge':
        await acceptTransfer(db, ev, now);
        break;
      case 'keep-separate':
        await declineTransfer(db, ev, now);
        break;
      case 'split':
        await splitTransfer(db, ev, now);
        break;
      default:
        throw new ApiError(404, 'NOT_FOUND', 'Tindakan tidak dikenal.');
    }
    const after = await getEvent(db, id, owner.userId);
    return json({ ok: true, event: after && publicEvent(after), ...(await autoNotifMeta(db, owner)) });
  }

  if (area === 'simulate' && method === 'POST') {
    const body = await readJson<{ items?: { packageName?: string; title?: string; body?: string; offsetMs?: number }[] }>(request, 64 * 1024);
    const items = (body.items ?? []).slice(0, 10);
    if (items.length === 0) throw new ApiError(400, 'EMPTY', 'Isi teks notifikasinya dulu.');
    const run = randomHex(6);
    const results = [];
    for (const [i, it] of items.entries()) {
      const packageName = str(it.packageName, 120);
      if (!isValidPackageName(packageName)) throw new ApiError(400, 'BAD_PACKAGE', 'Package ID tidak valid.');
      results.push(
        await ingestNotification(
          db, owner,
          {
            deviceId: 'simulator', packageName, notifKey: `sim-${run}-${i}`, title: str(it.title, 300), body: str(it.body, 4000),
            postedAt: now + Math.min(600_000, Math.max(0, Number(it.offsetMs) || 0)), tzOffsetMin: 420,
          },
          now,
        ),
      );
    }
    return json({ ok: true, results });
  }

  throw new ApiError(404, 'NOT_FOUND', 'Endpoint tidak ditemukan.');
}
