/**
 * Keputusan akhir untuk setiap notifikasi: catat, tinjau, atau blokir duplikat,
 * serta pencocokan transfer antar dompet sendiri.
 *
 * Fungsi-fungsi ini murni. API menjalankannya di atas baris D1, simulator web di atas array,
 * dan unit test memakai keduanya, sehingga tidak ada dua versi logika.
 */
import type { Direction, ParsedNotification, TxKind } from './parser.ts';

export type EventStatus =
  | 'received' // sementara: sudah tersimpan, keputusan belum ditulis
  | 'auto_posted'
  | 'needs_review'
  | 'duplicate_suppressed'
  | 'transfer_matched'
  | 'ignored_non_tx'
  | 'rejected';

export type RuleMode = 'auto_post' | 'review_first';

/** Jendela anti-ganda semantik (detik). */
export const DUPLICATE_WINDOW_S = 120;
/** Notifikasi ulangan dengan nomor referensi yang sama tetap duplikat walau terlambat. */
export const SAME_REF_WINDOW_S = 7 * 24 * 3600;
/** Jendela pencocokan transfer antar dompet sendiri (detik). */
export const TRANSFER_WINDOW_S = 180;
/** Biaya admin transfer yang lazim. */
export const ADMIN_FEES = [0, 1000, 2500, 6500];

export interface EngineEvent {
  id: string;
  /** Urutan masuk. Duplikat hanya dinilai terhadap event yang masuk lebih dulu. */
  seq: number;
  family: string;
  direction: Direction | null;
  amount: number | null;
  fee: number;
  refId: string | null;
  kind: TxKind;
  mentions: string[];
  /** Akun/dompet tujuan menurut aturan (bila sudah dipetakan). */
  accountId: string | null;
  /** Waktu notifikasi muncul di HP, detik epoch. */
  postedAt: number;
  status: EventStatus;
}

const LIVE: ReadonlySet<EventStatus> = new Set(['received', 'auto_posted', 'needs_review', 'transfer_matched']);

const refsDiffer = (a: string | null, b: string | null) => a !== null && b !== null && a !== b;

export function isSemanticDuplicate(earlier: EngineEvent, later: EngineEvent): boolean {
  if (earlier.id === later.id || earlier.family !== later.family) return false;
  if (!later.direction || later.amount === null) return false;
  if (earlier.direction !== later.direction || earlier.amount !== later.amount) return false;
  if (earlier.accountId && later.accountId && earlier.accountId !== later.accountId && !later.refId) return false;
  if (refsDiffer(earlier.refId, later.refId)) return false;
  const gap = Math.abs(later.postedAt - earlier.postedAt);
  if (gap <= DUPLICATE_WINDOW_S) return true;
  return later.refId !== null && earlier.refId === later.refId && gap <= SAME_REF_WINDOW_S;
}

/** Event asli yang diduplikasi oleh `ev`, atau null. Event yang sudah diblokir tidak bisa menjadi "asli". */
export function findDuplicateOf(ev: EngineEvent, known: EngineEvent[]): EngineEvent | null {
  const earlier = known.filter((k) => k.seq < ev.seq && LIVE.has(k.status)).sort((a, b) => a.seq - b.seq);
  const canonical: EngineEvent[] = [];
  for (const k of earlier) {
    // Event "received" sedang diproses permintaan lain secara bersamaan: nilai dulu apakah ia sendiri duplikat.
    if (k.status === 'received' && canonical.some((c) => isSemanticDuplicate(c, k))) continue;
    canonical.push(k);
  }
  return canonical.find((c) => isSemanticDuplicate(c, ev)) ?? null;
}

export interface TransferMatch {
  expense: EngineEvent;
  income: EngineEvent;
  /** Selisih = biaya admin yang tetap dihitung sebagai pengeluaran. */
  fee: number;
  /** strong: boleh digabung otomatis. weak: hanya ditawarkan ke pengguna. */
  strength: 'strong' | 'weak';
}

export function matchTransfer(a: EngineEvent, b: EngineEvent): TransferMatch | null {
  if (!a.direction || !b.direction || a.direction === b.direction) return null;
  if (a.amount === null || b.amount === null) return null;
  const expense = a.direction === 'expense' ? a : b;
  const income = a.direction === 'expense' ? b : a;
  // Harus dua dompet yang berbeda milik pengguna.
  if (expense.family === income.family) return null;
  if (expense.accountId && expense.accountId === income.accountId) return null;
  if (Math.abs(a.postedAt - b.postedAt) > TRANSFER_WINDOW_S) return null;

  const out = expense.amount! + expense.fee;
  const fee = out - income.amount!;
  if (!ADMIN_FEES.includes(fee)) return null;

  // Pembelian yang kebetulan bernominal sama dengan uang masuk bukan transfer: jangan digabung otomatis.
  const namesEachOther = expense.mentions.includes(income.family) || income.mentions.includes(expense.family);
  const outIsTransfer = expense.kind === 'transfer' || expense.kind === 'topup';
  const inIsTransfer = income.kind === 'transfer' || income.kind === 'topup';
  if (income.kind === 'salary' || income.kind === 'refund' || expense.kind === 'withdraw') {
    return namesEachOther ? { expense, income, fee, strength: 'weak' } : null;
  }
  const strength = (outIsTransfer && inIsTransfer) || (namesEachOther && (outIsTransfer || inIsTransfer)) ? 'strong' : 'weak';
  return { expense, income, fee, strength };
}

/** Pasangan transfer terbaik: yang kuat dulu, lalu yang waktunya paling dekat. */
export function findTransferMatch(ev: EngineEvent, known: EngineEvent[]): TransferMatch | null {
  const matches = known
    .filter((k) => k.id !== ev.id && k.status === 'auto_posted')
    .map((k) => ({ k, m: matchTransfer(ev, k) }))
    .filter((x): x is { k: EngineEvent; m: TransferMatch } => x.m !== null);
  matches.sort(
    (x, y) =>
      Number(y.m.strength === 'strong') - Number(x.m.strength === 'strong') ||
      Math.abs(x.k.postedAt - ev.postedAt) - Math.abs(y.k.postedAt - ev.postedAt),
  );
  return matches[0]?.m ?? null;
}

export interface Decision {
  status: Exclude<EventStatus, 'received' | 'transfer_matched'>;
  reason: string;
  message: string;
  duplicateOf: string | null;
}

/** Status akhir sebuah event sebelum pencocokan transfer. */
export function decide(
  parsed: Pick<ParsedNotification, 'verdict' | 'reason' | 'message'>,
  ev: EngineEvent,
  known: EngineEvent[],
  mode: RuleMode,
): Decision {
  if (parsed.verdict === 'sensitive') return { status: 'rejected', reason: 'sensitive', message: parsed.message, duplicateOf: null };
  if (parsed.verdict === 'ignored') return { status: 'ignored_non_tx', reason: parsed.reason, message: parsed.message, duplicateOf: null };

  const dup = findDuplicateOf(ev, known);
  if (dup) {
    return {
      status: 'duplicate_suppressed', reason: 'semantic_duplicate',
      message: 'Nominal, arah, dan aplikasinya sama dengan notifikasi sebelumnya. Tidak dicatat dua kali.',
      duplicateOf: dup.id,
    };
  }
  if (parsed.verdict === 'review') return { status: 'needs_review', reason: parsed.reason, message: parsed.message, duplicateOf: null };
  if (mode === 'review_first') {
    return { status: 'needs_review', reason: 'review_first', message: 'Aplikasi ini diatur untuk ditinjau dulu.', duplicateOf: null };
  }
  return { status: 'auto_posted', reason: 'recognized', message: 'Tercatat otomatis.', duplicateOf: null };
}

/* ==================== SIMULATOR (tanpa menyimpan apa pun) ==================== */

export interface SimStep {
  event: EngineEvent;
  parsed: ParsedNotification;
  decision: Decision;
  /** id event pasangan bila dikenali sebagai transfer antar dompet. */
  transferWith: string | null;
  transferStrength: 'strong' | 'weak' | null;
}

export function simulate(
  inputs: { parsed: ParsedNotification; postedAt: number; mode?: RuleMode; accountId?: string | null }[],
): SimStep[] {
  const known: EngineEvent[] = [];
  const steps: SimStep[] = [];
  inputs.forEach((inp, i) => {
    const p = inp.parsed;
    const event: EngineEvent = {
      id: `sim-${i + 1}`, seq: i + 1, family: p.family, direction: p.direction, amount: p.amount, fee: p.fee,
      refId: p.refId, kind: p.kind, mentions: p.mentions, accountId: inp.accountId ?? null, postedAt: inp.postedAt, status: 'received',
    };
    const decision = decide(p, event, known, inp.mode ?? 'auto_post');
    event.status = decision.status;
    let transferWith: string | null = null;
    let transferStrength: SimStep['transferStrength'] = null;
    if (decision.status === 'auto_posted') {
      const m = findTransferMatch(event, known);
      if (m) {
        const other = m.expense.id === event.id ? m.income : m.expense;
        transferWith = other.id;
        transferStrength = m.strength;
        if (m.strength === 'strong') {
          event.status = 'transfer_matched';
          other.status = 'transfer_matched';
          const prev = steps.find((s) => s.event.id === other.id);
          if (prev) { prev.transferWith = event.id; prev.transferStrength = 'strong'; }
        }
      }
    }
    known.push(event);
    steps.push({ event, parsed: p, decision, transferWith, transferStrength });
  });
  return steps;
}
