import { pad, todayKey } from './format';
import { uid } from './store';
import type { Card, Category, TxType } from './types';

export interface ReceiptLineItem {
  id: string;
  name: string;
  qty: number;
  unitPrice: number;
  total: number;
}

export interface ParsedReceipt {
  merchant: string;
  date: string;
  type: TxType;
  items: ReceiptLineItem[];
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  categoryId: string;
  cardId: string | null;
  paymentHint: string;
  rawText: string;
  confidence: 'high' | 'medium' | 'low';
}

/* ---------------- Shared Category & Card Matchers ---------------- */

const CATEGORY_RULES: { id: string; words: RegExp }[] = [
  {
    id: 'food',
    words:
      /\b(kopi|coffee|cafe|kafe|starbucks|kenangan|fore|tuku|janji jiwa|mixue|chatime|boba|teh|makan|warteg|padang|bakmi|mie|ramen|sushi|ayam|geprek|sate|soto|bakso|nasgor|nasi|resto|restaurant|warung|solaria|kfc|mcd|mcdonald|burger|pizza|hokben|marugame|breadtalk|bakery|roti|donat|jco|dunkin|snack|jajan|lunch|dinner|breakfast|sarapan|minum|es|jus|bistro|kitchen|grill|steak|dimsum|martabak|seblak|gofood|grabfood|shopeefood)\b/i,
  },
  {
    id: 'groceries',
    words:
      /\b(indomaret|alfamart|alfamidi|lawson|familymart|superindo|hypermart|transmart|carrefour|ranch market|farmers|lottemart|hero|pasar|market|minimarket|mart|sayur|buah|beras|telur|susu|aqua|le minerale|galon|sabun|shampo|detergen|tisu|tissue|indomie|minyak goreng|gula|groceries|supermarket)\b/i,
  },
  {
    id: 'transport',
    words:
      /\b(pertamina|shell|bp|vivo|spbu|bensin|pertamax|pertalite|solar|bbm|fuel|parkir|parking|tol|toll|e-toll|flazz|emoney|brizzi|grab|gojek|goride|gocar|grabcar|grabbike|maxim|bluebird|taksi|taxi|kereta|kai|krl|mrt|lrt|transjakarta|bus|tiket|pesawat|garuda|lion|citilink|airasia|traveloka|tiket\.com|bengkel|servis|oli|cuci motor|cuci mobil|uber)\b/i,
  },
  {
    id: 'bills',
    words:
      /\b(pln|listrik|token|pdam|air|indihome|biznet|firstmedia|myrepublic|telkom|telkomsel|indosat|xl|tri|smartfren|pulsa|paket data|kuota|internet|wifi|bpjs|pajak|pbb|stnk|ipl|kos|kost|kontrakan|sewa|tagihan|asuransi|cicilan|kpr|bill|utility|electric)\b/i,
  },
  {
    id: 'subscription',
    words:
      /\b(netflix|spotify|youtube|apple|icloud|google one|chatgpt|openai|claude|midjourney|canva|adobe|figma|notion|github|microsoft|office|disney|vidio|viu|prime video|langganan|subscription|membership|gym)\b/i,
  },
  {
    id: 'health',
    words:
      /\b(apotek|apotik|kimia farma|k-24|k24|century|guardian|watsons|halodoc|alodokter|dokter|klinik|clinic|rumah sakit|rs|hospital|lab|prodia|obat|vitamin|paracetamol|masker|gigi|dentist|optik|kacamata|medical|pharmacy)\b/i,
  },
  {
    id: 'shopping',
    words:
      /\b(uniqlo|zara|h&m|hm|pull&bear|nike|adidas|converse|erigo|shopee|tokopedia|lazada|blibli|zalora|ikea|ace hardware|azko|informa|miniso|mr diy|gramedia|baju|kaos|celana|sepatu|tas|jaket|parfum|skincare|kosmetik|elektronik|hp|laptop|charger|kabel|earphone|belanja|fashion|mall|store)\b/i,
  },
  {
    id: 'entertainment',
    words:
      /\b(xxi|cgv|cinepolis|bioskop|cinema|nonton|film|konser|tiket konser|steam|playstation|ps5|nintendo|valorant|mobile legends|topup game|karaoke|bowling|billiard|wisata|hotel|staycation|liburan|taman|museum|game)\b/i,
  },
  {
    id: 'education',
    words:
      /\b(buku|book|gramedia|kursus|course|udemy|coursera|les|bimbel|sekolah|kuliah|ukt|spp|seminar|workshop|pelatihan|alat tulis|fotokopi|print)\b/i,
  },
  {
    id: 'salary',
    words: /\b(gaji|gajian|salary|payroll|upah|honor|tunjangan)\b/i,
  },
  {
    id: 'bonus',
    words: /\b(bonus|thr|insentif|hadiah|cashback|reward|komisi|tip|tips)\b/i,
  },
  {
    id: 'business',
    words: /\b(usaha|omzet|omset|penjualan|jualan|klien|client|freelance|proyek|project|invoice|jasa|dividen|profit|cuan|hasil)\b/i,
  },
];

export function guessCategoryId(text: string, type: TxType, categories: Category[]): string {
  const valid = categories.filter((c) => c.kind === type);
  const validIds = new Set(valid.map((c) => c.id));

  for (const rule of CATEGORY_RULES) {
    if (validIds.has(rule.id) && rule.words.test(text)) {
      return rule.id;
    }
  }

  // Also check custom category names created by the user
  const lower = text.toLowerCase();
  for (const c of valid) {
    if (c.name.length >= 3 && lower.includes(c.name.toLowerCase())) {
      return c.id;
    }
  }

  if (type === 'income') {
    return validIds.has('other-inc') ? 'other-inc' : valid[0]?.id ?? '';
  }
  return validIds.has('other-exp') ? 'other-exp' : valid[0]?.id ?? '';
}

export function matchCardId(text: string, cards: Card[]): { cardId: string | null; hint: string } {
  const lower = text.toLowerCase();
  if (/\b(tunai|cash|uang pas|kembalian)\b/i.test(lower) && !/\b(bca|mandiri|bri|bni|qris|debit|kredit|credit|visa|mastercard|amex|gopay|ovo|dana|jenius|jago)\b/i.test(lower)) {
    const cashCard = cards.find((c) => c.type === 'cash');
    return { cardId: cashCard?.id ?? null, hint: 'Tunai' };
  }

  let best: { card: Card; score: number } | null = null;
  for (const card of cards) {
    let score = 0;
    const bank = card.bank.toLowerCase().trim();
    const name = card.name.toLowerCase().trim();
    if (name && name.length >= 3 && lower.includes(name)) score += 6;
    if (bank && bank.length >= 2 && new RegExp(`\\b${escapeReg(bank)}\\b`, 'i').test(lower)) score += 4;
    if (card.last4 && card.last4.length === 4 && lower.includes(card.last4)) score += 8;
    if (card.network && lower.includes(card.network)) score += 2;
    if (card.type === 'credit' && /\b(kredit|credit|cc|kartu kredit)\b/i.test(lower)) score += 1;
    if (card.type === 'debit' && /\b(debit|atm|qris)\b/i.test(lower)) score += 1;
    if (score > 0 && (!best || score > best.score)) {
      best = { card, score };
    }
  }

  const hintMatch = text.match(/\b(QRIS|BCA|MANDIRI|BRI|BNI|CIMB|UOB|DBS|AMEX|VISA|MASTERCARD|GOPAY|OVO|DANA|SHOPEEPAY|JENIUS|JAGO|DEBIT|KREDIT|CREDIT|TUNAI|CASH)\b/i);
  return {
    cardId: best?.card.id ?? null,
    hint: best ? `${best.card.name || best.card.bank}` : hintMatch ? hintMatch[1].toUpperCase() : '',
  };
}

function escapeReg(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* ---------------- Money & Date Helpers ---------------- */

/** Parse Indonesian / international receipt money strings like "28.000", "28,000", "28.000,00", "12.50" */
export function parseReceiptMoney(raw: string): number {
  let s = raw.trim().replace(/^(?:rp|idr|usd|sgd|rm|eur|\$)\s*\.?\s*/i, '');
  s = s.replace(/\s+/g, '');
  // OCR common fixes: O -> 0, l/I -> 1 when surrounded by digits
  s = s.replace(/(?<=\d)[oO]/g, '0').replace(/[oO](?=\d)/g, '0');
  s = s.replace(/[.,-]$/, '');
  if (!s) return 0;

  // Format with decimals like 25.000,00 or 25,000.00
  if (/^\d{1,3}([.,]\d{3})+[.,]\d{2}$/.test(s)) {
    s = s.slice(0, -3);
  } else if (/^\d+[.,]\d{2}$/.test(s)) {
    // Could be small currency like 12.50 or Rp 25000.00
    const intPart = Number(s.slice(0, -3));
    if (intPart >= 1000) return intPart;
    return Math.round(Number(s.replace(',', '.')));
  }

  // Standard thousands separators: 24.000 or 1,250,000
  const digits = s.replace(/[^\d]/g, '');
  const n = Number(digits);
  if (!Number.isFinite(n) || n <= 0 || n > 10_000_000_000) return 0;
  return n;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, januari: 1, january: 1,
  feb: 2, februari: 2, february: 2,
  mar: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  agu: 8, ags: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, october: 10,
  nov: 11, november: 11,
  des: 12, desember: 12, dec: 12, december: 12,
};

function extractReceiptDate(text: string): string {
  // YYYY-MM-DD or YYYY/MM/DD
  let m = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) {
    const [, y, mo, d] = m;
    if (+mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31) return `${y}-${pad(+mo)}-${pad(+d)}`;
  }

  // DD/MM/YYYY or DD-MM-YY or DD.MM.YY
  m = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    if (y >= 2020 && y <= 2035 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad(mo)}-${pad(d)}`;
    }
  }

  // "10 Des 2026" or "10 Dec 26"
  m = text.match(/\b(\d{1,2})\s+(jan|januari|january|feb|februari|february|mar|maret|march|apr|april|mei|may|jun|juni|june|jul|juli|july|agu|ags|agustus|aug|august|sep|sept|september|okt|oktober|oct|october|nov|november|des|desember|dec|december)\s+(\d{2,4})\b/i);
  if (m) {
    const d = Number(m[1]);
    const mo = MONTH_MAP[m[2].toLowerCase()];
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    if (mo && d >= 1 && d <= 31) return `${y}-${pad(mo)}-${pad(d)}`;
  }

  return todayKey();
}

/* ---------------- Receipt Text Parser ---------------- */

const IGNORE_MERCHANT_LINE =
  /^(jl\.?|jalan|rt\.?|rw\.?|kec\.?|kel\.?|telp|tlp|phone|hp|wa|npwp|struk|receipt|nota|invoice|tanggal|date|waktu|time|kasir|cashier|no\.|trx|order|table|meja|www\.|http|ig:|@|terima kasih|thank you|===|---|\*\*\*)/i;

const SUMMARY_LINE =
  /\b(sub\s*total|subtotal|grand\s*total|total\s*bayar|total\s*belanja|total\s*tagihan|total\s*harga|net\s*total|amount\s*due|jumlah\s*bayar|total|tunai|cash|kembali|kembalian|change|bayar|paid|payment|pembayaran|ppn|pajak|pb1|pb\s*1|tax|service|servis|svc|diskon|discount|disc|hemat|voucher|promo|potongan|rounding|pembulatan|dpp|non\s*tunai|qris|debit|kredit|credit|bca|mandiri|bri|bni|gopay|ovo|dana|shopeepay|point|poin|member|saldo|balance|kembalian)\b/i;

const GRAND_TOTAL_LINE =
  /\b(grand\s*total|total\s*bayar|total\s*belanja|total\s*tagihan|total\s*pembayaran|net\s*total|jumlah\s*bayar|amount\s*due|total\s*akhir|total\s*harga|harga\s*jual)\b/i;

const GENERIC_TOTAL_LINE = /^\s*(?:total|jumlah)\b(?!\s*(?:item|qty|barang|diskon|hemat|disc|pajak|ppn))/i;
const SUBTOTAL_LINE = /\b(sub\s*total|subtotal)\b/i;
const TAX_LINE = /\b(ppn|pb1|pb\s*1|pajak|tax|service\s*charge|service|servis|biaya\s*layanan|biaya\s*admin|admin\s*fee)\b/i;
const DISCOUNT_LINE = /\b(diskon|discount|disc|voucher|promo|potongan|hemat)\b/i;

const KNOWN_BRANDS: [RegExp, string][] = [
  [/indomaret/i, 'Indomaret'],
  [/alfamart/i, 'Alfamart'],
  [/alfamidi/i, 'Alfamidi'],
  [/super\s*indo/i, 'Super Indo'],
  [/kopi\s*kenangan/i, 'Kopi Kenangan'],
  [/starbucks/i, 'Starbucks'],
  [/fore\s*coffee/i, 'Fore Coffee'],
  [/janji\s*jiwa/i, 'Janji Jiwa'],
  [/kopi\s*tuku/i, 'Kopi Tuku'],
  [/mixue/i, 'Mixue'],
  [/solaria/i, 'Solaria'],
  [/hokben|hoka\s*hoka/i, 'HokBen'],
  [/marugame/i, 'Marugame Udon'],
  [/mcdonald|mcd/i, "McDonald's"],
  [/\bkfc\b/i, 'KFC'],
  [/burger\s*king/i, 'Burger King'],
  [/pizza\s*hut/i, 'Pizza Hut'],
  [/pertamina/i, 'SPBU Pertamina'],
  [/\bshell\b/i, 'SPBU Shell'],
  [/kimia\s*farma/i, 'Apotek Kimia Farma'],
  [/apotek\s*k-?24/i, 'Apotek K-24'],
  [/guardian/i, 'Guardian'],
  [/watsons/i, 'Watsons'],
  [/uniqlo/i, 'UNIQLO'],
  [/miniso/i, 'MINISO'],
  [/gramedia/i, 'Gramedia'],
  [/family\s*mart/i, 'FamilyMart'],
  [/lawson/i, 'Lawson'],
  [/gofood|gojek/i, 'Gojek'],
  [/grabfood|grab/i, 'Grab'],
  [/shopee/i, 'Shopee'],
  [/tokopedia/i, 'Tokopedia'],
];

function extractLastPrice(line: string): { value: number; before: string } | null {
  // Match a price near the end of a line, e.g., "Rp 28.000", "28.000", "28,000", "-5.000"
  const m = line.match(/(-?\s*(?:rp|idr|\$|rm|sgd)?\s*\.?\s*\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|-?\s*(?:rp|idr)\s*\.?\s*\d{3,8})\s*[a-z*]?$/i);
  if (m && m.index !== undefined) {
    const val = parseReceiptMoney(m[1]);
    if (val >= 100) {
      return { value: val, before: line.slice(0, m.index).trim() };
    }
  }
  // Fallback for plain 4-7 digit numbers at end (e.g., "KOPI SUSU 28000")
  const m2 = line.match(/\s(\d{3,7})\s*$/);
  if (m2 && m2.index !== undefined) {
    const val = Number(m2[1]);
    // Avoid matching years (2024-2029) or receipt numbers
    if (val >= 500 && !(val >= 2020 && val <= 2032)) {
      return { value: val, before: line.slice(0, m2.index).trim() };
    }
  }
  return null;
}

function cleanMerchantName(lines: string[], fullText: string): string {
  for (const [re, brand] of KNOWN_BRANDS) {
    if (re.test(fullText)) return brand;
  }

  for (const raw of lines.slice(0, 7)) {
    const line = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9.&' -]+$/g, '').trim();
    if (line.length < 3 || line.length > 42) continue;
    if (IGNORE_MERCHANT_LINE.test(line)) continue;
    if (/^\d[\d\s\-./:]+$/.test(line)) continue;
    if (extractLastPrice(line) && /\d{3}/.test(line)) continue;
    // Strip PT / CV prefix lightly if followed by real name
    const stripped = line.replace(/^(?:PT\.?|CV\.?)\s+/i, '').trim();
    if (stripped.length >= 3) {
      // Title-case ALL CAPS merchant names for clean UI
      if (stripped === stripped.toUpperCase() && stripped.length > 4) {
        return stripped
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase());
      }
      return stripped;
    }
  }
  return 'Struk Belanja';
}

export function parseReceiptText(
  rawText: string,
  categories: Category[],
  cards: Card[],
): ParsedReceipt {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0 && !/^[-=_*~.]{3,}$/.test(l));

  const merchant = cleanMerchantName(lines, rawText);
  const date = extractReceiptDate(rawText);

  let grandTotal = 0;
  let genericTotal = 0;
  let subtotal = 0;
  let tax = 0;
  let discount = 0;
  const items: ReceiptLineItem[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Summary fields
    const priceInfo = extractLastPrice(line);
    if (GRAND_TOTAL_LINE.test(line) && priceInfo) {
      grandTotal = Math.max(grandTotal, priceInfo.value);
      continue;
    }
    if (SUBTOTAL_LINE.test(line) && priceInfo) {
      subtotal = Math.max(subtotal, priceInfo.value);
      continue;
    }
    if (TAX_LINE.test(line) && priceInfo) {
      tax += priceInfo.value;
      continue;
    }
    if (DISCOUNT_LINE.test(line) && priceInfo) {
      discount += priceInfo.value;
      continue;
    }
    if (GENERIC_TOTAL_LINE.test(line) && priceInfo) {
      genericTotal = Math.max(genericTotal, priceInfo.value);
      continue;
    }
    if (SUMMARY_LINE.test(line)) {
      continue;
    }

    // Pattern A: Two-line receipt item (Indomaret / Alfamart)
    // Line i:   "AQUA BOTOL 600ML"
    // Line i+1: "2  3.500   7.000" or "2 x 3.500 = 7.000"
    if (i + 1 < lines.length && !priceInfo && !IGNORE_MERCHANT_LINE.test(line) && /[A-Za-z]{2,}/.test(line)) {
      const next = lines[i + 1];
      const qtyLine = next.match(/^(\d{1,3})\s*(?:x|X|\*)?\s*@?\s*(?:rp\.?\s*)?([\d.,]+)\s*(?:=)?\s*(?:rp\.?\s*)?([\d.,]+)$/);
      if (qtyLine) {
        const qty = Math.max(1, Number(qtyLine[1]));
        const unit = parseReceiptMoney(qtyLine[2]);
        const lineTotal = parseReceiptMoney(qtyLine[3]);
        if (lineTotal >= 100) {
          items.push({
            id: uid(),
            name: cleanItemName(line),
            qty,
            unitPrice: unit || Math.round(lineTotal / qty),
            total: lineTotal,
          });
          i++; // skip consumed next line
          continue;
        }
      }
    }

    // Pattern B: Single-line item with qty & price:
    // "2x Kopi Susu Aren  48.000" or "Kopi Susu Aren  2 x 24.000  48.000" or "Nasi Goreng  35.000"
    if (priceInfo && priceInfo.before.length >= 2 && !IGNORE_MERCHANT_LINE.test(line)) {
      let namePart = priceInfo.before;
      let qty = 1;
      let unitPrice = priceInfo.value;

      // Leading qty: "2x Kopi Susu" or "2 Kopi Susu"
      const leadQty = namePart.match(/^(\d{1,2})\s*[xX*]\s+(.+)$/) ?? namePart.match(/^(\d{1,2})\s+([A-Za-z].+)$/);
      if (leadQty) {
        qty = Math.max(1, Number(leadQty[1]));
        namePart = leadQty[2].trim();
      }

      // Trailing qty x unit: "Kopi Susu 2 x 24.000" or "Kopi Susu 2 24.000"
      const trailQty = namePart.match(/^(.+?)\s+(\d{1,2})\s*(?:x|X|\*|@)\s*(?:rp\.?\s*)?([\d.,]+)$/) ??
        namePart.match(/^(.+?)\s+(\d{1,2})\s+([\d]{1,3}[.,]\d{3})$/);
      if (trailQty) {
        namePart = trailQty[1].trim();
        qty = Math.max(1, Number(trailQty[2]));
        const parsedUnit = parseReceiptMoney(trailQty[3]);
        if (parsedUnit > 0) unitPrice = parsedUnit;
      }

      const cleaned = cleanItemName(namePart);
      // Guard against phone numbers, invoice IDs, or non-item lines
      if (cleaned.length >= 2 && /[A-Za-z]{2,}/.test(cleaned) && !SUMMARY_LINE.test(cleaned)) {
        if (qty > 1 && unitPrice === priceInfo.value) {
          unitPrice = Math.round(priceInfo.value / qty);
        }
        items.push({
          id: uid(),
          name: cleaned,
          qty,
          unitPrice,
          total: priceInfo.value,
        });
      }
    }
  }

  const itemsSum = items.reduce((acc, it) => acc + it.total, 0);
  if (!subtotal && itemsSum > 0) subtotal = itemsSum;

  let total = grandTotal || genericTotal || 0;
  if (!total && subtotal > 0) {
    total = Math.max(0, subtotal + tax - discount);
  }
  if (!total) {
    // Fallback: largest money amount found anywhere in receipt
    const allPrices = lines
      .map((l) => extractLastPrice(l)?.value ?? 0)
      .filter((v) => v >= 500 && v <= 500_000_000);
    if (allPrices.length > 0) total = Math.max(...allPrices);
  }

  // If no items were detected but we have a total, synthesize 1 clean editable item
  if (items.length === 0 && total > 0) {
    items.push({
      id: uid(),
      name: merchant !== 'Struk Belanja' ? `Pembelian di ${merchant}` : 'Belanja Struk',
      qty: 1,
      unitPrice: total,
      total,
    });
  }

  const combinedText = `${merchant} ${items.map((x) => x.name).join(' ')} ${rawText}`;
  const type: TxType = /\b(refund|pengembalian dana|transfer masuk|pencairan)\b/i.test(rawText) ? 'income' : 'expense';
  const categoryId = guessCategoryId(combinedText, type, categories);
  const { cardId, hint: paymentHint } = matchCardId(rawText, cards);

  const confidence: ParsedReceipt['confidence'] =
    total > 0 && items.length > 0 && merchant !== 'Struk Belanja'
      ? 'high'
      : total > 0
        ? 'medium'
        : 'low';

  return {
    merchant,
    date,
    type,
    items,
    subtotal,
    tax,
    discount,
    total,
    categoryId,
    cardId,
    paymentHint,
    rawText,
    confidence,
  };
}

function cleanItemName(raw: string): string {
  const cleaned = raw
    .replace(/^[-•*#\d.)\s]+(?=[A-Za-z])/, '')
    .replace(/\s*[@xX*]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned === cleaned.toUpperCase() && cleaned.length > 4) {
    return cleaned.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return cleaned;
}

/* ---------------- Image Preprocessing & Browser OCR ---------------- */

/** Enhance receipt photo (resize + grayscale + contrast stretch) on offscreen canvas for sharper OCR */
export async function preprocessReceiptImage(fileOrUrl: File | Blob | string): Promise<string> {
  const srcUrl = typeof fileOrUrl === 'string' ? fileOrUrl : URL.createObjectURL(fileOrUrl);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal memuat gambar struk'));
      el.src = srcUrl;
    });

    const maxW = 1400;
    const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return srcUrl;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    // Grayscale + contrast boost to make thermal receipt print pop
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    let minL = 255;
    let maxL = 0;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum < minL) minL = lum;
      if (lum > maxL) maxL = lum;
    }
    const range = Math.max(20, maxL - minL);
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      let norm = ((lum - minL) / range) * 255;
      // Gentle S-curve contrast without destroying thin strokes
      norm = (norm - 128) * 1.28 + 128;
      const v = Math.max(0, Math.min(255, norm));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    if (typeof fileOrUrl !== 'string') {
      URL.revokeObjectURL(srcUrl);
    }
  }
}

export interface OcrProgress {
  stage: string;
  progress: number; // 0..100
}

/** Run real client-side OCR via dynamically imported Tesseract.js */
export async function runReceiptOcr(
  fileOrUrl: File | Blob | string,
  onProgress?: (p: OcrProgress) => void,
): Promise<string> {
  onProgress?.({ stage: 'Mempertajam gambar struk...', progress: 12 });
  const enhanced = await preprocessReceiptImage(fileOrUrl);

  onProgress?.({ stage: 'Memuat mesin OCR...', progress: 22 });
  const Tesseract = await import('tesseract.js');

  const recognizeWith = async (lang: string) => {
    const res = await Tesseract.recognize(enhanced, lang, {
      logger: (m) => {
        if (!m) return;
        const pct = Math.round((m.progress ?? 0) * 100);
        if (m.status === 'recognizing text') {
          onProgress?.({ stage: 'Membaca teks & angka struk...', progress: 35 + Math.round(pct * 0.6) });
        } else if (m.status?.includes('loading')) {
          onProgress?.({ stage: 'Menyiapkan kamus OCR...', progress: Math.min(34, 22 + Math.round(pct * 0.12)) });
        }
      },
    });
    return res.data.text || '';
  };

  try {
    // English traineddata reads Indonesian Latin letters + digits rapidly & reliably (and is smaller/faster)
    const timeout = new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error('Waktu tunggu OCR habis (periksa koneksi internet)')), 20_000),
    );
    const text = await Promise.race([recognizeWith('eng'), timeout]);
    onProgress?.({ stage: 'Menyusun rincian transaksi...', progress: 98 });
    return text;
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'OCR gagal membaca gambar');
  }
}

/* ---------------- Realistic Sample Receipts (Canvas-rendered PNG) ---------------- */

export interface SampleReceiptPreset {
  id: string;
  label: string;
  badge: string;
  lines: string[];
}

export const SAMPLE_RECEIPTS: SampleReceiptPreset[] = [
  {
    id: 'kopi-kenangan',
    label: 'Kopi Kenangan',
    badge: 'Kafe · QRIS',
    lines: [
      'KOPI KENANGAN',
      'Grand Indonesia Mall Lt. LG',
      'Tanggal: ' + todayKey(),
      '--------------------------------',
      'Kopi Kenangan Mantan (L)  24.000',
      '2x Roti Cerita Coklat     32.000',
      'Matcha Latte Iced         29.000',
      '--------------------------------',
      'SUBTOTAL                  85.000',
      'PB1 10%                    8.500',
      'DISKON PROMO               5.000',
      'GRAND TOTAL               88.500',
      'QRIS BCA                  88.500',
      'TERIMA KASIH',
    ],
  },
  {
    id: 'indomaret',
    label: 'Indomaret',
    badge: 'Harian · Debit',
    lines: [
      'INDOMARET SUDIRMAN',
      'Jl. Jend. Sudirman Kav. 21',
      'Tanggal: ' + todayKey(),
      '--------------------------------',
      'AQUA BOTOL 600ML',
      '2 x 3.500                  7.000',
      'INDOMIE GORENG JUMBO',
      '3 x 4.200                 12.600',
      'ULTRA MILK FULL CREAM 1L',
      '1 x 21.400                21.400',
      'ROTI TAWAR SARI ROTI      16.000',
      '--------------------------------',
      'TOTAL BELANJA             57.000',
      'DEBIT BCA                 57.000',
      'TERIMA KASIH SELAMAT BELANJA',
    ],
  },
  {
    id: 'solaria',
    label: 'Resto Solaria',
    badge: 'Makan · Kredit',
    lines: [
      'SOLARIA RESTAURANT',
      'Kota Kasablanka Lt. 2',
      'Tanggal: ' + todayKey(),
      '--------------------------------',
      'Nasi Goreng Seafood       46.000',
      'Mie Ayam Katsu Teriyaki   44.000',
      '2x Es Teh Manis           18.000',
      '--------------------------------',
      'SUBTOTAL                 108.000',
      'PB1 10%                   10.800',
      'GRAND TOTAL              118.800',
      'VISA CREDIT              118.800',
      'TERIMA KASIH',
    ],
  },
];

/** Render a crisp realistic thermal receipt PNG onto Canvas so users can test real OCR end-to-end */
export function renderSampleReceiptDataUrl(preset: SampleReceiptPreset): string {
  const width = 560;
  const lineH = 30;
  const padY = 44;
  const height = padY * 2 + preset.lines.length * lineH + 24;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Thermal paper background
  ctx.fillStyle = '#fcfcfd';
  ctx.fillRect(0, 0, width, height);

  // Subtle paper border
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, width - 20, height - 20);

  ctx.fillStyle = '#111827';
  ctx.textBaseline = 'top';

  preset.lines.forEach((line, idx) => {
    const isHeader = idx === 0;
    const isTotal = /GRAND TOTAL|TOTAL BELANJA/i.test(line);
    ctx.font = isHeader
      ? 'bold 26px "Courier New", monospace'
      : isTotal
        ? 'bold 20px "Courier New", monospace'
        : '19px "Courier New", monospace';
    ctx.fillText(line, 34, padY + idx * lineH);
  });

  return canvas.toDataURL('image/png');
}
