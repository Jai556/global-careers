"use client";

import React, { useState, useEffect } from 'react';
import styles from '../AutoApplier/AutoApplierManager.module.css';
import TelegramConnectCard from '../Telegram/TelegramConnectCard';
import AdminOverviewPanel from './AdminOverviewPanel';
import {
  KeyRound,
  Download,
  ShieldCheck
} from 'lucide-react';
import { getErrorMessage } from '@/lib/errorMessage';

type RunnerProfile = {
  tosAcceptedAt: string | null;
  automationConsentGivenAt: string | null;
  hasRunnerToken: boolean;
  lastRunnerSyncAt: string | null;
  lastRunnerVersion: string | null;
};

export default function AdminRunnerTools() {
  const [user, setUser] = useState<RunnerProfile | null>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [generatedRunnerToken, setGeneratedRunnerToken] = useState<string | null>(null);
  const [generatingToken, setGeneratingToken] = useState(false);
  const [setupOsTab, setSetupOsTab] = useState<'windows' | 'mac'>('windows');

  const [acceptTos, setAcceptTos] = useState(false);
  const [automationConsent, setAutomationConsent] = useState(false);
  const [savingConsent, setSavingConsent] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    fetch('/api/user/profile', { signal: request.signal })
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        const user: RunnerProfile | undefined = data?.user;
        if (!user || request.signal.aborted) return;
        setUser(user);
        setAcceptTos(Boolean(user.tosAcceptedAt));
        setAutomationConsent(Boolean(user.automationConsentGivenAt));
      })
      .catch(() => {});
    return () => request.abort();
  }, []);

  const handleUpdateAutomationConsent = async (enabled: boolean) => {
    setSavingConsent(true);
    setMessage(null);
    try {
      const payload = enabled
        ? { acceptTos: true, automationConsent: true }
        : { automationConsent: false };
      const res = await fetch('/api/user/consent', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok) {
        setAcceptTos(Boolean(data.tosAcceptedAt));
        setAutomationConsent(Boolean(data.automationConsentGivenAt));
        setUser(prev => prev ? { ...prev, ...data } : prev);
        if (!enabled) {
          setGeneratedRunnerToken(null);
        }
        setMessage({
          text: enabled ? 'Admin automation consent enabled.' : 'Automation consent disabled and runner keys revoked.',
          type: 'success'
        });
      } else {
        setMessage({ text: data.error || 'Could not update consent.', type: 'error' });
      }
    } catch (err) {
      setMessage({ text: getErrorMessage(err) || 'Request failed. Please try again.', type: 'error' });
    } finally {
      setSavingConsent(false);
    }
  };

  const handleGenerateRunnerToken = async () => {
    setGeneratingToken(true);
    setMessage(null);
    try {
      const res = await fetch('/api/user/runner-key', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.key) {
        setGeneratedRunnerToken(data.key);
        setUser(prev => prev ? { ...prev, hasRunnerToken: true } : prev);
      } else {
        setMessage({ text: data.error || 'Could not generate runner key.', type: 'error' });
      }
    } catch (err) {
      setMessage({ text: getErrorMessage(err) || 'Request failed. Please try again.', type: 'error' });
    } finally {
      setGeneratingToken(false);
    }
  };

  const handleDownloadRunnerEnv = () => {
    if (!generatedRunnerToken) return;
    const backendOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const envContent = [
      '# Admin Desktop Runner Configuration',
      `BACKEND_API_URL=${backendOrigin}`,
      `RUNNER_API_KEY=${generatedRunnerToken}`,
      ''
    ].join('\n');
    const blob = new Blob([envContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '.env';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setMessage({ text: 'Downloaded .env configuration file for auto-applier-ai/.env.', type: 'success' });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <AdminOverviewPanel />

      {message && (
        <div
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '10px',
            background: message.type === 'success' ? 'var(--ok-soft)' : 'var(--bad-soft)',
            color: message.type === 'success' ? 'var(--ok)' : 'var(--bad)',
            border: `1px solid ${message.type === 'success' ? 'var(--ok-line)' : 'var(--bad-line)'}`,
            fontSize: '0.875rem'
          }}
        >
          {message.text}
        </div>
      )}

      <div className={styles.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <ShieldCheck size={18} color="var(--link)" /> Admin Desktop Runner Controls
            </h3>
            <p style={{ margin: '0.25rem 0 0', color: 'var(--ink-3)', fontSize: '0.875rem' }}>
              Restricted to verified administrators for personal runner key pairing, telemetry, and local setup.
            </p>
          </div>
          <span
            style={{
              fontSize: '0.8125rem',
              fontWeight: 600,
              padding: '0.32rem 0.65rem',
              borderRadius: '999px',
              background: user?.lastRunnerSyncAt ? 'var(--ok-soft)' : 'var(--warn-soft)',
              color: user?.lastRunnerSyncAt ? 'var(--ok)' : 'var(--warn)',
              border: `1px solid ${user?.lastRunnerSyncAt ? 'var(--ok-line)' : 'var(--warn-line)'}`
            }}
          >
            {user?.lastRunnerSyncAt
              ? `● Runner Synced (${new Date(user.lastRunnerSyncAt).toLocaleString()}${user?.lastRunnerVersion ? ` • v${user.lastRunnerVersion}` : ''})`
              : '○ Runner Not Synced Yet'}
          </span>
        </div>

        <div style={{ marginTop: '1rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.875rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={acceptTos && automationConsent}
              disabled={savingConsent}
              onChange={e => handleUpdateAutomationConsent(e.target.checked)}
            />
            <span>Enable Admin Runner Key &amp; R2 Proof Storage Consent</span>
          </label>
        </div>

        <div className={styles.wizardPanel}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <strong style={{ fontSize: '0.9375rem', color: 'var(--ink)' }}>Personal Local Runner Setup</strong>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              <button
                type="button"
                className={setupOsTab === 'windows' ? styles.primaryBtn : styles.secondaryBtn}
                style={{ padding: '0.3rem 0.65rem', fontSize: '0.8125rem' }}
                onClick={() => setSetupOsTab('windows')}
              >
                Windows PowerShell
              </button>
              <button
                type="button"
                className={setupOsTab === 'mac' ? styles.primaryBtn : styles.secondaryBtn}
                style={{ padding: '0.3rem 0.65rem', fontSize: '0.8125rem' }}
                onClick={() => setSetupOsTab('mac')}
              >
                macOS / Linux
              </button>
            </div>
          </div>

          <div className={styles.wizardSteps}>
            <div className={styles.wizardStepCard}>
              <strong style={{ color: 'var(--link)' }}>1. Generate / Rotate Key</strong>
              <button
                type="button"
                className={styles.primaryBtn}
                style={{ width: 'fit-content', padding: '0.38rem 0.75rem', fontSize: '0.875rem' }}
                onClick={handleGenerateRunnerToken}
                disabled={generatingToken}
              >
                <KeyRound size={14} /> {generatingToken ? 'Generating...' : user?.hasRunnerToken ? 'Rotate Runner Key' : 'Generate Runner Key'}
              </button>
            </div>

            <div className={styles.wizardStepCard}>
              <strong style={{ color: 'var(--link)' }}>2. Download .env Config</strong>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={!generatedRunnerToken}
                onClick={handleDownloadRunnerEnv}
                style={{ width: 'fit-content', padding: '0.38rem 0.75rem', fontSize: '0.875rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
              >
                <Download size={14} /> {generatedRunnerToken ? 'Download .env File' : 'Generate Key First'}
              </button>
            </div>

            <div className={styles.wizardStepCard}>
              <strong style={{ color: 'var(--link)' }}>3. Launch Local Runner</strong>
              <code style={{ background: 'var(--btn)', color: '#e2e8f0', padding: '0.45rem 0.55rem', borderRadius: '10px', fontSize: '0.8125rem', wordBreak: 'break-all' }}>
                {setupOsTab === 'windows'
                  ? 'cd auto-applier-ai; npm install; npm run setup; .\\start-runner.bat'
                  : 'cd auto-applier-ai && npm install && npm run setup && ./start-runner.sh'}
              </code>
            </div>
          </div>
        </div>

        {generatedRunnerToken && (
          <div style={{ marginTop: '1rem', padding: '0.9rem 1rem', borderRadius: '10px', background: 'var(--btn)', color: '#f8fafc', fontSize: '0.875rem' }}>
            <div style={{ fontWeight: 600, color: 'var(--link)' }}>Admin Runner Key (shown once — save to auto-applier-ai/.env):</div>
            <code style={{ display: 'block', marginTop: '0.4rem', padding: '0.45rem 0.6rem', background: '#1e293b', borderRadius: '10px', wordBreak: 'break-all' }}>
              RUNNER_API_KEY={generatedRunnerToken}
            </code>
          </div>
        )}
      </div>

      <TelegramConnectCard
        title="Admin Telegram 2FA Relay & Job Alerts"
        subtitle="Used by the desktop runner for 2FA PIN prompts and ATS question replies, plus instant job alerts."
        showAlertSettings={false}
      />
    </div>
  );
}
