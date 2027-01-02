'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { COUNTRIES } from '@/data/countries';
import { COUNTRY_PLACES } from './places';
import styles from './Destinations.module.css';

const subscribe = (notify: () => void) => {
  const timer = setInterval(notify, 5000);
  return () => clearInterval(timer);
};
const currentMinute = () => Math.floor(Date.now() / 60000);
const noMinute = () => null;

/** Every hiring country as a link, with the time there right now. */
export default function Destinations() {
  const minute = useSyncExternalStore<number | null>(subscribe, currentMinute, noMinute);

  return (
    <ul className={styles.list}>
      {COUNTRIES.map(country => (
        <li key={country.slug}>
          <Link href={`/jobs/country/${country.slug}`}>
            {country.name}
            <time aria-hidden="true">
              {minute !== null &&
                new Intl.DateTimeFormat('en-GB', {
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZone: COUNTRY_PLACES[country.slug].timeZone
                }).format(minute * 60000)}
            </time>
          </Link>
        </li>
      ))}
    </ul>
  );
}
