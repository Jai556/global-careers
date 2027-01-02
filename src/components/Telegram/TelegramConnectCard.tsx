"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { Send, RefreshCw, CheckCircle, AlertCircle, Bell } from 'lucide-react';
import { handleStaleUnauthorized } from '@/lib/auth/clearStaleSession';
import styles from '../AutoApplier/AutoApplierManager.module.css';

interface TelegramConnectCardProps {
  title?: string;
  subtitle?: string;
  showAlertSettings?: boolean;
  alertsEnabled?: boolean;
  onToggleAlertsEnabled?: (next: boolean) => void;
  visaOnly?: boolean;
  onToggleVisaOnly?: (next: boolean) => void;
}

type TelegramStatus = { isLinked: boolean; botUsername?: string | null; deepLink?: string | null; chatId?: string | null };

export default function TelegramConnectCard({
  title = 'Real-Time Startup Job Alerts via Telegram',
  subtitle = 'Opt-in only: alerts stay off until you explicitly enable them. Connect Telegram to receive matching alerts for your saved preferences.',
  showAlertSettings = true,
  alertsEnabled = false,
  onToggleAlertsEnabled,
  visaOnly = false,
  onToggleVisaOnly
}: TelegramConnectCardProps) {
  const { status: sessionStatus } = useSession();
  const [telegramStatus, setTelegramStatus] = useState<TelegramStatus | null>(null);
  const [deepLink, setDeepLink] = useState('');
  const [pollingTelegram, setPollingTelegram] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const applyStatus = useCallback(async (res: Response, signal?: AbortSignal) => {
    if (signal?.aborted || handleStaleUnauthorized(res.status) || !res.ok) return;
    const status: TelegramStatus = await res.json();
    if (signal?.aborted) return;
    setTelegramStatus(status);
    setDeepLink(status.deepLink || '');
  }, []);

  const loadTelegramStatus = async () => {
    try {
      await applyStatus(await fetch('/api/telegram/link'));
    } catch {
      // keep silent on passive status fetch
    }
  };

  useEffect(() => {
    if (sessionStatus !== 'authenticated') return;
    const request = new AbortController();
    fetch('/api/telegram/link', { signal: request.signal })
      .then(res => applyStatus(res, request.signal))
      .catch(() => {});
    return () => request.abort();
  }, [sessionStatus, applyStatus]);

  const handleCheckTelegram = async () => {
    setPollingTelegram(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/telegram/poll', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      await loadTelegramStatus();
      if (res.ok && data?.isLinked) {
        setStatusMessage({ text: `Telegram connected (Chat ID: ${data.chatId}).`, type: 'success' });
      } else {
        setStatusMessage({
          text: data?.message || 'Not linked yet. Open the Telegram bot link, press Start, then verify again.',
          type: 'error'
        });
      }
    } catch {
      setStatusMessage({ text: 'Could not verify Telegram status right now.', type: 'error' });
    } finally {
      setPollingTelegram(false);
    }
  };

  const handleDisconnectTelegram = async () => {
    setStatusMessage(null);
    try {
      const res = await fetch('/api/telegram/link', { method: 'DELETE' });
      if (res.ok) {
        await loadTelegramStatus();
        setStatusMessage({ text: 'Telegram disconnected.', type: 'success' });
        return;
      }
    } catch {}
    setStatusMessage({ text: 'Could not disconnect Telegram. Please try again.', type: 'error' });
  };

  return (
    <div
      style={{
        marginTop: '1.5rem',
        padding: '1.15rem',
        borderRadius: '12px',
        background: 'var(--surface-2)',
        border: '1px solid var(--line)'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.6rem' }}>
        <div>
          <h4 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Bell size={17} color="var(--link)" />
            {title}
          </h4>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.875rem', color: 'var(--ink-3)', lineHeight: 1.45 }}>
            {subtitle}
          </p>
        </div>
        {telegramStatus?.botUsername && (
          <span style={{ fontSize: '0.8125rem', color: 'var(--link)', background: 'var(--accent-soft)', padding: '0.2rem 0.55rem', borderRadius: '14px', fontWeight: 600 }}>
            @{telegramStatus.botUsername}
          </span>
        )}
      </div>

      <div style={{ marginTop: '0.9rem' }}>
        {telegramStatus?.isLinked ? (
          <div className={styles.statusConnectedCard} style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
              <CheckCircle size={20} color="var(--ok)" />
              <div style={{ fontSize: '0.875rem' }}>
                <strong>Telegram Connected</strong>
                <div style={{ fontSize: '0.8125rem', opacity: 0.9 }}>Chat ID: {telegramStatus.chatId}</div>
              </div>
            </div>
            <button type="button" onClick={handleDisconnectTelegram} className={styles.dangerBtn}>
              Disconnect
            </button>
          </div>
        ) : (
          <div className={styles.statusPendingCard}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.875rem' }}>
              <AlertCircle size={17} />
              <strong>Connect your Telegram in 1 tap to receive live job alerts</strong>
            </div>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
              {deepLink && (
                <a
                  href={deepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.primaryBtn}
                  style={{ width: 'fit-content', textDecoration: 'none', padding: '0.52rem 0.95rem', fontSize: '0.875rem' }}
                >
                  <Send size={14} /> Open Telegram Bot
                </a>
              )}
              <button
                type="button"
                onClick={handleCheckTelegram}
                disabled={pollingTelegram}
                className={styles.secondaryBtn}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.52rem 0.9rem', fontSize: '0.875rem' }}
              >
                <RefreshCw size={14} /> {pollingTelegram ? 'Checking...' : 'I Pressed Start — Verify'}
              </button>
            </div>
          </div>
        )}
      </div>

      {statusMessage && (
        <div
          style={{
            marginTop: '0.7rem',
            padding: '0.55rem 0.75rem',
            borderRadius: '10px',
            fontSize: '0.875rem',
            background: statusMessage.type === 'success' ? 'var(--ok-soft)' : 'var(--warn-soft)',
            color: statusMessage.type === 'success' ? 'var(--ok)' : 'var(--warn)',
            border: `1px solid ${statusMessage.type === 'success' ? 'var(--ok-line)' : 'var(--warn-line)'}`
          }}
        >
          {statusMessage.text}
        </div>
      )}

      {showAlertSettings && (
        <div style={{ marginTop: '0.85rem', display: 'flex', flexWrap: 'wrap', gap: '1rem', fontSize: '0.875rem', color: 'var(--ink-2)' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontWeight: 500 }}>
            <input
              type="checkbox"
              checked={alertsEnabled}
              onChange={e => onToggleAlertsEnabled?.(e.target.checked)}
            />
            Send instant Telegram alerts for matching roles
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontWeight: 500 }}>
            <input
              type="checkbox"
              checked={visaOnly}
              onChange={e => onToggleVisaOnly?.(e.target.checked)}
            />
            Alert only on Visa-Sponsored / Relocation jobs
          </label>
        </div>
      )}
    </div>
  );
}
