import type { ReactNode } from 'react';
import Link from 'next/link';
import Sky from '../Sky/Sky';
import styles from './LegalPage.module.css';

interface LegalPageProps {
  title: string;
  updated: ReactNode;
  /** Link to the companion document. */
  other: ReactNode;
  children: ReactNode;
}

export default function LegalPage({ title, updated, other, children }: LegalPageProps) {
  return (
    <Sky title={title} intro={updated}>
      <div className={styles.text}>{children}</div>
      <nav className={styles.more} aria-label="Related pages">
        {other}
        <Link href="/contact">Contact us</Link>
      </nav>
    </Sky>
  );
}
