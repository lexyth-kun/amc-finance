import {useAuthSync} from '../lib/sync';
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { MoreVertical } from 'lucide-react';
import clsx from 'clsx';
import { canAdd, uid, useStore } from '../lib/store';
import { useUI } from '../lib/ui';
import { formatInput, parseAmount, useMoney } from '../lib/format';
import { parseChatMessage, type ChatTxDraft } from '../lib/chatParser';
import { parseReceiptText, runReceiptOcr } from '../lib/receiptParser';
import { BackButton } from '../components/ui';
import { useToast } from '../components/MangaFX';
import {
  SvgCamera,
  SvgReceiptList,
  SvgCheckStamp,
  SvgMic,
  SvgPlusCircle,
  SvgRefresh,
  SvgScanReceipt,
  SvgSend,
  SvgSparkBurst,
  SvgTrash,
  SvgUndo,
} from '../components/icons';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imagePreview?: string;
  drafts?: ChatTxDraft[];
  createdAt: string;
}

function chatKey(){
  const user=useAuthSync.getState().user;
  return ['amc-chat-v1',user?.id??'local',user?.sharedVaultId??'',useStore.getState().active.id].join(':');
}

const WELCOME_MSG: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  text:
    'Halo! Catat transaksi cukup lewat chat santai saja. Contoh:\n' +
    '• "Ngopi Kenangan 28rb pakai QRIS"\n' +
    '• "Makan siang 45rb, parkir 5rb, es teh 8k"\n' +
    '• "Gajian bulan ini masuk 8.5jt ke BCA"\n' +
    'Atau kirim foto struk langsung lewat tombol kamera di bawah.',
  createdAt: new Date().toISOString(),
};

const QUICK_CHIPS = [
  'Ngopi Kenangan 28rb pakai QRIS',
  'Makan siang padang 45rb, parkir 5rb',
  'Gajian masuk 8.5jt ke BCA',
  'Bayar listrik PLN 320rb',
  'Ringkasan bulan ini',
];

function loadChatHistory(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(chatKey());
    if (raw) {
      const parsed = JSON.parse(raw) as ChatMessage[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(-40);
    }
  } catch {
    // ignore corrupted storage
  }
  return [WELCOME_MSG];
}

export default function ChatCapturePage() {
  const { cards, categories, add, remove } = useStore();
  const openSheet = useUI((s) => s.open);
  const showUpgrade = useUI((s) => s.showUpgrade);
  const toast = useToast((s) => s.push);
  const money = useMoney();

  const [messages, setMessages] = useState<ChatMessage[]>(loadChatHistory);
  const [input, setInput] = useState('');
  const [autoSave, setAutoSave] = useState(false);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);

  const [inputFocused, setInputFocused] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const feedRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  /** true selama pengguna berada di pesan terbaru; saat membaca riwayat, posisi tidak diganggu. */
  const stickToEnd = useRef(true);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    try {
      // Avoid persisting huge base64 images inside localStorage
      const lean = messages.slice(-30).map((m) => ({
        ...m,
        imagePreview: m.imagePreview?.startsWith('data:') ? undefined : m.imagePreview,
      }));
      localStorage.setItem(chatKey(), JSON.stringify(lean));
    } catch {
      // storage quota full — ignore
    }
  }, [messages]);

  const scrollToEnd = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const feed = feedRef.current;
    if (feed) feed.scrollTo({ top: feed.scrollHeight, behavior });
  }, []);

  useEffect(() => {
    stickToEnd.current = true;
    scrollToEnd();
  }, [messages.length, busy, scrollToEnd]);

  // Keyboard membuka/menutup mengubah tinggi daftar pesan: pesan terbaru tetap terlihat.
  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    const ro = new ResizeObserver(() => {
      if (stickToEnd.current) scrollToEnd();
    });
    ro.observe(feed);
    return () => ro.disconnect();
  }, [scrollToEnd]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menuOpen]);

  const commitDraftToStore = (draft: ChatTxDraft): string | null => {
    if (draft.amount <= 0) return null;
    if (!canAdd('transactionsPerMonth')) {
      showUpgrade('transactionsPerMonth');
      return null;
    }
    const id = add('transactions', {
      type: draft.type,
      amount: draft.amount,
      note: draft.note || 'Transaksi via Chat',
      cardId: draft.cardId,
      date: draft.date,
      categoryId: draft.categoryId || categories.find((c) => c.kind === draft.type)?.id || '',
      pending: false,
      repeat: 'never',
      exclude: false,
      adminFee: 0,
      reimbursed: 0,
      tags: ['chat'],
      source: 'chat',
      createdAt: new Date().toISOString(),
    });
    return id;
  };

  const handleSendText = (rawText: string) => {
    const text = rawText.trim();
    if (!text || busy) return;

    const userMsg: ChatMessage = {
      id: uid(),
      role: 'user',
      text,
      createdAt: new Date().toISOString(),
    };

    const outcome = parseChatMessage(text, categories, cards);
    let drafts = outcome.drafts;
    let replyText = outcome.reply;

    if (autoSave && drafts.length > 0) {
      let savedCount = 0;
      drafts = drafts.map((d) => {
        const txId = commitDraftToStore(d);
        if (txId) {
          savedCount++;
          return { ...d, savedTxId: txId };
        }
        return d;
      });
      if (savedCount > 0) {
        replyText = `Auto-Simpan aktif! ${savedCount} transaksi langsung masuk ke catatanmu (klik Batalkan jika ingin mengurungkan).`;
        toast(`${savedCount} transaksi otomatis tersimpan dari chat!`, { badge: 'AUTO!', tone: 'success' });
      }
    }

    const botMsg: ChatMessage = {
      id: uid(),
      role: 'assistant',
      text: replyText,
      drafts: drafts.length > 0 ? drafts : undefined,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, botMsg]);
    setInput('');
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    handleSendText(input);
  };

  /* ---------------- Receipt Photo Inside Chat ---------------- */

  const onPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const previewUrl = URL.createObjectURL(file);
    const userMsg: ChatMessage = {
      id: uid(),
      role: 'user',
      text: `Kirim foto struk: ${file.name}`,
      imagePreview: previewUrl,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setBusy(true);

    try {
      const ocrText = await runReceiptOcr(file);
      const parsed = parseReceiptText(ocrText, categories, cards);
      const itemSummary = parsed.items
        .slice(0, 3)
        .map((it) => `${it.qty > 1 ? `${it.qty}x ` : ''}${it.name}`)
        .join(', ');
      const note = itemSummary ? `${parsed.merchant} (${itemSummary})` : parsed.merchant;

      let draft: ChatTxDraft = {
        id: uid(),
        type: parsed.type,
        amount: parsed.total,
        note,
        date: parsed.date,
        categoryId: parsed.categoryId,
        cardId: parsed.cardId,
        paymentHint: parsed.paymentHint,
      };

      if (autoSave && draft.amount > 0) {
        const txId = commitDraftToStore(draft);
        if (txId) {
          draft = { ...draft, savedTxId: txId };
          toast(`Struk ${parsed.merchant} otomatis tersimpan!`, { badge: 'SCAN!', tone: 'success' });
        }
      }

      const botMsg: ChatMessage = {
        id: uid(),
        role: 'assistant',
        text:
          draft.amount > 0
            ? `Struk ${parsed.merchant} terbaca (${parsed.items.length} item · ${money(draft.amount)}). ${draft.savedTxId ? 'Otomatis tersimpan!' : 'Cek detail di bawah lalu klik Simpan.'}`
            : 'Struk sudah dibaca tapi nominal belum jelas — kamu bisa isi nominal langsung di kartu ini.',
        drafts: [draft],
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: uid(),
          role: 'assistant',
          text: 'Maaf, gambar struk gagal dipindai. Coba foto lebih jelas atau gunakan halaman Scan Struk penuh.',
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  /* ---------------- Voice Input (Web Speech API) ---------------- */

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      toast('Browser ini belum mendukung input suara. Silakan ketik langsung.', { badge: 'INFO!', tone: 'warn' });
      return;
    }

    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    rec.lang = 'id-ID';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript ?? '';
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  /* ---------------- Draft Updates / Save / Undo ---------------- */

  const updateDraft = (msgId: string, draftId: string, patch: Partial<ChatTxDraft>) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id !== msgId
          ? m
          : {
              ...m,
              drafts: m.drafts?.map((d) => (d.id === draftId ? { ...d, ...patch } : d)),
            },
      ),
    );
  };

  const saveOneDraft = (msgId: string, draft: ChatTxDraft) => {
    if (draft.savedTxId) return;
    if (draft.amount <= 0) {
      toast('Nominal transaksi harus lebih dari 0.', { badge: 'OPS!', tone: 'warn' });
      return;
    }
    const txId = commitDraftToStore(draft);
    if (!txId) return;
    updateDraft(msgId, draft.id, { savedTxId: txId });
    toast(`Tersimpan: ${draft.note} (${money(draft.amount)})`, { badge: 'SAVED!', tone: 'success' });
  };

  const saveAllDrafts = (msg: ChatMessage) => {
    if (!msg.drafts) return;
    let count = 0;
    const updated = msg.drafts.map((d) => {
      if (d.savedTxId || d.amount <= 0) return d;
      const txId = commitDraftToStore(d);
      if (txId) {
        count++;
        return { ...d, savedTxId: txId };
      }
      return d;
    });
    if (count > 0) {
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, drafts: updated } : m)));
      toast(`${count} transaksi sekaligus berhasil disimpan!`, { badge: 'COMBO!', tone: 'success' });
    }
  };

  const undoDraft = (msgId: string, draft: ChatTxDraft) => {
    if (!draft.savedTxId) return;
    remove('transactions', draft.savedTxId);
    updateDraft(msgId, draft.id, { savedTxId: undefined });
    toast('Transaksi dibatalkan dan dihapus.', { badge: 'UNDO!', tone: 'warn' });
  };

  const removeDraft = (msgId: string, draftId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id !== msgId ? m : { ...m, drafts: m.drafts?.filter((d) => d.id !== draftId) },
      ),
    );
  };

  const clearChat = () => {
    setMessages([WELCOME_MSG]);
    localStorage.removeItem(chatKey());
    toast('Riwayat chat dibersihkan.', { badge: 'CLEAN!', tone: 'sky' });
  };

  const menuItemCls = 'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-surface-2';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="relative z-30 flex shrink-0 items-center gap-1.5 border-b border-line bg-surface px-2 pb-1.5 pt-[max(0.375rem,env(safe-area-inset-top))]">
        <BackButton />
        <div className="relative h-9 w-9 shrink-0 rounded-full bg-accent-soft p-0.5">
          <img src="/mascot-head.png" alt="" className="h-full w-full object-contain" />
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-emerald-500" />
        </div>
        <h1 className="min-w-0 flex-1 truncate pl-1 text-[16px] font-bold">AMC Smart Chat</h1>
        <button
          type="button"
          role="switch"
          aria-checked={autoSave}
          onClick={() => setAutoSave(!autoSave)}
          className="flex h-11 shrink-0 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold leading-none text-muted"
        >
          Auto-Simpan
          <span className={clsx('relative h-[22px] w-9 rounded-full transition-colors', autoSave ? 'bg-[#0284c7]' : 'bg-slate-400/70 dark:bg-slate-500')}>
            <span className={clsx('absolute top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-[left]', autoSave ? 'left-4' : 'left-0.5')} />
          </span>
        </button>
        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            aria-label="Menu chat"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className="grid h-10 w-9 place-items-center rounded-full hover:bg-surface-2"
          >
            <MoreVertical size={20} />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-11 z-40 w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-xl">
              <Link to="/scan" className={menuItemCls}>
                <SvgScanReceipt size={18} className="text-accent-strong" /> Scan struk
              </Link>
              <button type="button" className={menuItemCls} onClick={() => { setMenuOpen(false); openSheet('quick'); }}>
                <SvgPlusCircle size={18} className="text-accent-strong" /> Catat manual
              </button>
              <Link to="/spending" className={menuItemCls}>
                <SvgReceiptList size={18} className="text-accent-strong" /> Semua transaksi
              </Link>
              <button type="button" className={clsx(menuItemCls, 'text-danger')} onClick={() => { setMenuOpen(false); clearChat(); }}>
                <SvgRefresh size={18} /> Reset chat
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Satu-satunya area yang bergulir; header & kolom ketik selalu di tempat */}
      <div
        ref={feedRef}
        data-scroll-area
        data-testid="chat-feed"
        onScroll={(e) => {
          const f = e.currentTarget;
          stickToEnd.current = f.scrollHeight - f.scrollTop - f.clientHeight < 80;
        }}
        className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-3.5 py-3"
      >
        <div className="amc-measure space-y-3.5">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const unsavedCount = msg.drafts?.filter((d) => !d.savedTxId).length ?? 0;

            return (
              <div key={msg.id} className={clsx('manga-bubble flex gap-2.5', isUser ? 'justify-end' : 'justify-start')}>
                {!isUser && (
                  <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-xl border border-sky-300 bg-accent-soft p-0.5">
                    <img src="/mascot-head.png" alt="AMC" className="h-full w-full object-contain" />
                  </div>
                )}

                <div className={clsx('max-w-[88%] space-y-2.5 sm:max-w-[78%]', isUser && 'flex flex-col items-end')}>
                  {/* Speech Bubble */}
                  <div
                    className={clsx(
                      'relative rounded-[20px] px-4 py-2.5 text-sm leading-relaxed whitespace-pre-line',
                      isUser
                        ? 'rounded-br-md bg-primary font-medium text-primary-fg'
                        : 'rounded-bl-md border border-line bg-surface text-fg',
                    )}
                  >
                    {msg.imagePreview && (
                      <img
                        src={msg.imagePreview}
                        alt="Foto struk di chat"
                        className="mb-2 max-h-48 rounded-xl border border-white/40 object-contain"
                      />
                    )}
                    {msg.text}
                  </div>

                  {/* Interactive Transaction Draft Cards */}
                  {msg.drafts && msg.drafts.length > 0 && (
                    <div className="w-full space-y-2">
                      {msg.drafts.map((d) => {
                        const catsForType = categories.filter((c) => c.kind === d.type);
                        const saved = Boolean(d.savedTxId);
                        return (
                          <div
                            key={d.id}
                            className={clsx(
                              'rounded-2xl border bg-surface p-3 transition-all',
                              saved
                                ? 'border-emerald-500/60'
                                : 'border-line shadow-sm',
                            )}
                          >
                            {/* Top Row: Type Toggle Badge + Amount + Actions */}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                disabled={saved}
                                onClick={() => {
                                  const nextType = d.type === 'expense' ? 'income' : 'expense';
                                  const nextCat = categories.find((c) => c.kind === nextType)?.id ?? '';
                                  updateDraft(msg.id, d.id, { type: nextType, categoryId: nextCat });
                                }}
                                className={clsx(
                                  'rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold',
                                  d.type === 'income'
                                    ? 'border-emerald-400 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'border-rose-400 bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
                                )}
                                title="Klik untuk ubah Pengeluaran / Pemasukan"
                              >
                                {d.type === 'income' ? '↓ Pemasukan' : '↑ Pengeluaran'}
                              </button>

                              {saved ? (
                                <div className="flex items-center gap-1.5">
                                  <span className="manga-stamp inline-flex items-center gap-1 rounded-lg border-[1.5px] border-emerald-500 bg-emerald-50 px-2 py-0.5 text-[11px] font-black text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                                    <SvgCheckStamp size={13} /> TERSIMPAN
                                  </span>
                                  <button
                                    type="button"
                                    data-manga-tone="warn"
                                    onClick={() => undoDraft(msg.id, d)}
                                    className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-bold text-muted hover:text-warn"
                                  >
                                    <SvgUndo size={12} /> Batal
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => removeDraft(msg.id, d.id)}
                                  className="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-rose-50 hover:text-danger"
                                  title="Buang draft"
                                >
                                  <SvgTrash size={14} />
                                </button>
                              )}
                            </div>

                            {/* Editable Note & Amount */}
                            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-12">
                              <input
                                disabled={saved}
                                className="rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-sm font-bold outline-none focus:border-accent sm:col-span-7 disabled:opacity-75"
                                value={d.note}
                                onChange={(e) => updateDraft(msg.id, d.id, { note: e.target.value })}
                                placeholder="Keterangan transaksi"
                              />
                              <div className="relative sm:col-span-5">
                                <input
                                  disabled={saved}
                                  inputMode="numeric"
                                  className={clsx(
                                    'num w-full rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-right text-sm font-extrabold outline-none focus:border-accent disabled:opacity-75',
                                    d.type === 'income' ? 'text-success' : 'text-danger',
                                  )}
                                  value={formatInput(d.amount)}
                                  onChange={(e) => updateDraft(msg.id, d.id, { amount: parseAmount(e.target.value) })}
                                  placeholder="0"
                                />
                              </div>
                            </div>

                            {/* Category, Card, Date */}
                            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                              <select
                                disabled={saved}
                                className="rounded-xl border border-line bg-surface-2 px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-accent disabled:opacity-75"
                                value={d.categoryId}
                                onChange={(e) => updateDraft(msg.id, d.id, { categoryId: e.target.value })}
                              >
                                {catsForType.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>

                              <select
                                disabled={saved}
                                className="rounded-xl border border-line bg-surface-2 px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-accent disabled:opacity-75"
                                value={d.cardId ?? ''}
                                onChange={(e) => updateDraft(msg.id, d.id, { cardId: e.target.value || null })}
                              >
                                <option value="">Tunai / Lainnya</option>
                                {cards.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name || c.bank}
                                  </option>
                                ))}
                              </select>

                              <input
                                disabled={saved}
                                type="date"
                                className="rounded-xl border border-line bg-surface-2 px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-accent disabled:opacity-75"
                                value={d.date}
                                onChange={(e) => updateDraft(msg.id, d.id, { date: e.target.value })}
                              />
                            </div>

                            {!saved && (
                              <div className="mt-2.5 flex items-center justify-between gap-2">
                                <span className="text-[11px] font-medium text-muted">
                                  {d.paymentHint ? `Terdeteksi: ${d.paymentHint}` : 'Siap dicatat'}
                                </span>
                                <button
                                  type="button"
                                  data-manga-tone="success"
                                  onClick={() => saveOneDraft(msg.id, d)}
                                  className="btn-primary !px-3.5 !py-1.5 text-xs"
                                >
                                  <SvgCheckStamp size={14} /> Simpan ({money(d.amount)})
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {unsavedCount > 1 && (
                        <button
                          type="button"
                          data-manga-tone="success"
                          onClick={() => saveAllDrafts(msg)}
                          className="btn-primary w-full justify-center py-2 text-xs"
                        >
                          <SvgSparkBurst size={14} /> Simpan Semua ({unsavedCount} Transaksi)
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {busy && (
            <div className="manga-bubble flex items-center gap-2.5">
              <div className="grid h-8 w-8 place-items-center overflow-hidden rounded-xl border border-sky-300 bg-accent-soft p-0.5">
                <img src="/mascot-head.png" alt="AMC" className="h-full w-full object-contain" />
              </div>
              <div className="flex items-center gap-1.5 rounded-2xl border border-line bg-surface px-4 py-3">
                <span className="manga-dot-1 h-2 w-2 rounded-full bg-sky-500" />
                <span className="manga-dot-2 h-2 w-2 rounded-full bg-cyan-500" />
                <span className="manga-dot-3 h-2 w-2 rounded-full bg-sky-400" />
                <span className="ml-1.5 text-xs font-semibold text-muted">Memindai struk...</span>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* Contoh kalimat: disembunyikan selama mengetik agar ruang pesan maksimal */}
      {!inputFocused && (
        <div className="hscroll shrink-0 gap-2 border-t border-line bg-surface px-3 pt-2" data-testid="chat-chips">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleSendText(chip)}
              className="shrink-0 rounded-full bg-surface-2 px-3 py-1.5 text-[13px] font-semibold text-fg hover:bg-accent-soft"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={onSubmit}
        data-testid="chat-input-bar"
        className={clsx(
          'flex shrink-0 items-center gap-1.5 bg-surface px-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2',
          inputFocused && 'border-t border-line',
        )}
      >
        <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={onPhotoUpload} />
        <button
          type="button"
          onClick={() => photoInputRef.current?.click()}
          className="grid h-11 w-10 shrink-0 place-items-center rounded-full text-accent-strong hover:bg-surface-2 disabled:opacity-50"
          aria-label="Kirim foto struk"
          disabled={busy}
        >
          <SvgCamera size={21} />
        </button>
        <button
          type="button"
          onClick={toggleVoice}
          className={clsx(
            'grid h-11 w-10 shrink-0 place-items-center rounded-full hover:bg-surface-2',
            listening ? 'animate-pulse bg-rose-500/15 text-danger' : 'text-accent-strong',
          )}
          aria-label={listening ? 'Hentikan suara' : 'Dikte dengan suara'}
        >
          <SvgMic size={21} active={listening} />
        </button>
        <input
          className="field h-11 min-w-0 flex-1 !px-4 !py-0 text-base"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onFocus={() => {
            stickToEnd.current = true;
            setInputFocused(true);
          }}
          onBlur={() => setInputFocused(false)}
          enterKeyHint="send"
          autoComplete="off"
          aria-label="Tulis transaksi"
          placeholder={listening ? 'Mendengarkan…' : 'Beli kopi 28rb, parkir 5rb'}
          disabled={busy}
        />
        <button
          type="submit"
          // Jangan ambil fokus dari kolom ketik, supaya keyboard tetap terbuka setelah kirim
          onPointerDown={(e) => e.preventDefault()}
          disabled={!input.trim() || busy}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-primary-fg disabled:opacity-45"
          aria-label="Kirim pesan"
        >
          <SvgSend size={19} />
        </button>
      </form>
    </div>
  );
}
