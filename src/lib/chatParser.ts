import { dateKey, formatMoney, monthKey, pad, todayKey } from './format';
import { guessCategoryId, matchCardId } from './receiptParser';
import { cardBalance, isCreditLike, netWorth, uid, useStore } from './store';
import type { Card, Category, TxType } from './types';

export interface ChatTxDraft {
  id: string;
  type: TxType;
  amount: number;
  note: string;
  date: string;
  categoryId: string;
  cardId: string | null;
  paymentHint: string;
  savedTxId?: string;
}

export interface ChatParseOutcome {
  kind: 'transactions' | 'summary' | 'help' | 'unknown';
  reply: string;
  drafts: ChatTxDraft[];
}

/* ---------------- Natural Language Amount Parser ---------------- */

const SLANG_AMOUNTS: [RegExp, number][] = [
  [/\bsetengah\s+juta\b/i, 500_000],
  [/\bsejuta\b/i, 1_000_000],
  [/\bseceng\b/i, 1_000],
  [/\bgoceng\b/i, 5_000],
  [/\bceban\b/i, 10_000],
  [/\bnoban\b/i, 20_000],
  [/\bgocap\b/i, 50_000],
  [/\bcepek\b/i, 100_000],
];

interface AmountMatch {
  value: number;
  raw: string;
  index: number;
}

function findAmountInClause(clause: string): AmountMatch | null {
  // 1. Slang words
  for (const [re, value] of SLANG_AMOUNTS) {
    const m = clause.match(re);
    if (m && m.index !== undefined) return { value, raw: m[0], index: m.index };
  }

  // 2. Suffixed multipliers: 28rb, 28 ribu, 28k, 1.5jt, 1,5 juta, 2m, 120 rebu
  const multRe = /(?:rp\.?\s*)?(\d+(?:[.,]\d{1,3})?)\s*(rb|ribu|rebu|k|jt|juta|m|mio|jutaan)\b/i;
  const m1 = clause.match(multRe);
  if (m1 && m1.index !== undefined) {
    const numStr = m1[1].replace(',', '.');
    const unit = m1[2].toLowerCase();
    const base = Number(numStr);
    if (Number.isFinite(base) && base > 0) {
      const mul = unit === 'jt' || unit === 'juta' || unit === 'jutaan' || unit === 'm' || unit === 'mio' ? 1_000_000 : 1_000;
      return { value: Math.round(base * mul), raw: m1[0], index: m1.index };
    }
  }

  // 3. Explicit currency prefix: Rp 45.000, IDR 120000
  const rpRe = /(?:rp|idr)\s*\.?\s*(\d{1,3}(?:[.,]\d{3})+|\d{3,10})/i;
  const m2 = clause.match(rpRe);
  if (m2 && m2.index !== undefined) {
    const val = Number(m2[1].replace(/[^\d]/g, ''));
    if (val > 0) return { value: val, raw: m2[0], index: m2.index };
  }

  // 4. Thousand-formatted numbers: 45.000 or 1,250,000
  const sepRe = /\b(\d{1,3}(?:[.,]\d{3})+)\b/;
  const m3 = clause.match(sepRe);
  if (m3 && m3.index !== undefined) {
    const val = Number(m3[1].replace(/[^\d]/g, ''));
    if (val >= 500) return { value: val, raw: m3[0], index: m3.index };
  }

  // 5. Plain 4-9 digit number (avoid dates like 2026)
  const plainRe = /\b(\d{4,9})\b/g;
  for (const m4 of clause.matchAll(plainRe)) {
    const val = Number(m4[1]);
    if (val >= 1000 && !(val >= 2020 && val <= 2035) && m4.index !== undefined) {
      return { value: val, raw: m4[0], index: m4.index };
    }
  }

  return null;
}

/* ---------------- Natural Language Date Parser ---------------- */

const MONTHS_SHORT: Record<string, number> = {
  jan: 1, januari: 1, feb: 2, februari: 2, mar: 3, maret: 3, apr: 4, april: 4,
  mei: 5, may: 5, jun: 6, juni: 6, jul: 7, juli: 7, agu: 8, ags: 8, agustus: 8, aug: 8,
  sep: 9, september: 9, okt: 10, oktober: 10, oct: 10, nov: 11, november: 11, des: 12, desember: 12, dec: 12,
};

function extractDateFromText(text: string): { date: string; matchedText: string } {
  const now = new Date();
  const shiftDays = (delta: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + delta);
    return dateKey(d);
  };

  let m = text.match(/\b(\d+)\s+hari\s+(?:yang\s+)?lalu\b/i);
  if (m) return { date: shiftDays(-Math.min(60, Number(m[1]))), matchedText: m[0] };

  m = text.match(/\b(kemarin\s+lusa)\b/i);
  if (m) return { date: shiftDays(-2), matchedText: m[0] };

  m = text.match(/\b(kemarin|kemaren|yesterday)\b/i);
  if (m) return { date: shiftDays(-1), matchedText: m[0] };

  m = text.match(/\b(besok|tomorrow)\b/i);
  if (m) return { date: shiftDays(1), matchedText: m[0] };

  m = text.match(/\b(lusa)\b/i);
  if (m) return { date: shiftDays(2), matchedText: m[0] };

  m = text.match(/\b(hari\s+ini|tadi|barusan|barusaja|today)\b/i);
  if (m) return { date: todayKey(), matchedText: m[0] };

  // Explicit DD/MM or DD/MM/YYYY
  m = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = m[3] ? Number(m[3]) : now.getFullYear();
    if (y < 100) y += 2000;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return { date: `${y}-${pad(mo)}-${pad(d)}`, matchedText: m[0] };
    }
  }

  // "5 Mei" / "tanggal 5 Mei"
  m = text.match(/\b(?:tanggal\s+|tgl\s+)?(\d{1,2})\s+(jan|januari|feb|februari|mar|maret|apr|april|mei|may|jun|juni|jul|juli|agu|ags|agustus|aug|sep|september|okt|oktober|oct|nov|november|des|desember|dec)\b/i);
  if (m) {
    const d = Number(m[1]);
    const mo = MONTHS_SHORT[m[2].toLowerCase()];
    if (mo && d >= 1 && d <= 31) {
      return { date: `${now.getFullYear()}-${pad(mo)}-${pad(d)}`, matchedText: m[0] };
    }
  }

  // "tanggal 12" / "tgl 12"
  m = text.match(/\b(?:tanggal|tgl)\s+(\d{1,2})\b/i);
  if (m) {
    const d = Number(m[1]);
    if (d >= 1 && d <= 31) {
      return { date: `${monthKey(now)}-${pad(d)}`, matchedText: m[0] };
    }
  }

  return { date: todayKey(), matchedText: '' };
}

/* ---------------- Intent & Multi-Clause Splitter ---------------- */

const INCOME_RE =
  /\b(gaji|gajian|bonus|thr|dapat|dapet|terima|diterima|masuk|pemasukan|income|dibayar|bayaran|jual|jualan|terjual|profit|cuan|dividen|cashback|refund|reimburse\s*cair|transfer\s*masuk|freelance\s*masuk|klien\s*bayar|omzet|omset|salary|received|credited)\b/i;

const EXPENSE_RE =
  /\b(beli|bayar|makan|minum|ngopi|kopi|jajan|belanja|isi|topup|parkir|bensin|naik|pesan|order|langganan|sewa|tagihan|cicilan|keluar|pengeluaran|habis|buat|untuk|kirim|transfer\s*ke|spent|bought|paid)\b/i;

function splitClauses(input: string): string[] {
  // Split by newlines, semicolons, or commas/conjunctions when BOTH sides contain amounts
  const rawLines = input
    .split(/\r?\n|;/)
    .map((s) => s.trim())
    .filter(Boolean);

  const result: string[] = [];
  for (const line of rawLines) {
    // Protect thousand commas like "45,000" before splitting on ", "
    const protectedLine = line.replace(/(\d),(\d{3})\b/g, '$1.$2');
    const parts = protectedLine
      .split(/\s*,\s*|\s+(?:terus|lalu|trus|sama|plus|\+)\s+/i)
      .map((p) => p.trim())
      .filter(Boolean);

    if (parts.length > 1 && parts.filter((p) => findAmountInClause(p)).length >= 2) {
      // Merge any trailing modifier-only fragment (e.g. "pakai BCA") onto previous clause
      for (const p of parts) {
        if (!findAmountInClause(p) && result.length > 0) {
          result[result.length - 1] += ` ${p}`;
        } else {
          result.push(p);
        }
      }
    } else {
      // Check "dan" split only if both halves contain an amount
      const andParts = protectedLine.split(/\s+dan\s+/i).map((p) => p.trim()).filter(Boolean);
      if (andParts.length > 1 && andParts.every((p) => findAmountInClause(p))) {
        result.push(...andParts);
      } else {
        result.push(protectedLine);
      }
    }
  }
  return result;
}

function cleanNoteFromClause(clause: string, amountRaw: string, dateRaw: string, cards: Card[]): string {
  let note = clause;
  if (amountRaw) note = note.replace(amountRaw, ' ');
  if (dateRaw) note = note.replace(dateRaw, ' ');

  // Remove payment method phrase like "pakai BCA", "via QRIS", "dari GoPay", "ke Mandiri"
  note = note.replace(/\b(?:pakai|pake|via|lewat|dengan|dgn|menggunakan|ke|dari|di\s+kartu)\s+(?:kartu\s+|rekening\s+|akun\s+|bank\s+)?(?:qris|tunai|cash|debit|kredit|credit|gopay|ovo|dana|shopeepay|bca|mandiri|bri|bni|cimb|uob|dbs|amex|visa|mastercard|jenius|jago|[a-z0-9]{2,15}(?:\s+[a-z0-9]{2,15})?)?(?=$|\s*,|\s*$)/gi, (match) => {
    const lower = match.toLowerCase();
    const mentionsPayment =
      /\b(qris|tunai|cash|debit|kredit|credit|gopay|ovo|dana|shopeepay|bca|mandiri|bri|bni|cimb|uob|dbs|amex|visa|mastercard|jenius|jago)\b/i.test(lower) ||
      cards.some((c) => lower.includes(c.bank.toLowerCase()) || (c.name && lower.includes(c.name.toLowerCase())));
    return mentionsPayment ? ' ' : match;
  });

  // Remove leading filler verbs lightly while preserving meaning
  note = note
    .replace(/^\s*(?:aku|saya|gue|gw|barusan|tadi|baru\s+aja|sudah|udah|abis|habis)\s+/gi, '')
    .replace(/^\s*(?:catat|catatin|tambah|masukin|masukkan|input)\s+/gi, '')
    .replace(/\b(?:sebesar|senilai|seharga|harga|total|rp\.?)\b/gi, ' ')
    .replace(/[-:,]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!note) return 'Transaksi via Chat';
  return note.charAt(0).toUpperCase() + note.slice(1);
}

/* ---------------- Main Chat Message Parser ---------------- */

export function parseChatMessage(
  input: string,
  categories: Category[],
  cards: Card[],
): ChatParseOutcome {
  const trimmed = input.trim();
  if (!trimmed) {
    return { kind: 'help', reply: 'Ketik transaksi yang mau dicatat, misalnya: "Ngopi 28rb pakai QRIS".', drafts: [] };
  }

  // 1. Check if user is asking for live financial summary
  if (
    /^(?:ringkasan|summary|laporan|cek\s+saldo|saldo|pengeluaran\s+bulan\s+ini|total\s+pengeluaran|budget|anggaran|berapa\s+pengeluaran|kekayaan|net\s*worth)/i.test(trimmed) &&
    !findAmountInClause(trimmed)
  ) {
    const s = useStore.getState();
    const curMonth = monthKey(new Date());
    const monthTxs = s.transactions.filter((t) => t.date.startsWith(curMonth) && !t.pending && !t.exclude);
    const spent = monthTxs.filter((t) => t.type === 'expense').reduce((a, t) => a + t.amount + (t.adminFee || 0) - (t.reimbursed || 0), 0);
    const inc = monthTxs.filter((t) => t.type === 'income').reduce((a, t) => a + t.amount, 0);
    const surplus = inc - spent;
    const liquidCards = s.cards.filter((c) => !isCreditLike(c)).reduce((a, c) => a + cardBalance(c, s.transactions), 0);
    const nw = netWorth(s);

    return {
      kind: 'summary',
      drafts: [],
      reply:
        `Ringkasan bulan ini (${curMonth}):\n` +
        `• Pemasukan: ${formatMoney(inc)}\n` +
        `• Pengeluaran: ${formatMoney(spent)}\n` +
        `• Arus bersih: ${formatMoney(surplus, { sign: true })}\n` +
        `• Saldo debit & kas: ${formatMoney(liquidCards)}\n` +
        `• Kekayaan bersih: ${formatMoney(nw.total)}\n\n` +
        `Mau langsung catat transaksi baru? Ketik saja nominal & keterangannya!`,
    };
  }

  // 2. Check help command
  if (/^(?:help|bantuan|cara|contoh|halo|hai|hi|hello|\?)$/i.test(trimmed)) {
    return {
      kind: 'help',
      drafts: [],
      reply:
        'Halo! Aku asisten catat keuangan AMC. Kamu bisa langsung chat santai seperti:\n' +
        '• "Ngopi Kenangan 28rb pakai QRIS"\n' +
        '• "Makan siang 45rb, parkir 5rb, es teh 8k"\n' +
        '• "Gajian bulan ini masuk 8.5jt ke BCA"\n' +
        '• "Kemarin beli bensin pertamax 100k"\n' +
        '• Atau klik ikon kamera di bawah untuk scan foto struk langsung di chat!',
    };
  }

  // 3. Extract global date & payment hint from full message as fallback for multi-clause
  const globalDate = extractDateFromText(trimmed);
  const globalCard = matchCardId(trimmed, cards);

  const clauses = splitClauses(trimmed);
  const drafts: ChatTxDraft[] = [];

  for (const clause of clauses) {
    const amt = findAmountInClause(clause);
    if (!amt) continue;

    const clauseDate = extractDateFromText(clause);
    const date = clauseDate.matchedText ? clauseDate.date : globalDate.date;

    const clauseCard = matchCardId(clause, cards);
    const cardId = clauseCard.cardId ?? globalCard.cardId;
    const paymentHint = clauseCard.hint || globalCard.hint;

    const isIncome = INCOME_RE.test(clause) && !/\b(bayar\s+gaji|kasih\s+bonus)\b/i.test(clause);
    const type: TxType = isIncome ? 'income' : 'expense';

    const note = cleanNoteFromClause(clause, amt.raw, clauseDate.matchedText || globalDate.matchedText, cards);
    const categoryId = guessCategoryId(`${clause} ${note}`, type, categories);

    drafts.push({
      id: uid(),
      type,
      amount: amt.value,
      note,
      date,
      categoryId,
      cardId,
      paymentHint,
    });
  }

  if (drafts.length === 0) {
    const seemsTx = EXPENSE_RE.test(trimmed) || INCOME_RE.test(trimmed);
    return {
      kind: 'unknown',
      drafts: [],
      reply: seemsTx
        ? 'Aku belum menemukan nominal angkanya nih. Coba sertakan harga, misalnya "Makan siang 35rb" atau "Gaji masuk 7jt".'
        : 'Hmm, belum terbaca sebagai transaksi. Coba ketik seperti "Beli kopi 25rb", "Bayar listrik 320rb", atau ketik "ringkasan" untuk cek laporan bulan ini.',
    };
  }

  const totalDraft = drafts.reduce((a, d) => a + d.amount, 0);
  const reply =
    drafts.length === 1
      ? `Siap! Aku sudah siapkan rincian ${drafts[0].type === 'income' ? 'pemasukan' : 'pengeluaran'} sebesar ${formatMoney(drafts[0].amount)}. Cek dulu lalu klik Simpan!`
      : `Mantap! Terdeteksi ${drafts.length} transaksi sekaligus (total ${formatMoney(totalDraft)}). Kamu bisa edit cepat atau klik "Simpan Semua"!`;

  return { kind: 'transactions', reply, drafts };
}
