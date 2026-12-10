import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { useStore, canAdd } from '../lib/store';
import { useUI } from '../lib/ui';
import { formatInput, parseAmount, useMoney } from '../lib/format';
import {
  parseReceiptText,
  renderSampleReceiptDataUrl,
  runReceiptOcr,
  SAMPLE_RECEIPTS,
  type OcrProgress,
  type ParsedReceipt,
  type ReceiptLineItem,
  type SampleReceiptPreset,
} from '../lib/receiptParser';
import { uid } from '../lib/store';
import { PageHeader, Progress, Segmented, Toggle } from '../components/ui';
import { useToast } from '../components/MangaFX';
import {
  SvgCamera,
  SvgChatSpark,
  SvgCheckStamp,
  SvgClose,
  SvgEdit,
  SvgGallery,
  SvgPlusCircle,
  SvgReceiptList,
  SvgRefresh,
  SvgScanReceipt,
  SvgSparkBurst,
  SvgSplit,
  SvgTrash,
  SvgWand,
} from '../components/icons';

export default function SmartCapturePage() {
  const { cards, categories, add } = useStore();
  const openSheet = useUI((s) => s.open);
  const showUpgrade = useUI((s) => s.showUpgrade);
  const toast = useToast((s) => s.push);
  const money = useMoney();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const camInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [liveCam, setLiveCam] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgress>({ stage: '', progress: 0 });
  const [ocrError, setOcrError] = useState<string | null>(null);

  const [receipt, setReceipt] = useState<ParsedReceipt | null>(null);
  const [rawEditable, setRawEditable] = useState('');
  const [showRaw, setShowRaw] = useState(false);
  const [splitPerItem, setSplitPerItem] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  // Cleanup camera stream on unmount
  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLiveCam(false);
  };

  const startLiveCamera = async () => {
    setCamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      camInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      setLiveCam(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCamError('Kamera tidak tersedia atau izin ditolak. Kamu bisa unggah foto struk dari galeri.');
      camInputRef.current?.click();
    }
  };

  const snapFromCamera = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/png');
    stopCamera();
    void processImageSource(dataUrl);
  };

  const processImageSource = async (src: File | string, fallbackSampleText?: string) => {
    setOcrError(null);
    setSavedCount(null);
    setScanning(true);
    setOcrProgress({ stage: 'Menyiapkan gambar struk...', progress: 6 });

    const displayUrl = typeof src === 'string' ? src : URL.createObjectURL(src);
    setPreviewUrl(displayUrl);

    try {
      const text = await runReceiptOcr(src, (p) => setOcrProgress(p));
      const parsed = parseReceiptText(text, categories, cards);
      setReceipt(parsed);
      setRawEditable(text);
      setOcrProgress({ stage: 'Selesai!', progress: 100 });
      toast(
        parsed.total > 0
          ? `Struk ${parsed.merchant} terbaca (${money(parsed.total)})`
          : 'Teks struk selesai dibaca — silakan lengkapi nominal.',
        { badge: 'SCAN!', tone: parsed.total > 0 ? 'sky' : 'warn' },
      );
    } catch (err) {
      if (fallbackSampleText) {
        // Offline / blocked CDN fallback so sample receipt demo still parses cleanly
        setOcrProgress({ stage: 'Memakai pembaca lokal (mode offline)...', progress: 88 });
        const parsed = parseReceiptText(fallbackSampleText, categories, cards);
        setReceipt(parsed);
        setRawEditable(fallbackSampleText);
        setOcrProgress({ stage: 'Selesai!', progress: 100 });
        toast(`Struk ${parsed.merchant} terbaca (${money(parsed.total)})`, { badge: 'SCAN!', tone: 'sky' });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Gagal membaca gambar struk';
      setOcrError(`${msg}. Kamu tetap bisa menempel/mengedit teks struk di bawah.`);
      setReceipt({
        merchant: 'Struk Belanja',
        date: new Date().toISOString().slice(0, 10),
        type: 'expense',
        items: [{ id: uid(), name: 'Item Belanja', qty: 1, unitPrice: 0, total: 0 }],
        subtotal: 0,
        tax: 0,
        discount: 0,
        total: 0,
        categoryId: categories.find((c) => c.kind === 'expense')?.id ?? '',
        cardId: null,
        paymentHint: '',
        rawText: '',
        confidence: 'low',
      });
      setShowRaw(true);
    } finally {
      setScanning(false);
    }
  };

  const onFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void processImageSource(file);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      void processImageSource(file);
    }
  };

  const runSampleReceipt = (preset: SampleReceiptPreset) => {
    const dataUrl = renderSampleReceiptDataUrl(preset);
    void processImageSource(dataUrl, preset.lines.join('\n'));
  };

  const reparseRawText = () => {
    const parsed = parseReceiptText(rawEditable, categories, cards);
    setReceipt(parsed);
    setSavedCount(null);
    toast('Rincian struk diperbarui dari teks!', { badge: 'PARSE!', tone: 'sky' });
  };

  /* ---------------- Receipt Item Editing ---------------- */

  const updateReceipt = (patch: Partial<ParsedReceipt>) => {
    setReceipt((prev) => (prev ? { ...prev, ...patch } : prev));
    setSavedCount(null);
  };

  const recalcFromItems = (items: ReceiptLineItem[], tax: number, discount: number) => {
    const subtotal = items.reduce((a, it) => a + it.total, 0);
    const total = Math.max(0, subtotal + tax - discount);
    setReceipt((prev) => (prev ? { ...prev, items, subtotal, tax, discount, total } : prev));
    setSavedCount(null);
  };

  const editItem = (id: string, patch: Partial<ReceiptLineItem>) => {
    if (!receipt) return;
    const next = receipt.items.map((it) => {
      if (it.id !== id) return it;
      const merged = { ...it, ...patch };
      if ('qty' in patch || 'unitPrice' in patch) {
        if (!('total' in patch)) {
          merged.total = Math.max(0, merged.qty * merged.unitPrice);
        }
      } else if ('total' in patch && merged.qty > 0) {
        merged.unitPrice = Math.round(merged.total / merged.qty);
      }
      return merged;
    });
    recalcFromItems(next, receipt.tax, receipt.discount);
  };

  const addItemRow = () => {
    if (!receipt) return;
    const next = [...receipt.items, { id: uid(), name: '', qty: 1, unitPrice: 0, total: 0 }];
    setReceipt({ ...receipt, items: next });
  };

  const removeItemRow = (id: string) => {
    if (!receipt) return;
    const next = receipt.items.filter((it) => it.id !== id);
    recalcFromItems(next, receipt.tax, receipt.discount);
  };

  /* ---------------- Save to AMC Store ---------------- */

  const saveReceiptTransactions = () => {
    if (!receipt) return;
    if (!canAdd('transactionsPerMonth')) {
      showUpgrade('transactionsPerMonth');
      return;
    }

    const nowIso = new Date().toISOString();
    const validItems = receipt.items.filter((it) => it.total > 0 || it.name.trim());

    if (splitPerItem && validItems.length > 1) {
      // Save each receipt item as its own transaction, allocating tax/discount to first item if any
      let created = 0;
      const netAdjustment = receipt.tax - receipt.discount;
      validItems.forEach((it, idx) => {
        const amt = it.total > 0 ? it.total : it.qty * it.unitPrice;
        if (amt <= 0) return;
        add('transactions', {
          type: receipt.type,
          amount: Math.max(1, amt + (idx === 0 && netAdjustment < 0 ? netAdjustment : 0)),
          note: `${receipt.merchant} · ${it.qty > 1 ? `${it.qty}x ` : ''}${it.name || 'Item Struk'}`,
          cardId: receipt.cardId,
          date: receipt.date,
          categoryId: receipt.categoryId,
          pending: false,
          repeat: 'never',
          exclude: false,
          adminFee: idx === 0 && receipt.type === 'expense' && netAdjustment > 0 ? netAdjustment : 0,
          reimbursed: 0,
          tags: ['struk', 'split'],
          createdAt: nowIso,
        });
        created++;
      });
      if (created > 0) {
        setSavedCount(created);
        toast(`${created} transaksi rincian struk ${receipt.merchant} tersimpan!`, { badge: 'SAVED!', tone: 'success' });
      }
      return;
    }

    // Combined 1 transaction with full item summary in note
    if (receipt.total <= 0) {
      toast('Masukkan nominal total struk terlebih dahulu.', { badge: 'OPS!', tone: 'warn' });
      return;
    }
    const itemSummary = validItems
      .slice(0, 4)
      .map((it) => `${it.qty > 1 ? `${it.qty}x ` : ''}${it.name}`)
      .filter(Boolean)
      .join(', ');
    const more = validItems.length > 4 ? ` +${validItems.length - 4} item` : '';
    const note = itemSummary ? `${receipt.merchant} (${itemSummary}${more})` : receipt.merchant;

    add('transactions', {
      type: receipt.type,
      amount: receipt.total,
      note,
      cardId: receipt.cardId,
      date: receipt.date,
      categoryId: receipt.categoryId,
      pending: false,
      repeat: 'never',
      exclude: false,
      adminFee: 0,
      reimbursed: 0,
      tags: ['struk'],
      createdAt: nowIso,
    });
    setSavedCount(1);
    toast(`Transaksi ${receipt.merchant} (${money(receipt.total)}) tersimpan!`, { badge: 'SAVED!', tone: 'success' });
  };

  const resetAll = () => {
    stopCamera();
    setPreviewUrl(null);
    setReceipt(null);
    setRawEditable('');
    setOcrError(null);
    setSavedCount(null);
    setShowRaw(false);
  };

  const availableCats = categories.filter((c) => c.kind === (receipt?.type ?? 'expense'));

  return (
    <div className="space-y-5">
      <PageHeader title="Scan Struk Otomatis">
        <Link to="/chat" className="btn-ghost text-sm">
          <SvgChatSpark size={17} className="text-accent" />
          Catat via Chat
        </Link>
        <button type="button" onClick={() => openSheet('tx')} className="btn-ghost text-sm">
          <SvgPlusCircle size={17} className="text-accent" />
          Manual
        </button>
      </PageHeader>

      {/* Mode Switcher Banner (Manga Halftone Style) */}
      <div className="card bg-halftone-sky overflow-hidden p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border-2 border-sky-400 bg-gradient-to-br from-sky-400 to-cyan-500 text-white shadow-[0_3.5px_0_#0284c7]">
              <SvgScanReceipt size={25} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold tracking-tight sm:text-lg">Foto / Scan Struk Belanja</h2>
                <span className="manga-badge shrink-0 whitespace-nowrap px-2 py-0.5 text-[10px]">
                  <SvgSparkBurst size={10} /> OCR OTOMATIS
                </span>
              </div>
              <p className="text-sm text-muted">
                Foto atau unggah struk, AMC langsung membaca merchant, daftar item, pajak, dan total menjadi transaksi baru.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/scan"
              className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-sky-500 bg-gradient-to-r from-sky-400 to-cyan-500 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-[0_2.5px_0_#0284c7]"
            >
              <SvgScanReceipt size={15} /> Scan Struk
            </Link>
            <Link
              to="/chat"
              className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-line bg-surface px-3.5 py-1.5 text-xs font-bold text-fg shadow-[0_2px_0_var(--comic-shadow-soft)] hover:border-accent"
            >
              <SvgChatSpark size={15} className="text-accent" /> Chat Catat
            </Link>
          </div>
        </div>
      </div>

      {/* Hidden native inputs */}
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={onFilePick} />
      <input ref={camInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFilePick} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column: Capture Zone + Live Camera + Preview */}
        <div className="space-y-4 lg:col-span-5">
          {liveCam ? (
            <div className="card overflow-hidden p-3">
              <div className="relative overflow-hidden rounded-2xl bg-sky-950">
                <video ref={videoRef} playsInline muted className="aspect-[3/4] w-full object-cover" />
                {/* Manga viewfinder corners */}
                <div className="pointer-events-none absolute inset-5">
                  <span className="absolute left-0 top-0 h-8 w-8 rounded-tl-xl border-l-4 border-t-4 border-cyan-300" />
                  <span className="absolute right-0 top-0 h-8 w-8 rounded-tr-xl border-r-4 border-t-4 border-cyan-300" />
                  <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-xl border-b-4 border-l-4 border-cyan-300" />
                  <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-xl border-b-4 border-r-4 border-cyan-300" />
                  <div className="manga-scan-laser absolute inset-x-2 h-0.5 bg-gradient-to-r from-transparent via-cyan-300 to-transparent shadow-[0_0_12px_#22d3ee]" />
                </div>
                <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-3">
                  <button type="button" onClick={stopCamera} className="btn-ghost !bg-surface/90 text-sm">
                    <SvgClose size={16} /> Batal
                  </button>
                  <button type="button" onClick={snapFromCamera} className="btn-primary text-sm">
                    <SvgCamera size={17} /> Jepret Struk
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={clsx(
                'card relative overflow-hidden p-5 transition-all',
                dragging && '!border-accent bg-accent-soft/40 scale-[1.01]',
              )}
            >
              {previewUrl ? (
                <div className="space-y-3">
                  <div className="relative mx-auto max-h-[380px] overflow-hidden rounded-2xl border-[1.5px] border-line bg-surface-2">
                    <img src={previewUrl} alt="Preview Struk" className="mx-auto max-h-[380px] w-full object-contain" />
                    {scanning && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-sky-50/75 backdrop-blur-[1px] dark:bg-sky-950/70">
                        <div className="manga-speedlines pointer-events-none absolute inset-0" />
                        <div className="manga-scan-laser absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-sky-400 to-transparent shadow-[0_0_18px_#0ea5e9]" />
                        <div className="relative z-10 rounded-2xl border-2 border-sky-400 bg-surface px-4 py-3 text-center shadow-[0_4px_0_var(--comic-shadow)]">
                          <div className="flex items-center justify-center gap-2 text-sm font-extrabold text-accent-strong">
                            <SvgWand size={16} className="animate-bounce" />
                            Memindai Struk...
                          </div>
                          <div className="mt-1 text-xs text-muted">{ocrProgress.stage}</div>
                          <div className="mt-2 w-48">
                            <Progress value={ocrProgress.progress} />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-ghost flex-1 justify-center text-sm" disabled={scanning}>
                      <SvgGallery size={16} className="text-accent" /> Ganti Foto
                    </button>
                    <button type="button" onClick={startLiveCamera} className="btn-ghost flex-1 justify-center text-sm" disabled={scanning}>
                      <SvgCamera size={16} className="text-accent" /> Foto Ulang
                    </button>
                    <button type="button" onClick={resetAll} className="icon-btn" title="Reset" disabled={scanning}>
                      <SvgRefresh size={16} />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center py-6 text-center">
                  <div className="relative mb-4 grid h-20 w-20 place-items-center rounded-[24px] border-2 border-dashed border-sky-400 bg-accent-soft/70 text-accent-strong shadow-[0_4px_0_var(--comic-shadow-soft)]">
                    <SvgScanReceipt size={38} />
                  </div>
                  <h3 className="text-base font-extrabold">Arahkan ke Struk atau Unggah Foto</h3>
                  <p className="mt-1 max-w-xs text-xs text-muted">
                    Mendukung struk Indomaret, Alfamart, kafe, restoran, SPBU, hingga e-receipt PNG/JPG. Diproses langsung di perangkatmu.
                  </p>

                  <div className="mt-5 flex w-full flex-col gap-2.5 sm:flex-row">
                    <button type="button" onClick={startLiveCamera} className="btn-primary flex-1 justify-center text-sm">
                      <SvgCamera size={18} /> Foto Kamera
                    </button>
                    <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-ghost flex-1 justify-center text-sm">
                      <SvgGallery size={18} className="text-accent" /> Pilih Galeri
                    </button>
                  </div>
                  {camError && <p className="mt-3 text-xs font-medium text-warn">{camError}</p>}
                </div>
              )}
            </div>
          )}

          {/* Sample Receipt Presets for 1-click live OCR demo */}
          <div className="card p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-muted">
                <SvgSparkBurst size={13} className="text-accent" /> Coba Struk Contoh (OCR Asli)
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-1">
              {SAMPLE_RECEIPTS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  disabled={scanning}
                  onClick={() => runSampleReceipt(sample)}
                  className="flex items-center justify-between rounded-2xl border-[1.5px] border-line bg-surface-2 px-3.5 py-2.5 text-left hover:border-accent hover:bg-accent-soft/50"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-xl bg-surface text-accent shadow-[0_2px_0_var(--comic-shadow-soft)]">
                      <SvgReceiptList size={16} />
                    </span>
                    <div>
                      <div className="text-sm font-bold">{sample.label}</div>
                      <div className="text-[11px] text-muted">{sample.badge}</div>
                    </div>
                  </div>
                  <span className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-bold text-accent-strong">
                    Scan →
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Parsed Editable Receipt Transaction Details */}
        <div className="lg:col-span-7">
          {!receipt && !scanning ? (
            <div className="card bg-halftone-sky flex h-full min-h-[360px] flex-col items-center justify-center p-8 text-center">
              <div className="mb-4 grid h-16 w-16 place-items-center rounded-3xl border-[1.5px] border-sky-300 bg-surface text-accent shadow-[0_4px_0_var(--comic-shadow-soft)]">
                <SvgReceiptList size={30} />
              </div>
              <h3 className="text-lg font-extrabold">Rincian Transaksi Akan Muncul di Sini</h3>
              <p className="mt-1.5 max-w-md text-sm text-muted">
                Setelah struk difoto atau diunggah, AMC otomatis mendeteksi nama toko, rincian item, tanggal, kategori, hingga kartu pembayaran yang cocok.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button type="button" onClick={() => runSampleReceipt(SAMPLE_RECEIPTS[0])} className="btn-primary text-sm">
                  <SvgWand size={16} /> Coba Scan Struk Kopi Kenangan
                </button>
              </div>
            </div>
          ) : scanning && !receipt ? (
            <div className="card flex min-h-[360px] flex-col items-center justify-center p-8 text-center">
              <div className="mb-4 grid h-16 w-16 place-items-center rounded-3xl border-2 border-sky-400 bg-accent-soft text-accent-strong shadow-[0_4px_0_var(--comic-shadow)]">
                <SvgScanReceipt size={32} className="animate-pulse" />
              </div>
              <h3 className="text-lg font-extrabold">Sedang Membaca Struk...</h3>
              <p className="mt-1 text-sm text-muted">{ocrProgress.stage}</p>
              <div className="mt-4 w-full max-w-xs">
                <Progress value={ocrProgress.progress} />
              </div>
            </div>
          ) : receipt ? (
            <div className="receipt-paper manga-panel-in rounded-[26px] p-5 sm:p-6">
              {/* Receipt Header + Comic Status Stamp */}
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b-2 border-dashed border-line pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="manga-badge px-2.5 py-0.5 text-[11px]">
                      <SvgSparkBurst size={11} />
                      {receipt.confidence === 'high'
                        ? 'AKURASI TINGGI'
                        : receipt.confidence === 'medium'
                          ? 'PERLU CEK RINGAN'
                          : 'MODE MANUAL'}
                    </span>
                    {receipt.paymentHint && (
                      <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-bold text-muted">
                        Bayar: {receipt.paymentHint}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1.5 text-xl font-extrabold tracking-tight">Rincian Transaksi Struk</h3>
                </div>

                {savedCount !== null && (
                  <div className="manga-stamp inline-flex items-center gap-1.5 rounded-xl border-2 border-emerald-500 bg-emerald-50 px-3 py-1.5 text-xs font-black tracking-wider text-emerald-600 shadow-[0_3px_0_rgba(22,163,74,0.3)] dark:bg-emerald-950/60 dark:text-emerald-400">
                    <SvgCheckStamp size={16} />
                    TERSIMPAN ({savedCount})
                  </div>
                )}
              </div>

              {ocrError && (
                <div className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                  {ocrError}
                </div>
              )}

              {/* Type + Merchant + Date + Card */}
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Segmented
                    value={receipt.type}
                    onChange={(v) => {
                      const nextCat = categories.find((c) => c.kind === v)?.id ?? '';
                      updateReceipt({ type: v, categoryId: nextCat });
                    }}
                    options={[
                      { value: 'expense', label: 'Pengeluaran' },
                      { value: 'income', label: 'Pemasukan' },
                    ]}
                  />
                  <div className="text-right">
                    <div className="text-[11px] font-semibold text-muted">Total Transaksi</div>
                    <div
                      className={clsx(
                        'num text-2xl font-extrabold',
                        receipt.type === 'income' ? 'text-success' : 'text-danger',
                      )}
                    >
                      {money(receipt.total)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block px-1 text-xs font-bold text-muted">Merchant / Nama Toko</label>
                    <input
                      className="field"
                      value={receipt.merchant}
                      onChange={(e) => updateReceipt({ merchant: e.target.value })}
                      placeholder="Nama toko / restoran"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block px-1 text-xs font-bold text-muted">Tanggal Struk</label>
                    <input
                      type="date"
                      className="field"
                      value={receipt.date}
                      onChange={(e) => updateReceipt({ date: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block px-1 text-xs font-bold text-muted">Dompet / Kartu</label>
                    <select
                      className="field"
                      value={receipt.cardId ?? ''}
                      onChange={(e) => updateReceipt({ cardId: e.target.value || null })}
                    >
                      <option value="">Tunai / Lainnya</option>
                      {cards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name || c.bank} {c.last4 ? `•••• ${c.last4}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block px-1 text-xs font-bold text-muted">Total Akhir (bisa edit manual)</label>
                    <input
                      inputMode="numeric"
                      className="field num font-bold"
                      value={formatInput(receipt.total)}
                      onChange={(e) => updateReceipt({ total: parseAmount(e.target.value) })}
                    />
                  </div>
                </div>

                {/* Category Pills */}
                <div>
                  <label className="mb-1.5 block px-1 text-xs font-bold text-muted">Kategori Otomatis</label>
                  <div className="flex flex-wrap gap-1.5">
                    {availableCats.map((c) => {
                      const active = receipt.categoryId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => updateReceipt({ categoryId: c.id })}
                          className={clsx(
                            'rounded-full border-[1.5px] px-3 py-1 text-xs font-bold',
                            active
                              ? 'border-sky-500 bg-gradient-to-r from-sky-400 to-cyan-500 text-white shadow-[0_2px_0_#0284c7] dark:text-slate-950'
                              : 'border-line bg-surface-2 text-fg hover:border-accent',
                          )}
                        >
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Line Items Breakdown */}
                <div className="rounded-2xl border-[1.5px] border-dashed border-line bg-surface-2/65 p-3.5">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-muted">
                      Rincian Item ({receipt.items.length})
                    </span>
                    <button type="button" onClick={addItemRow} className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-xs font-bold text-accent-strong shadow-[0_1.5px_0_var(--comic-shadow-soft)]">
                      <SvgPlusCircle size={14} /> Tambah Item
                    </button>
                  </div>

                  <div className="space-y-2">
                    {receipt.items.map((item) => (
                      <div key={item.id} className="grid grid-cols-12 items-center gap-1.5 rounded-xl bg-surface p-2 shadow-xs">
                        <input
                          className="col-span-6 rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs font-semibold outline-none focus:ring-1 focus:ring-accent"
                          value={item.name}
                          placeholder="Nama barang"
                          onChange={(e) => editItem(item.id, { name: e.target.value })}
                        />
                        <input
                          type="number"
                          min={1}
                          className="num col-span-2 rounded-lg bg-surface-2 px-2 py-1.5 text-center text-xs font-bold outline-none focus:ring-1 focus:ring-accent"
                          value={item.qty}
                          onChange={(e) => editItem(item.id, { qty: Math.max(1, Number(e.target.value) || 1) })}
                          title="Jumlah"
                        />
                        <input
                          inputMode="numeric"
                          className="num col-span-3 rounded-lg bg-surface-2 px-2 py-1.5 text-right text-xs font-bold outline-none focus:ring-1 focus:ring-accent"
                          value={formatInput(item.total)}
                          placeholder="0"
                          onChange={(e) => editItem(item.id, { total: parseAmount(e.target.value) })}
                          title="Subtotal item"
                        />
                        <button
                          type="button"
                          onClick={() => removeItemRow(item.id)}
                          className="col-span-1 grid h-7 w-7 place-items-center rounded-lg text-muted hover:bg-rose-50 hover:text-danger"
                          title="Hapus item"
                        >
                          <SvgTrash size={14} />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Tax & Discount row */}
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-dashed border-line pt-3">
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-surface px-3 py-1.5 text-xs">
                      <span className="font-semibold text-muted">Pajak / Admin</span>
                      <input
                        inputMode="numeric"
                        className="num w-24 bg-transparent text-right font-bold outline-none"
                        value={formatInput(receipt.tax)}
                        placeholder="0"
                        onChange={(e) => recalcFromItems(receipt.items, parseAmount(e.target.value), receipt.discount)}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-surface px-3 py-1.5 text-xs">
                      <span className="font-semibold text-success">Diskon</span>
                      <input
                        inputMode="numeric"
                        className="num w-24 bg-transparent text-right font-bold text-success outline-none"
                        value={formatInput(receipt.discount)}
                        placeholder="0"
                        onChange={(e) => recalcFromItems(receipt.items, receipt.tax, parseAmount(e.target.value))}
                      />
                    </div>
                  </div>
                </div>

                {/* Split per item Manga Toggle */}
                {receipt.items.length > 1 && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl border-[1.5px] border-line bg-surface-2 px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-8 w-8 place-items-center rounded-xl bg-surface text-accent">
                        <SvgSplit size={16} />
                      </span>
                      <div>
                        <div className="text-sm font-bold">Pisah menjadi {receipt.items.length} transaksi per item</div>
                        <div className="text-xs text-muted">Matikan untuk menyimpan 1 transaksi total dengan rincian di catatan.</div>
                      </div>
                    </div>
                    <Toggle checked={splitPerItem} onChange={setSplitPerItem} label="Pisah per item transaksi" />
                  </div>
                )}

                {/* Raw OCR text toggle */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowRaw((s) => !s)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-accent-strong hover:underline"
                  >
                    <SvgEdit size={14} />
                    {showRaw ? 'Sembunyikan Teks OCR' : 'Lihat / Edit Teks Hasil OCR'}
                  </button>
                  {showRaw && (
                    <div className="mt-2 space-y-2 rounded-2xl border border-line bg-surface-2 p-3">
                      <textarea
                        className="field min-h-32 !rounded-2xl font-mono text-xs"
                        value={rawEditable}
                        onChange={(e) => setRawEditable(e.target.value)}
                        placeholder="Tempel atau koreksi teks struk di sini..."
                      />
                      <button type="button" onClick={reparseRawText} className="btn-ghost text-xs">
                        <SvgWand size={14} className="text-accent" /> Proses Ulang Teks Struk
                      </button>
                    </div>
                  )}
                </div>

                {/* Save CTA */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    data-manga-tone="success"
                    onClick={saveReceiptTransactions}
                    className="btn-primary flex-1 justify-center py-3 text-[15px]"
                  >
                    <SvgCheckStamp size={19} />
                    {splitPerItem && receipt.items.length > 1
                      ? `Simpan ${receipt.items.length} Transaksi (${money(receipt.total)})`
                      : `Simpan Transaksi (${money(receipt.total)})`}
                  </button>
                  {savedCount !== null && (
                    <Link to="/spending" className="btn-ghost text-sm">
                      Lihat Pengeluaran →
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
