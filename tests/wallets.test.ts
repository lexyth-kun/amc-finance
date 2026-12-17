import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROVIDERS } from '../src/lib/notif/providers.ts';
import { PROVIDER_LOGOS, providerBrand, walletBrand } from '../src/lib/wallets.ts';

const publicDir = path.resolve(process.cwd(), 'public');

const assetExists = (logoPath?: string) =>
  Boolean(logoPath && logoPath.startsWith('/bank-logos/') && fs.existsSync(path.join(publicDir, logoPath.slice(1))));

describe('logo resmi bank & e-wallet', () => {
  it('setiap provider Auto-Catat punya file logo resmi di public/bank-logos/', () => {
    for (const p of PROVIDERS) {
      const logo = PROVIDER_LOGOS[p.key];
      expect(logo, `provider ${p.key} harus punya logo`).toBeTruthy();
      expect(assetExists(logo), `file ${logo} harus ada`).toBe(true);
      expect(providerBrand(p.key).logo).toBe(logo);
    }
  });

  it('mencocokkan preset dompet & bank Indonesia ke logo resminya', () => {
    const cases: [string, string, string][] = [
      ['GoPay', 'GoPay', '/bank-logos/gopay.webp'],
      ['BCA', 'BCA', '/bank-logos/bca.webp'],
      ['BCA', 'myBCA', '/bank-logos/mybca.webp'],
      ['BCA Digital', 'blu by BCA Digital', '/bank-logos/blu.webp'],
      ['SeaBank', 'SeaBank', '/bank-logos/seabank.webp'],
      ['Bank Jago', 'Bank Jago', '/bank-logos/jago.webp'],
      ['BRI', 'BRImo', '/bank-logos/bri.webp'],
      ['BRI', 'Qita by BRI', '/bank-logos/qita.webp'],
      ['Mandiri', "Livin' by Mandiri", '/bank-logos/mandiri.webp'],
      ['OVO', 'OVO', '/bank-logos/ovo.webp'],
      ['ShopeePay', 'ShopeePay', '/bank-logos/shopeepay.webp'],
      ['DANA', 'DANA', '/bank-logos/dana.webp'],
      ['Superbank', 'Superbank', '/bank-logos/superbank.webp'],
      ['BNI', 'BNI Taplus', '/bank-logos/bni.webp'],
      ['BNI', 'wondr by BNI', '/bank-logos/wondr.webp'],
      ['BSI', 'BSI Mobile', '/bank-logos/bsi.webp'],
      ['CIMB Niaga', 'OCTO Savers', '/bank-logos/cimb.webp'],
      ['PermataBank', 'Permata ME', '/bank-logos/permata.webp'],
      ['Jenius', 'Jenius BTPN', '/bank-logos/jenius.webp'],
      ['LinkAja', 'LinkAja', '/bank-logos/linkaja.webp'],
      ['Danamon', 'Danamon', '/bank-logos/danamon.webp'],
      ['Bank Mega', 'Mega Travel', '/bank-logos/mega.webp'],
      ['Maybank', 'Maybank Premier', '/bank-logos/maybank.webp'],
      ['UOB', 'UOB TMRW', '/bank-logos/uob.webp'],
      ['DBS', 'digibank DBS', '/bank-logos/dbs.webp'],
      ['OCBC', 'OCBC 90N', '/bank-logos/ocbc.webp'],
      ['HSBC', 'HSBC Premier', '/bank-logos/hsbc.webp'],
      ['Standard Chartered', 'Standard Chartered', '/bank-logos/stanchart.webp'],
      ['BCA', 'BCA American Express Platinum', '/bank-logos/bca.webp'],
      ['Danamon', 'Danamon Amex Gold', '/bank-logos/danamon.webp'],
      ['American Express', 'Amex Platinum Metal', '/bank-logos/amex.webp'],
      ['Chase', 'Chase Sapphire Reserve', '/bank-logos/chase.webp'],
      ['Citi', 'Citi PremierMiles', '/bank-logos/citi.webp'],
      ['Revolut', 'Revolut Ultra', '/bank-logos/revolut.webp'],
    ];

    for (const [bank, name, expectedLogo] of cases) {
      const b = walletBrand({ bank, name, type: 'debit' });
      expect(b.logo, `${bank} / ${name}`).toBe(expectedLogo);
      expect(assetExists(b.logo), `file ${expectedLogo} harus ada`).toBe(true);
    }
  });

  it('aplikasi kustom Auto-Catat yang menyebut nama bank tetap mendapat logo resminya', () => {
    expect(providerBrand('custom-wondr', 'wondr by BNI').logo).toBe('/bank-logos/wondr.webp');
    expect(providerBrand('custom-bsi', 'BYOND by BSI').logo).toBe('/bank-logos/bsi.webp');
    expect(providerBrand('custom-koperasi', 'Koperasi Maju').logo).toBeUndefined();
  });

  it('Tunai dan dompet tak dikenal jatuh ke fallback aman tanpa logo eksternal', () => {
    const cash = walletBrand({ bank: 'Tunai', name: 'Tunai', type: 'cash' });
    expect(cash.kind).toBe('cash');
    expect(cash.logo).toBeUndefined();

    const custom = walletBrand({ bank: 'Koperasi Karya', name: 'Simpanan', type: 'debit' });
    expect(custom.logo).toBeUndefined();
    expect(custom.short).toBe('KK');
  });
});
