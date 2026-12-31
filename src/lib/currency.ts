export const CURRENCY_COOKIE_NAME = 'gc_currency';

export const FALLBACK_RATES_TO_INR: Record<string, number> = {
  USD: 84.5,
  EUR: 91.8,
  GBP: 108.2,
  CAD: 62.4,
  AUD: 55.2,
  SGD: 63.8,
  JPY: 0.55,
  CHF: 96.0,
  INR: 1.0
};

export const DISPLAY_CURRENCIES = [
  'USD',
  'INR',
  'EUR',
  'GBP',
  'SGD',
  'CAD',
  'AUD',
  'ORIGINAL'
] as const;

export type DisplayCurrency = (typeof DISPLAY_CURRENCIES)[number];
export type ActiveConversionCurrency = Exclude<DisplayCurrency, 'ORIGINAL'>;

export interface CurrencyOption {
  code: DisplayCurrency;
  symbol: string;
  label: string;
  shortLabel: string;
}

export const DISPLAY_CURRENCY_OPTIONS: CurrencyOption[] = [
  { code: 'USD', symbol: '$', label: 'USD ($)', shortLabel: 'USD' },
  { code: 'INR', symbol: '₹', label: 'INR (₹)', shortLabel: 'INR' },
  { code: 'EUR', symbol: '€', label: 'EUR (€)', shortLabel: 'EUR' },
  { code: 'GBP', symbol: '£', label: 'GBP (£)', shortLabel: 'GBP' },
  { code: 'SGD', symbol: 'S$', label: 'SGD (S$)', shortLabel: 'SGD' },
  { code: 'CAD', symbol: 'C$', label: 'CAD (C$)', shortLabel: 'CAD' },
  { code: 'AUD', symbol: 'A$', label: 'AUD (A$)', shortLabel: 'AUD' },
  { code: 'ORIGINAL', symbol: '', label: 'Original Only', shortLabel: 'Orig' }
];

const EUROZONE_COUNTRY_CODES = new Set([
  'AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR',
  'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK'
]);

export function isValidDisplayCurrency(value: unknown): value is DisplayCurrency {
  return typeof value === 'string' && (DISPLAY_CURRENCIES as readonly string[]).includes(value);
}

/**
 * Maps visitor country ISO-3166 alpha-2 code (e.g. `x-vercel-ip-country`) to a
 * natural local display currency, defaulting internationally to USD.
 */
export function countryCodeToDisplayCurrency(countryCode?: string | null): ActiveConversionCurrency {
  const code = (countryCode || '').trim().toUpperCase();
  if (!code) return 'USD';
  if (code === 'IN') return 'INR';
  if (code === 'SG') return 'SGD';
  if (code === 'GB' || code === 'UK') return 'GBP';
  if (code === 'CA') return 'CAD';
  if (code === 'AU' || code === 'NZ') return 'AUD';
  if (EUROZONE_COUNTRY_CODES.has(code)) return 'EUR';
  return 'USD';
}

export function getCurrencySymbol(currency: DisplayCurrency): string {
  const found = DISPLAY_CURRENCY_OPTIONS.find(o => o.code === currency);
  return found?.symbol || '';
}

export function convertInrToTargetCurrency(
  inrAmount: number | null | undefined,
  targetCurrency: DisplayCurrency,
  ratesToInr: Record<string, number> = FALLBACK_RATES_TO_INR
): number | null {
  if (inrAmount == null || !Number.isFinite(inrAmount) || inrAmount <= 0) return null;
  if (targetCurrency === 'ORIGINAL') return null;
  if (targetCurrency === 'INR') return Math.round(inrAmount);

  const rate = ratesToInr[targetCurrency] ?? FALLBACK_RATES_TO_INR[targetCurrency];
  if (!rate || !Number.isFinite(rate) || rate <= 0) return null;
  return Math.round(inrAmount / rate);
}

export function convertAmountBetweenCurrencies(
  amount: number | null | undefined,
  sourceCurrency: string | null | undefined,
  targetCurrency: DisplayCurrency,
  ratesToInr: Record<string, number> = FALLBACK_RATES_TO_INR
): number | null {
  if (amount == null || !Number.isFinite(amount) || amount <= 0) return null;
  if (targetCurrency === 'ORIGINAL') return null;

  const src = (sourceCurrency || '').trim().toUpperCase();
  if (!src) return null;
  if (src === targetCurrency) return Math.round(amount);

  const srcRate = src === 'INR' ? 1.0 : (ratesToInr[src] ?? FALLBACK_RATES_TO_INR[src]);
  if (!srcRate || !Number.isFinite(srcRate) || srcRate <= 0) return null;

  const inrEquivalent = amount * srcRate;
  return convertInrToTargetCurrency(inrEquivalent, targetCurrency, ratesToInr);
}

export interface SalaryFilterTier {
  inrValue: string;
  label: string;
}

export function formatCompactCurrencyAmount(amount: number, currency: ActiveConversionCurrency): string {
  if (currency === 'INR') {
    if (amount >= 10_000_000) return `₹${Number((amount / 10_000_000).toFixed(1))}Cr+`;
    if (amount >= 100_000) return `₹${Math.round(amount / 100_000)}L+`;
    return `₹${amount.toLocaleString('en-IN')}+`;
  }
  const symbol = getCurrencySymbol(currency);
  if (amount >= 1_000) {
    return `${symbol}${Math.round(amount / 1_000)}k+`;
  }
  return `${symbol}${amount.toLocaleString('en-US')}+`;
}

export function getSalaryFilterTiers(
  currency: DisplayCurrency,
  ratesToInr: Record<string, number> = FALLBACK_RATES_TO_INR
): { annual: SalaryFilterTier[]; monthlyStipend: SalaryFilterTier[] } {
  const effective: ActiveConversionCurrency = currency === 'ORIGINAL' ? 'USD' : currency;

  if (effective === 'INR') {
    return {
      annual: [
        { inrValue: '600000', label: 'Junior SDE (₹6L+)' },
        { inrValue: '1500000', label: '₹15L+' },
        { inrValue: '3000000', label: '₹30L+' },
        { inrValue: '5000000', label: '₹50L+' },
        { inrValue: '10000000', label: '₹1Cr+' }
      ],
      monthlyStipend: [
        { inrValue: '15000', label: '₹15,000+' },
        { inrValue: '25000', label: '₹25,000+' },
        { inrValue: '50000', label: '₹50,000+' }
      ]
    };
  }

  const rate = ratesToInr[effective] ?? FALLBACK_RATES_TO_INR[effective] ?? FALLBACK_RATES_TO_INR.USD;
  const localAnnualSteps =
    effective === 'EUR' || effective === 'GBP'
      ? [35_000, 55_000, 80_000, 110_000, 140_000]
      : [40_000, 70_000, 100_000, 140_000, 180_000];
  const localMonthlySteps =
    effective === 'EUR' || effective === 'GBP'
      ? [1_200, 2_500, 4_000]
      : [1_500, 3_000, 5_000];

  const symbol = getCurrencySymbol(effective);

  return {
    annual: localAnnualSteps.map(val => ({
      inrValue: String(Math.round(val * rate)),
      label: formatCompactCurrencyAmount(val, effective)
    })),
    monthlyStipend: localMonthlySteps.map(val => ({
      inrValue: String(Math.round(val * rate)),
      label: `${symbol}${val.toLocaleString('en-US')}+`
    }))
  };
}
