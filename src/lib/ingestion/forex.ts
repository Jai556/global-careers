/**
 * @fileoverview Live Daily Forex & Currency Conversion Engine
 *
 * Fetches official ECB daily reference rates via Frankfurter v2 API (zero API key),
 * caches normalized currency -> INR multipliers in PostgreSQL `ExchangeRate` for 24h,
 * and falls back cleanly to DB cache or static reference rates on network outages.
 */

import { prisma } from '../prisma';
import { getErrorMessage } from '@/lib/errorMessage';

export const FRANKFURTER_ECB_INR_URL =
  'https://api.frankfurter.dev/v2/providers/ecb/rates?base=INR';

export const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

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

export interface ForexRatesSnapshot {
  rates: Record<string, number>;
  fixingDate: string;
  fetchedAtMs: number;
  source: 'frankfurter_ecb' | 'db_cache' | 'static_fallback';
}

interface FrankfurterRateEntry {
  date?: string;
  base?: string;
  quote?: string;
  rate?: number;
}

let memorySnapshot: ForexRatesSnapshot | null = null;

export function clearForexMemoryCache() {
  memorySnapshot = null;
}

/**
 * Parses Frankfurter v2 array format (`[{ date, base, quote, rate }]`) or object `{ date, base, rates }`.
 */
export function parseFrankfurterResponse(
  payload: unknown
): { ratesToInr: Record<string, number>; fixingDate: string } | null {
  const ratesToInr: Record<string, number> = { INR: 1.0 };
  let fixingDate = '';

  if (Array.isArray(payload)) {
    let parsedCount = 0;
    for (const rawEntry of payload as FrankfurterRateEntry[]) {
      if (!rawEntry || typeof rawEntry.rate !== 'number' || rawEntry.rate <= 0) continue;
      const base = String(rawEntry.base || '').toUpperCase().trim();
      const quote = String(rawEntry.quote || '').toUpperCase().trim();
      if (!fixingDate && rawEntry.date) {
        fixingDate = String(rawEntry.date);
      }

      if (base === 'INR' && quote && quote !== 'INR') {
        // 1 INR = rawEntry.rate QUOTE  =>  1 QUOTE = (1 / rawEntry.rate) INR
        ratesToInr[quote] = 1 / rawEntry.rate;
        parsedCount++;
      } else if (quote === 'INR' && base && base !== 'INR') {
        ratesToInr[base] = rawEntry.rate;
        parsedCount++;
      }
    }

    if (parsedCount > 0) {
      return {
        ratesToInr,
        fixingDate: fixingDate || new Date().toISOString().split('T')[0]
      };
    }
    return null;
  }

  if (payload && typeof payload === 'object') {
    const obj = payload as {
      base?: string;
      date?: string;
      rates?: Record<string, number>;
    };
    if (obj.rates && typeof obj.rates === 'object') {
      const base = String(obj.base || 'INR').toUpperCase().trim();
      fixingDate = String(obj.date || new Date().toISOString().split('T')[0]);
      if (base === 'INR') {
        let count = 0;
        for (const [quote, val] of Object.entries(obj.rates)) {
          if (typeof val === 'number' && val > 0) {
            ratesToInr[quote.toUpperCase().trim()] = 1 / val;
            count++;
          }
        }
        if (count > 0) return { ratesToInr, fixingDate };
      } else if (typeof obj.rates.INR === 'number' && obj.rates.INR > 0) {
        const baseToInr = obj.rates.INR;
        ratesToInr[base] = baseToInr;
        let count = 0;
        for (const [curr, val] of Object.entries(obj.rates)) {
          if (typeof val === 'number' && val > 0) {
            ratesToInr[curr.toUpperCase().trim()] = baseToInr / val;
            count++;
          }
        }
        if (count > 0) return { ratesToInr, fixingDate };
      }
    }
  }

  return null;
}

async function readDbCachedRates(): Promise<ForexRatesSnapshot | null> {
  try {
    const rows = await prisma.exchangeRate.findMany();
    if (!rows || rows.length === 0) return null;

    const currenciesPresent = new Set(rows.map(r => r.currency.toUpperCase()));
    if (!currenciesPresent.has('USD') || !currenciesPresent.has('EUR')) {
      return null;
    }

    const rates: Record<string, number> = { ...FALLBACK_RATES_TO_INR };
    let latestUpdatedMs = 0;
    let fixingDate = rows[0].fixingDate;

    for (const row of rows) {
      rates[row.currency.toUpperCase()] = row.rateToInr;
      const updatedMs = row.updatedAt.getTime();
      if (updatedMs > latestUpdatedMs) {
        latestUpdatedMs = updatedMs;
        fixingDate = row.fixingDate;
      }
    }

    return {
      rates,
      fixingDate,
      fetchedAtMs: latestUpdatedMs,
      source: 'db_cache'
    };
  } catch (err) {
    console.warn(`[Forex Engine] DB cache read failed (${getErrorMessage(err)}).`);
    return null;
  }
}

async function persistDbRates(ratesToInr: Record<string, number>, fixingDate: string): Promise<void> {
  const entries = Object.entries(ratesToInr).filter(
    ([currency, rate]) => currency.length === 3 && Number.isFinite(rate) && rate > 0
  );
  if (entries.length === 0) return;

  await prisma.$transaction(
    entries.map(([currency, rateToInr]) =>
      prisma.exchangeRate.upsert({
        where: { currency },
        update: { rateToInr, fixingDate },
        create: { currency, rateToInr, fixingDate }
      })
    )
  );
}

/**
 * Retrieves live or 24h-cached ExchangeRate multipliers into INR.
 */
export async function getExchangeRatesToInr(options?: {
  forceRefresh?: boolean;
  fetchFn?: typeof fetch;
}): Promise<ForexRatesSnapshot> {
  const forceRefresh = options?.forceRefresh === true;
  const fetchImpl = options?.fetchFn || fetch;
  const now = Date.now();

  if (!forceRefresh && memorySnapshot && now - memorySnapshot.fetchedAtMs < CACHE_TTL_MS) {
    return memorySnapshot;
  }

  const dbCached = await readDbCachedRates();
  if (!forceRefresh && dbCached && now - dbCached.fetchedAtMs < CACHE_TTL_MS) {
    memorySnapshot = dbCached;
    return dbCached;
  }

  try {
    const res = await fetchImpl(FRANKFURTER_ECB_INR_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10000)
    });

    if (!res.ok) {
      throw new Error(`Frankfurter API responded HTTP ${res.status}`);
    }

    const json = await res.json();
    const parsed = parseFrankfurterResponse(json);
    if (!parsed) {
      throw new Error('Frankfurter API returned unexpected rate payload');
    }

    await persistDbRates(parsed.ratesToInr, parsed.fixingDate).catch((dbErr: unknown) => {
      console.warn(`[Forex Engine] Could not persist ExchangeRate table (${getErrorMessage(dbErr)}).`);
    });

    memorySnapshot = {
      rates: { ...FALLBACK_RATES_TO_INR, ...parsed.ratesToInr },
      fixingDate: parsed.fixingDate,
      fetchedAtMs: now,
      source: 'frankfurter_ecb'
    };
    return memorySnapshot;
  } catch (err) {
    console.warn(`[Forex Engine] Live ECB fetch failed (${getErrorMessage(err)}). Falling back cleanly.`);
  }

  if (dbCached) {
    memorySnapshot = dbCached;
    return dbCached;
  }

  const fallbackSnapshot: ForexRatesSnapshot = {
    rates: { ...FALLBACK_RATES_TO_INR },
    fixingDate: new Date().toISOString().split('T')[0],
    fetchedAtMs: now,
    source: 'static_fallback'
  };
  memorySnapshot = fallbackSnapshot;
  return fallbackSnapshot;
}

/**
 * Converts a currency amount into normalized Indian Rupees (INR).
 * Accepts an optional preloaded snapshot for zero-overhead batch ingestion.
 */
export async function convertToINR(
  amount: number | null | undefined,
  currency: string | null | undefined,
  preloadedRates?: ForexRatesSnapshot
): Promise<{ inrAmount: number | null; rateDate: string }> {
  if (amount === null || amount === undefined || isNaN(amount) || amount <= 0) {
    return { inrAmount: null, rateDate: new Date().toISOString().split('T')[0] };
  }

  const cleanCurrency = (currency || 'USD').toUpperCase().trim();
  if (cleanCurrency === 'INR') {
    return {
      inrAmount: Math.round(amount),
      rateDate: preloadedRates?.fixingDate || new Date().toISOString().split('T')[0]
    };
  }

  const forex = preloadedRates || (await getExchangeRatesToInr());
  const multiplier =
    forex.rates[cleanCurrency] ||
    FALLBACK_RATES_TO_INR[cleanCurrency] ||
    FALLBACK_RATES_TO_INR['USD'];

  return {
    inrAmount: Math.round(amount * multiplier),
    rateDate: forex.fixingDate
  };
}
