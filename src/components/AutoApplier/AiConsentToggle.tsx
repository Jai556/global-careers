"use client";

import { useEffect, useState } from 'react';
import styles from './AutoApplierManager.module.css';

/** Lets people withdraw, or give back, permission for the AI provider to read their resume. */
export default function AiConsentToggle() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const request = new AbortController();
    fetch('/api/user/consent', { signal: request.signal })
      .then(res => (res.ok ? res.json() : Promise.reject(new Error('unavailable'))))
      .then(data => setAllowed(Boolean(data.llmConsentGivenAt)))
      .catch(() => {
        if (!request.signal.aborted) setError('Could not load this setting. Reload the page to try again.');
      });
    return () => request.abort();
  }, []);

  const change = async (next: boolean) => {
    setSaving(true);
    setError(null);
    const res = await fetch('/api/user/consent', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ llmConsent: next })
    }).catch(() => null);
    if (res?.ok) setAllowed(next);
    else setError('Could not save this setting. It has not changed.');
    setSaving(false);
  };

  return (
    <div className={styles.panel}>
      <h3>AI and your resume</h3>
      <label className={styles.switchRow}>
        <input
          type="checkbox"
          checked={allowed === true}
          disabled={allowed === null || saving}
          onChange={event => void change(event.target.checked)}
        />
        <span>
          Let the AI assistant read my resume
          <small>When this is off, job matching runs only on our own servers and the job chat cannot see your resume.</small>
        </span>
      </label>
      {error && <p role="alert" className={styles.panelError}>{error}</p>}
    </div>
  );
}
