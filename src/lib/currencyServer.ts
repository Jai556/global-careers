import { cookies, headers } from 'next/headers';
import {
  countryCodeToDisplayCurrency,
  CURRENCY_COOKIE_NAME,
  FALLBACK_RATES_TO_INR,
  isValidDisplayCurrency,
  type DisplayCurrency
} from './currency';
import { getExchangeRatesToInr } from './ingestion/forex';

/**
 * Resolves the visitor's preferred display currency from explicit cookie choice first,
 * then Proxy header / Vercel geo IP country (`x-vercel-ip-country`), defaulting internationally to USD.
 * Call only inside dynamic pages/handlers so static pages remain prerenderable.
 */
export async function getRequestCurrencyContext(): Promise<{
  currency: DisplayCurrency;
  ratesToInr: Record<string, number>;
}> {
  const [cookieStore, headerList, snapshot] = await Promise.all([
    cookies(),
    headers(),
    getExchangeRatesToInr().catch(() => null)
  ]);

  const cookieCurrency = cookieStore.get(CURRENCY_COOKIE_NAME)?.value;
  const proxyCurrency = headerList.get('x-gc-currency');
  let currency: DisplayCurrency;

  if (isValidDisplayCurrency(cookieCurrency)) {
    currency = cookieCurrency;
  } else if (isValidDisplayCurrency(proxyCurrency)) {
    currency = proxyCurrency;
  } else {
    const countryCode =
      headerList.get('x-vercel-ip-country') ||
      headerList.get('cf-ipcountry');
    currency = countryCodeToDisplayCurrency(countryCode);
  }

  return {
    currency,
    ratesToInr: snapshot?.rates ?? { ...FALLBACK_RATES_TO_INR }
  };
}
