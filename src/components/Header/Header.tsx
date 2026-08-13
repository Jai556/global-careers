import Link from 'next/link';
import styles from './Header.module.css';
import { Search, Bookmark, User } from 'lucide-react';

export default function Header() {
  return (
    <header className={styles.header}>
      <div className={styles.container}>
        <div className={styles.logo}>
          <Link href="/">
            Global<span className={styles.accent}>Careers</span>
          </Link>
        </div>
        
        <nav className={styles.nav}>
          <Link href="/jobs" className={styles.navLink}>
            <Search size={18} />
            <span>Find Jobs</span>
          </Link>
          <Link href="#" className={styles.navLink}>
            <Bookmark size={18} />
            <span>Saved</span>
          </Link>
          <Link href="#" className={styles.navLinkButton}>
            <User size={18} />
            <span>Sign In</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
