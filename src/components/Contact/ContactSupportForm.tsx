"use client";

import React, { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Bug, AlertTriangle, Lightbulb, HelpCircle, Send, Mail, CheckCircle2, ExternalLink } from 'lucide-react';
import styles from './ContactSupportForm.module.css';

const SUPPORT_EMAIL = 'praveen13112004@gmail.com';

const CATEGORIES = [
  { id: 'bug', label: 'Bug Report', icon: Bug },
  { id: 'problem', label: 'Account / App Problem', icon: AlertTriangle },
  { id: 'suggestion', label: 'Feature Suggestion', icon: Lightbulb },
  { id: 'other', label: 'General Question', icon: HelpCircle }
] as const;

export default function ContactSupportForm() {
  const { data: session } = useSession();
  const [category, setCategory] = useState<'bug' | 'problem' | 'suggestion' | 'other'>('bug');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    type: 'success' | 'error';
    text: string;
    deliveredViaEmail?: boolean;
    mailtoUrl?: string;
  } | null>(null);

  useEffect(() => {
    if (session?.user) {
      if (session.user.name && !name) setName(session.user.name);
      if (session.user.email && !email) setEmail(session.user.email);
    }
  }, [session, name, email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setResult(null);

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          category,
          subject,
          message,
          pageUrl: typeof window !== 'undefined' ? window.location.href : undefined
        })
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setResult({
          type: 'success',
          text: data.message,
          deliveredViaEmail: Boolean(data.deliveredViaEmail),
          mailtoUrl: data.mailtoUrl
        });
        setSubject('');
        setMessage('');
      } else {
        setResult({
          type: 'error',
          text: data.error || 'Could not submit your message right now. Please try email directly below.'
        });
      }
    } catch {
      setResult({
        type: 'error',
        text: `Network error. You can email ${SUPPORT_EMAIL} directly using the button above.`
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.card}>
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}>
            <Mail size={22} color="#0284c7" />
            Contact Support &amp; Report Bugs
          </h2>
          <p className={styles.subtitle}>
            Facing any problem, bug, or have a feature suggestion? Send a message directly to{' '}
            <strong>{SUPPORT_EMAIL}</strong>.
          </p>
        </div>

        <a
          href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('[GlobalCareers Support]')}`}
          className={styles.directMailLink}
        >
          <Mail size={14} /> {SUPPORT_EMAIL} <ExternalLink size={12} />
        </a>
      </div>

      {result && (
        <div className={result.type === 'success' ? styles.statusBoxSuccess : styles.statusBoxError}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700 }}>
            {result.type === 'success' && <CheckCircle2 size={17} />}
            <span>{result.text}</span>
          </div>
          {result.type === 'success' && !result.deliveredViaEmail && result.mailtoUrl && (
            <div>
              <div style={{ marginTop: '0.35rem', fontSize: '0.82rem' }}>
                Want to send a copy immediately from your personal email client too?
              </div>
              <a href={result.mailtoUrl} className={styles.mailtoFallbackBtn}>
                <Mail size={14} /> Open in Email App ({SUPPORT_EMAIL})
              </a>
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className={styles.categoryRow} role="radiogroup" aria-label="Message Type">
          {CATEGORIES.map(item => {
            const Icon = item.icon;
            const active = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`${styles.categoryChip} ${active ? styles.categoryChipActive : ''}`}
                onClick={() => setCategory(item.id)}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className={styles.formGrid}>
          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="contact-name">Your Name</label>
            <input
              id="contact-name"
              type="text"
              required
              minLength={2}
              maxLength={100}
              className={styles.input}
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Your name"
            />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.label} htmlFor="contact-email">Your Email</label>
            <input
              id="contact-email"
              type="email"
              required
              className={styles.input}
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>

          <div className={styles.formGroupFull}>
            <label className={styles.label} htmlFor="contact-subject">Subject</label>
            <input
              id="contact-subject"
              type="text"
              required
              minLength={3}
              maxLength={160}
              className={styles.input}
              value={subject}
              onChange={e => setSubject(e.target.value)}
              placeholder="Short summary (e.g. Resume upload error / Suggestion for filters)"
            />
          </div>

          <div className={styles.formGroupFull}>
            <label className={styles.label} htmlFor="contact-message">Problem, Bug Details, or Suggestion</label>
            <textarea
              id="contact-message"
              required
              minLength={10}
              maxLength={5000}
              className={styles.textarea}
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Describe what happened, what page you were on, or what feature would help..."
            />
          </div>
        </div>

        <div className={styles.actions}>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
            Messages are routed to <strong>{SUPPORT_EMAIL}</strong>.
          </span>
          <button type="submit" disabled={submitting} className={styles.submitBtn}>
            <Send size={15} />
            {submitting ? 'Sending...' : `Send to ${SUPPORT_EMAIL}`}
          </button>
        </div>
      </form>
    </div>
  );
}
