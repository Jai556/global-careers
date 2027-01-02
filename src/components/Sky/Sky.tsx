import type { ReactNode } from 'react';
import styles from './Sky.module.css';

interface SkyProps {
  title: ReactNode;
  /** Shown above the title, e.g. a breadcrumb. */
  above?: ReactNode;
  /** Shown below the title, e.g. a summary or buttons. */
  intro?: ReactNode;
  children: ReactNode;
}

/** Page frame: the title floats in space and the content sits on the planet below it. */
export default function Sky({ title, above, intro, children }: SkyProps) {
  return (
    <div className={styles.sky}>
      <header className={`container ${styles.head}`}>
        {above && <div className={styles.above}>{above}</div>}
        <h1 className={styles.title}>{title}</h1>
        {intro && <div className={styles.intro}>{intro}</div>}
      </header>
      <div className={styles.ground}>
        <div className="container">{children}</div>
      </div>
    </div>
  );
}
