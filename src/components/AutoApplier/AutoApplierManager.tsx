"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useSession, signIn } from 'next-auth/react';
import styles from './AutoApplierManager.module.css';
import {
  Send,
  User,
  Sliders,
  Building,
  CheckCircle,
  AlertCircle,
  ExternalLink,
  Plus,
  Trash2,
  RefreshCw,
  ShieldCheck,
  Play,
  Camera,
  X,
  UploadCloud,
  FileText,
  Search,
  Zap,
  Lock,
  Unlock,
  KeyRound,
  LogIn
} from 'lucide-react';
import { queueJobForUser } from '../../lib/autoApplyClient';

const GLOBAL_CAREER_SUGGESTIONS = [
  { companyName: 'Stripe', careerUrl: 'https://boards.greenhouse.io/stripe' },
  { companyName: 'Figma', careerUrl: 'https://job-boards.greenhouse.io/figma' },
  { companyName: 'Databricks', careerUrl: 'https://boards.greenhouse.io/databricks' },
  { companyName: 'Airbnb', careerUrl: 'https://boards.greenhouse.io/airbnb' },
  { companyName: 'Discord', careerUrl: 'https://job-boards.greenhouse.io/discord' },
  { companyName: 'Scale AI', careerUrl: 'https://job-boards.greenhouse.io/scaleai' }
];

export default function AutoApplierManager() {
  const { data: session, status: sessionStatus } = useSession();
  const [googleConfigured, setGoogleConfigured] = useState<boolean | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'profile' | 'preferences' | 'companies' | 'telegram'>('overview');
  const [loading, setLoading] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Profile State
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [linkedin, setLinkedin] = useState('');

  // Login vs Resume Application Email Lock State
  const [resumeEmail, setResumeEmail] = useState<string | null>(null);
  const [applicationEmail, setApplicationEmail] = useState('');
  const [applicationEmailLocked, setApplicationEmailLocked] = useState(false);
  const [emailChoice, setEmailChoice] = useState('');
  const [needsEmailChoice, setNeedsEmailChoice] = useState(false);

  // Runner Pairing Key State
  const [generatedRunnerToken, setGeneratedRunnerToken] = useState<string | null>(null);
  const [generatingToken, setGeneratingToken] = useState(false);

  // Preferences State
  const [targetRoles, setTargetRoles] = useState('Software Engineer, SDE, Backend Developer');
  const [preferredCities, setPreferredCities] = useState('');
  const [workModes, setWorkModes] = useState<string[]>(['remote', 'onsite', 'hybrid']);
  const [experienceLevel, setExperienceLevel] = useState('entry');

  // Companies State
  const [companies, setCompanies] = useState<any[]>([]);
  const [newCompany, setNewCompany] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [scanningCompanyId, setScanningCompanyId] = useState<string | null>(null);
  const [scannedJobsByCompany, setScannedJobsByCompany] = useState<Record<string, { atsType: string; totalFound: number; jobs: any[] }>>({});
  const [directCompany, setDirectCompany] = useState('');
  const [directTitle, setDirectTitle] = useState('');
  const [directUrl, setDirectUrl] = useState('');

  // Telegram State
  const [telegramStatus, setTelegramStatus] = useState<any>(null);
  const [deepLink, setDeepLink] = useState('');
  const [pollingTelegram, setPollingTelegram] = useState(false);

  // Applications & Proofs State
  const [applications, setApplications] = useState<any[]>([]);
  const [dailyQuota, setDailyQuota] = useState({ used: 0, limit: 15, remaining: 15 });
  const [selectedProof, setSelectedProof] = useState<any | null>(null);
  const [proofUrls, setProofUrls] = useState<{ preSubmitUrl: string | null; codeFilledUrl: string | null; finalUrl: string | null }>({
    preSubmitUrl: null,
    codeFilledUrl: null,
    finalUrl: null
  });
  const [loadingProofs, setLoadingProofs] = useState(false);
  const [proofTab, setProofTab] = useState<'final' | 'code' | 'presubmit'>('final');

  // Resume Parsing State
  const [parsingResume, setParsingResume] = useState(false);
  const [parsedSummary, setParsedSummary] = useState<any | null>(null);

  useEffect(() => {
    fetch('/api/auth/status')
      .then(r => r.json())
      .then(d => setGoogleConfigured(Boolean(d.googleConfigured)))
      .catch(() => setGoogleConfigured(false));
  }, []);

  const loadApplications = useCallback(async () => {
    try {
      const res = await fetch('/api/user/applications');
      if (res.ok) {
        const data = await res.json();
        setApplications(data.applications || []);
        if (data.dailyQuota) setDailyQuota(data.dailyQuota);
      }
    } catch {}
  }, []);

  const loadTelegramLink = useCallback(async () => {
    try {
      const res = await fetch('/api/telegram/link');
      if (res.ok) {
        const data = await res.json();
        setTelegramStatus(data);
        if (data.deepLink) setDeepLink(data.deepLink);
      }
    } catch {}
  }, []);

  const applyUserPayload = useCallback((u: any) => {
    if (!u) return;
    setUser(u);
    setName(u.name || '');
    setPhone(u.phone || '');
    setLinkedin(u.linkedin || '');
    setResumeEmail(u.resumeEmail || null);
    setApplicationEmail(u.applicationEmail || u.email || '');
    setApplicationEmailLocked(Boolean(u.applicationEmailLocked));

    const conflict = Boolean(u.resumeEmail && u.email && u.resumeEmail.toLowerCase() !== u.email.toLowerCase() && !u.applicationEmailLocked);
    setNeedsEmailChoice(conflict);
    setEmailChoice(u.applicationEmail || u.email || '');

    if (u.preferences) {
      setTargetRoles((u.preferences.targetRoles || []).join(', '));
      setPreferredCities((u.preferences.preferredCities || []).join(', '));
      setWorkModes(u.preferences.workModes || ['remote', 'onsite', 'hybrid']);
      setExperienceLevel(u.preferences.experienceLevel || 'entry');
    }
    if (u.targetCompanies) {
      setCompanies(u.targetCompanies);
    }
  }, []);

  const loadUserData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/user/profile');
      if (res.ok) {
        const data = await res.json();
        applyUserPayload(data.user);
        loadApplications();
        loadTelegramLink();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [applyUserPayload, loadApplications, loadTelegramLink]);

  useEffect(() => {
    if (sessionStatus === 'authenticated') {
      loadUserData();
    }
  }, [sessionStatus, loadUserData]);

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParsingResume(true);
    setParsedSummary(null);
    setMessage(null);

    try {
      const formData = new FormData();
      formData.append('resume', file);

      const res = await fetch('/api/user/resume-parse', {
        method: 'POST',
        body: formData
      });

      const json = await res.json();
      if (res.ok && json.data) {
        const d = json.data;
        if (d.name && !name) setName(d.name);
        if (d.phone && !phone) setPhone(d.phone);
        if (d.linkedin && !linkedin) setLinkedin(d.linkedin);
        setParsedSummary(d);

        const decision = json.emailDecision;
        if (decision) {
          setResumeEmail(decision.resumeEmail || null);
          setApplicationEmail(decision.applicationEmail);
          setApplicationEmailLocked(Boolean(decision.locked));
          setEmailChoice(decision.applicationEmail || decision.loginEmail);
          setNeedsEmailChoice(decision.status === 'selection_required');

          if (decision.status === 'selection_required') {
            setMessage({
              text: `Resume email (${decision.resumeEmail}) differs from login email (${decision.loginEmail}). Please select & lock which email to use in applications.`,
              type: 'error'
            });
          } else {
            setMessage({
              text: `Resume parsed! Application email locked to ${decision.applicationEmail}.`,
              type: 'success'
            });
          }
        }
      } else {
        setMessage({ text: json.error || 'Failed to parse resume document', type: 'error' });
      }
    } catch (err: any) {
      setMessage({ text: `Resume upload error: ${err.message}`, type: 'error' });
    } finally {
      setParsingResume(false);
    }
  };

  const handleLockApplicationEmail = async (selected: string) => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch('/api/user/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationEmailAction: 'lock',
          selectedApplicationEmail: selected
        })
      });
      const data = await res.json();
      if (res.ok && data.user) {
        applyUserPayload(data.user);
        setNeedsEmailChoice(false);
        setMessage({ text: `Application email locked to ${data.user.applicationEmail}.`, type: 'success' });
      } else {
        setMessage({ text: data.error || 'Could not lock email', type: 'error' });
      }
    } catch (e: any) {
      setMessage({ text: e.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleUnlockApplicationEmail = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch('/api/user/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ applicationEmailAction: 'unlock' })
      });
      const data = await res.json();
      if (res.ok && data.user) {
        applyUserPayload(data.user);
        setNeedsEmailChoice(true);
        setMessage({ text: 'Application email unlocked. Choose your email and confirm to lock it again.', type: 'success' });
      }
    } catch (e: any) {
      setMessage({ text: e.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const saveProfile = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch('/api/user/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, linkedin })
      });
      const data = await res.json();
      if (res.ok) {
        applyUserPayload(data.user);
        setMessage({ text: 'Private profile saved!', type: 'success' });
      } else {
        setMessage({ text: data.error || 'Failed to save profile', type: 'error' });
      }
    } catch (e: any) {
      setMessage({ text: e.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const savePreferences = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch('/api/user/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetRoles: targetRoles.split(',').map(s => s.trim()).filter(Boolean),
          preferredCities: preferredCities.split(',').map(s => s.trim()).filter(Boolean),
          workModes,
          experienceLevel
        })
      });
      const data = await res.json();
      if (res.ok) {
        setMessage({ text: 'Job preferences updated successfully!', type: 'success' });
      } else {
        setMessage({ text: data.error || 'Failed to save preferences', type: 'error' });
      }
    } catch (e: any) {
      setMessage({ text: e.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleAddCompany = async (overrideName?: string, overrideUrl?: string) => {
    const cName = (overrideName ?? newCompany).trim();
    const cUrl = (overrideUrl ?? newUrl).trim();
    if (!cName || !cUrl) return;
    setMessage(null);
    try {
      const res = await fetch('/api/user/companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyName: cName, careerUrl: cUrl, enabled: true })
      });
      const data = await res.json();
      if (res.ok) {
        setCompanies(prev => {
          const filtered = prev.filter(item => item.id !== data.company.id);
          return [data.company, ...filtered];
        });
        if (!overrideName) {
          setNewCompany('');
          setNewUrl('');
        }
        setMessage({ text: `Added ${cName} to your private target companies!`, type: 'success' });
      } else {
        setMessage({ text: data.error || 'Failed to add company', type: 'error' });
      }
    } catch (e: any) {
      setMessage({ text: e.message, type: 'error' });
    }
  };

  const handleToggleCompanyMode = async (company: any) => {
    const nextEnabled = !company.enabled;
    try {
      const res = await fetch('/api/user/companies', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: company.id, enabled: nextEnabled })
      });
      if (res.ok) {
        setCompanies(prev => prev.map(c => (c.id === company.id ? { ...c, enabled: nextEnabled } : c)));
        setMessage({
          text: `${company.companyName} set to ${nextEnabled ? 'Auto-Apply Enabled' : 'Manual Apply Only (skipped by runner)'}.`,
          type: 'success'
        });
      }
    } catch {}
  };

  const handleDeleteCompany = async (id: string) => {
    try {
      const res = await fetch(`/api/user/companies?id=${id}`, { method: 'DELETE' });
      if (res.ok) {
        setCompanies(companies.filter(c => c.id !== id));
      }
    } catch {}
  };

  const handleScanCompany = async (company: any) => {
    setScanningCompanyId(company.id);
    setMessage(null);
    try {
      const res = await fetch('/api/user/companies/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          careerUrl: company.careerUrl,
          companyName: company.companyName,
          targetRoles: targetRoles.split(',').map(s => s.trim()).filter(Boolean)
        })
      });
      const data = await res.json();
      if (res.ok) {
        setScannedJobsByCompany(prev => ({ ...prev, [company.id]: data }));
        setMessage({
          text: `Found ${data.jobs?.length || 0} openings at ${company.companyName} (${data.atsType}).`,
          type: 'success'
        });
      } else {
        setMessage({ text: data.error || 'Could not scan career board', type: 'error' });
      }
    } catch (err: any) {
      setMessage({ text: `Scan error: ${err.message}`, type: 'error' });
    } finally {
      setScanningCompanyId(null);
    }
  };

  const handleQueueDiscoveredJob = async (companyName: string, title: string, url: string) => {
    setMessage(null);
    const result = await queueJobForUser({ company: companyName, title, url });
    if (result.ok) {
      loadApplications();
      setMessage({
        text: result.alreadyQueued
          ? `"${title}" at ${companyName} is already in your runner queue.`
          : `Queued "${title}" at ${companyName}! Run start-runner.bat to apply.`,
        type: 'success'
      });
    } else {
      setMessage({ text: result.error || 'Failed to queue job', type: 'error' });
    }
  };

  const handleQueueAllMatched = async (companyName: string, jobs: any[]) => {
    const matched = jobs.filter(j => j.matchesRole).slice(0, 5);
    const list = matched.length > 0 ? matched : jobs.slice(0, 5);
    let added = 0;
    for (const job of list) {
      const res = await queueJobForUser({ company: companyName, title: job.title, url: job.url });
      if (res.ok && !res.alreadyQueued) added++;
    }
    loadApplications();
    setMessage({ text: `Queued ${added} matching roles from ${companyName} for your runner.`, type: 'success' });
  };

  const handleQueueDirectUrl = async () => {
    if (!directUrl.trim()) return;
    await handleQueueDiscoveredJob(
      directCompany.trim() || 'Target Company',
      directTitle.trim() || 'Direct Job Link',
      directUrl.trim()
    );
    setDirectCompany('');
    setDirectTitle('');
    setDirectUrl('');
  };

  const handleCancelQueued = async (id: string) => {
    try {
      const res = await fetch(`/api/user/applications?id=${id}`, { method: 'DELETE' });
      if (res.ok) {
        setApplications(prev => prev.filter(a => a.id !== id));
      }
    } catch {}
  };

  const handleOpenProofModal = async (app: any) => {
    setSelectedProof(app);
    setProofTab(app.finalScreenshot ? 'final' : app.codeFilledScreenshot ? 'code' : 'presubmit');
    setProofUrls({ preSubmitUrl: null, codeFilledUrl: null, finalUrl: null });
    setLoadingProofs(true);
    try {
      const res = await fetch(`/api/user/applications/${encodeURIComponent(app.id)}/proofs`);
      if (res.ok) {
        const data = await res.json();
        setProofUrls({
          preSubmitUrl: data.preSubmitUrl || null,
          codeFilledUrl: data.codeFilledUrl || null,
          finalUrl: data.finalUrl || null
        });
      }
    } catch {}
    finally {
      setLoadingProofs(false);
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
        setMessage({ text: data.error || 'Could not generate runner key', type: 'error' });
      }
    } catch (err: any) {
      setMessage({ text: err.message, type: 'error' });
    } finally {
      setGeneratingToken(false);
    }
  };

  const handleCheckTelegram = async () => {
    setPollingTelegram(true);
    setMessage(null);
    try {
      const pollRes = await fetch('/api/telegram/poll', { method: 'POST' });
      const pollData = await pollRes.json();
      if (pollRes.ok && pollData.isLinked) {
        setMessage({ text: `Telegram connected (Chat ID: ${pollData.chatId})!`, type: 'success' });
        await loadTelegramLink();
      } else {
        await loadTelegramLink();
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
        await loadTelegramLink();
        setMessage({ text: 'Telegram disconnected. You can link another Telegram account below.', type: 'success' });
      }
    } catch {}
  };

  const toggleWorkMode = (mode: string) => {
    if (workModes.includes(mode)) {
      if (workModes.length > 1) {
        setWorkModes(workModes.filter(m => m !== mode));
      }
    } else {
      setWorkModes([...workModes, mode]);
    }
  };

  if (sessionStatus === 'loading') {
    return <div className={styles.card}>Checking your session...</div>;
  }

  // Strict Google OAuth Sign-In Gate (Protects privacy for open-source users)
  if (sessionStatus !== 'authenticated' || !session?.user?.email) {
    return (
      <div className={styles.authGateCard}>
        <ShieldCheck size={44} color="#0284c7" style={{ margin: '0 auto 0.75rem' }} />
        <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800, color: '#0f172a' }}>
          Sign in with Google to Use Auto-Applier
        </h2>
        <p style={{ color: '#64748b', fontSize: '0.92rem', marginTop: '0.5rem', lineHeight: 1.55 }}>
          Your resume, profile, target companies, Telegram 2FA link, and application proofs are strictly private and isolated to your Google account. Nobody else can view or access your data.
        </p>

        <button
          type="button"
          onClick={() => signIn('google')}
          className={styles.primaryBtn}
          style={{ margin: '1.25rem auto 0', padding: '0.8rem 1.5rem', fontSize: '0.95rem' }}
        >
          <LogIn size={18} /> Continue with Google
        </button>

        {googleConfigured === false && (
          <div style={{
            marginTop: '1.5rem',
            padding: '0.9rem 1rem',
            borderRadius: '8px',
            background: '#fffbeb',
            border: '1px solid #fcd34d',
            color: '#92400e',
            fontSize: '0.8rem',
            textAlign: 'left'
          }}>
            <strong>Developer Setup Required (.env.local):</strong>
            <div style={{ marginTop: '0.35rem' }}>
              Add <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in <code>.env.local</code>, with Authorized Redirect URI:
              <br />
              <code>http://localhost:3000/api/auth/callback/google</code>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={styles.container}>
      {/* Top Banner */}
      <div className={styles.headerCard}>
        <div>
          <div className={styles.headerTitle}>
            <span>⚡ Private Auto-Applier Workspace</span>
            <span style={{ fontSize: '0.75rem', background: '#0284c7', padding: '0.2rem 0.6rem', borderRadius: '20px' }}>
              Private & Isolated
            </span>
          </div>
          <div className={styles.headerSubtitle} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
            <span>Google Login: <strong>{session.user.email}</strong></span>
            <span>• App Form Email: <strong>{applicationEmail || session.user.email}</strong> {applicationEmailLocked ? '🔒' : '(Unlock/Select in Profile)'}</span>
            {telegramStatus?.isLinked ? (
              <span style={{ background: 'rgba(16, 185, 129, 0.2)', color: '#6ee7b7', padding: '0.15rem 0.55rem', borderRadius: '12px', fontSize: '0.78rem' }}>
                ✓ Telegram Linked
              </span>
            ) : deepLink ? (
              <a
                href={deepLink}
                target="_blank"
                rel="noreferrer"
                style={{
                  background: '#0284c7',
                  color: '#fff',
                  padding: '0.2rem 0.65rem',
                  borderRadius: '12px',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  textDecoration: 'none'
                }}
              >
                📱 Connect Telegram (@{telegramStatus?.botUsername || 'autojobbbot'})
              </a>
            ) : null}
          </div>
        </div>
        <div className={styles.quotaBadge}>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Daily Applications</div>
          <div className={styles.quotaCount}>{dailyQuota.used} / {dailyQuota.limit}</div>
        </div>
      </div>

      {needsEmailChoice && (
        <div className={`${styles.emailLockBox} ${styles.emailLockBoxWarning}`} style={{ marginTop: 0 }}>
          <div style={{ fontWeight: 700, color: '#92400e', fontSize: '0.92rem' }}>
            Action Needed: Choose Your Application Email
          </div>
          <div style={{ fontSize: '0.84rem', color: '#78350f', marginTop: '0.2rem' }}>
            Your login email (<strong>{session.user.email}</strong>) and resume email (<strong>{resumeEmail}</strong>) are different. Select which email to lock for applications in the <strong>Profile &amp; Resume</strong> tab.
          </div>
        </div>
      )}

      {message && (
        <div style={{
          padding: '0.75rem 1rem',
          borderRadius: '8px',
          background: message.type === 'success' ? '#ecfdf5' : '#fee2e2',
          color: message.type === 'success' ? '#065f46' : '#991b1b',
          border: `1px solid ${message.type === 'success' ? '#a7f3d0' : '#fca5a5'}`,
          fontSize: '0.9rem'
        }}>
          {message.text}
        </div>
      )}

      {/* Navigation Sub-Tabs */}
      <div className={styles.navTabs}>
        <button
          className={`${styles.navTab} ${activeTab === 'overview' ? styles.activeNavTab : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          <Play size={16} /> Overview & Proofs
        </button>
        <button
          className={`${styles.navTab} ${activeTab === 'profile' ? styles.activeNavTab : ''}`}
          onClick={() => setActiveTab('profile')}
        >
          <User size={16} /> Profile & Resume
        </button>
        <button
          className={`${styles.navTab} ${activeTab === 'preferences' ? styles.activeNavTab : ''}`}
          onClick={() => setActiveTab('preferences')}
        >
          <Sliders size={16} /> Job Preferences
        </button>
        <button
          className={`${styles.navTab} ${activeTab === 'companies' ? styles.activeNavTab : ''}`}
          onClick={() => setActiveTab('companies')}
        >
          <Building size={16} /> Target Companies ({companies.length})
        </button>
        <button
          className={`${styles.navTab} ${activeTab === 'telegram' ? styles.activeNavTab : ''}`}
          onClick={() => setActiveTab('telegram')}
        >
          <Send size={16} /> Telegram Bot
        </button>
      </div>

      {/* TAB 1: OVERVIEW & APPLICATIONS */}
      {activeTab === 'overview' && (
        <div className={styles.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Live Applications & Proofs</h3>
              <p style={{ margin: '0.25rem 0 0', color: '#64748b', fontSize: '0.85rem' }}>
                Private audit log of your queued jobs and submissions. Only visible to your Google account.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button className={styles.secondaryBtn} onClick={handleGenerateRunnerToken} disabled={generatingToken} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <KeyRound size={14} /> {generatingToken ? 'Generating...' : user?.hasRunnerToken ? 'Rotate Runner Key' : 'Generate Runner Key'}
              </button>
              <button className={styles.primaryBtn} onClick={() => loadApplications()}>
                <RefreshCw size={14} /> Refresh Status
              </button>
            </div>
          </div>

          {generatedRunnerToken && (
            <div style={{ marginTop: '1rem', padding: '0.9rem 1rem', borderRadius: '8px', background: '#0f172a', color: '#f8fafc', fontSize: '0.82rem' }}>
              <div style={{ fontWeight: 700, color: '#38bdf8' }}>🔑 Private Runner Pairing Key (shown once — paste into auto-applier-ai/.env):</div>
              <code style={{ display: 'block', marginTop: '0.4rem', padding: '0.45rem 0.6rem', background: '#1e293b', borderRadius: '4px', wordBreak: 'break-all' }}>
                RUNNER_API_KEY={generatedRunnerToken}
              </code>
            </div>
          )}

          {applications.some(a => a.status === 'QUEUED') && (
            <div className={styles.runnerHintBanner}>
              <div>
                <strong>⏳ {applications.filter(a => a.status === 'QUEUED').length} job(s) queued</strong> and waiting for your local desktop runner.
              </div>
              <code style={{ background: '#dbeafe', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.78rem' }}>
                auto-applier-ai\start-runner.bat
              </code>
            </div>
          )}

          <table className={styles.statusTable}>
            <thead>
              <tr>
                <th>Company</th>
                <th>Role</th>
                <th>Status</th>
                <th>Time</th>
                <th>Actions / Proofs</th>
              </tr>
            </thead>
            <tbody>
              {applications.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                    No applications recorded yet. Go to <strong>Target Companies</strong> or <strong>Find Jobs</strong> to apply manually or queue jobs for your runner.
                  </td>
                </tr>
              ) : (
                applications.map((app) => (
                  <tr key={app.id}>
                    <td style={{ fontWeight: 600 }}>
                      {app.company}
                      <span style={{
                        marginLeft: '0.4rem',
                        fontSize: '0.68rem',
                        padding: '0.1rem 0.35rem',
                        borderRadius: '4px',
                        background: app.source === 'MANUAL' ? '#f3e8ff' : '#e0f2fe',
                        color: app.source === 'MANUAL' ? '#7e22ce' : '#0369a1'
                      }}>
                        {app.source || 'AUTO'}
                      </span>
                    </td>
                    <td>{app.title}</td>
                    <td>
                      <span className={`${styles.statusBadge} ${
                        app.status === 'SUBMITTED' || app.status === 'COMPLETED' ? styles.statusSubmitted :
                        app.status === 'QUEUED' ? styles.statusQueued :
                        app.status.includes('WAITING') ? styles.statusShelved : styles.statusFailed
                      }`}>
                        {app.status}
                      </span>
                    </td>
                    <td>{new Date(app.appliedAt).toLocaleTimeString()}</td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        {app.status === 'QUEUED' ? (
                          <button
                            onClick={() => handleCancelQueued(app.id)}
                            className={styles.dangerBtn}
                            style={{ width: 'fit-content', padding: '0.2rem 0.5rem', fontSize: '0.75rem' }}
                          >
                            Remove Queue
                          </button>
                        ) : (app.finalScreenshot || app.codeFilledScreenshot || app.preSubmitScreenshot) ? (
                          <button
                            onClick={() => handleOpenProofModal(app)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              color: '#0284c7',
                              background: '#e0f2fe',
                              border: '1px solid #bae6fd',
                              padding: '0.2rem 0.5rem',
                              borderRadius: '4px',
                              cursor: 'pointer',
                              fontSize: '0.78rem',
                              fontWeight: 600,
                              width: 'fit-content'
                            }}
                          >
                            <Camera size={12} /> View Proofs
                          </button>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>Proofs in Telegram</span>
                        )}
                        <a href={app.url} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: '#64748b', fontSize: '0.75rem' }}>
                          Open Job in Browser <ExternalLink size={10} />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: PROFILE & RESUME */}
      {activeTab === 'profile' && (
        <div className={styles.card}>
          <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Private Candidate Profile &amp; Resume</h3>
          <p style={{ color: '#64748b', fontSize: '0.85rem', marginTop: '0.25rem' }}>
            Secured by your Google login. Your resume and contact details are strictly visible only to you.
          </p>

          {/* PDF Resume Auto-Fill Banner */}
          <div style={{
            marginTop: '1.25rem',
            padding: '1.25rem',
            border: '2px dashed #cbd5e1',
            borderRadius: '10px',
            backgroundColor: '#f8fafc',
            textAlign: 'center'
          }}>
            <FileText size={28} style={{ color: '#0284c7', margin: '0 auto 0.5rem' }} />
            <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>Auto-Fill Profile from PDF Resume</div>
            <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0.25rem 0 0.75rem' }}>
              Upload your PDF resume — parses contact info, skills, and clickable GitHub / LinkedIn PDF annotations.
            </p>
            <label style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              background: '#0284c7',
              color: '#fff',
              padding: '0.5rem 1rem',
              borderRadius: '6px',
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: parsingResume ? 'not-allowed' : 'pointer'
            }}>
              <UploadCloud size={16} /> {parsingResume ? 'Parsing PDF...' : 'Select PDF Resume'}
              <input type="file" accept=".pdf" onChange={handleResumeUpload} disabled={parsingResume} style={{ display: 'none' }} />
            </label>

            {parsedSummary && (
              <div style={{ marginTop: '0.75rem', textAlign: 'left', background: '#ecfdf5', border: '1px solid #a7f3d0', padding: '0.75rem', borderRadius: '6px', fontSize: '0.8rem', color: '#065f46' }}>
                <div><strong>Extracted Links:</strong> {parsedSummary.github ? `GitHub: ${parsedSummary.github}` : 'GitHub not found'} • {parsedSummary.linkedin ? `LinkedIn: ${parsedSummary.linkedin}` : 'LinkedIn not found'}</div>
                <div style={{ marginTop: '0.25rem' }}><strong>Detected Skills:</strong> {parsedSummary.skills?.join(', ') || 'General'}</div>
              </div>
            )}
          </div>

          {/* Login Email vs Resume Email Lock Box */}
          <div className={`${styles.emailLockBox} ${needsEmailChoice ? styles.emailLockBoxWarning : ''}`}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ fontWeight: 700, fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                {applicationEmailLocked ? <Lock size={16} color="#059669" /> : <Unlock size={16} color="#d97706" />}
                Application Form Email ({applicationEmailLocked ? 'Locked' : 'Selection Required'})
              </div>
              {applicationEmailLocked && (
                <button
                  type="button"
                  onClick={handleUnlockApplicationEmail}
                  className={styles.secondaryBtn}
                  style={{ padding: '0.3rem 0.7rem', fontSize: '0.78rem' }}
                >
                  Change Manually
                </button>
              )}
            </div>

            {applicationEmailLocked ? (
              <div style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: '#334155' }}>
                Using <strong>{applicationEmail || session.user.email}</strong> on all job application forms.
                {resumeEmail && (
                  <span style={{ color: '#64748b', marginLeft: '0.5rem' }}>(Resume email detected: {resumeEmail})</span>
                )}
              </div>
            ) : (
              <div style={{ marginTop: '0.65rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ fontSize: '0.83rem', color: '#475569' }}>
                  Select which email to put inside job applications. Once confirmed, it stays locked until you click &ldquo;Change Manually&rdquo;.
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.88rem', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="appEmailChoice"
                    checked={emailChoice === (session?.user?.email || '')}
                    onChange={() => setEmailChoice(session?.user?.email || '')}
                  />
                  <span>Google Login Email: <strong>{session?.user?.email}</strong></span>
                </label>
                {resumeEmail && resumeEmail.toLowerCase() !== (session?.user?.email || '').toLowerCase() && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.88rem', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="appEmailChoice"
                      checked={emailChoice === resumeEmail}
                      onChange={() => setEmailChoice(resumeEmail)}
                    />
                    <span>Resume Email: <strong>{resumeEmail}</strong></span>
                  </label>
                )}
                <div style={{ marginTop: '0.35rem' }}>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    style={{ padding: '0.45rem 0.9rem', fontSize: '0.84rem' }}
                    onClick={() => handleLockApplicationEmail(emailChoice || session?.user?.email || '')}
                    disabled={loading}
                  >
                    <Lock size={14} /> Confirm &amp; Lock Application Email
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className={styles.formGrid}>
            <div className={styles.formGroup}>
              <label className={styles.label}>Google Login Email (Verified)</label>
              <input className={styles.input} type="text" value={session.user.email} disabled style={{ backgroundColor: '#f8fafc' }} />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.label}>Full Name</label>
              <input className={styles.input} type="text" value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.label}>Phone Number</label>
              <input className={styles.input} type="text" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 ..." />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.label}>LinkedIn Profile URL</label>
              <input className={styles.input} type="text" value={linkedin} onChange={e => setLinkedin(e.target.value)} placeholder="https://linkedin.com/in/..." />
            </div>
          </div>

          <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'flex-end' }}>
            <button className={styles.primaryBtn} onClick={saveProfile} disabled={loading}>
              <ShieldCheck size={16} /> Save Private Profile
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: PREFERENCES */}
      {activeTab === 'preferences' && (
        <div className={styles.card}>
          <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Job Matching Preferences</h3>
          <p style={{ color: '#64748b', fontSize: '0.85rem', marginTop: '0.25rem' }}>
            Used to filter matching jobs when scanning your Target Companies.
          </p>

          <div className={styles.formGrid}>
            <div className={styles.formGroup} style={{ gridColumn: 'span 2' }}>
              <label className={styles.label}>Target Job Roles (comma separated)</label>
              <input
                className={styles.input}
                type="text"
                value={targetRoles}
                onChange={e => setTargetRoles(e.target.value)}
                placeholder="Software Engineer, SDE, Backend, Full Stack"
              />
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>Work Mode</label>
              <div className={styles.checkboxGroup}>
                {['remote', 'onsite', 'hybrid'].map(mode => (
                  <div
                    key={mode}
                    className={`${styles.checkboxChip} ${workModes.includes(mode) ? styles.checkboxChipActive : ''}`}
                    onClick={() => toggleWorkMode(mode)}
                  >
                    {mode.charAt(0).toUpperCase() + mode.slice(1)}
                  </div>
                ))}
              </div>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.label}>Experience Level</label>
              <select
                className={styles.select}
                value={experienceLevel}
                onChange={e => setExperienceLevel(e.target.value)}
              >
                <option value="intern">Intern / Co-Op</option>
                <option value="entry">Entry-Level (0 - 2 years)</option>
                <option value="mid">Mid-Level (2 - 5 years)</option>
                <option value="senior">Senior (5+ years)</option>
              </select>
            </div>

            <div className={styles.formGroup} style={{ gridColumn: 'span 2' }}>
              <label className={styles.label}>Preferred Cities (for Onsite &amp; Hybrid)</label>
              <input
                className={styles.input}
                type="text"
                value={preferredCities}
                onChange={e => setPreferredCities(e.target.value)}
                placeholder="Hyderabad, Bangalore, San Francisco"
              />
            </div>
          </div>

          <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'flex-end' }}>
            <button className={styles.primaryBtn} onClick={savePreferences} disabled={loading}>
              Save Preferences
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: TARGET COMPANIES */}
      {activeTab === 'companies' && (
        <div className={styles.card}>
          <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Target Companies &amp; Career Websites (Private)</h3>
          <p style={{ color: '#64748b', fontSize: '0.85rem', marginTop: '0.25rem' }}>
            Only visible to you. Add any company career portal, choose whether to <strong>Auto-Apply</strong> or keep it <strong>Manual Only</strong> (opens in your phone/laptop browser), or scan openings directly.
          </p>

          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.25rem', flexWrap: 'wrap' }}>
            <input
              className={styles.input}
              style={{ flex: 1, minWidth: '180px' }}
              type="text"
              placeholder="Company Name (e.g. Datadog)"
              value={newCompany}
              onChange={e => setNewCompany(e.target.value)}
            />
            <input
              className={styles.input}
              style={{ flex: 2, minWidth: '260px' }}
              type="text"
              placeholder="Career Website URL (e.g. https://boards.greenhouse.io/datadog or https://company.com/careers)"
              value={newUrl}
              onChange={e => setNewUrl(e.target.value)}
            />
            <button className={styles.primaryBtn} onClick={() => handleAddCompany()}>
              <Plus size={16} /> Add Company
            </button>
          </div>

          {/* 1-Click Global Careers ATS Shortcuts */}
          <div style={{ marginTop: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', fontSize: '0.78rem', color: '#64748b' }}>
            <span>Quick-import from Global Careers ATS:</span>
            {GLOBAL_CAREER_SUGGESTIONS.map(s => (
              <button
                key={s.companyName}
                type="button"
                onClick={() => handleAddCompany(s.companyName, s.careerUrl)}
                style={{
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  borderRadius: '14px',
                  padding: '0.2rem 0.6rem',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  color: '#334155',
                  fontWeight: 600
                }}
              >
                + {s.companyName}
              </button>
            ))}
          </div>

          <div className={styles.companyList}>
            {companies.length === 0 ? (
              <div style={{ padding: '1.25rem', textAlign: 'center', color: '#94a3b8' }}>
                No custom target companies added yet. Add a company career link above or quick-import one!
              </div>
            ) : (
              companies.map(c => {
                const scanData = scannedJobsByCompany[c.id];
                const isScanning = scanningCompanyId === c.id;
                return (
                  <div key={c.id} className={styles.companyItem} style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.6rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                      <div>
                        <div style={{ fontWeight: 600 }}>{c.companyName}</div>
                        <a href={c.careerUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.8rem', color: '#0284c7' }}>
                          {c.careerUrl}
                        </a>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span className={styles.atsTag}>{c.atsType || 'custom'}</span>
                        <button
                          type="button"
                          onClick={() => handleToggleCompanyMode(c)}
                          className={c.enabled ? styles.modeToggleAuto : styles.modeToggleManual}
                          title={c.enabled ? 'Click to switch to Manual Only' : 'Click to enable Auto-Apply runner'}
                        >
                          {c.enabled ? '⚡ Auto-Apply On' : '🖐️ Manual Only'}
                        </button>
                        <a
                          href={c.careerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.secondaryBtn}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.36rem 0.7rem', textDecoration: 'none', fontSize: '0.78rem' }}
                        >
                          Apply Manually <ExternalLink size={12} />
                        </a>
                        <button
                          className={styles.secondaryBtn}
                          onClick={() => handleScanCompany(c)}
                          disabled={isScanning}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.36rem 0.7rem', fontSize: '0.78rem' }}
                        >
                          <Search size={13} /> {isScanning ? 'Scanning...' : 'Scan Jobs'}
                        </button>
                        <button className={styles.dangerBtn} onClick={() => handleDeleteCompany(c.id)}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {scanData && (
                      <div className={styles.scannedPanel}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#334155' }}>
                            Discovered {scanData.jobs.length} of {scanData.totalFound} openings ({scanData.atsType})
                          </div>
                          {scanData.jobs.length > 0 && c.enabled && (
                            <button
                              className={styles.primaryBtn}
                              style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem' }}
                              onClick={() => handleQueueAllMatched(c.companyName, scanData.jobs)}
                            >
                              <Zap size={13} /> Queue Matched (Top 5)
                            </button>
                          )}
                        </div>

                        {scanData.jobs.length === 0 ? (
                          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                            No static role links detected via HTTP scan. Use <strong>Apply Manually</strong> on your browser or run <code>runner.js</code> for JS-rendered portals.
                          </div>
                        ) : (
                          scanData.jobs.slice(0, 10).map((job: any, idx: number) => (
                            <div key={`${job.url}_${idx}`} className={styles.scannedJobRow}>
                              <div style={{ flex: 1, minWidth: '200px' }}>
                                <div style={{ fontWeight: 600, fontSize: '0.86rem', color: '#0f172a' }}>
                                  {job.title}{' '}
                                  {job.matchesRole && (
                                    <span style={{ fontSize: '0.7rem', background: '#dcfce7', color: '#15803d', padding: '0.1rem 0.4rem', borderRadius: '10px', marginLeft: '0.35rem' }}>
                                      Matched
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{job.location}</div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <a
                                  href={job.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={styles.secondaryBtn}
                                  style={{ fontSize: '0.76rem', padding: '0.3rem 0.65rem', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                                >
                                  Apply Manually <ExternalLink size={11} />
                                </a>
                                <button
                                  onClick={() => handleQueueDiscoveredJob(c.companyName, job.title, job.url)}
                                  className={styles.secondaryBtn}
                                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', borderColor: '#bae6fd', color: '#0369a1', background: '#f0f9ff' }}
                                >
                                  <Zap size={12} /> Queue Auto-Apply
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Direct Single Job Link Queue */}
          <div style={{ marginTop: '1.75rem', paddingTop: '1.25rem', borderTop: '1px solid #e2e8f0' }}>
            <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>⚡ Quick Queue a Single Job URL</h4>
            <p style={{ color: '#64748b', fontSize: '0.82rem', marginTop: '0.2rem' }}>
              Paste a direct job URL from any company portal to add it to your runner queue.
            </p>
            <div style={{ display: 'flex', gap: '0.65rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
              <input
                className={styles.input}
                style={{ flex: 1, minWidth: '150px' }}
                type="text"
                placeholder="Company"
                value={directCompany}
                onChange={e => setDirectCompany(e.target.value)}
              />
              <input
                className={styles.input}
                style={{ flex: 1, minWidth: '170px' }}
                type="text"
                placeholder="Role Title"
                value={directTitle}
                onChange={e => setDirectTitle(e.target.value)}
              />
              <input
                className={styles.input}
                style={{ flex: 2, minWidth: '250px' }}
                type="text"
                placeholder="Direct Job URL (https://...)"
                value={directUrl}
                onChange={e => setDirectUrl(e.target.value)}
              />
              <button className={styles.primaryBtn} onClick={handleQueueDirectUrl}>
                <Zap size={15} /> Queue Direct Job
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: TELEGRAM PROOF BOT */}
      {activeTab === 'telegram' && (
        <div className={styles.card}>
          <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Telegram 2FA &amp; Proof Bot (@{telegramStatus?.botUsername || 'autojobbbot'})</h3>
          <p style={{ color: '#64748b', fontSize: '0.85rem', marginTop: '0.25rem' }}>
            Connect your personal Telegram account to receive real-time application screenshots and reply with 2FA verification PINs.
          </p>

          <div style={{ marginTop: '1.25rem' }}>
            {telegramStatus?.isLinked ? (
              <div className={styles.telegramConnected} style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <CheckCircle size={24} color="#059669" />
                  <div>
                    <strong>Telegram Connected!</strong>
                    <div style={{ fontSize: '0.85rem' }}>Private Chat ID: {telegramStatus.chatId}</div>
                  </div>
                </div>
                <button type="button" onClick={handleDisconnectTelegram} className={styles.dangerBtn}>
                  Disconnect / Change Telegram
                </button>
              </div>
            ) : (
              <div className={styles.telegramDisconnected}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <AlertCircle size={20} />
                  <strong>Connect Your Telegram Account</strong>
                </div>
                <div style={{ fontSize: '0.85rem' }}>
                  1. Click the Telegram button below to open <strong>@{telegramStatus?.botUsername || 'autojobbbot'}</strong> and tap <strong>Start</strong>.<br />
                  2. Then click <strong>Check Connection</strong> (or run <code>runner.js</code>) to finish linking.
                </div>
                <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {deepLink && (
                    <a href={deepLink} target="_blank" rel="noreferrer" className={styles.primaryBtn} style={{ width: 'fit-content', textDecoration: 'none' }}>
                      <Send size={16} /> Open Telegram (@{telegramStatus?.botUsername || 'autojobbbot'})
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleCheckTelegram}
                    disabled={pollingTelegram}
                    className={styles.secondaryBtn}
                  >
                    <RefreshCw size={14} /> {pollingTelegram ? 'Checking...' : 'Check Connection'}
                  </button>
                  <button
                    type="button"
                    onClick={loadTelegramLink}
                    className={styles.secondaryBtn}
                  >
                    Generate New Link
                  </button>
                </div>
                {telegramStatus?.command && (
                  <div style={{ fontSize: '0.78rem', color: '#78350f' }}>
                    Manual fallback: open <code>https://t.me/{telegramStatus.botUsername}</code> and send: <code>{telegramStatus.command}</code>
                  </div>
                )}
              </div>
            )}
          </div>

          <h4 style={{ marginTop: '1.75rem', fontSize: '1rem', fontWeight: 600 }}>📸 3-Screenshot Private Proof Delivery</h4>
          <div className={styles.proofSteps}>
            <div className={styles.proofStepCard}>
              <div className={styles.stepNumber}>Screenshot 1</div>
              <strong>Pre-Submit Form</strong>
              <p style={{ color: '#64748b', marginTop: '0.25rem' }}>
                Shows all questions, essays, and details filled out before submission.
              </p>
            </div>
            <div className={styles.proofStepCard}>
              <div className={styles.stepNumber}>Screenshot 2</div>
              <strong>2FA Verification</strong>
              <p style={{ color: '#64748b', marginTop: '0.25rem' }}>
                Shows the email verification code injected into the ATS PIN boxes.
              </p>
            </div>
            <div className={styles.proofStepCard}>
              <div className={styles.stepNumber}>Screenshot 3</div>
              <strong>Official Confirmation</strong>
              <p style={{ color: '#64748b', marginTop: '0.25rem' }}>
                Verified &ldquo;Application submitted! Thank you for applying&rdquo; confirmation screen.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SCREENSHOT PROOF MODAL */}
      {selectedProof && (
        <div className={styles.modalBackdrop} onClick={() => setSelectedProof(null)}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
                  Submission Proof: {selectedProof.company}
                </h3>
                <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  {selectedProof.title} • Applied at {new Date(selectedProof.appliedAt).toLocaleString()}
                </div>
              </div>
              <button
                onClick={() => setSelectedProof(null)}
                style={{
                  background: '#f1f5f9',
                  border: 'none',
                  borderRadius: '50%',
                  width: '32px',
                  height: '32px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#475569'
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.modalBody}>
              <div className={styles.screenshotTabs}>
                {selectedProof.finalScreenshot && (
                  <button
                    className={`${styles.screenshotTab} ${proofTab === 'final' ? styles.screenshotTabActive : ''}`}
                    onClick={() => setProofTab('final')}
                  >
                    1. Final Confirmation
                  </button>
                )}
                {selectedProof.codeFilledScreenshot && (
                  <button
                    className={`${styles.screenshotTab} ${proofTab === 'code' ? styles.screenshotTabActive : ''}`}
                    onClick={() => setProofTab('code')}
                  >
                    2. 2FA Code Injected
                  </button>
                )}
                {selectedProof.preSubmitScreenshot && (
                  <button
                    className={`${styles.screenshotTab} ${proofTab === 'presubmit' ? styles.screenshotTabActive : ''}`}
                    onClick={() => setProofTab('presubmit')}
                  >
                    3. Form Pre-Submit
                  </button>
                )}
              </div>

              <div className={styles.screenshotContainer}>
                {loadingProofs ? (
                  <div style={{ color: '#94a3b8', padding: '2rem' }}>Loading signed cloud screenshot proof...</div>
                ) : (() => {
                  const signedUrl =
                    proofTab === 'final'
                      ? proofUrls.finalUrl
                      : proofTab === 'code'
                      ? proofUrls.codeFilledUrl
                      : proofUrls.preSubmitUrl;

                  const storedVal =
                    proofTab === 'final'
                      ? selectedProof.finalScreenshot
                      : proofTab === 'code'
                      ? selectedProof.codeFilledScreenshot
                      : selectedProof.preSubmitScreenshot;

                  if (!storedVal) {
                    return <div style={{ color: '#94a3b8', padding: '2rem' }}>No screenshot captured for this stage.</div>;
                  }

                  if (signedUrl) {
                    return (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={signedUrl}
                        alt="Application Proof"
                        className={styles.screenshotImg}
                      />
                    );
                  }

                  return (
                    <div style={{ color: '#94a3b8', padding: '2rem', textAlign: 'center' }}>
                      <Camera size={32} style={{ marginBottom: '0.5rem', opacity: 0.7 }} />
                      <div>Legacy local screenshot unavailable in cloud storage</div>
                      <code style={{ fontSize: '0.75rem', color: '#38bdf8' }}>{storedVal}</code>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
