import {
  convertAmountBetweenCurrencies,
  convertInrToTargetCurrency,
  FALLBACK_RATES_TO_INR,
  type DisplayCurrency
} from './currency';

const periods = {
  annual: 'annual', year: 'annual', yearly: 'annual',
  monthly: 'monthly', month: 'monthly',
  hourly: 'hourly', hour: 'hourly'
} as const;

export function compensationPeriod(value?: string | null) {
  const key = value?.trim().toLowerCase().replace(/^1 /, '') || '';
  return Object.hasOwn(periods, key) ? periods[key as keyof typeof periods] : null;
}

export function parsePayThreshold(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 2_147_483_647 ? parsed : null;
}

export function payPeriodLabel(period?: string | null) {
  switch (compensationPeriod(period)) {
    case 'annual': return 'year';
    case 'monthly': return 'month';
    case 'hourly': return 'hour';
    default: return null;
  }
}

export function payMeetsThreshold(job: {
  salary_period?: string | null;
  salary_inr_min?: number | null;
  salary_inr_max?: number | null;
}, threshold: number, unit: 'annual' | 'monthly') {
  const period = compensationPeriod(job.salary_period);
  const amount = job.salary_inr_max ?? job.salary_inr_min;
  if (!amount) return false;
  if (unit === 'monthly') return period === 'monthly' && amount >= threshold;
  return (period === 'annual' && amount >= threshold) || (period === 'monthly' && amount >= Math.ceil(threshold / 12));
}

export function formatInrPay(amount: number, period?: string | null) {
  const unit = payPeriodLabel(period);
  return '₹' + new Intl.NumberFormat('en-IN').format(amount) + (unit ? ' / ' + unit : '');
}

export function formatPayRange(
  min?: number | null,
  max?: number | null,
  currency?: string | null
): string | null {
  if (min == null && max == null) return null;
  const code = currency && /^[A-Z]{3}$/.test(currency) ? currency : null;
  const format = new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
    ...(code ? { style: 'currency', currency: code } : {}),
    maximumFractionDigits: 0
  });
  if (min != null && max != null && min !== max) return format.format(min) + ' – ' + format.format(max);
  return format.format(min ?? max ?? 0);
}

/**
 * Guards against upstream aggregator feeds (e.g., hourly/monthly numbers mistakenly
 * tagged `annual`) showing implausible `/ year` figures such as `SGD 1,020 / year`.
 */
export function isPlausibleAnnualCompensation(amount: number, currency?: string | null): boolean {
  if (!Number.isFinite(amount) || amount <= 0) return false;
  const upper = (currency || '').toUpperCase();
  return upper === 'INR' ? amount >= 50_000 : amount >= 5_000;
}

export function formatDisclosedCompensation(
  job: {
    salary_disclosed?: boolean | null;
    salary_min?: number | null;
    salary_max?: number | null;
    salary_currency?: string | null;
    salary_inr_min?: number | null;
    salary_inr_max?: number | null;
    salary_period?: string | null;
  },
  targetCurrency: DisplayCurrency = 'INR',
  ratesToInr: Record<string, number> = FALLBACK_RATES_TO_INR
) {
  const formattedSalary = job.salary_disclosed
    ? formatPayRange(job.salary_min, job.salary_max, job.salary_currency)
    : null;
  if (!formattedSalary) {
    return {
      formattedSalary: null,
      formattedInr: null,
      formattedEquivalent: null,
      targetCurrency,
      periodLabel: null,
      periodUnverified: false
    };
  }

  const normalizedPeriod = compensationPeriod(job.salary_period);
  const representativeAmount = job.salary_max ?? job.salary_min ?? null;
  const periodUnverified = Boolean(
    normalizedPeriod === 'annual' &&
      representativeAmount != null &&
      !isPlausibleAnnualCompensation(representativeAmount, job.salary_currency)
  );

  if (periodUnverified) {
    return {
      formattedSalary,
      formattedInr: null,
      formattedEquivalent: null,
      targetCurrency,
      periodLabel: null,
      periodUnverified: true
    };
  }

  const sourceCurrency = (job.salary_currency || '').trim().toUpperCase();
  const formattedInr =
    sourceCurrency !== 'INR'
      ? formatPayRange(job.salary_inr_min, job.salary_inr_max, 'INR')
      : null;

  let formattedEquivalent: string | null = null;
  if (targetCurrency !== 'ORIGINAL' && sourceCurrency !== targetCurrency) {
    if (targetCurrency === 'INR') {
      formattedEquivalent = formattedInr;
    } else {
      const convertedMin =
        convertInrToTargetCurrency(job.salary_inr_min, targetCurrency, ratesToInr) ??
        convertAmountBetweenCurrencies(job.salary_min, sourceCurrency, targetCurrency, ratesToInr);
      const convertedMax =
        convertInrToTargetCurrency(job.salary_inr_max, targetCurrency, ratesToInr) ??
        convertAmountBetweenCurrencies(job.salary_max, sourceCurrency, targetCurrency, ratesToInr);
      formattedEquivalent = formatPayRange(convertedMin, convertedMax, targetCurrency);
    }
  }

  return {
    formattedSalary,
    formattedInr,
    formattedEquivalent,
    targetCurrency,
    periodLabel: payPeriodLabel(job.salary_period),
    periodUnverified: false
  };
}

type ListedCompensation = {
  salaryDisclosed: boolean;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  salaryPeriod: 'annual' | 'monthly' | 'hourly' | 'not_disclosed';
};

function readPayAmount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 2_147_483_647
    ? Math.round(value) : null;
}

function readProviderPay(min: unknown, max: unknown, code: unknown, interval: unknown): ListedCompensation {
  const salaryMin = readPayAmount(min);
  const salaryMax = readPayAmount(max);
  const currency = typeof code === 'string' ? code.toUpperCase() : '';
  if ((!salaryMin && !salaryMax) || !/^[A-Z]{3}$/.test(currency) || (salaryMin && salaryMax && salaryMin > salaryMax)) {
    return { salaryDisclosed: false, salaryPeriod: 'not_disclosed' };
  }
  return {
    salaryDisclosed: true, salaryMin, salaryMax, salaryCurrency: currency,
    salaryPeriod: compensationPeriod(typeof interval === 'string' ? interval : null) ?? 'not_disclosed'
  };
}

export function leverCompensation(range?: { min?: unknown; max?: unknown; currency?: unknown; interval?: unknown } | null) {
  return readProviderPay(range?.min, range?.max, range?.currency, range?.interval);
}

export function ashbyCompensation(compensation?: { summaryComponents?: { compensationType?: unknown; minValue?: unknown; maxValue?: unknown; currencyCode?: unknown; interval?: unknown }[] }): ListedCompensation {
  const summary = compensation?.summaryComponents;
  if (!Array.isArray(summary)) return { salaryDisclosed: false, salaryPeriod: 'not_disclosed' };

  const ranges = summary.filter(row => row && ['Salary', 'Hourly', 'Stipend'].includes(String(row.compensationType)))
    .map(row => readProviderPay(row.minValue, row.maxValue, row.currencyCode, row.interval))
    .filter(row => row.salaryDisclosed);
  const range = ranges[0];
  // A single range cannot represent compensation across dissimilar currencies or periods.
  if (!range || ranges.some(row => row.salaryCurrency !== range.salaryCurrency || row.salaryPeriod !== range.salaryPeriod)) {
    return { salaryDisclosed: false, salaryPeriod: 'not_disclosed' };
  }
  const mins = ranges.flatMap(row => row.salaryMin == null ? [] : [row.salaryMin]);
  const maxes = ranges.flatMap(row => row.salaryMax == null ? [] : [row.salaryMax]);
  return { ...range, salaryMin: mins.length ? Math.min(...mins) : null, salaryMax: maxes.length ? Math.max(...maxes) : null };
}
