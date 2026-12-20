import { authedFetch, useAuthSync } from './sync';
import { useAutoNotif } from './autoNotif';
import type { EventStatus, RuleMode } from './notif/engine';
import type { Direction, TxKind } from './notif/parser';

export interface PhoneDevice {
  deviceId: string;
  label: string;
  enabled: boolean;
  online: boolean;
  lastHeartbeatAt: number | null;
  lastEventAt: number | null;
  batteryLevel: number | null;
  charging: boolean | null;
  appVersion: string | null;
  createdAt: number;
}

export interface NotifRule {
  providerKey: string;
  displayName: string;
  packages: string[];
  enabled: boolean;
  mode: RuleMode;
  accountId: string | null;
  categoryId: string | null;
}

export interface NotifEvent {
  id: string;
  seq: number;
  deviceId: string;
  packageName: string;
  provider: string;
  title: string;
  body: string;
  /** Waktu notifikasi muncul di HP, epoch ms. */
  postedAt: number;
  direction: Direction | null;
  amount: number | null;
  fee: number;
  counterparty: string | null;
  refId: string | null;
  kind: TxKind;
  status: EventStatus;
  reason: string;
  accountId: string | null;
  categoryId: string | null;
  workspaceId?:string;
  duplicateOf: string | null;
  transferPeerId: string | null;
  resolution: string | null;
}

export interface AutoOverview {
  devices: PhoneDevice[];
  rules: NotifRule[];
  feedSeq: number;
  reviewCount: number;
  counts: Partial<Record<EventStatus, number>>;
}

export interface ServerSimResult {
  stored: boolean;
  status: EventStatus | 'ignored_disabled';
  reason: string;
  message: string;
  eventId: string | null;
  duplicateOf: string | null;
}

export interface ApproveInput {
  workspaceId?:string;
  direction?: Direction;
  amount?: number;
  fee?: number;
  note?: string;
  categoryId?: string | null;
  accountId?: string | null;
  date?: string;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await authedFetch(`/api/v1/notifications/${path}`, { method, cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error('Tidak bisa terhubung ke server. Periksa internet, lalu coba lagi.');
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (res.status === 401) {
    useAuthSync.setState({ sessionExpired: true, status: 'error' });
    throw new Error('Sesi berakhir. Masuk lagi dari Pengaturan › Akun.');
  }
  if (!res.ok) throw new Error(data.error ?? 'Server sedang bermasalah. Coba lagi sebentar.');
  return data;
}

type ActionResult = { ok: true; event: NotifEvent | null; feedSeq: number; reviewCount: number };

/** Setelah tindakan apa pun, terapkan hasilnya ke daftar transaksi lokal. */
async function act(id: string, action: string, body: unknown = {}) {
  const session=useAuthSync.getState();
  if(action==='approve'&&session.dirty)await session.pushNow();
  if(useAuthSync.getState().token!==session.token)throw new Error('Akun berubah. Buka ulang notifikasi.');
  const r = await call<ActionResult>('POST', `events/${encodeURIComponent(id)}/${action}`, body);
  useAutoNotif.setState({ reviewCount: r.reviewCount });
  await useAuthSync.getState().pullAutoFeed();
  return r;
}

export const autoNotifApi = {
  overview: () => call<AutoOverview>('GET', 'overview'),
  events: (list: 'review' | 'duplicates' | 'posted' | 'ignored' | 'all', before?: number) =>
    call<{ events: NotifEvent[]; more: boolean }>('GET', `events?list=${list}${before ? `&before=${before}` : ''}`),
  addDevice: (label: string) => call<{ deviceId: string; secret: string }>('POST', 'devices', { label }),
  renewSecret: (id: string) => call<{ deviceId: string; secret: string }>('POST', `devices/${id}/secret`, {}),
  updateDevice: (id: string, patch: { label?: string; enabled?: boolean }) => call('PATCH', `devices/${id}`, patch),
  removeDevice: (id: string) => call('DELETE', `devices/${id}`),
  saveRule: (r: NotifRule) =>
    call<{ rules: NotifRule[] }>('PUT', `rules/${encodeURIComponent(r.providerKey)}`, {
      displayName: r.displayName, packages: r.packages, enabled: r.enabled, mode: r.mode, accountId: r.accountId, categoryId: r.categoryId,
    }),
  removeRule: (key: string) => call<{ rules: NotifRule[] }>('DELETE', `rules/${encodeURIComponent(key)}`),
  approve: (id: string, o: ApproveInput = {}) => act(id, 'approve', o),
  dismiss: (id: string) => act(id, 'dismiss'),
  separate: (id: string) => act(id, 'separate'),
  merge: (id: string) => act(id, 'merge'),
  keepSeparate: (id: string) => act(id, 'keep-separate'),
  split: (id: string) => act(id, 'split'),
  simulate: async (items: { packageName: string; title: string; body: string; offsetMs: number }[]) => {
    const r = await call<{ results: ServerSimResult[] }>('POST', 'simulate', { items });
    await useAuthSync.getState().pullAutoFeed();
    return r.results;
  },
};

/** Alamat server yang harus dihubungi aplikasi HP. */
export const serverUrl = () => useAuthSync.getState().customApiUrl.trim().replace(/\/+$/, '') || window.location.origin;

export const setupLink = (deviceId: string, secret: string) =>
  `amc-companion://setup?${new URLSearchParams({ url: serverUrl(), id: deviceId, secret }).toString()}`;
