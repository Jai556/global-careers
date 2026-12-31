'use client';

import { formatDisclosedCompensation } from '@/lib/compensation';
import { useEffectiveCurrency } from '@/context/CurrencyContext';
import type { DisplayCurrency } from '@/lib/currency';

interface CompensationProps {
  job: {
    salary_disclosed?: boolean | null;
    salary_min?: number | null;
    salary_max?: number | null;
    salary_currency?: string | null;
    salary_inr_min?: number | null;
    salary_inr_max?: number | null;
    salary_period?: string | null;
  };
  displayCurrency?: DisplayCurrency;
  ratesToInr?: Record<string, number>;
}

export function JobDetailScanPaySubtext({ job, displayCurrency, ratesToInr }: CompensationProps) {
  const { currency, ratesToInr: activeRates } = useEffectiveCurrency(displayCurrency, ratesToInr);
  const { formattedSalary, formattedEquivalent, periodUnverified } = formatDisclosedCompensation(
    job,
    currency,
    activeRates
  );

  if (periodUnverified) {
    return <>Pay period unverified by source</>;
  }
  if (formattedSalary && formattedEquivalent) {
    return <>Approx. {formattedEquivalent}</>;
  }
  return <>Direct employer rate</>;
}

export function JobDetailHighlightPay({
  job,
  displayCurrency,
  ratesToInr,
  styles
}: CompensationProps & {
  styles: Record<string, string>;
}) {
  const { currency, ratesToInr: activeRates } = useEffectiveCurrency(displayCurrency, ratesToInr);
  const { formattedSalary, formattedEquivalent, periodLabel, periodUnverified } =
    formatDisclosedCompensation(job, currency, activeRates);

  return (
    <div className={styles.salaryHighlight}>
      <span className={styles.salaryBig}>{formattedSalary || 'Pay undisclosed'}</span>
      {periodLabel && formattedSalary && (
        <span className={styles.salaryPeriod}>per {periodLabel}</span>
      )}
      {periodUnverified && formattedSalary && (
        <span className={styles.salaryPeriod}>(period unverified by source)</span>
      )}
      {formattedEquivalent && (
        <span className={styles.salaryConverted}>(Approx. {formattedEquivalent})</span>
      )}
    </div>
  );
}

export function JobsPreviewPay({ job, displayCurrency, ratesToInr }: CompensationProps) {
  const { currency, ratesToInr: activeRates } = useEffectiveCurrency(displayCurrency, ratesToInr);
  const { formattedSalary, formattedEquivalent, periodLabel, periodUnverified } =
    formatDisclosedCompensation(job, currency, activeRates);

  return (
    <p style={{ margin: '0.5rem 0' }}>
      <strong>{formattedSalary ?? 'Pay undisclosed'}</strong>
      {formattedSalary && periodLabel && ` / ${periodLabel}`}
      {formattedSalary && periodUnverified && ' (period unverified by source)'}
      {formattedEquivalent && (
        <span style={{ color: '#475569', fontSize: '0.88rem', marginLeft: '0.45rem' }}>
          (Approx. {formattedEquivalent})
        </span>
      )}
    </p>
  );
}
