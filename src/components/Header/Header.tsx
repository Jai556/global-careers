"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useRef, useEffect } from 'react';
import { useSession, signOut } from 'next-auth/react';
import { handleStaleUnauthorized } from '@/lib/auth/clearStaleSession';
import { useCurrency } from '@/context/CurrencyContext';
import { DISPLAY_CURRENCY_OPTIONS, type DisplayCurrency } from '@/lib/currency';
import { startSignIn } from '@/lib/auth/startSignIn';
import styles from './Header.module.css';
import BrandLogoMark from '../Brand/BrandLogoMark';
import {
  Search,
  Building,
  MoreVertical,
  Eye,
  FileText,
  BarChart2,
  User,
  LogIn,
  LogOut,
  ShieldCheck,
  Wrench,
  RefreshCw,
  Mail
} from 'lucide-react';

export default function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const pathname = usePathname();
  const current = (href: string) => (pathname === href || pathname.startsWith(`${href}/`) ? 'page' : undefined);
  const menuRef = useRef<HTMLDivElement>(null);
  const { data: session, status } = useSession();
  const { currency, setCurrency } = useCurrency();
  const email = session?.user?.email;
  const isAdmin = status === 'authenticated' && Boolean(email) && adminEmail === email;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  useEffect(() => {
    if (status !== 'authenticated' || !email) return;
    const request = new AbortController();
    fetch('/api/user/session-meta', { signal: request.signal })
      .then(res => {
        if (request.signal.aborted || handleStaleUnauthorized(res.status)) return null;
        return res.ok ? res.json() : null;
      })
      .then(data => { if (!request.signal.aborted) setAdminEmail(data?.isAdmin ? email : null); })
      .catch(() => { if (!request.signal.aborted) setAdminEmail(null); });
    return () => request.abort();
  }, [status, email]);

  return (
    <header className={styles.header}>
      <div className={styles.container}>
        <div className={styles.logo}>
          <Link href="/" style={{ gap: '0.55rem' }}>
            <BrandLogoMark size={30} />
            <span>Global<span className={styles.accent}>Careers</span></span>
          </Link>
        </div>

        <nav className={`${styles.nav} ${status === 'authenticated' ? styles.signedIn : ''}`}>
          <Link href="/companies" aria-current={current('/companies')} className={`${styles.navLink} ${styles.companiesNavLink}`}>
            <Building size={18} />
            <span>Companies</span>
          </Link>
          <Link href="/jobs" aria-current={current('/jobs')} className={`${styles.navLink} ${styles.jobsNavLink}`}>
            <Search size={18} />
            <span>Find Jobs</span>
          </Link>
          <Link href="/dashboard" aria-current={current('/dashboard')} className={`${styles.navLink} ${styles.dashboardNavLink}`}>
            <BarChart2 size={18} />
            <span>Dashboard</span>
          </Link>

          <select
            aria-label="Display currency"
            title="Choose display currency for salary conversions"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as DisplayCurrency)}
            className={styles.currencySelect}
          >
            {DISPLAY_CURRENCY_OPTIONS.map(opt => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>

          {status === 'authenticated' && session?.user ? (
            <div className={styles.authGroup}>
              <Link href="/dashboard?tab=profile" className={styles.userBadge} title={session.user.email || 'Profile'}>
                <User size={14} style={{ flexShrink: 0 }} />
                <span className={styles.userName}>{session.user.name?.split(' ')[0] || session.user.email?.split('@')[0]}</span>
              </Link>
              <button
                type="button"
                onClick={() => signOut({ callbackUrl: '/' })}
                title="Sign out"
                aria-label="Sign out"
                className={styles.signOutBtn}
              >
                <LogOut size={14} style={{ flexShrink: 0 }} />
                <span className={styles.signOutLabel}>Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={startSignIn}
              className={`${styles.userBadge} ${styles.signInBtn}`}
            >
              <LogIn size={14} style={{ flexShrink: 0 }} />
              <span className={styles.authFull}>Sign in with Google</span>
              <span className={styles.authCompact}>Sign in</span>
            </button>
          )}

          <div className={styles.menuContainer} ref={menuRef}>
            <button
              type="button"
              className={styles.iconButton}
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen(!menuOpen);
              }}
              aria-label="More options"
              aria-expanded={menuOpen}
            >
              <MoreVertical size={19} />
            </button>

            {menuOpen && (
              <div className={styles.dropdownMenu}>
                {status === 'authenticated' && session?.user && (
                  <div className={styles.dropdownUserHeader}>
                    <span className={styles.dropdownUserEmail}>{session.user.email}</span>
                  </div>
                )}
                <Link href="/companies" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <Building size={16} /> Companies
                </Link>
                <Link href="/jobs" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <Search size={16} /> Find Jobs
                </Link>
                <div style={{ height: '1px', background: 'var(--color-border)', margin: '4px 0' }}></div>
                <Link href="/dashboard" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <BarChart2 size={16} /> Dashboard
                </Link>
                <Link href="/dashboard?tab=profile" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <User size={16} /> Profile &amp; Resume
                </Link>
                <Link href="/dashboard?tab=companies" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <Building size={16} /> Saved Companies
                </Link>
                <Link href="/dashboard?tab=applied" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <FileText size={16} /> Applications
                </Link>
                <Link href="/dashboard?tab=viewed" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <Eye size={16} /> Recently Viewed
                </Link>
                <Link href="/dashboard?tab=insights" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <BarChart2 size={16} /> Insights
                </Link>
                <Link href="/dashboard?tab=privacy" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <ShieldCheck size={16} /> Account &amp; Data
                </Link>
                <Link href="/contact" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <Mail size={16} /> Contact / Report Bug
                </Link>
                {isAdmin && (
                  <>
                    <div style={{ height: '1px', background: 'var(--color-border)', margin: '4px 0' }}></div>
                    <Link href="/dashboard?tab=sync" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                      <RefreshCw size={16} /> Ingestion Sync
                    </Link>
                    <Link href="/dashboard?tab=admin" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                      <Wrench size={16} /> Admin Tools
                    </Link>
                  </>
                )}
                <div style={{ height: '1px', background: 'var(--color-border)', margin: '4px 0' }}></div>
                {status === 'authenticated' && session?.user ? (
                  <button
                    type="button"
                    className={`${styles.dropdownItem} ${styles.dropdownSignOut}`}
                    onClick={() => {
                      setMenuOpen(false);
                      signOut({ callbackUrl: '/' });
                    }}
                  >
                    <LogOut size={16} /> Sign out
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className={styles.dropdownItem}
                      onClick={() => {
                        setMenuOpen(false);
                        startSignIn();
                      }}
                    >
                      <LogIn size={16} /> Sign in with Google
                    </button>
                    <div className={styles.dropdownNote}>
                      Registering accepts our Terms of Service, Privacy Policy &amp; AI Career Assistant.
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
