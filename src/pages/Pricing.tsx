import { Check, Sparkles, Infinity as InfinityIcon, ShieldCheck } from 'lucide-react';
import clsx from 'clsx';
import { EARLY_ACCESS, FREE_LIMITS, LIFETIME_PRICE_IDR, PREMIUM_FEATURES } from '../lib/plan';
import { useStore } from '../lib/store';
import { useMoney } from '../lib/format';
import { PageHeader } from '../components/ui';

export default function PricingPage() {
  const { plan, setPlan } = useStore();
  const money = useMoney();

  return (
    <div className="space-y-7">
      <PageHeader title="Paket & Lifetime" />

      <div className="card p-6 sm:p-8 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3.5 py-1 text-xs font-bold text-accent-strong">
          <Sparkles size={13} /> {EARLY_ACCESS ? 'Masa Percobaan Awal Aktif' : 'Tanpa Langganan Bulanan'}
        </span>
        <h2 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
          Mulai gratis tanpa akun. Sekali bayar untuk selamanya.
        </h2>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-muted sm:text-base">
          {EARLY_ACCESS
            ? 'Saat ini AMC sedang dalam masa percobaan awal: seluruh fitur Premium dibuka 100% GRATIS untuk semua orang. Setelah masa percobaan selesai, Anda cukup membayar sekali seumur hidup — tanpa tagihan bulanan.'
            : 'Gunakan paket Free selamanya di satu perangkat, atau buka seluruh fitur tanpa batas dengan sekali bayar seumur hidup.'}
        </p>
      </div>

      {/* Pricing Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {/* Free Tier */}
        <div className="card flex flex-col justify-between p-6">
          <div>
            <div className="text-sm font-bold text-muted">Free</div>
            <div className="num mt-2 text-3xl font-extrabold">{money(0)}</div>
            <p className="mt-1 text-xs text-muted">Seluruh aplikasi dasar di satu perangkat, tanpa akun.</p>
            <ul className="mt-5 space-y-2.5 text-sm">
              <li className="flex items-center gap-2"><Check size={15} className="text-accent" /> Hingga {FREE_LIMITS.cards} kartu & limit kredit</li>
              <li className="flex items-center gap-2"><Check size={15} className="text-accent" /> Hingga {FREE_LIMITS.assets} aset & {FREE_LIMITS.goals} target</li>
              <li className="flex items-center gap-2"><Check size={15} className="text-accent" /> Hingga {FREE_LIMITS.bills} tagihan, {FREE_LIMITS.installments} cicilan, {FREE_LIMITS.mortgages} KPR</li>
              <li className="flex items-center gap-2"><Check size={15} className="text-accent" /> {FREE_LIMITS.transactionsPerMonth} transaksi / bulan</li>
              <li className="flex items-center gap-2"><Check size={15} className="text-accent" /> 100% offline & privat</li>
            </ul>
          </div>
          <div className="mt-6">
            <span className="block w-full rounded-full bg-surface-2 py-2.5 text-center text-xs font-semibold text-muted">
              Tersedia Selamanya
            </span>
          </div>
        </div>

        {/* Early Access Tier */}
        <div
          className={clsx(
            'card relative flex flex-col justify-between p-6 ring-2',
            EARLY_ACCESS ? 'ring-accent' : 'ring-transparent opacity-75',
          )}
        >
          {EARLY_ACCESS && (
            <span className="absolute -top-3 left-6 rounded-full bg-primary px-3 py-0.5 text-[11px] font-bold text-primary-fg">
              Aktif Sekarang · Gratis
            </span>
          )}
          <div>
            <div className="text-sm font-bold text-accent-strong">Early Access Trial</div>
            <div className="num mt-2 text-3xl font-extrabold">{money(0)}</div>
            <p className="mt-1 text-xs text-muted">Semua fitur Premium terbuka gratis selama masa rilis awal AMC.</p>
            <ul className="mt-5 space-y-2.5 text-sm">
              <li className="flex items-center gap-2"><Check size={15} className="text-accent" /> Semua 16 tile di halaman Ringkasan</li>
              <li className="flex items-center gap-2"><Check size={15} className="text-accent" /> Kartu, aset, tagihan & transaksi tanpa batas</li>
              <li className="flex items-center gap-2"><Check size={15} className="text-accent" /> Forecast 30/60/90 hari & Rencana Lunas</li>
              <li className="flex items-center gap-2"><Check size={15} className="text-accent" /> Portofolio P&L & Quick Add SMS Bank</li>
            </ul>
          </div>
          <div className="mt-6">
            <span className="block w-full rounded-full bg-accent-soft py-2.5 text-center text-xs font-bold text-accent-strong">
              {EARLY_ACCESS ? 'Sedang Dinikmati Semua Pengguna' : 'Masa Percobaan Selesai'}
            </span>
          </div>
        </div>

        {/* One-Time Lifetime Tier */}
        <div className="card relative flex flex-col justify-between p-6 ring-1 ring-line">
          <span className="absolute -top-3 left-6 inline-flex items-center gap-1 rounded-full bg-primary px-3 py-0.5 text-[11px] font-bold text-primary-fg">
            <InfinityIcon size={12} /> Best Value · Sekali Seumur Hidup
          </span>
          <div>
            <div className="text-sm font-bold">AMC Lifetime</div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="num text-3xl font-extrabold">{money(LIFETIME_PRICE_IDR)}</span>
              <span className="text-xs text-muted">sekali bayar</span>
            </div>
            <p className="mt-1 text-xs text-muted">Bayar satu kali, miliki selamanya. Tanpa biaya bulanan atau tahunan.</p>
            <ul className="mt-5 space-y-2.5 text-sm">
              <li className="flex items-center gap-2"><Check size={15} className="text-accent" /> Seluruh fitur Premium selamanya</li>
              <li className="flex items-center gap-2"><Check size={15} className="text-accent" /> Backup, sinkronisasi & berbagi pasangan</li>
              <li className="flex items-center gap-2"><Check size={15} className="text-accent" /> Semua pembaruan fitur mendatang</li>
              <li className="flex items-center gap-2"><Check size={15} className="text-accent" /> Mendukung pengembangan independen AMC</li>
            </ul>
          </div>
          <div className="mt-6">
            {plan.tier === 'lifetime' ? (
              <button
                onClick={() => setPlan({ tier: 'free', purchasedAt: null })}
                className="btn-ghost w-full justify-center text-xs"
              >
                Lifetime Aktif ✓ (Klik untuk Reset)
              </button>
            ) : (
              <button
                onClick={() => setPlan({ tier: 'lifetime', purchasedAt: new Date().toISOString() })}
                className="btn-primary w-full justify-center"
              >
                {EARLY_ACCESS ? 'Klaim / Simulasi Lifetime' : 'Aktifkan Lifetime'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* All 9 Premium Features Grid */}
      <div>
        <h3 className="mb-3 text-lg font-bold">Semua Fitur Premium yang Termasuk</h3>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {PREMIUM_FEATURES.map((f) => (
            <div key={f.title} className="card flex items-start gap-3 p-4">
              <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-strong">
                <ShieldCheck size={16} />
              </div>
              <div>
                <div className="text-sm font-bold">{f.title}</div>
                <div className="mt-0.5 text-xs text-muted">{f.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
