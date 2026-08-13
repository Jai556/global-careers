import Link from 'next/link';
import { COUNTRIES } from '../../data/countries';
import styles from './CountryGrid.module.css';

export default function CountryGrid() {
  return (
    <section className={styles.section}>
      <h2 className={styles.title}>Explore by Country</h2>
      <p className={styles.subtitle}>Discover opportunities in top tech hubs around the world.</p>
      
      <div className={styles.grid}>
        <Link href="/jobs?startup=true" className={`${styles.card} ${styles.startupCard}`}>
          <div className={styles.cardContent}>
            <span className={styles.countryName}>🚀 High-Growth Startups</span>
            <span className={styles.arrow}>→</span>
          </div>
        </Link>
        {COUNTRIES.map((country) => (
          <Link key={country.code} href={`/jobs?country=${encodeURIComponent(country.name)}`} className={styles.card}>
            <div className={styles.cardContent}>
              <span className={styles.countryName}>{country.name}</span>
              <span className={styles.arrow}>→</span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
