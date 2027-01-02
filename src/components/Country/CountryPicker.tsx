'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { WORLD_COUNTRIES } from '@/data/worldCountries';
import { ALL_COUNTRIES, COUNTRY_COOKIE_NAME } from '@/lib/openTo';
import styles from './CountryPicker.module.css';

/** Remembers the choice for a year, so it beats the country the connection comes from. */
export function saveCountry(code: string) {
  document.cookie = `${COUNTRY_COOKIE_NAME}=${code}; path=/; max-age=31536000; samesite=lax`;
}

export default function CountryPicker({ value, label, allowAll = false }: {
  /** A country code, 'ALL', or '' when the country is unknown. */
  value: string;
  label: string;
  allowAll?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const shown = value === ALL_COUNTRIES && !allowAll ? '' : value;

  return (
    <label className={styles.picker} aria-busy={pending}>
      <span>{label}</span>
      <select
        value={shown}
        onChange={event => {
          saveCountry(event.target.value);
          startTransition(() => router.refresh());
        }}
      >
        {!shown && <option value="" disabled>Choose a country</option>}
        {allowAll && <option value={ALL_COUNTRIES}>All countries</option>}
        {WORLD_COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select>
    </label>
  );
}
