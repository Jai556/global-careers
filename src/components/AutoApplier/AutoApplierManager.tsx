"use client";

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession, signOut } from 'next-auth/react';
import { startSignIn } from '@/lib/auth/startSignIn';
import type { ApplicationRecord, TargetCompany, User, UserPreference } from '@prisma/client';
import { handleStaleUnauthorized } from '@/lib/auth/clearStaleSession';
import styles from './AutoApplierManager.module.css';
import {
  Check,
  CheckCircle,
  ExternalLink,
  Plus,
  Trash2,
  RefreshCw,
  ShieldCheck,
  Camera,
  X,
  UploadCloud,
  FileText,
  Search,
  Bookmark,
  Lock,
  Unlock,
  LogIn,
  Download,
  Sparkles,
  Mail
} from 'lucide-react';
import { queueJobForUser } from '../../lib/autoApplyClient';
import { formatDaysAgo } from '../../lib/dateUtils';
import { inferCompanyWebsiteFromNameOrUrl } from '../../lib/companyLogo';
import { useUserActivity, type ActivityRecord } from '../../context/UserActivityContext';
import CompanyLogo from '../CompanyLogo/CompanyLogo';
import Dialog from '../Dialog/Dialog';
import AiConsentToggle from './AiConsentToggle';
import SearchableMultiSelect from '../SearchableMultiSelect/SearchableMultiSelect';
import TelegramConnectCard from '../Telegram/TelegramConnectCard';
import ResumeReadinessCard from '../Readiness/ResumeReadinessCard';
import type { ResumeReadinessReport } from '../../lib/resume/readinessAudit';
import type {
  BroadenOptions,
  MatchedJobRecommendation,
  MatchingMode,
  NarrowedOutDiagnostics,
  ResumePreferenceRecommendation,
  UserPreferenceCriteria
} from '../../lib/resume/analyzeResume';
import ResumeRecommendationsPanel, { type SuggestionApplySelection } from './ResumeRecommendationsPanel';
import type { ScannedJobItem } from '../../lib/companyScanner';
import {
  EXPERIENCE_LEVEL_OPTIONS,
  LOCATION_SUGGESTIONS,
  TARGET_ROLE_OPTIONS,
  WORK_MODE_OPTIONS
} from '../../data/preferencesCatalog';
import { getErrorMessage } from '@/lib/errorMessage';

export type WorkspaceSection = 'profile' | 'companies' | 'applied' | 'privacy';

type SavedCompany = Pick<TargetCompany, 'id' | 'companyName' | 'careerUrl' | 'atsType' | 'enabled'>;
type UserPreferences = Pick<UserPreference, 'targetRoles' | 'preferredCities' | 'workModes' | 'experienceLevel' | 'minSalary' | 'minStipend' | 'alertsEnabled' | 'visaOnly'>;
type UserProfile = Pick<User, 'name' | 'phone' | 'linkedin' | 'github' | 'collegeName' | 'degreeBranch' | 'graduationYear' | 'resumeEmail' | 'applicationEmail' | 'email' | 'applicationEmailLocked' | 'resumeParsedText' | 'resumeUrl'> & {
  preferences?: UserPreferences | null;
  targetCompanies?: SavedCompany[];
};
type ScannedJob = ScannedJobItem & { matchesRole: boolean };
type Application = Pick<ApplicationRecord, 'id' | 'company' | 'status' | 'source'> & {
  title?: string;
  url?: string;
  appliedAt: string;
  driveType?: string;
  failureReason?: string | null;
  finalScreenshot?: string | null;
  preSubmitScreenshot?: string | null;
  codeFilledScreenshot?: string | null;
  isLocalOnly?: boolean;
};
type ParsedSummary = { name?: string | null; phone?: string | null; github?: string | null; linkedin?: string | null; skills?: string[] };
type ResumeUploadPayload = {
  data?: ParsedSummary;
  resumeParsedText?: string | null;
  preferences?: UserPreferences;
  preferencesPreserved?: boolean;
  recommendation?: ResumePreferenceRecommendation;
  readinessReport?: ResumeReadinessReport;
  matchedJobs?: MatchedJobRecommendation[];
  emailDecision?: { resumeEmail: string | null; applicationEmail: string; loginEmail: string; locked: boolean; status: string };
  warning?: string;
  error?: string;
};

interface AutoApplierManagerProps {
  activeSection?: WorkspaceSection;
  localAppliedJobs?: ActivityRecord[];
}

const POPULAR_COMPANY_BOARDS = [
  { companyName: 'Stripe', careerUrl: 'https://boards.greenhouse.io/stripe' },
  { companyName: 'Figma', careerUrl: 'https://job-boards.greenhouse.io/figma' },
  { companyName: 'Databricks', careerUrl: 'https://boards.greenhouse.io/databricks' },
  { companyName: 'Airbnb', careerUrl: 'https://boards.greenhouse.io/airbnb' },
  { companyName: 'Discord', careerUrl: 'https://job-boards.greenhouse.io/discord' },
  { companyName: 'Scale AI', careerUrl: 'https://job-boards.greenhouse.io/scaleai' }
];

function toPlainEnglishStatus(status: string): string {
  const s = (status || '').toUpperCase();
  if (s === 'SUBMITTED' || s === 'COMPLETED') return 'Applied';
  if (s === 'QUEUED') return 'Saved';
  if (s === 'INTERVIEW') return 'Interviewing';
  if (s === 'SELECTED') return 'Got selected';
  if (s === 'REJECTED') return 'Rejected';
  if (s === 'NEEDS_REVIEW') return 'Needs review';
  if (s === 'FAILED') return 'Failed';
  return s || 'Saved';
}

export default function AutoApplierManager({
  activeSection = 'profile',
  localAppliedJobs = []
}: AutoApplierManagerProps) {
  const { data: session, status: sessionStatus } = useSession();
  const router = useRouter();
  const { addApplied, updateApplicationStatus, refreshActivity } = useUserActivity();
  const [loading, setLoading] = useState(false);
  const profileEmail = session?.user?.email;
  const [loadedProfileEmail, setLoadedProfileEmail] = useState<string | null>();
  const profileLoading = profileEmail !== loadedProfileEmail;
  const [profileFailed, setProfileFailed] = useState(false);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    if (message?.type !== 'success') return;
    const timer = setTimeout(() => setMessage(null), 7000);
    return () => clearTimeout(timer);
  }, [message]);

  // Profile State
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [github, setGithub] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [degreeBranch, setDegreeBranch] = useState('');
  const [graduationYear, setGraduationYear] = useState('');

  // Login vs Resume Application Email Lock State
  const [resumeEmail, setResumeEmail] = useState<string | null>(null);
  const [applicationEmail, setApplicationEmail] = useState('');
  const [applicationEmailLocked, setApplicationEmailLocked] = useState(false);
  const [emailChoice, setEmailChoice] = useState('');
  const [needsEmailChoice, setNeedsEmailChoice] = useState(false);

  // Preferences State
  const [targetRoles, setTargetRoles] = useState<string[]>(['Software Engineer', 'SDE', 'Backend Developer']);
  const [preferredCities, setPreferredCities] = useState<string[]>([]);
  const [workModes, setWorkModes] = useState<string[]>(['remote', 'onsite', 'hybrid']);
  const [experienceLevel, setExperienceLevel] = useState('entry');
  const [minimumSalary, setMinimumSalary] = useState('');
  const [minimumStipend, setMinimumStipend] = useState('');
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [visaOnly, setVisaOnly] = useState(false);

  // Saved & Target Companies State
  const [companies, setCompanies] = useState<SavedCompany[]>([]);
  const [newCompany, setNewCompany] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [scanningCompanyId, setScanningCompanyId] = useState<string | null>(null);
  const [scannedJobsByCompany, setScannedJobsByCompany] = useState<Record<string, { totalFound: number; jobs: ScannedJob[] }>>({});
  const [directCompany, setDirectCompany] = useState('');
  const [directTitle, setDirectTitle] = useState('');
  const [directUrl, setDirectUrl] = useState('');

  // Applications & Optional Proof Previews
  const [applications, setApplications] = useState<Application[]>([]);
  const [selectedProof, setSelectedProof] = useState<Application | null>(null);
  const [proofUrls, setProofUrls] = useState<{ preSubmitUrl: string | null; codeFilledUrl: string | null; finalUrl: string | null }>({
    preSubmitUrl: null,
    codeFilledUrl: null,
    finalUrl: null
  });
  const [loadingProofs, setLoadingProofs] = useState(false);
  const [proofTab, setProofTab] = useState<'final' | 'code' | 'presubmit'>('final');

  // Resume Upload & Editable Preview
  const [parsingResume, setParsingResume] = useState(false);
  const [parsedSummary, setParsedSummary] = useState<ParsedSummary | null>(null);
  const [resumeParsedText, setResumeParsedText] = useState('');
  const [hasUploadedPdf, setHasUploadedPdf] = useState(false);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [aiRecommendation, setAiRecommendation] = useState<ResumePreferenceRecommendation | null>(null);
  const [pendingSuggestion, setPendingSuggestion] = useState<ResumePreferenceRecommendation | null>(null);
  const [suggestionSelection, setSuggestionSelection] = useState<SuggestionApplySelection>({
    targetRoles: true,
    experienceLevel: true,
    preferredCities: true,
    workModes: true
  });
  const [matchingMode, setMatchingMode] = useState<MatchingMode>('resume_and_preferences');
  const [broadenOptions, setBroadenOptions] = useState<BroadenOptions>({});
  const [recommendationDiagnostics, setRecommendationDiagnostics] = useState<NarrowedOutDiagnostics | null>(null);
  const [recommendationError, setRecommendationError] = useState<string | null>(null);
  const [readinessReport, setReadinessReport] = useState<ResumeReadinessReport | null>(null);
  const [recommendedJobs, setRecommendedJobs] = useState<MatchedJobRecommendation[]>([]);

  // Account Controls
  const [exportingData, setExportingData] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const loadApplications = useCallback(async () => {
    try {
      const res = await fetch('/api/user/applications');
      if (handleStaleUnauthorized(res.status)) return;
      if (res.ok) {
        const data = await res.json();
        setApplications(data.applications || []);
        return;
      }
    } catch {}
    setMessage({ text: 'Could not load your saved jobs. Please refresh the page.', type: 'error' });
  }, []);

  // Kept apart from the form fields, so changing the email never discards unsaved edits.
  const applyEmailFields = useCallback((u: UserProfile) => {
    setResumeEmail(u.resumeEmail || null);
    setApplicationEmail(u.applicationEmail || u.email || '');
    setApplicationEmailLocked(Boolean(u.applicationEmailLocked));
    setNeedsEmailChoice(
      Boolean(u.resumeEmail && u.email && u.resumeEmail.toLowerCase() !== u.email.toLowerCase() && !u.applicationEmailLocked)
    );
    setEmailChoice(u.applicationEmail || u.email || '');
  }, []);

  const applyUserPayload = useCallback((u: UserProfile | null | undefined) => {
    if (!u) return;
    applyEmailFields(u);
    setName(u.name || '');
    setPhone(u.phone || '');
    setLinkedin(u.linkedin || '');
    setGithub(u.github || '');
    setCollegeName(u.collegeName || '');
    setDegreeBranch(u.degreeBranch || '');
    setGraduationYear(u.graduationYear ? String(u.graduationYear) : '');
    setResumeParsedText(u.resumeParsedText || '');
    setHasUploadedPdf(Boolean(u.resumeUrl));

    if (u.preferences) {
      setTargetRoles(Array.isArray(u.preferences.targetRoles) ? u.preferences.targetRoles : []);
      setPreferredCities(Array.isArray(u.preferences.preferredCities) ? u.preferences.preferredCities : []);
      setWorkModes(
        Array.isArray(u.preferences.workModes) && u.preferences.workModes.length > 0
          ? u.preferences.workModes
          : ['remote', 'onsite', 'hybrid']
      );
      setExperienceLevel(u.preferences.experienceLevel || 'entry');
      setMinimumSalary(u.preferences.minSalary?.toString() ?? '');
      setMinimumStipend(u.preferences.minStipend?.toString() ?? '');
      setAlertsEnabled(u.preferences.alertsEnabled === true);
      setVisaOnly(Boolean(u.preferences.visaOnly));
    }
    if (u.targetCompanies) {
      setCompanies(u.targetCompanies);
    }
  }, [applyEmailFields]);

  const buildCurrentPreferencesCriteria = useCallback((): UserPreferenceCriteria => ({
    targetRoles,
    preferredCities,
    workModes,
    experienceLevel,
    minSalary: minimumSalary === '' ? null : Number(minimumSalary),
    minStipend: minimumStipend === '' ? null : Number(minimumStipend),
    visaOnly
  }), [targetRoles, preferredCities, workModes, experienceLevel, minimumSalary, minimumStipend, visaOnly]);

  const loadRecommendations = useCallback(async (opts: {
    textOverride: string;
    preferencesOverride: UserPreferenceCriteria;
    matchingModeOverride: MatchingMode;
    broadenOverride: BroadenOptions;
    analyzeResumeOverride: boolean;
    offerSuggestionReview?: boolean;
  }) => {
    setAnalyzingAi(true);
    setRecommendationError(null);

    try {
      const res = await fetch('/api/user/resume/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resumeText: opts.textOverride,
          matchingMode: opts.matchingModeOverride,
          preferences: opts.preferencesOverride,
          broaden: opts.broadenOverride,
          analyzeResume: opts.analyzeResumeOverride
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRecommendationError(data.error || `Could not search suitable jobs (HTTP ${res.status}).`);
        return;
      }
      if (data.recommendation) {
        setAiRecommendation(data.recommendation);
        if (opts.offerSuggestionReview !== false && data.hasUnappliedSuggestions) {
          setPendingSuggestion(data.recommendation);
          setSuggestionSelection({
            targetRoles: true,
            experienceLevel: true,
            preferredCities: true,
            workModes: true
          });
        }
      }
      if (Array.isArray(data.matchedJobs)) {
        setRecommendedJobs(data.matchedJobs);
      }
      if (data.diagnostics) {
        setRecommendationDiagnostics(data.diagnostics);
      }
    } catch (err) {
      setRecommendationError(getErrorMessage(err) || 'Could not reach the matching service right now.');
    } finally {
      setAnalyzingAi(false);
    }
  }, []);

  const loadUserData = useCallback(async (res: Response, signal: AbortSignal) => {
    try {
      if (signal.aborted || handleStaleUnauthorized(res.status)) return;
      if (res.ok) {
        const data = await res.json();
        if (signal.aborted) return;
        applyUserPayload(data.user);
        if (data.readinessReport) {
          setReadinessReport(data.readinessReport);
        }
        const savedPrefs: UserPreferences | null | undefined = data.user?.preferences;
        const parsedResume = (data.user?.resumeParsedText || '').trim();
        const initialMode: MatchingMode = parsedResume ? 'resume_and_preferences' : 'preferences_only';
        setMatchingMode(initialMode);
        void loadRecommendations({
          textOverride: parsedResume,
          matchingModeOverride: initialMode,
          preferencesOverride: savedPrefs
            ? {
                targetRoles: Array.isArray(savedPrefs.targetRoles) ? savedPrefs.targetRoles : [],
                preferredCities: Array.isArray(savedPrefs.preferredCities) ? savedPrefs.preferredCities : [],
                workModes:
                  Array.isArray(savedPrefs.workModes) && savedPrefs.workModes.length > 0
                    ? savedPrefs.workModes
                    : ['remote', 'onsite', 'hybrid'],
                experienceLevel: savedPrefs.experienceLevel || 'entry',
                minSalary: savedPrefs.minSalary ?? null,
                minStipend: savedPrefs.minStipend ?? null,
                visaOnly: Boolean(savedPrefs.visaOnly)
              }
            : {
                targetRoles: ['Software Engineer', 'SDE', 'Backend Developer'],
                preferredCities: [],
                workModes: ['remote', 'onsite', 'hybrid'],
                experienceLevel: 'entry',
                minSalary: null,
                minStipend: null,
                visaOnly: false
              },
          broadenOverride: {},
          analyzeResumeOverride: false,
          offerSuggestionReview: false
        });
        return;
      }
    } catch {}
    if (!signal.aborted) setProfileFailed(true);
  }, [applyUserPayload, loadRecommendations]);

  useEffect(() => {
    if (sessionStatus !== 'authenticated') return;
    const request = new AbortController();
    const profile = fetch('/api/user/profile', { signal: request.signal })
      .then(res => loadUserData(res, request.signal))
      .catch(() => { if (!request.signal.aborted) setProfileFailed(true); });
    Promise.all([profile, Promise.resolve().then(loadApplications)])
      .finally(() => {
        if (!request.signal.aborted) setLoadedProfileEmail(profileEmail);
      });
    return () => request.abort();
  }, [profileEmail, sessionStatus, loadUserData, loadApplications, profileAttempt]);

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 4.4 * 1024 * 1024) {
      setMessage({ text: 'Please select a PDF file smaller than 4.4 MB.', type: 'error' });
      e.target.value = '';
      return;
    }

    setParsingResume(true);
    setParsedSummary(null);
    setMessage(null);

    try {
      const formData = new FormData();
      formData.append('resume', file);

      const res = await fetch('/api/user/resume', {
        method: 'POST',
        body: formData
      });

      const rawText = await res.text();
      let json: ResumeUploadPayload | null = null;
      try {
        json = JSON.parse(rawText);
      } catch {
        json = null;
      }

      if (res.ok && json?.data) {
        const d = json.data;
        if (d.name) setName(d.name);
        if (d.phone) setPhone(d.phone);
        if (d.linkedin) setLinkedin(d.linkedin);
        if (d.github) setGithub(d.github);
        if (json.resumeParsedText !== undefined) {
          setResumeParsedText(json.resumeParsedText || '');
        }
        if (json.preferences && !json.preferencesPreserved) {
          setTargetRoles(Array.isArray(json.preferences.targetRoles) ? json.preferences.targetRoles : []);
          setPreferredCities(Array.isArray(json.preferences.preferredCities) ? json.preferences.preferredCities : []);
          setWorkModes(
            Array.isArray(json.preferences.workModes) && json.preferences.workModes.length > 0
              ? json.preferences.workModes
              : ['remote', 'onsite', 'hybrid']
          );
          setExperienceLevel(json.preferences.experienceLevel || 'entry');
          setPendingSuggestion(null);
        } else if (json.preferencesPreserved && json.recommendation) {
          setPendingSuggestion(json.recommendation);
          setSuggestionSelection({
            targetRoles: true,
            experienceLevel: true,
            preferredCities: true,
            workModes: true
          });
        }
        if (json.recommendation) {
          setAiRecommendation(json.recommendation);
        }
        if (json.readinessReport) {
          setReadinessReport(json.readinessReport);
        }
        if (Array.isArray(json.matchedJobs)) {
          setRecommendedJobs(json.matchedJobs);
        }
        setHasUploadedPdf(true);
        setParsedSummary(d);
        const uploadedResumeText = json.resumeParsedText || resumeParsedText;
        if (uploadedResumeText.trim() && matchingMode === 'preferences_only') {
          setMatchingMode('resume_and_preferences');
        }

        const decision = json.emailDecision;
        if (decision) {
          setResumeEmail(decision.resumeEmail || null);
          setApplicationEmail(decision.applicationEmail);
          setApplicationEmailLocked(Boolean(decision.locked));
          setEmailChoice(decision.applicationEmail || decision.loginEmail);
          setNeedsEmailChoice(decision.status === 'selection_required');

          if (decision.status === 'selection_required') {
            setMessage({
              text: `Resume uploaded & profile auto-filled! Your resume lists ${decision.resumeEmail}, which differs from your Google email (${decision.loginEmail}). Confirm your preferred email below.`,
              type: 'error'
            });
          } else {
            setMessage({
              text:
                json.warning ||
                (json.preferencesPreserved
                  ? 'Resume uploaded! Your existing job preferences were preserved — review suggested updates below if desired.'
                  : 'Resume uploaded! Your profile, job preferences, and suitable job matches have been updated.'),
              type: 'success'
            });
          }
        }
      } else {
        const serverErr =
          json?.error ||
          (res.status === 413
            ? 'PDF is too large for upload (limit 4.4 MB). Please compress the PDF and try again.'
            : `Upload failed (HTTP ${res.status}). Please try another PDF.`);
        setMessage({ text: serverErr, type: 'error' });
      }
    } catch (err) {
      setMessage({ text: getErrorMessage(err) || 'Could not upload your resume right now. Please try again.', type: 'error' });
    } finally {
      setParsingResume(false);
      e.target.value = '';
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
        applyEmailFields(data.user);
        setNeedsEmailChoice(false);
        setMessage({ text: `Application email set to ${data.user.applicationEmail}.`, type: 'success' });
      } else {
        setMessage({ text: data.error || 'Please enter a valid email address.', type: 'error' });
      }
    } catch {
      setMessage({ text: 'Could not update your email selection right now.', type: 'error' });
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
        applyEmailFields(data.user);
        setNeedsEmailChoice(true);
      } else {
        setMessage({ text: data.error || 'Could not change your email right now.', type: 'error' });
      }
    } catch {
      setMessage({ text: 'Could not change your email right now.', type: 'error' });
    }
    finally {
      setLoading(false);
    }
  };

  const saveProfileAndPreferences = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const [profRes, prefRes] = await Promise.all([
        fetch('/api/user/profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name,
            phone,
            linkedin,
            github,
            collegeName,
            degreeBranch,
            graduationYear: graduationYear ? Number(graduationYear) : null,
            resumeParsedText
          })
        }),
        fetch('/api/user/preferences', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetRoles,
            preferredCities,
            workModes,
            experienceLevel,
            minSalary: minimumSalary === '' ? null : Number(minimumSalary),
            minStipend: minimumStipend === '' ? null : Number(minimumStipend),
            alertsEnabled,
            visaOnly
          })
        })
      ]);

      const profData = await profRes.json();
      const prefData = await prefRes.json().catch(() => ({}));
      if (profRes.ok && prefRes.ok) {
        if (profData.user) applyUserPayload(profData.user);
        if (prefData.readinessReport || profData.readinessReport) {
          setReadinessReport(prefData.readinessReport || profData.readinessReport);
        }
        setMessage({ text: 'Your profile and job preferences have been saved! Refreshing matching openings…', type: 'success' });
        void loadRecommendations({
          textOverride: resumeParsedText,
          preferencesOverride: buildCurrentPreferencesCriteria(),
          matchingModeOverride: matchingMode,
          broadenOverride: broadenOptions,
          analyzeResumeOverride: false,
          offerSuggestionReview: false
        });
      } else {
        setMessage({
          text: profData.error || prefData.error || 'Could not save your profile. Please check your details.',
          type: 'error'
        });
      }
    } catch {
      setMessage({ text: 'Unable to save right now. Please try again.', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleAddCompany = async (overrideName?: string, overrideUrl?: string) => {
    const cName = (overrideName ?? newCompany).trim();
    const cUrl = (overrideUrl ?? newUrl).trim();
    if (!cName || !cUrl) {
      setMessage({ text: 'Please enter both a company name and its career page link.', type: 'error' });
      return;
    }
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
        await refreshActivity();
        setMessage({
          text: data.warning || `Added ${cName} to your saved companies!`,
          type: 'success'
        });
      } else {
        setMessage({ text: data.error || 'Please enter a valid company career page URL.', type: 'error' });
      }
    } catch {
      setMessage({ text: 'Could not save company right now. Please try again.', type: 'error' });
    }
  };

  const handleDeleteCompany = async (id: string) => {
    try {
      const res = await fetch(`/api/user/companies?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        setCompanies(prev => prev.filter(c => c.id !== id));
        await refreshActivity();
        return;
      }
    } catch {}
    setMessage({ text: 'Could not remove this company. Please try again.', type: 'error' });
  };

  const handleScanCompany = async (company: SavedCompany) => {
    setScanningCompanyId(company.id);
    setMessage(null);
    try {
      const res = await fetch('/api/user/companies/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          careerUrl: company.careerUrl,
          companyName: company.companyName,
          targetRoles
        })
      });
      const data = await res.json();
      if (res.ok) {
        setScannedJobsByCompany(prev => ({ ...prev, [company.id]: data }));
        setMessage({
          text: `Found ${data.jobs?.length || 0} open role(s) at ${company.companyName}.`,
          type: 'success'
        });
      } else {
        setMessage({ text: data.error || 'Could not scan this career page. Open the link directly instead.', type: 'error' });
      }
    } catch {
      setMessage({ text: 'Unable to check open roles right now. Try opening the career page directly.', type: 'error' });
    } finally {
      setScanningCompanyId(null);
    }
  };

  const handleSaveDiscoveredJob = async (companyName: string, title: string, url: string): Promise<boolean> => {
    setMessage(null);
    const result = await queueJobForUser({ company: companyName, title, url });
    if (result.ok) {
      await Promise.all([loadApplications(), refreshActivity()]);
      setMessage({
        text: result.alreadyQueued
          ? `"${title}" at ${companyName} is already saved in Applications.`
          : `Saved "${title}" at ${companyName} to your Applications tracker!`,
        type: 'success'
      });
    } else {
      setMessage({ text: result.error || 'Could not save job right now.', type: 'error' });
    }
    return result.ok;
  };

  const handleSaveAllMatched = async (companyName: string, jobs: ScannedJob[]) => {
    const matched = jobs.filter(j => j.matchesRole).slice(0, 5);
    const list = matched.length > 0 ? matched : jobs.slice(0, 5);
    let added = 0;
    let failed = 0;
    for (const job of list) {
      const res = await queueJobForUser({ company: companyName, title: job.title, url: job.url });
      if (!res.ok) failed++;
      else if (!res.alreadyQueued) added++;
    }
    await Promise.all([loadApplications(), refreshActivity()]);
    setMessage(
      failed > 0
        ? { text: `Saved ${added} of ${list.length} jobs from ${companyName}. ${failed} could not be saved.`, type: 'error' }
        : { text: added > 0 ? `Saved ${added} ${added === 1 ? 'job' : 'jobs'} from ${companyName}.` : `You already saved these jobs from ${companyName}.`, type: 'success' }
    );
  };

  const handleTrackScannedApply = async (companyName: string, title: string, url: string) => {
    await addApplied({
      companyName,
      companyDomain: '',
      jobTitle: title,
      applyUrl: url
    });
    await loadApplications();
  };

  const handleStageChange = async (app: Application, nextStatus: string) => {
    const ok = await updateApplicationStatus(app.id, nextStatus);
    if (ok) {
      setApplications(prev =>
        prev.map(item =>
          item.id === app.id
            ? {
                ...item,
                status: nextStatus,
                appliedAt: item.status === 'QUEUED' && nextStatus === 'SUBMITTED' ? new Date().toISOString() : item.appliedAt
              }
            : item
        )
      );
      setMessage({
        text: `Updated ${app.company} (${app.title}) to ${toPlainEnglishStatus(nextStatus)}.`,
        type: 'success'
      });
    } else {
      setMessage({ text: 'Could not update application stage right now.', type: 'error' });
    }
  };

  const handleDriveTypeChange = async (app: Application, nextDriveType: string) => {
    const ok = await updateApplicationStatus(app.id, '', nextDriveType);
    if (ok) {
      setApplications(prev =>
        prev.map(item => (item.id === app.id ? { ...item, driveType: nextDriveType } : item))
      );
      setMessage({
        text: `Marked ${app.company} as ${nextDriveType.replace('_', ' ')}.`,
        type: 'success'
      });
    } else {
      setMessage({ text: 'Could not update application drive type right now.', type: 'error' });
    }
  };

  const handleQuickAlertPreferenceSave = async (patch: { alertsEnabled?: boolean; visaOnly?: boolean }) => {
    const nextAlerts = patch.alertsEnabled !== undefined ? patch.alertsEnabled : alertsEnabled;
    const nextVisa = patch.visaOnly !== undefined ? patch.visaOnly : visaOnly;
    setAlertsEnabled(nextAlerts);
    setVisaOnly(nextVisa);
    const res = await fetch('/api/user/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ alertsEnabled: nextAlerts, visaOnly: nextVisa })
    }).catch(() => null);
    if (!res?.ok) {
      setAlertsEnabled(alertsEnabled);
      setVisaOnly(visaOnly);
      setMessage({ text: 'Could not change your alerts. They are still set as before.', type: 'error' });
    }
  };

  const handleSaveDirectUrl = async () => {
    if (!directUrl.trim()) {
      setMessage({ text: 'Please paste a job link to save.', type: 'error' });
      return;
    }
    const savedLink = await handleSaveDiscoveredJob(
      directCompany.trim() || 'Target Company',
      directTitle.trim() || 'Saved Job Posting',
      directUrl.trim()
    );
    if (!savedLink) return;
    setDirectCompany('');
    setDirectTitle('');
    setDirectUrl('');
  };

  const handleRemoveApplication = async (id: string) => {
    try {
      const res = await fetch(`/api/user/applications?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        setApplications(prev => prev.filter(a => a.id !== id));
        await refreshActivity();
        return;
      }
    } catch {}
    setMessage({ text: 'Could not remove this job. Please try again.', type: 'error' });
  };

  const handleOpenProofModal = async (app: Application) => {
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

  const handleExportData = async () => {
    setExportingData(true);
    setMessage(null);
    try {
      const res = await fetch('/api/user/export');
      if (!res.ok) {
        setMessage({ text: 'Could not download your data right now. Please try again.', type: 'error' });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'my-career-data.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMessage({ text: 'Downloaded your complete personal data archive.', type: 'success' });
    } catch {
      setMessage({ text: 'Could not prepare your data export. Please try again.', type: 'error' });
    } finally {
      setExportingData(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim() !== 'DELETE_MY_ACCOUNT') {
      setMessage({ text: 'Please type DELETE_MY_ACCOUNT exactly to confirm account deletion.', type: 'error' });
      return;
    }
    setDeletingAccount(true);
    setMessage(null);
    try {
      const res = await fetch('/api/user/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE_MY_ACCOUNT' })
      });
      const data = await res.json();
      if (res.ok && data.deleted) {
        setShowDeleteModal(false);
        await signOut({ redirect: false }).catch(() => undefined);
        router.replace('/');
        router.refresh();
      } else {
        setMessage({ text: data.error || 'Account deletion could not be completed.', type: 'error' });
      }
    } catch {
      setMessage({ text: 'Account deletion failed. Please try again.', type: 'error' });
    } finally {
      setDeletingAccount(false);
    }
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
    return <div className={styles.card}>Loading your career workspace...</div>;
  }

  if (sessionStatus !== 'authenticated' || !session?.user?.email) {
    return (
      <div className={styles.authGateCard}>
        <ShieldCheck size={44} color="var(--link)" style={{ margin: '0 auto 0.75rem' }} />
        <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 600, color: 'var(--ink)' }}>
          Sign in to Save Your Profile &amp; Track Applications
        </h2>
        <p style={{ color: 'var(--ink-3)', fontSize: '0.9375rem', marginTop: '0.5rem', lineHeight: 1.55 }}>
          Keep your resume, job preferences, saved companies, and application tracker privately synced to your Google account.
        </p>

        <button
          type="button"
          onClick={startSignIn}
          className={styles.primaryBtn}
          style={{ margin: '1.25rem auto 0', padding: '0.8rem 1.5rem', fontSize: '0.9375rem' }}
        >
          <LogIn size={18} /> Continue with Google
        </button>

        <div style={{ marginTop: '1rem', fontSize: '0.875rem', color: 'var(--ink-3)', lineHeight: 1.5 }}>
          By registering or signing in with Google, you automatically agree to our{' '}
          <Link href="/terms" style={{ color: 'var(--link)', fontWeight: 600 }}>Terms of Service</Link>,{' '}
          <Link href="/privacy" style={{ color: 'var(--link)', fontWeight: 600 }}>Privacy Policy</Link>, and allow our{' '}
          <strong>AI Career Assistant</strong> to analyze your resume and recommend suitable job roles.
        </div>
      </div>
    );
  }

  // Never show default choices here: saving them would replace the person's real ones.
  if (profileLoading) return <p role="status" className={styles.card}>Loading your profile, choices and saved jobs…</p>;
  if (profileFailed) {
    return (
      <div role="alert" className={styles.card}>
        <p>Could not load your profile. Your saved details are safe.</p>
        <button
          type="button"
          className={styles.secondaryBtn}
          style={{ marginTop: '0.75rem' }}
          onClick={() => {
            setProfileFailed(false);
            setLoadedProfileEmail(undefined);
            setProfileAttempt(attempt => attempt + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }

  // Merge DB ApplicationRecord items + local manual clicks seamlessly
  const mergedApplications = (() => {
    const dbUrls = new Set(applications.map(a => a.url).filter(Boolean));
    const localExtras: Application[] = (localAppliedJobs || [])
      .filter(r => r.applyUrl && !dbUrls.has(r.applyUrl))
      .map(r => ({
        id: r.id,
        company: r.companyName,
        title: r.jobTitle,
        url: r.applyUrl,
        status: r.status || 'SUBMITTED',
        source: 'MANUAL',
        appliedAt: new Date(r.timestamp).toISOString(),
        isLocalOnly: true
      }));
    return [...applications, ...localExtras];
  })();

  const hasCloudScreenshot = (app: Application) =>
    Boolean(
      (typeof app.finalScreenshot === 'string' && app.finalScreenshot.startsWith('proofs/')) ||
      (typeof app.codeFilledScreenshot === 'string' && app.codeFilledScreenshot.startsWith('proofs/')) ||
      (typeof app.preSubmitScreenshot === 'string' && app.preSubmitScreenshot.startsWith('proofs/'))
    );

  return (
    <div className={styles.container}>
      {/* Fixed to the window, because the button that caused it can be far down the page. */}
      <div role="status" className={styles.noticeArea}>
        {message && (
          <div className={`${styles.notice} ${message.type === 'error' ? styles.noticeError : ''}`}>
            <span>{message.text}</span>
            <button type="button" aria-label="Dismiss message" onClick={() => setMessage(null)}><X size={17} /></button>
          </div>
        )}
      </div>

      {/* TAB: PROFILE & RESUME (Includes Job Preferences) */}
      {activeSection === 'profile' && (
        <div className={styles.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h2 className={styles.cardTitle}>Profile &amp; Resume</h2>
              <p style={{ color: 'var(--ink-3)', fontSize: '0.875rem', marginTop: '0.25rem' }}>
                Signed in as <strong>{session.user.email}</strong>. Your contact details and resume are private to your account.
              </p>
            </div>
            {hasUploadedPdf && (
              <span style={{ background: 'var(--ok-soft)', color: 'var(--ok)', border: '1px solid var(--ok-line)', padding: '0.28rem 0.65rem', borderRadius: '20px', fontSize: '0.8125rem', fontWeight: 600 }}>
                <CheckCircle size={13} style={{ verticalAlign: 'middle', marginRight: '0.25rem' }} /> PDF Resume Saved
              </span>
            )}
          </div>

          {/* Pre-upload Privacy, AI Processing, Retention & Deletion Disclosure */}
          <div
            data-testid="resume-privacy-disclosure"
            style={{
              marginTop: '1.25rem',
              padding: '0.95rem 1.05rem',
              border: '1px solid var(--line)',
              borderRadius: '10px',
              backgroundColor: 'var(--surface-2)',
              fontSize: '0.875rem',
              color: 'var(--ink-2)',
              lineHeight: 1.5
            }}
          >
            <div style={{ fontWeight: 600, color: 'var(--ink)', marginBottom: '0.4rem' }}>
              Before you upload: Storage, AI Processing, Retention &amp; Deletion
            </div>
            <ul style={{ margin: 0, paddingLeft: '1.15rem', display: 'grid', gap: '0.3rem' }}>
              <li><strong>Storage:</strong> Your PDF (max 4.4 MB) is saved privately in Cloudflare R2 (<code>resumes/&lt;your-account&gt;/</code>). Up to 20,000 characters of extracted text and links are stored in PostgreSQL on your profile.</li>
              <li><strong>AI Processing:</strong> Local PDF extraction does not call external LLMs. Role recommendations and assistant answers happen only when requested (or consented) and send up to 6,000 characters of resume text plus job context to our configured AI provider (Gemini or Hugging Face fallback; deterministic matching otherwise).</li>
              <li><strong>Retention &amp; Deletion:</strong> Kept until you replace your PDF or permanently delete your account in <Link href="/dashboard?tab=privacy" style={{ color: 'var(--link)', fontWeight: 600 }}>Account &amp; data</Link>, which deletes database records and R2 files.</li>
              <li><strong>Strict Opt-In Alerts:</strong> Job notifications stay <strong>OFF</strong> unless you explicitly enable alerts in preferences or saved searches.</li>
            </ul>
          </div>

          {/* PDF Resume Upload Banner */}
          <div style={{
            marginTop: '0.85rem',
            padding: '1.25rem',
            border: '1px dashed #8fb6ff59',
            borderRadius: '10px',
            backgroundColor: 'var(--surface-2)',
            textAlign: 'center'
          }}>
            <FileText size={28} style={{ color: 'var(--link)', margin: '0 auto 0.5rem' }} />
            <div style={{ fontWeight: 600, fontSize: '0.9375rem' }}>Upload PDF Resume (Max 4.4 MB)</div>
            <p style={{ fontSize: '0.875rem', color: 'var(--ink-3)', margin: '0.25rem 0 0.75rem' }}>
              We extract your contact info, skills, and links automatically so your profile stays up to date.
            </p>
            <label style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              background: 'var(--btn)',
              color: 'var(--on-btn)',
              padding: '0.5rem 1rem',
              borderRadius: '10px',
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: parsingResume ? 'not-allowed' : 'pointer'
            }}>
              <UploadCloud size={16} /> {parsingResume ? 'Uploading & Reading PDF...' : hasUploadedPdf ? 'Replace PDF Resume' : 'Upload PDF Resume'}
              <input type="file" accept=".pdf,application/pdf" onChange={handleResumeUpload} disabled={parsingResume} style={{ display: 'none' }} />
            </label>

            {parsedSummary && (
              <div style={{ marginTop: '0.75rem', textAlign: 'left', background: 'var(--ok-soft)', border: '1px solid var(--ok-line)', padding: '0.75rem', borderRadius: '10px', fontSize: '0.875rem', color: 'var(--ok)' }}>
                <div><strong>Extracted Links:</strong> {parsedSummary.github ? `GitHub: ${parsedSummary.github}` : 'GitHub not found'} • {parsedSummary.linkedin ? `LinkedIn: ${parsedSummary.linkedin}` : 'LinkedIn not found'}</div>
                <div style={{ marginTop: '0.25rem' }}><strong>Detected Skills:</strong> {parsedSummary.skills?.join(', ') || 'General'}</div>
              </div>
            )}
          </div>

          <div className={styles.formGroup} style={{ marginTop: '1rem' }}>
            <label className={styles.label} htmlFor="resume-text">Resume text (check and edit)</label>
            <textarea id="resume-text"
              className={styles.input}
              rows={4}
              value={resumeParsedText}
              onChange={e => setResumeParsedText(e.target.value)}
              placeholder="Upload a PDF resume above to populate extracted text automatically..."
              style={{ fontFamily: 'inherit', resize: 'vertical' }}
            />
          </div>

          {/* Preferred Application Email Box */}
          <div className={`${styles.emailLockBox} ${needsEmailChoice ? styles.emailLockBoxWarning : ''}`}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ fontWeight: 600, fontSize: '0.9375rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                {applicationEmailLocked ? <Lock size={16} color="var(--ok)" /> : <Unlock size={16} color="var(--warn)" />}
                Preferred Application Email ({applicationEmailLocked ? 'Confirmed' : 'Selection Needed'})
              </div>
              {applicationEmailLocked && (
                <button
                  type="button"
                  onClick={handleUnlockApplicationEmail}
                  className={styles.secondaryBtn}
                  style={{ padding: '0.3rem 0.7rem', fontSize: '0.8125rem' }}
                >
                  Change
                </button>
              )}
            </div>

            {applicationEmailLocked ? (
              <div style={{ marginTop: '0.5rem', fontSize: '0.875rem', color: 'var(--ink-2)' }}>
                Using <strong>{applicationEmail || session.user.email}</strong> across your job profile.
                {resumeEmail && (
                  <span style={{ color: 'var(--ink-3)', marginLeft: '0.5rem' }}>(Resume email detected: {resumeEmail})</span>
                )}
              </div>
            ) : (
              <div style={{ marginTop: '0.65rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ fontSize: '0.875rem', color: 'var(--ink-2)' }}>
                  Select which email to associate with your job applications:
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="appEmailChoice"
                    checked={emailChoice === (session?.user?.email || '')}
                    onChange={() => setEmailChoice(session?.user?.email || '')}
                  />
                  <span>Google Email: <strong>{session?.user?.email}</strong></span>
                </label>
                {resumeEmail && resumeEmail.toLowerCase() !== (session?.user?.email || '').toLowerCase() && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem', cursor: 'pointer' }}>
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
                    style={{ padding: '0.45rem 0.9rem', fontSize: '0.875rem' }}
                    onClick={() => handleLockApplicationEmail(emailChoice || session?.user?.email || '')}
                    disabled={loading}
                  >
                    <Lock size={14} /> Confirm Email
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className={styles.formGrid}>
            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="account-email">Account email</label>
              <input id="account-email" className={styles.input} type="text" value={session.user.email} disabled style={{ backgroundColor: 'var(--surface-2)' }} />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="full-name">Full name</label>
              <input id="full-name" className={styles.input} type="text" value={name} onChange={e => setName(e.target.value)} placeholder="Your full name" />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="phone">Phone number</label>
              <input id="phone" className={styles.input} type="text" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 ..." />
            </div>
            <div className={styles.formGroup}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <label className={styles.label} htmlFor="linkedin">LinkedIn</label>
                {linkedin && (
                  <a
                    href={/^https?:\/\//i.test(linkedin) ? linkedin : `https://${linkedin}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '0.8125rem', color: 'var(--link)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.2rem', textDecoration: 'none' }}
                  >
                    Open <ExternalLink size={11} />
                  </a>
                )}
              </div>
              <input id="linkedin" className={styles.input} type="text" value={linkedin} onChange={e => setLinkedin(e.target.value)} placeholder="https://linkedin.com/in/..." />
            </div>
            <div className={styles.formGroup}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                <label className={styles.label} htmlFor="github">GitHub</label>
                {github && (
                  <a
                    href={/^https?:\/\//i.test(github) ? github : `https://${github}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '0.8125rem', color: 'var(--link)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.2rem', textDecoration: 'none' }}
                  >
                    Open <ExternalLink size={11} />
                  </a>
                )}
              </div>
              <input id="github" className={styles.input} type="url" value={github} onChange={e => setGithub(e.target.value)} placeholder="https://github.com/username" />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="college">College or university (optional)</label>
              <input id="college" className={styles.input} type="text" value={collegeName} onChange={e => setCollegeName(e.target.value)} placeholder="e.g. NIT / VIT / VTU..." />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="degree">Degree and branch</label>
              <input id="degree" className={styles.input} type="text" value={degreeBranch} onChange={e => setDegreeBranch(e.target.value)} placeholder="e.g. B.Tech CSE / MCA" />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.label} htmlFor="grad-year">Graduation year</label>
              <input id="grad-year" className={styles.input} type="number" min={1995} max={2035} value={graduationYear} onChange={e => setGraduationYear(e.target.value)} placeholder="e.g. 2026" />
            </div>
          </div>

          <div style={{ marginTop: '1.75rem', paddingTop: '1.5rem', borderTop: '1px solid var(--line)' }}>
            <h4 style={{ margin: '0 0 0.35rem', fontSize: '1.125rem', fontWeight: 600, color: 'var(--ink)' }}>Job Preferences</h4>
            <p style={{ margin: '0 0 1rem', fontSize: '0.875rem', color: 'var(--ink-3)' }}>
              Used to recommend relevant jobs and highlight openings across your saved companies.
            </p>
            <div className={styles.formGrid} style={{ marginTop: 0 }}>
              <div className={styles.formGroupWide}>
                <span className={styles.label}>Roles you want</span>
                <SearchableMultiSelect
                  options={TARGET_ROLE_OPTIONS}
                  selected={targetRoles}
                  onChange={setTargetRoles}
                  placeholder="Select or type target roles (e.g. Software Engineer, AI / ML, Graduate)..."
                  ariaLabel="Target Job Roles"
                />
              </div>

              <div className={styles.formGroup}>
                <span className={styles.label}>Work mode</span>
                <div className={styles.checkboxGroup} role="group" aria-label="Work Mode Selection">
                  {WORK_MODE_OPTIONS.map(mode => {
                    const active = workModes.includes(mode.value);
                    return (
                      <button
                        key={mode.value}
                        type="button"
                        role="checkbox"
                        aria-checked={active}
                        className={`${styles.checkboxChip} ${active ? styles.checkboxChipActive : ''}`}
                        onClick={() => toggleWorkMode(mode.value)}
                      >
                        {active && <Check size={14} strokeWidth={2.5} />}
                        <span>{mode.label}</span>
                      </button>
                    );
                  })}
                </div>
                <span style={{ fontSize: '0.8125rem', color: 'var(--ink-3)', marginTop: '0.15rem' }}>
                  Tap to choose Remote, Hybrid, or On-site (keep at least 1 selected).
                </span>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="experience">Experience</label>
                <select id="experience"
                  className={styles.select}
                  value={experienceLevel}
                  onChange={e => setExperienceLevel(e.target.value)}
                >
                  {EXPERIENCE_LEVEL_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="alert-salary">Minimum alert salary (₹ per year)</label>
                <input id="alert-salary" className={styles.input} type="number" min="1" max="2147483647"
                  value={minimumSalary} onChange={event => setMinimumSalary(event.target.value)} />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="alert-stipend">Minimum alert stipend (₹ per month)</label>
                <input id="alert-stipend" className={styles.input} type="number" min="1" max="2147483647"
                  value={minimumStipend} onChange={event => setMinimumStipend(event.target.value)} />
              </div>

              <div className={styles.formGroupWide}>
                <span className={styles.label}>Cities and countries</span>
                <SearchableMultiSelect
                  options={LOCATION_SUGGESTIONS}
                  selected={preferredCities}
                  onChange={setPreferredCities}
                  placeholder="Type a country or city (e.g. India, Japan, Bengaluru, London)..."
                  ariaLabel="Preferred Cities and Countries"
                />
              </div>
            </div>
          </div>

          <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={analyzingAi}
              onClick={() =>
                void loadRecommendations({
                  preferencesOverride: buildCurrentPreferencesCriteria(),
                  textOverride: resumeParsedText,
                  matchingModeOverride: matchingMode,
                  broadenOverride: broadenOptions,
                  analyzeResumeOverride: matchingMode !== 'preferences_only' && Boolean(resumeParsedText.trim()),
                  offerSuggestionReview: true
                })
              }
            >
              <Sparkles size={15} style={{ verticalAlign: 'middle', marginRight: '0.35rem' }} />
              {analyzingAi ? 'Finding jobs…' : 'Find jobs that suit me'}
            </button>
            <button className={styles.primaryBtn} onClick={saveProfileAndPreferences} disabled={loading}>
              <ShieldCheck size={16} /> Save Profile &amp; Preferences
            </button>
          </div>

          <ResumeRecommendationsPanel
            hasResumeText={Boolean(resumeParsedText.trim())}
            analyzing={analyzingAi}
            error={recommendationError}
            matchingMode={matchingMode}
            onChangeMatchingMode={nextMode => {
              setMatchingMode(nextMode);
              setBroadenOptions({});
              void loadRecommendations({
                preferencesOverride: buildCurrentPreferencesCriteria(),
                textOverride: resumeParsedText,
                matchingModeOverride: nextMode,
                broadenOverride: {},
                analyzeResumeOverride: nextMode !== 'preferences_only' && Boolean(resumeParsedText.trim()),
                offerSuggestionReview: false
              });
            }}
            activePreferences={buildCurrentPreferencesCriteria()}
            broaden={broadenOptions}
            onToggleBroaden={key => {
              const nextBroaden = { ...broadenOptions, [key]: !broadenOptions[key] };
              setBroadenOptions(nextBroaden);
              void loadRecommendations({
                preferencesOverride: buildCurrentPreferencesCriteria(),
                textOverride: resumeParsedText,
                matchingModeOverride: matchingMode,
                broadenOverride: nextBroaden,
                analyzeResumeOverride: false,
                offerSuggestionReview: false
              });
            }}
            onResetBroaden={() => {
              setBroadenOptions({});
              void loadRecommendations({
                preferencesOverride: buildCurrentPreferencesCriteria(),
                textOverride: resumeParsedText,
                matchingModeOverride: matchingMode,
                broadenOverride: {},
                analyzeResumeOverride: false,
                offerSuggestionReview: false
              });
            }}
            aiRecommendation={aiRecommendation}
            pendingSuggestion={pendingSuggestion}
            suggestionSelection={suggestionSelection}
            onToggleSuggestionField={field =>
              setSuggestionSelection(prev => ({ ...prev, [field]: !prev[field] }))
            }
            onApplySelectedSuggestions={() => {
              if (!pendingSuggestion) return;
              const nextRoles = suggestionSelection.targetRoles ? pendingSuggestion.targetRoles : targetRoles;
              const nextLevel = suggestionSelection.experienceLevel ? pendingSuggestion.experienceLevel : experienceLevel;
              const nextCities =
                suggestionSelection.preferredCities && pendingSuggestion.preferredCities.length > 0
                  ? pendingSuggestion.preferredCities
                  : preferredCities;
              const nextModes =
                suggestionSelection.workModes && pendingSuggestion.workModes.length > 0
                  ? pendingSuggestion.workModes
                  : workModes;

              setTargetRoles(nextRoles);
              setExperienceLevel(nextLevel);
              setPreferredCities(nextCities);
              setWorkModes(nextModes);
              setPendingSuggestion(null);

              const nextCriteria: UserPreferenceCriteria = {
                targetRoles: nextRoles,
                preferredCities: nextCities,
                workModes: nextModes,
                experienceLevel: nextLevel,
                minSalary: minimumSalary === '' ? null : Number(minimumSalary),
                minStipend: minimumStipend === '' ? null : Number(minimumStipend),
                visaOnly
              };

              void fetch('/api/user/preferences', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  targetRoles: nextRoles,
                  preferredCities: nextCities,
                  workModes: nextModes,
                  experienceLevel: nextLevel,
                  minSalary: nextCriteria.minSalary,
                  minStipend: nextCriteria.minStipend,
                  alertsEnabled,
                  visaOnly
                })
              }).then(res => {
                if (res.ok) {
                  setMessage({ text: 'Applied selected suggestions and updated matching openings.', type: 'success' });
                } else {
                  setMessage({ text: 'Applied in view, but could not persist preference updates. Please retry Save.', type: 'error' });
                }
              }).catch(() => {
                setMessage({ text: 'Applied in view, but network error prevented saving preferences.', type: 'error' });
              });

              void loadRecommendations({
                preferencesOverride: nextCriteria,
                textOverride: resumeParsedText,
                matchingModeOverride: matchingMode,
                broadenOverride: broadenOptions,
                analyzeResumeOverride: false,
                offerSuggestionReview: false
              });
            }}
            onDismissSuggestions={() => setPendingSuggestion(null)}
            recommendedJobs={recommendedJobs}
            diagnostics={recommendationDiagnostics}
            onRefreshMatches={() =>
              void loadRecommendations({
                preferencesOverride: buildCurrentPreferencesCriteria(),
                textOverride: resumeParsedText,
                matchingModeOverride: matchingMode,
                broadenOverride: broadenOptions,
                analyzeResumeOverride: false,
                offerSuggestionReview: false
              })
            }
            onAnalyzeResumeSuggestions={() =>
              void loadRecommendations({
                preferencesOverride: buildCurrentPreferencesCriteria(),
                textOverride: resumeParsedText,
                matchingModeOverride: matchingMode,
                broadenOverride: broadenOptions,
                analyzeResumeOverride: true,
                offerSuggestionReview: true
              })
            }
            onTrackApply={(c, t, u) => void handleTrackScannedApply(c, t, u)}
            onSaveJob={(c, t, u) => void handleSaveDiscoveredJob(c, t, u)}
          />

          <TelegramConnectCard
            alertsEnabled={alertsEnabled}
            onToggleAlertsEnabled={next => void handleQuickAlertPreferenceSave({ alertsEnabled: next })}
            visaOnly={visaOnly}
            onToggleVisaOnly={next => void handleQuickAlertPreferenceSave({ visaOnly: next })}
          />

          <ResumeReadinessCard report={readinessReport} />

          <div
            style={{
              marginTop: '1.5rem',
              paddingTop: '1rem',
              borderTop: '1px solid var(--line)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.65rem',
              fontSize: '0.875rem',
              color: 'var(--ink-3)'
            }}
          >
            <span>Facing a problem, bug, or have a suggestion?</span>
            <Link
              href="/contact"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                color: 'var(--link)',
                fontWeight: 600,
                textDecoration: 'none'
              }}
            >
              <Mail size={15} /> Contact Support (praveen13112004@gmail.com)
            </Link>
          </div>
        </div>
      )}

      {/* TAB: SAVED & TARGET COMPANIES */}
      {activeSection === 'companies' && (
        <div className={styles.card}>
          <h2 className={styles.cardTitle}>Saved &amp; Target Companies</h2>
          <p style={{ color: 'var(--ink-3)', fontSize: '0.875rem', marginTop: '0.25rem' }}>
            Track companies you want to follow, scan open roles, and save direct job links to apply at your pace.
          </p>

          <div className={styles.inlineInputRow}>
            <input
              className={`${styles.input} ${styles.inlineField}`}
              type="text"
              placeholder="Company Name (e.g. Datadog)"
              aria-label="Company Name"
              value={newCompany}
              onChange={e => setNewCompany(e.target.value)}
            />
            <input
              className={`${styles.input} ${styles.inlineFieldUrl}`}
              type="text"
              placeholder="Career Website URL (e.g. https://boards.greenhouse.io/datadog)"
              aria-label="Career Website URL"
              value={newUrl}
              onChange={e => setNewUrl(e.target.value)}
            />
            <button className={styles.primaryBtn} onClick={() => handleAddCompany()}>
              <Plus size={16} /> Add Company
            </button>
          </div>

          <div style={{ marginTop: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', fontSize: '0.8125rem', color: 'var(--ink-3)' }}>
            <span>Popular Career Pages:</span>
            {POPULAR_COMPANY_BOARDS.map(s => (
              <button
                key={s.companyName}
                type="button"
                onClick={() => handleAddCompany(s.companyName, s.careerUrl)}
                style={{
                  background: 'var(--surface-2)',
                  border: '1px solid var(--line)',
                  borderRadius: '14px',
                  padding: '0.2rem 0.6rem',
                  fontSize: '0.8125rem',
                  cursor: 'pointer',
                  color: 'var(--ink-2)',
                  fontWeight: 600
                }}
              >
                + {s.companyName}
              </button>
            ))}
          </div>

          <div className={styles.companyList}>
            {companies.length === 0 ? (
              <div style={{ padding: '1.25rem', textAlign: 'center', color: 'var(--ink-3)' }}>
                No target companies saved yet. Add a company career page above or pick one from the suggestions.
              </div>
            ) : (
              companies.map(c => {
                const scanData = scannedJobsByCompany[c.id];
                const isScanning = scanningCompanyId === c.id;
                return (
                  <div key={c.id} className={styles.companyItem} style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.6rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0, flex: '1 1 220px' }}>
                        <CompanyLogo
                          companyName={c.companyName}
                          companyWebsite={inferCompanyWebsiteFromNameOrUrl(c.companyName, c.careerUrl)}
                          applyUrl={c.careerUrl}
                          size={38}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>{c.companyName}</div>
                          <a href={c.careerUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.875rem', color: 'var(--link)', wordBreak: 'break-all' }}>
                            {c.careerUrl}
                          </a>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <a
                          href={c.careerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.secondaryBtn}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', padding: '0.36rem 0.7rem', textDecoration: 'none', fontSize: '0.8125rem' }}
                        >
                          Open Careers <ExternalLink size={12} />
                        </a>
                        <button
                          className={styles.secondaryBtn}
                          onClick={() => handleScanCompany(c)}
                          disabled={isScanning}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', padding: '0.36rem 0.7rem', fontSize: '0.8125rem' }}
                        >
                          <Search size={13} /> {isScanning ? 'Finding Roles...' : 'Find Open Roles'}
                        </button>
                        <button className={styles.dangerBtn} onClick={() => handleDeleteCompany(c.id)} title="Remove company" aria-label={`Remove ${c.companyName}`}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {scanData && (
                      <div className={styles.scannedPanel}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--ink-2)' }}>
                            Found {scanData.jobs.length} of {scanData.totalFound} open role(s)
                          </div>
                          {scanData.jobs.length > 0 && (
                            <button
                              className={styles.primaryBtn}
                              style={{ padding: '0.35rem 0.75rem', fontSize: '0.8125rem' }}
                              onClick={() => handleSaveAllMatched(c.companyName, scanData.jobs)}
                            >
                              <Bookmark size={13} /> Save Top Matching Roles
                            </button>
                          )}
                        </div>

                        {scanData.jobs.length === 0 ? (
                          <div style={{ fontSize: '0.875rem', color: 'var(--ink-3)' }}>
                            No public job links could be listed automatically for this page. Click <strong>Open Careers</strong> to browse openings directly on the company site.
                          </div>
                        ) : (
                                  scanData.jobs.slice(0, 10).map((job, idx) => (
                            <div key={`${job.url}_${idx}`} className={styles.scannedJobRow}>
                              <div style={{ flex: 1, minWidth: '200px' }}>
                                <div style={{ fontWeight: 600, fontSize: '0.875rem', color: 'var(--ink)' }}>
                                  {job.title}{' '}
                                  {job.matchesRole && (
                                    <span style={{ fontSize: '0.8125rem', background: 'var(--ok-soft)', color: 'var(--ok)', padding: '0.1rem 0.4rem', borderRadius: '10px', marginLeft: '0.35rem' }}>
                                      Recommended
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: '0.8125rem', color: 'var(--ink-3)' }}>{job.location}</div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <a
                                  href={job.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={() => void handleTrackScannedApply(c.companyName, job.title, job.url)}
                                  className={styles.secondaryBtn}
                                  style={{ fontSize: '0.8125rem', padding: '0.3rem 0.65rem', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                                >
                                  Apply Now <ExternalLink size={11} />
                                </a>
                                <button
                                  onClick={() => handleSaveDiscoveredJob(c.companyName, job.title, job.url)}
                                  className={styles.secondaryBtn}
                                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.8125rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', borderColor: 'var(--line)', color: 'var(--link)', background: 'var(--accent-soft)' }}
                                >
                                  <Bookmark size={12} /> Save Job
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

          <div style={{ marginTop: '1.75rem', paddingTop: '1.25rem', borderTop: '1px solid var(--line)' }}>
            <h4 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600 }}>Save a Direct Job Posting Link</h4>
            <p style={{ color: 'var(--ink-3)', fontSize: '0.875rem', marginTop: '0.2rem' }}>
              Found a role elsewhere? Paste the URL below to add it to your Applications list.
            </p>
            <div className={styles.inlineInputRow}>
              <input
                className={`${styles.input} ${styles.inlineField}`}
                type="text"
                placeholder="Company"
              aria-label="Company"
                value={directCompany}
                onChange={e => setDirectCompany(e.target.value)}
              />
              <input
                className={`${styles.input} ${styles.inlineField}`}
                type="text"
                placeholder="Role Title"
              aria-label="Role Title"
                value={directTitle}
                onChange={e => setDirectTitle(e.target.value)}
              />
              <input
                className={`${styles.input} ${styles.inlineFieldUrl}`}
                type="text"
                placeholder="Job Posting URL (https://...)"
              aria-label="Job Posting URL"
                value={directUrl}
                onChange={e => setDirectUrl(e.target.value)}
              />
              <button className={styles.primaryBtn} onClick={handleSaveDirectUrl}>
                <Bookmark size={15} /> Save to Applications
              </button>
            </div>
          </div>

          <div
            style={{
              marginTop: '1.5rem',
              padding: '0.9rem 1.1rem',
              borderRadius: '10px',
              background: 'var(--surface-2)',
              border: '1px solid var(--line)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.65rem',
              color: 'var(--ink-2)',
              fontSize: '0.875rem'
            }}
          >
            <Sparkles size={17} color="var(--link)" />
            <span>
              <strong>1-Click Auto-Apply (Desktop &amp; Browser Extension)</strong> — Coming Soon
            </span>
          </div>
        </div>
      )}

      {/* TAB: APPLICATIONS */}
      {activeSection === 'applied' && (
        <div className={styles.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h2 className={styles.cardTitle}>Applications</h2>
              <p style={{ margin: '0.25rem 0 0', color: 'var(--ink-3)', fontSize: '0.875rem' }}>
                Track your saved jobs, applied roles, and items needing a quick manual finish.
              </p>
            </div>
            <button className={styles.primaryBtn} onClick={() => { loadApplications(); refreshActivity(); }}>
              <RefreshCw size={14} /> Refresh
            </button>
          </div>

          <div className={styles.tableWrapper}>
            <table className={styles.statusTable}>
            <thead>
              <tr>
                <th>Company</th>
                <th>Role</th>
                <th>Status</th>
                <th>Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {mergedApplications.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '2rem', color: 'var(--ink-3)' }}>
                    You haven&apos;t saved or applied to any jobs yet. Browse <strong>Find Jobs</strong> or add companies in <strong>Saved &amp; Target Companies</strong>.
                  </td>
                </tr>
              ) : (
                mergedApplications.map((app) => {
                  const rawUpper = String(app.status || 'QUEUED').toUpperCase();
                  const selectValue = rawUpper === 'COMPLETED' ? 'SUBMITTED' : rawUpper;
                  const displayStatus = toPlainEnglishStatus(app.status);
                  const badgeClass =
                    displayStatus === 'Got selected' ? styles.statusSelected :
                    displayStatus === 'Interviewing' ? styles.statusInterview :
                    displayStatus === 'Applied' ? styles.statusSubmitted :
                    displayStatus === 'Saved' ? styles.statusQueued :
                    displayStatus === 'Rejected' ? styles.statusRejected :
                    displayStatus === 'Needs review' ? styles.statusReview : styles.statusFailed;

                  const elapsedLabel = formatDaysAgo(app.appliedAt);

                  return (
                    <tr key={app.id}>
                      <td style={{ fontWeight: 600 }}>{app.company}</td>
                      <td>{app.title}</td>
                      <td>
                        <div className={styles.stageCell}>
                          {!app.isLocalOnly && ['QUEUED', 'SUBMITTED', 'COMPLETED', 'INTERVIEW', 'SELECTED', 'REJECTED'].includes(rawUpper) ? (
                            <>
                              <select
                                aria-label={`Update stage for ${app.company}`}
                                className={`${styles.stageSelect} ${badgeClass}`}
                                value={selectValue}
                                onChange={(e) => handleStageChange(app, e.target.value)}
                              >
                                <option value="QUEUED">Saved</option>
                                <option value="SUBMITTED">Applied</option>
                                <option value="INTERVIEW">Interviewing</option>
                                <option value="SELECTED">Got Selected</option>
                                <option value="REJECTED">Rejected</option>
                              </select>
                              <select
                                aria-label={`Drive type for ${app.company}`}
                                className={styles.stageSelect}
                                value={app.driveType || 'OFF_CAMPUS'}
                                onChange={(e) => handleDriveTypeChange(app, e.target.value)}
                              >
                                <option value="OFF_CAMPUS">Off-Campus</option>
                                <option value="ON_CAMPUS">On-Campus</option>
                                <option value="GLOBAL">Global / Remote</option>
                              </select>
                            </>
                          ) : (
                            <span className={`${styles.statusBadge} ${badgeClass}`}>{displayStatus}</span>
                          )}
                        </div>
                        {app.failureReason && (
                          <div style={{ marginTop: '0.3rem', fontSize: '0.8125rem', color: 'var(--warn)', maxWidth: '280px', lineHeight: 1.35 }}>
                            {app.failureReason}
                          </div>
                        )}
                      </td>
                      <td>
                        <div>{new Date(app.appliedAt).toLocaleDateString()}</div>
                        <div className={styles.daysAgoText}>
                          {displayStatus === 'Saved' ? `Saved ${elapsedLabel.toLowerCase()}` : `Applied ${elapsedLabel.toLowerCase()}`}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          {displayStatus === 'Needs review' && app.url && (
                            <a
                              href={app.url}
                              target="_blank"
                              rel="noreferrer"
                              className={styles.primaryBtn}
                              style={{ width: 'fit-content', padding: '0.24rem 0.6rem', fontSize: '0.8125rem', textDecoration: 'none' }}
                            >
                              Finish Manually ↗
                            </a>
                          )}
                          {!app.isLocalOnly && app.status === 'QUEUED' && (
                            <button
                              onClick={() => handleRemoveApplication(app.id)}
                              className={styles.dangerBtn}
                              style={{ width: 'fit-content', padding: '0.22rem 0.55rem', fontSize: '0.8125rem' }}
                            >
                              Remove
                            </button>
                          )}
                          {hasCloudScreenshot(app) && (
                            <button
                              onClick={() => handleOpenProofModal(app)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                color: 'var(--link)',
                                background: 'var(--accent-soft)',
                                border: '1px solid var(--line)',
                                padding: '0.2rem 0.5rem',
                                borderRadius: '10px',
                                cursor: 'pointer',
                                fontSize: '0.8125rem',
                                fontWeight: 600,
                                width: 'fit-content'
                              }}
                            >
                              <Camera size={12} /> View Receipt
                            </button>
                          )}
                          {app.url && displayStatus !== 'Needs review' && (
                            <a
                              href={app.url}
                              target="_blank"
                              rel="noreferrer"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: 'var(--link)', fontSize: '0.8125rem', fontWeight: 500 }}
                            >
                              Open Job <ExternalLink size={11} />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: ACCOUNT & DATA */}
      {activeSection === 'privacy' && (
        <div className={styles.card}>
          <h2 className={styles.cardTitle}>Account &amp; Data</h2>
          <p style={{ margin: '0.25rem 0 1rem', fontSize: '0.875rem', color: 'var(--ink-3)', lineHeight: 1.5 }}>
            By signing in with Google, you agreed to our{' '}
            <Link href="/terms" style={{ color: 'var(--link)', fontWeight: 600 }}>Terms of Service</Link> and{' '}
            <Link href="/privacy" style={{ color: 'var(--link)', fontWeight: 600 }}>Privacy Policy</Link>.
          </p>

          <AiConsentToggle />

          <div style={{ marginTop: '1rem', padding: '1.15rem', borderRadius: '10px', background: 'var(--surface-2)', border: '1px solid var(--line)' }}>
            <h4 style={{ margin: '0 0 0.4rem', fontSize: '1.125rem', fontWeight: 600, color: 'var(--ink)' }}>
              Data Export &amp; Account Deletion
            </h4>
            <p style={{ margin: '0 0 0.9rem', fontSize: '0.875rem', color: 'var(--ink-3)' }}>
              Download a portable JSON copy of your profile, saved companies, and job applications, or permanently delete your account and all stored files.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={handleExportData}
                disabled={exportingData}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <Download size={14} /> {exportingData ? 'Preparing Download...' : 'Download My Data'}
              </button>
              <button
                type="button"
                className={styles.dangerBtn}
                onClick={() => {
                  setDeleteConfirmText('');
                  setShowDeleteModal(true);
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <Trash2 size={14} /> Delete Account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OPTIONAL RECEIPT MODAL (ONLY FOR RECORDS WITH CLOUD PROOFS) */}
      {selectedProof && (
        <Dialog
          wide
          title={`Receipt: ${selectedProof.company}`}
          description={`${selectedProof.title}, ${new Date(selectedProof.appliedAt).toLocaleString()}`}
          onClose={() => setSelectedProof(null)}
        >
              <div className={styles.screenshotTabs}>
                {selectedProof.finalScreenshot && (
                  <button
                    className={`${styles.screenshotTab} ${proofTab === 'final' ? styles.screenshotTabActive : ''}`}
                    onClick={() => setProofTab('final')}
                  >
                    Confirmation Screen
                  </button>
                )}
                {selectedProof.codeFilledScreenshot && (
                  <button
                    className={`${styles.screenshotTab} ${proofTab === 'code' ? styles.screenshotTabActive : ''}`}
                    onClick={() => setProofTab('code')}
                  >
                    Verification Step
                  </button>
                )}
                {selectedProof.preSubmitScreenshot && (
                  <button
                    className={`${styles.screenshotTab} ${proofTab === 'presubmit' ? styles.screenshotTabActive : ''}`}
                    onClick={() => setProofTab('presubmit')}
                  >
                    Form Preview
                  </button>
                )}
              </div>

              <div className={styles.screenshotContainer}>
                {loadingProofs ? (
                  <div style={{ color: 'var(--ink-3)', padding: '2rem' }}>Loading snapshot...</div>
                ) : (() => {
                  const signedUrl =
                    proofTab === 'final'
                      ? proofUrls.finalUrl
                      : proofTab === 'code'
                      ? proofUrls.codeFilledUrl
                      : proofUrls.preSubmitUrl;

                  if (signedUrl) {
                    return (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={signedUrl} alt="Application Confirmation" className={styles.screenshotImg} />
                    );
                  }

                  return (
                    <div style={{ color: 'var(--ink-3)', padding: '2rem', textAlign: 'center' }}>
                      No snapshot is attached to this stage.
                    </div>
                  );
                })()}
              </div>
        </Dialog>
      )}

      {/* ACCOUNT DELETION CONFIRMATION MODAL */}
      {showDeleteModal && (
        <Dialog
          title="Delete your account?"
          description="This deletes your profile, saved companies, applications and resume. It cannot be undone."
          onClose={() => !deletingAccount && setShowDeleteModal(false)}
        >
            <div>
              <label className={styles.label} htmlFor="delete-confirm" style={{ display: 'block', marginBottom: '0.45rem' }}>
                Type <code>DELETE_MY_ACCOUNT</code> to confirm:
              </label>
              <input
                id="delete-confirm"
                type="text"
                className={styles.input}
                value={deleteConfirmText}
                onChange={e => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE_MY_ACCOUNT"
                disabled={deletingAccount}
                style={{ width: '100%' }}
              />
              <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => setShowDeleteModal(false)}
                  disabled={deletingAccount}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={styles.dangerBtn}
                  onClick={handleDeleteAccount}
                  disabled={deletingAccount || deleteConfirmText.trim() !== 'DELETE_MY_ACCOUNT'}
                >
                  {deletingAccount ? 'Deleting…' : 'Delete my account'}
                </button>
              </div>
            </div>
        </Dialog>
      )}
    </div>
  );
}
