"use client";

import React, { useState, useEffect, useCallback } from 'react';
import styles from '../AutoApplier/AutoApplierManager.module.css';
import {
  Send,
  KeyRound,
  Download,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  ShieldCheck
} from 'lucide-react';

export default function AdminRunnerTools() {
  const [user, setUser] = useState<any>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [generatedRunnerToken, setGeneratedRunnerToken] = useState<string | null>(null);
  const [generatingToken, setGeneratingToken] = useState(false);
  const [setupOsTab, setSetupOsTab] = useState<'windows' | 'mac'>('windows');

  const [acceptTos, setAcceptTos] = useState(false);
  const [automationConsent, setAutomationConsent] = useState(false);
  const [savingConsent, setSavingConsent] = useState(false);

  const [telegramStatus, setTelegramStatus] = useState<any>(null);
  const [deepLink, setDeepLink] = useState('');
  const [pollingTelegram, setPollingTelegram] = useState(false);

  const loadAdminProfileAndTelegram = useCallback(async () => {
    try {
      const [profRes, tgRes] = await Promise.all([
        fetch('/api/user/profile'),
        fetch('/api/telegram/link')
      ]);
      if (profRes.ok) {
        const profData = await profRes.json();
        const u = profData?.user;
        if (u) {
          setUser(u);
          setAcceptTos(Boolean(u.tosAcceptedAt));
          setAutomationConsent(Boolean(u.automationConsentGivenAt));
        }
      }
      if (tgRes.ok) {
        const tgData = await tgRes.json();
        setTelegramStatus(tgData);
        if (tgData?.deepLink) setDeepLink(tgData.deepLink);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadAdminProfileAndTelegram();
  }, [loadAdminProfileAndTelegram]);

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
        setUser((prev: any) => (prev ? { ...prev, ...data } : prev));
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
    } catch (err: any) {
      setMessage({ text: err.message, type: 'error' });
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
        setUser((prev: any) => (prev ? { ...prev, hasRunnerToken: true } : prev));
      } else {
        setMessage({ text: data.error || 'Could not generate runner key.', type: 'error' });
      }
    } catch (err: any) {
      setMessage({ text: err.message, type: 'error' });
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

  const handleCheckTelegram = async () => {
    setPollingTelegram(true);
    setMessage(null);
    try {
      const pollRes = await fetch('/api/telegram/poll', { method: 'POST' });
      const pollData = await pollRes.json();
      await loadAdminProfileAndTelegram();
      if (pollRes.ok && pollData.isLinked) {
        setMessage({ text: `Telegram connected (Chat ID: ${pollData.chatId}).`, type: 'success' });
      } else {
        setMessage({ text: pollData.message || 'Not connected yet. Tap Start in Telegram first.', type: 'error' });
      }
    } catch (err: any) {
      setMessage({ text: err.message, type: 'error' });
    } finally {
      setPollingTelegram(false);
    }
  };

  const handleDisconnectTelegram = async () => {
    try {
      const res = await fetch('/api/telegram/link', { method: 'DELETE' });
      if (res.ok) {
        setTelegramStatus(null);
        await loadAdminProfileAndTelegram();
        setMessage({ text: 'Telegram disconnected.', type: 'success' });
      }
    } catch {}
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {message && (
        <div
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            background: message.type === 'success' ? '#ecfdf5' : '#fee2e2',
            color: message.type === 'success' ? '#065f46' : '#991b1b',
            border: `1px solid ${message.type === 'success' ? '#a7f3d0' : '#fca5a5'}`,
            fontSize: '0.88rem'
          }}
        >
          {message.text}
        </div>
      )}

      <div className={styles.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <ShieldCheck size={18} color="#0284c7" /> Admin Desktop Runner Controls
            </h3>
            <p style={{ margin: '0.25rem 0 0', color: '#64748b', fontSize: '0.84rem' }}>
              Restricted to verified administrators for personal runner key pairing, telemetry, and local setup.
            </p>
          </div>
          <span
            style={{
              fontSize: '0.76rem',
              fontWeight: 600,
              padding: '0.32rem 0.65rem',
              borderRadius: '999px',
              background: user?.lastRunnerSyncAt ? '#ecfdf5' : '#fffbeb',
              color: user?.lastRunnerSyncAt ? '#065f46' : '#92400e',
              border: `1px solid ${user?.lastRunnerSyncAt ? '#a7f3d0' : '#fde68a'}`
            }}
          >
            {user?.lastRunnerSyncAt
              ? `● Runner Synced (${new Date(user.lastRunnerSyncAt).toLocaleString()}${user?.lastRunnerVersion ? ` • v${user.lastRunnerVersion}` : ''})`
              : '○ Runner Not Synced Yet'}
          </span>
        </div>

        <div style={{ marginTop: '1rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.88rem', cursor: 'pointer' }}>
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
            <strong style={{ fontSize: '0.94rem', color: '#0f172a' }}>Personal Local Runner Setup</strong>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              <button
                type="button"
                className={setupOsTab === 'windows' ? styles.primaryBtn : styles.secondaryBtn}
                style={{ padding: '0.3rem 0.65rem', fontSize: '0.76rem' }}
                onClick={() => setSetupOsTab('windows')}
              >
                Windows PowerShell
              </button>
              <button
                type="button"
                className={setupOsTab === 'mac' ? styles.primaryBtn : styles.secondaryBtn}
                style={{ padding: '0.3rem 0.65rem', fontSize: '0.76rem' }}
                onClick={() => setSetupOsTab('mac')}
              >
                macOS / Linux
              </button>
            </div>
          </div>

          <div className={styles.wizardSteps}>
            <div className={styles.wizardStepCard}>
              <strong style={{ color: '#0369a1' }}>1. Generate / Rotate Key</strong>
              <button
                type="button"
                className={styles.primaryBtn}
                style={{ width: 'fit-content', padding: '0.38rem 0.75rem', fontSize: '0.8rem' }}
                onClick={handleGenerateRunnerToken}
                disabled={generatingToken}
              >
                <KeyRound size={14} /> {generatingToken ? 'Generating...' : user?.hasRunnerToken ? 'Rotate Runner Key' : 'Generate Runner Key'}
              </button>
            </div>

            <div className={styles.wizardStepCard}>
              <strong style={{ color: '#0369a1' }}>2. Download .env Config</strong>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={!generatedRunnerToken}
                onClick={handleDownloadRunnerEnv}
                style={{ width: 'fit-content', padding: '0.38rem 0.75rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
              >
                <Download size={14} /> {generatedRunnerToken ? 'Download .env File' : 'Generate Key First'}
              </button>
            </div>

            <div className={styles.wizardStepCard}>
              <strong style={{ color: '#0369a1' }}>3. Launch Local Runner</strong>
              <code style={{ background: '#0f172a', color: '#e2e8f0', padding: '0.45rem 0.55rem', borderRadius: '6px', fontSize: '0.74rem', wordBreak: 'break-all' }}>
                {setupOsTab === 'windows'
                  ? 'cd auto-applier-ai; npm install; npm run setup; .\\start-runner.bat'
                  : 'cd auto-applier-ai && npm install && npm run setup && ./start-runner.sh'}
              </code>
            </div>
          </div>
        </div>

        {generatedRunnerToken && (
          <div style={{ marginTop: '1rem', padding: '0.9rem 1rem', borderRadius: '8px', background: '#0f172a', color: '#f8fafc', fontSize: '0.82rem' }}>
            <div style={{ fontWeight: 700, color: '#38bdf8' }}>Admin Runner Key (shown once — save to auto-applier-ai/.env):</div>
            <code style={{ display: 'block', marginTop: '0.4rem', padding: '0.45rem 0.6rem', background: '#1e293b', borderRadius: '4px', wordBreak: 'break-all' }}>
              RUNNER_API_KEY={generatedRunnerToken}
            </code>
          </div>
        )}
      </div>

      <div className={styles.card}>
        <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>Admin Telegram 2FA Relay (@{telegramStatus?.botUsername || 'autojobbbot'})</h3>
        <p style={{ color: '#64748b', fontSize: '0.84rem', marginTop: '0.25rem' }}>
          Used by the desktop runner for 2FA PIN prompts and unknown ATS question replies.
        </p>

        <div style={{ marginTop: '1rem' }}>
          {telegramStatus?.isLinked ? (
            <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', padding: '1rem', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <CheckCircle size={22} color="#059669" />
                <div>
                  <strong>Telegram Connected</strong>
                  <div style={{ fontSize: '0.84rem' }}>Chat ID: {telegramStatus.chatId}</div>
                </div>
              </div>
              <button type="button" onClick={handleDisconnectTelegram} className={styles.dangerBtn}>
                Disconnect Telegram
              </button>
            </div>
          ) : (
            <div style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', padding: '1rem', borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertCircle size={18} />
                <strong>Connect Telegram Account</strong>
              </div>
              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                {deepLink && (
                  <a href={deepLink} target="_blank" rel="noreferrer" className={styles.primaryBtn} style={{ width: 'fit-content', textDecoration: 'none' }}>
                    <Send size={15} /> Open Telegram
                  </a>
                )}
                <button type="button" onClick={handleCheckTelegram} disabled={pollingTelegram} className={styles.secondaryBtn}>
                  <RefreshCw size={14} /> {pollingTelegram ? 'Checking...' : 'Check Connection'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
