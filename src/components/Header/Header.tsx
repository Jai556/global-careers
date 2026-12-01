"use client";

import Link from 'next/link';
import { useState, useRef, useEffect } from 'react';
import { useSession, signIn, signOut } from 'next-auth/react';
import styles from './Header.module.css';
import { Search, Building, MoreVertical, Eye, FileText, BarChart2, User, LogIn, LogOut } from 'lucide-react';

export default function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { data: session, status } = useSession();

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <header className={styles.header}>
      <div className={styles.container}>
        <div className={styles.logo}>
          <Link href="/">
            Global<span className={styles.accent}>Careers</span>
          </Link>
        </div>

        <nav className={styles.nav}>
          <Link href="/companies" className={styles.navLink}>
            <Building size={18} />
            <span>Companies</span>
          </Link>
          <Link href="/jobs" className={styles.navLink}>
            <Search size={18} />
            <span>Find Jobs</span>
          </Link>
          <Link href="/dashboard" className={styles.navLink}>
            <BarChart2 size={18} />
            <span>Dashboard</span>
          </Link>

          {status === 'authenticated' && session?.user ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Link href="/dashboard?tab=auto-applier" className={styles.userBadge} title={session.user.email || 'Profile'}>
                <User size={14} />
                <span>{session.user.name?.split(' ')[0] || session.user.email?.split('@')[0]}</span>
              </Link>
              <button
                type="button"
                onClick={() => signOut()}
                title="Sign out"
                style={{
                  background: 'none',
                  border: '1px solid #e2e8f0',
                  borderRadius: '20px',
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.8rem',
                  color: '#64748b',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem'
                }}
              >
                <LogOut size={13} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => signIn('google')}
              className={styles.userBadge}
              style={{ cursor: 'pointer' }}
            >
              <LogIn size={14} />
              <span>Sign in with Google</span>
            </button>
          )}

          <div className={styles.menuContainer} ref={menuRef}>
            <button
              className={styles.iconButton}
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen(!menuOpen);
              }}
              aria-label="More options"
            >
              <MoreVertical size={20} />
            </button>

            {menuOpen && (
              <div className={styles.dropdownMenu}>
                <Link href="/dashboard?tab=viewed" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <Eye size={16} /> Recently Viewed
                </Link>
                <Link href="/dashboard?tab=applied" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <FileText size={16} /> Applied Jobs
                </Link>
                <Link href="/dashboard?tab=insights" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <BarChart2 size={16} /> Graph Insights
                </Link>
                <div style={{ height: '1px', background: 'var(--border-color)', margin: '4px 0' }}></div>
                <Link href="/dashboard?tab=sync" className={styles.dropdownItem} onClick={() => setMenuOpen(false)}>
                  <FileText size={16} /> Admin Sync
                </Link>
              </div>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
