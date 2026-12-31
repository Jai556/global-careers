'use client';

import { useEffect } from 'react';
import { useCurrency } from '@/context/CurrencyContext';
import type { DisplayCurrency } from '@/lib/currency';

export default function CurrencySync({
  initialCurrency,
  ratesToInr
}: {
  initialCurrency: DisplayCurrency;
  ratesToInr: Record<string, number>;
}) {
  const { syncFromServer } = useCurrency();

  useEffect(() => {
    syncFromServer(initialCurrency, ratesToInr);
  }, [initialCurrency, ratesToInr, syncFromServer]);

  return null;
}
