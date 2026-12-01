/**
 * @fileoverview Forex & Currency Conversion Engine
 *
 * Provides real-time daily exchange rate fetching into Indian Rupees (INR)
 * with in-memory 24-hour caching and robust offline fallbacks.
 */

interface ForexCache {
  rates: { [currency: string]: number };
  timestamp: number;
  dateString: string;
}

const FALLBACK_RATES_TO_INR: { [currency: string]: number } = {
  USD: 84.5,
  EUR: 91.8,
  GBP: 108.2,
  CAD: 62.4,
  AUD: 55.2,
  SGD: 63.8,
  JPY: 0.55,
  INR: 1.0
};

let cachedForex: ForexCache | null = null;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Fetches the latest USD-based exchange rates from the open exchange API.
 */
async function fetchLatestRates(): Promise<ForexCache> {
  const now = Date.now();
  if (cachedForex && (now - cachedForex.timestamp) < CACHE_TTL_MS) {
    return cachedForex;
  }

  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: AbortSignal.timeout(5000)
    });

    if (res.ok) {
      const data = await res.json();
      if (data && data.rates && data.rates.INR) {
        const usdToInr = data.rates.INR;
        const ratesToInr: { [curr: string]: number } = { INR: 1.0, USD: usdToInr };

        // For any currency X: rate to INR = (1 / rates[X]) * usdToInr
        for (const [curr, usdRate] of Object.entries(data.rates)) {
          if (typeof usdRate === 'number' && usdRate > 0) {
            ratesToInr[curr.toUpperCase()] = usdToInr / usdRate;
          }
        }

        cachedForex = {
          rates: ratesToInr,
          timestamp: now,
          dateString: data.time_last_update_utc || new Date().toISOString()
        };

        return cachedForex;
      }
    }
  } catch (err: any) {
    console.warn(`[Forex Engine] Live rate fetch failed (${err.message}). Using fallback rates.`);
  }

  // Fallback to static table
  cachedForex = {
    rates: FALLBACK_RATES_TO_INR,
    timestamp: now,
    dateString: new Date().toISOString()
  };

  return cachedForex;
}

/**
 * Converts any currency amount into normalized Indian Rupees (INR).
 *
 * @param amount - Raw salary amount
 * @param currency - 3-letter currency code (e.g. 'USD', 'EUR', 'GBP')
 * @returns { inrAmount: number | null, rateDate: string }
 */
export async function convertToINR(
  amount: number | null | undefined,
  currency: string | null | undefined
): Promise<{ inrAmount: number | null; rateDate: string }> {
  if (amount === null || amount === undefined || isNaN(amount) || amount <= 0) {
    return { inrAmount: null, rateDate: new Date().toISOString() };
  }

  const cleanCurrency = (currency || 'USD').toUpperCase().trim();
  if (cleanCurrency === 'INR') {
    return { inrAmount: Math.round(amount), rateDate: new Date().toISOString() };
  }

  const forex = await fetchLatestRates();
  const multiplier = forex.rates[cleanCurrency] || FALLBACK_RATES_TO_INR[cleanCurrency] || FALLBACK_RATES_TO_INR['USD'];

  const inrAmount = Math.round(amount * multiplier);

  return {
    inrAmount,
    rateDate: forex.dateString
  };
}
