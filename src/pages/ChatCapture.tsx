import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { canAdd, uid, useStore } from '../lib/store';
import { useUI } from '../lib/ui';
import { formatInput, parseAmount, useMoney } from '../lib/format';
import { parseChatMessage, type ChatTxDraft } from '../lib/chatParser';
import { parseReceiptText, runReceiptOcr } from '../lib/receiptParser';
import { PageHeader, Toggle } from '../components/ui';
import { useToast } from '../components/MangaFX';
import {
  SvgCamera,
  SvgChatSpark,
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

const CHAT_STORAGE_KEY = 'amc-chat-v1';

const WELCOME_MSG: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  text:
    'Halo! Catat transaksi cukup lewat chat santai saja. Contoh:\n' +
    '• "Ngopi Kenangan 28rb pakai QRIS"\n' +
    '• "Makan siang 45rb, parkir 5rb, es teh 8k"\n' +
    '• "Gajian bulan ini masuk 8.5jt ke BCA"\n' +
    'Atau kirim foto struk langsung lewat tombol kamera di bawah!',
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
    const raw = localStorage.getItem(CHAT_STORAGE_KEY);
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

  const endRef = useRef<HTMLDivElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    try {
      // Avoid persisting huge base64 images inside localStorage
      const lean = messages.slice(-30).map((m) => ({
        ...m,
        imagePreview: m.imagePreview?.startsWith('data:') ? undefined : m.imagePreview,
      }));
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(lean));
    } catch {
      // storage quota full — ignore
    }
  }, [messages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, busy]);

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
    localStorage.removeItem(CHAT_STORAGE_KEY);
    toast('Riwayat chat dibersihkan.', { badge: 'CLEAN!', tone: 'sky' });
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Chat Catat Transaksi">
        <Link to="/scan" className="btn-ghost text-sm">
          <SvgScanReceipt size={17} className="text-accent" />
          Scan Struk
        </Link>
        <button type="button" onClick={() => openSheet('tx')} className="btn-ghost text-sm">
          <SvgPlusCircle size={17} className="text-accent" />
          Manual
        </button>
      </PageHeader>

      {/* Main Comic Chat Container */}
      <div className="card flex h-[calc(100vh-235px)] min-h-[500px] flex-col overflow-hidden md:h-[calc(100vh-215px)]">
        {/* Chat Top Bar with Mascot + Auto-Save Manga Toggle */}
        <div className="bg-halftone-sky flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-line px-4 py-3 sm:px-5">
          <div className="flex items-center gap-3">
            <div className="relative grid h-11 w-11 place-items-center overflow-hidden rounded-2xl border-2 border-sky-400 bg-surface p-0.5 shadow-[0_3px_0_var(--comic-shadow)]">
              <img src="/mascot-head.png" alt="AMC Bot" className="h-full w-full object-contain" />
              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface bg-emerald-500" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold">AMC Smart Chat</span>
                <span className="manga-badge px-2 py-0.5 text-[10px]">
                  <SvgSparkBurst size={10} /> MULTI-ITEM
                </span>
              </div>
              <p className="text-xs text-muted">Ketik santai seperti chat teman — otomatis jadi rincian transaksi</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5">
              <span className="text-xs font-bold text-fg">Auto-Simpan</span>
              <Toggle checked={autoSave} onChange={setAutoSave} label="Auto-Simpan transaksi chat" />
            </div>
            <button type="button" onClick={clearChat} className="icon-btn !h-9 !w-9" title="Bersihkan chat">
              <SvgRefresh size={16} />
            </button>
          </div>
        </div>

        {/* Chat Messages Feed */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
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
                        ? 'rounded-br-md border-[1.5px] border-sky-600 bg-gradient-to-br from-sky-400 to-cyan-500 font-medium text-white shadow-[0_3px_0_#0284c7] dark:text-slate-950'
                        : 'rounded-bl-md border-[1.5px] border-line bg-surface-2 text-fg shadow-[0_3px_0_var(--comic-shadow-soft)]',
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
                              'rounded-2xl border-[1.5px] bg-surface p-3.5 transition-all',
                              saved
                                ? 'border-emerald-400 shadow-[0_3px_0_rgba(22,163,74,0.28)]'
                                : 'border-sky-300 shadow-[0_3px_0_var(--comic-shadow)]',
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
              <div className="flex items-center gap-1.5 rounded-2xl border-[1.5px] border-line bg-surface-2 px-4 py-3 shadow-[0_3px_0_var(--comic-shadow-soft)]">
                <span className="manga-dot-1 h-2 w-2 rounded-full bg-sky-500" />
                <span className="manga-dot-2 h-2 w-2 rounded-full bg-cyan-500" />
                <span className="manga-dot-3 h-2 w-2 rounded-full bg-sky-400" />
                <span className="ml-1.5 text-xs font-semibold text-muted">Memindai struk...</span>
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Quick Suggestion Chips */}
        <div className="flex gap-1.5 overflow-x-auto border-t border-line/70 bg-surface-2/50 px-4 py-2">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => handleSendText(chip)}
              className="shrink-0 rounded-full border-[1.5px] border-line bg-surface px-3 py-1 text-xs font-bold text-fg shadow-[0_2px_0_var(--comic-shadow-soft)] hover:border-accent hover:bg-accent-soft/50"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Chat Input Bar */}
        <form onSubmit={onSubmit} className="flex items-center gap-2 border-t-[1.5px] border-line bg-surface p-3 sm:px-4">
          <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={onPhotoUpload} />

          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            className="icon-btn shrink-0 text-accent-strong"
            title="Kirim foto struk langsung di chat"
            disabled={busy}
          >
            <SvgCamera size={19} />
          </button>

          <button
            type="button"
            onClick={toggleVoice}
            className={clsx(
              'icon-btn shrink-0',
              listening ? '!border-danger !bg-rose-50 text-danger animate-pulse' : 'text-accent-strong',
            )}
            title={listening ? 'Hentikan suara' : 'Dikte transaksi dengan suara'}
          >
            <SvgMic size={19} active={listening} />
          </button>

          <input
            className="field flex-1 text-sm"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={listening ? 'Mendengarkan suaramu...' : 'Ketik: "Beli kopi 28rb, parkir 5rb"...'}
            disabled={busy}
          />

          <button
            type="submit"
            disabled={!input.trim() || busy}
            className="btn-primary shrink-0 !px-4 !py-2.5 text-sm disabled:opacity-50"
            aria-label="Kirim pesan"
          >
            <SvgSend size={17} />
            <span className="hidden sm:inline">Kirim</span>
          </button>
        </form>
      </div>

      {/* Bottom Helper Hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <SvgChatSpark size={14} className="text-accent" />
          Mendukung singkatan angka: <strong className="text-fg">rb / k / jt / gocap / ceban</strong> & multi-transaksi sekaligus.
        </span>
        <Link to="/spending" className="font-bold text-accent-strong hover:underline">
          Lihat semua transaksi →
        </Link>
      </div>
    </div>
  );
}
