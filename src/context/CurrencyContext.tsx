'use client';

import React, { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import {
  CURRENCY_COOKIE_NAME,
  FALLBACK_RATES_TO_INR,
  isValidDisplayCurrency,
  type DisplayCurrency
} from '@/lib/currency';

interface CurrencyContextValue {
  currency: DisplayCurrency;
  userOverrideCurrency: DisplayCurrency | null;
  ratesToInr: Record<string, number>;
  setCurrency: (next: DisplayCurrency) => void;
  syncFromServer: (serverCurrency: DisplayCurrency, serverRates?: Record<string, number>) => void;
}

const CurrencyContext = createContext<CurrencyContextValue>({
  currency: 'USD',
  userOverrideCurrency: null,
  ratesToInr: FALLBACK_RATES_TO_INR,
  setCurrency: () => {},
  syncFromServer: () => {}
});

function readCookieCurrency(): DisplayCurrency | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie
    .split('; ')
    .find(row => row.startsWith(`${CURRENCY_COOKIE_NAME}=`));
  if (!match) return null;
  const val = decodeURIComponent(match.split('=').slice(1).join('='));
  return isValidDisplayCurrency(val) ? val : null;
}

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState<DisplayCurrency>('USD');
  const [userOverrideCurrency, setUserOverrideCurrency] = useState<DisplayCurrency | null>(null);
  const [ratesToInr, setRatesToInr] = useState<Record<string, number>>(FALLBACK_RATES_TO_INR);

  useEffect(() => {
    const stored = readCookieCurrency();
    if (stored) {
      queueMicrotask(() => setCurrencyState(stored));
    }
  }, []);

  const setCurrency = useCallback((next: DisplayCurrency) => {
    setCurrencyState(next);
    setUserOverrideCurrency(next);
    if (typeof document !== 'undefined') {
      document.cookie = `${CURRENCY_COOKIE_NAME}=${encodeURIComponent(next)}; path=/; max-age=2592000; samesite=lax`;
    }
  }, []);

  const syncFromServer = useCallback(
    (serverCurrency: DisplayCurrency, serverRates?: Record<string, number>) => {
      setUserOverrideCurrency(prevOverride => {
        if (prevOverride) return prevOverride;
        setCurrencyState(prev => (prev === serverCurrency ? prev : serverCurrency));
        return null;
      });
      if (serverRates) {
        setRatesToInr(serverRates);
      }
    },
    []
  );

  return (
    <CurrencyContext.Provider
      value={{ currency, userOverrideCurrency, ratesToInr, setCurrency, syncFromServer }}
    >
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  return useContext(CurrencyContext);
}

export function useEffectiveCurrency(
  propCurrency?: DisplayCurrency,
  propRates?: Record<string, number>
): { currency: DisplayCurrency; ratesToInr: Record<string, number> } {
  const ctx = useCurrency();
  return {
    currency: ctx.userOverrideCurrency ?? propCurrency ?? ctx.currency,
    ratesToInr: propRates ?? ctx.ratesToInr
  };
}
