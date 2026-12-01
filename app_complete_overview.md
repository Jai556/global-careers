# Global Careers & Autonomous ATS Application Suite
## Complete System Architecture, Product Breakdown & Technical Blueprint

---

### Executive Document Metadata
- **Document Version**: 3.0.0 (Hardened Multi-Tenant Production Architecture)
- **Author**: Principal Software Architect & Product Lead
- **Target Audience**: AI Collaborators, Senior Engineering Leads, System Designers & Auditing Teams
- **Repository Scope**: `search` (Web Platform & Ingestion Engine) & `auto-applier-ai` (Local Automation Runner)
- **Date**: December 2026

---

## 1. App Overview & Core Purpose

### 1.1 What the App Is
The **Global Careers & Autonomous ATS Application Suite** is a unified, end-to-end recruitment technology platform comprising two tightly coupled subsystems:
1. **The Web Platform & Aggregation Engine (`search`)**: A high-performance Next.js 16 web application and ingestion pipeline that aggregates, deduplicates, normalizes, and filters international job openings from multiple Applicant Tracking Systems (ATS) and global job boards. It normalizes salaries across multiple foreign currencies into Indian Rupees (INR) for fair purchasing-power comparison, persists candidate activity (`ViewedJob` and `ApplicationRecord`) in PostgreSQL, and embeds a context-grounded AI Career Assistant powered by `@google/genai` (configurable via `GEMINI_MODEL`) with an OpenAI-compatible HuggingFace Inference Router fallback.
2. **The Residential Automation Runner (`auto-applier-ai`)**: A local desktop Node.js and Playwright automation client operating directly on residential candidate IP addresses. Authenticated per-user via a hashed `RUNNER_API_KEY`, it bypasses cloud-IP bot protection (e.g., Cloudflare, DataDome) to autonomously fill job application forms across major ATS engines (Greenhouse, Lever, Ashby, Workday, Stripe), uploads 3-stage screenshot proofs privately to Cloudflare R2 via presigned PUT URLs, handles synthetic 8-box 2FA verification inputs, and polls the central Next.js backend for Telegram webhook verification codes with zero bot tokens on the user device.

### 1.2 Target Users & Personas
- **International Job Seekers & Tech Professionals**: Engineers seeking employment across global tech hubs (United States, United Kingdom, Germany, Canada, Netherlands, India, Singapore) who need transparent salary comparisons and visa sponsorship clarity.
- **Fresh Graduates & Entry-Level Candidates**: Job seekers searching specifically for zero-experience or entry-level openings without getting lost in senior-level search clutter.
- **High-Volume Job Applicants**: Candidates exhausted by repetitive manual data entry across hundreds of corporate career portals who require a safe, quota-controlled, autonomous application agent with human-in-the-loop oversight.

### 1.3 Core Problems Solved
1. **Ingestion Fragmentation & Information Asymmetry**: Tech jobs are scattered across disparate ATS boards (Greenhouse, Lever, Ashby) without standardized APIs. The platform continuously ingests and normalizes these postings into a single relational schema.
2. **Currency and Compensation Disparity**: Comparing a $120,000 USD role in San Francisco, an €80,000 EUR role in Berlin, and a ₹3,000,000 INR role in Bengaluru is difficult. The engine calculates normalized INR compensation ranges for instant parity analysis.
3. **Cloud IP Bot Bans & Automated Application Failures**: Cloud-hosted scrapers and auto-appliers running on serverless functions get blocked immediately by corporate anti-bot systems (Cloudflare Turnstile, DataDome, PerimeterX). Delegating form submissions to a local residential runner authenticated via `RUNNER_API_KEY` preserves a genuine local browser fingerprint.
4. **Multi-User 2FA Bottleneck Without Token Exposure**: Automated bots previously ran local polling loops that collided (`409 Conflict`) across multiple users and exposed bot secrets. This platform implements centralized webhook-driven **TwoFactorChallenge** queuing paired with **TabShelfManager**, shelving up to 5 concurrent tabs while polling `/api/runner/2fa/[id]` over HTTPS.

### 1.4 Current Development Stage
- **Overall Stage**: **Hardened Multi-Tenant Production Release**.
- **Ingestion & Web Platform**: Operational on Next.js 16 App Router and Turbopack, backed by Neon Serverless PostgreSQL, Google OAuth + NextAuth sessions, Cloudflare R2 private proof storage, and Logo.dev brand imagery with deterministic monogram fallbacks.
- **Autonomous Runner**: Multi-user safe local runtime powered by `@google/genai`, OpenAI-compatible HuggingFace Inference Router fallback, atomic `O_EXCL` PID-aware lockfiles (`lockManager.js`), presigned R2 screenshot proofs, and zero local Telegram secrets.
- **Anti-Abuse & Atomic Quotas**: 15/day `AUTO` submission limit enforced atomically under PostgreSQL `SELECT ... FOR UPDATE` row locks inside `prisma.$transaction`, paired with a `sha256(phone|linkedin)` identity fingerprint.

---

## 2. Tech Stack & Third-Party Services

### 2.1 Web Platform & SaaS Layer (`search`)
- **Frontend Framework**: Next.js 16 (React 19, TypeScript 5, App Router with Turbopack).
- **UI Libraries & Styling**: Vanilla CSS Modules (`.module.css`), Lucide React icons (`lucide-react`), HTML5 Canvas for interactive wave dynamics (`WaterEffect.tsx`), deterministic `<CompanyLogo />` SVG/monogram component.
- **Data Visualization**: Recharts (BarChart, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis).
- **Authentication & Security**: NextAuth.js with Google OAuth, strict session enforcement (`requireSessionUser`), SHA-256 `RUNNER_API_KEY` bearer authentication (`runnerAuth.ts`), and DNS-checked SSRF guards.
- **State Management & Context**: React Context API (`UserActivityContext.tsx`) synchronizing authenticated `ViewedJob` and `ApplicationRecord` history with PostgreSQL (with `localStorage` fallback for unauthenticated guests).
- **Database & ORM**: PostgreSQL (Neon Serverless) with Prisma ORM.
- **Object Storage**: Cloudflare R2 S3-compatible bucket via `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` (`src/lib/r2.ts`).
- **AI / LLM Integration**:
  - Primary: Google Gen AI SDK (`@google/genai`) configured via `GEMINI_MODEL` (default `gemini-3.5-flash-lite`).
  - Fallback: OpenAI-compatible HuggingFace Inference Router (`https://router.huggingface.co/v1/chat/completions`) configured via `HF_MODEL` (default `openai/gpt-oss-120b:fastest`) with 15s timeout and structured JSON telemetry.
- **Third-Party APIs**:
  - Greenhouse Harvest/Board API (`boards-api.greenhouse.io`)
  - Lever Postings API (`api.lever.co/v0/postings/`)
  - Adzuna Jobs API (`api.adzuna.com/v1/api/jobs/`)
  - Arbeitnow Job Board API (`arbeitnow.com/api/job-board-api`)
  - Remotive Remote Jobs API (`remotive.com/api/remote-jobs`)
  - Telegram Bot API webhook (`POST /api/telegram/webhook`) protected by `x-telegram-bot-api-secret-token`
  - Logo.dev CDN (`img.logo.dev`) via `NEXT_PUBLIC_LOGO_DEV_TOKEN` with monogram fallback (`companyLogo.ts`)

### 2.2 Local Autonomous Runner (`auto-applier-ai`)
- **Runtime Environment**: Node.js v18+ (CommonJS module architecture).
- **Browser Automation Engine**: Playwright Chromium with persistent tab shelving and synthetic React 2FA box entry.
- **Centralized 2FA Relay**: HTTP polling relay (`telegramRelay.js` + `syncBridge.js`) calling `/api/runner/2fa` and `/api/runner/2fa/[id]` (zero Telegram bot packages or tokens on the client).
- **Email Parser & IMAP**: `imapflow` for optional background 2FA code extraction when `EMAIL_USER` and `EMAIL_APP_PASSWORD` are provided by the user.
- **Concurrency & Locking**: Atomic `O_EXCL ('wx')` OS lockfile manager (`lockManager.js`) with `process.kill(pid, 0)` liveness probing and automatic stale/corrupt lock self-healing.

### 2.3 Required Environment Variables (Names Only)
```env
# Database, Auth & Ingestion
DATABASE_URL
NEXTAUTH_SECRET
GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET
CRON_SECRET
ADZUNA_APP_ID
ADZUNA_APP_KEY

# AI & Language Models
GEMINI_API_KEY
GEMINI_MODEL
HF_API_KEY
HF_MODEL

# Employer Logos
NEXT_PUBLIC_LOGO_DEV_TOKEN

# Centralized Telegram Webhook (Web Server Only)
TELEGRAM_BOT_TOKEN
TELEGRAM_WEBHOOK_SECRET
NEXT_PUBLIC_TELEGRAM_BOT_USERNAME

# Private Cloudflare R2 Proof Storage (Web Server Only)
R2_ACCOUNT_ID
R2_ACCESS_KEY_ID
R2_SECRET_ACCESS_KEY
R2_BUCKET_NAME

# Local Autonomous Runner (Client Device Only)
BACKEND_API_URL
RUNNER_API_KEY
EMAIL_USER
EMAIL_APP_PASSWORD
KEEP_LOCAL_SCREENSHOTS
```

---

## 3. Complete Folder & File Structure

### 3.1 Web Platform Repository (`search`)

```
search/
├── .env                                  # Database and Prisma environment configuration
├── .env.example                          # Documented template of required environment variables
├── .gitignore                            # Git file and folder exclusion rules
├── AGENTS.md                             # Next.js 16 agent guidelines and rules
├── fix-urls.js                           # Utility script cleaning malformed job URLs and retired logo hosts
├── next.config.ts                        # Next.js compiler settings and img.logo.dev remotePatterns
├── package.json                          # Web platform dependencies and scripts
├── prisma/
│   ├── schema.prisma                     # Prisma relational schema (Job, User, TwoFactorChallenge, ViewedJob, etc.)
│   └── seed.ts                           # Comprehensive TypeScript seed script
├── tests/                                # Automated unit and integration verification suites
└── src/
    ├── app/
    │   ├── globals.css                   # Global CSS resets, typography, and theme variables
    │   ├── layout.tsx                    # Root layout with Header, WaterEffect, and UserActivityContext
    │   ├── page.tsx                      # Landing page with hero search, country grid, and featured jobs
    │   └── api/
    │       ├── admin/sync/route.ts       # Manual ingestion trigger route for Admin Dashboard UI
    │       ├── auth/[...nextauth]/route.ts # Google OAuth + NextAuth session handler
    │       ├── chat/route.ts             # Context-grounded Gemini & HF Router job Q&A endpoint
    │       ├── cron/sync-jobs/route.ts   # Vercel Cron multi-source job ingestion endpoint
    │       ├── cron/sync-logs/route.ts   # Past 20 ingestion SyncRun logs
    │       ├── runner/
    │       │   ├── sync/route.ts         # RUNNER_API_KEY authenticated config & queued job sync
    │       │   ├── 2fa/
    │       │   │   ├── route.ts          # POST create TwoFactorChallenge + central Telegram alert
    │       │   │   └── [id]/route.ts     # GET poll challenge (atomic CONSUMED) & POST manual resolution
    │       │   └── uploads/presign/route.ts # POST presigned R2 PUT URL for runner screenshot proofs
    │       ├── telegram/
    │       │   ├── link/route.ts         # Generates 15-minute expiring Telegram pairing deep links
    │       │   ├── poll/route.ts         # Browser verification check for Telegram pairing status
    │       │   ├── verify/route.ts       # Internal-secret protected pairing verification endpoint
    │       │   └── webhook/route.ts      # Central Telegram webhook (/start linking & 2FA code routing)
    │       └── user/
    │           ├── applications/
    │           │   ├── route.ts          # GET history/quota & atomic SELECT FOR UPDATE POST handler
    │           │   └── [id]/proofs/route.ts # Owner-verified 300s presigned R2 GET URLs for proofs
    │           ├── companies/route.ts    # GET/POST/DELETE per-user target companies with SSRF guard
    │           ├── preferences/route.ts  # PUT per-user targeting filters
    │           ├── profile/route.ts      # GET/POST profile with locked email & SHA-256 fingerprint
    │           ├── runner-key/route.ts   # POST rotate/issue plain RUNNER_API_KEY & store SHA-256 hash
    │           └── views/route.ts        # GET/POST PostgreSQL ViewedJob history
    ├── components/
    │   ├── AIBot/                        # Context-aware career assistant widget
    │   ├── AutoApplier/                  # Automation dashboard, RUNNER_API_KEY issuer, R2 proof modal
    │   ├── CompanyLogo/                  # Logo.dev image renderer with deterministic monogram fallback
    │   ├── CountryGrid/                  # Interactive international market filter cards
    │   ├── Effects/                      # Canvas water ripple background
    │   ├── Filters/                      # Multi-facet search filter sidebar
    │   ├── Header/                       # Top navigation & auth controls
    │   ├── JobCard/                      # Job listing card with CompanyLogo and INR salary badge
    │   └── ViewTracker/                  # Authenticated DB + guest localStorage view tracker
    ├── context/
    │   └── UserActivityContext.tsx       # Unified PostgreSQL + localStorage activity state context
    └── lib/
        ├── auth/                         # NextAuth configuration & requireSessionUser helper
        ├── companyLogo.ts                # Domain extraction, Logo.dev URL builder, monogram helpers
        ├── ingestion/                    # Currency conversion & idempotent job upserts
        ├── llmClient.ts                  # Shared @google/genai + HF Router client with telemetry
        ├── prisma.ts                     # Prisma singleton client
        ├── r2.ts                         # Cloudflare R2 S3 presign helpers & key safety validation
        ├── runnerAuth.ts                 # SHA-256 runner API key generator & bearer authenticator
        └── sources/                      # Greenhouse, Lever, Adzuna, Arbeitnow, Remotive adapters
```

### 3.2 Local Autonomous Runner Repository (`auto-applier-ai`)

```
auto-applier-ai/
├── .env                                  # Local runner credentials (BACKEND_API_URL, RUNNER_API_KEY, AI keys)
├── .env.example                          # Safe environment variable template
├── aiClient.js                           # @google/genai + HF Inference Router client with fallback telemetry
├── atsConfigs.js                         # ATS field selectors, frame resolution, and 8-box 2FA patterns
├── bot.js                                # Deprecated compatibility stub delegating to HTTP relay (no tokens)
├── config.js                             # Env-driven candidate fallback config (no personal defaults)
├── emailReader.js                        # Optional IMAP listener reading EMAIL_USER / EMAIL_APP_PASSWORD
├── jobCrawler.js                         # Greenhouse and Lever public job board crawler
├── lockManager.js                        # Atomic O_EXCL ('wx') PID lockfile manager with stale self-healing
├── logger.js                             # CSV and console audit logger
├── package.json                          # Runner dependencies (@google/genai, playwright, imapflow, dotenv)
├── runner.js                             # Master orchestrator coordinating lockManager, shelfManager, and relay
├── statelessWorker.js                    # Playwright form-filler uploading R2 screenshot proofs via syncBridge
├── syncBridge.js                         # Authenticated RUNNER_API_KEY client for sync, presign, 2FA, and reports
├── tabShelfManager.js                    # Concurrency manager (5 tabs, 10-min TTL) delegating to lockManager
├── telegramRelay.js                      # HTTP 2FA polling relay (polls GET /api/runner/2fa/[id])
└── tests/                                # Unit tests for LLM router fallback and lockfile self-healing
```

---

## 4. Implemented Features & End-to-End User Flows

### 4.1 Page-by-Page Feature Breakdown
1. **Home / Landing Page (`/`)**: Dynamic hero search, country grid with job counts, interactive water canvas, and fresher/startup quick filters.
2. **Job Search & Catalog (`/jobs`)**: Multi-facet filtering mapped to Prisma PostgreSQL queries, Logo.dev + monogram branding via `<CompanyLogo />`, and normalized INR salary ranges.
3. **Job Detail & AI Assistant (`/jobs/[job_id]`)**: Full job spec, `<ViewTracker />` syncing to `ViewedJob`, and context-grounded `AIBot` backed by `@google/genai` and the HuggingFace Inference Router.
4. **Companies Directory (`/companies`)**: Employer directory aggregated from active postings using `<CompanyLogo />`.
5. **Dashboard & Automation Control Center (`/dashboard`)**:
   - **Auto-Applier Manager Tab**: Live 15/day `AUTO` quota meter, one-click `RUNNER_API_KEY` issuance, profile/application-email lock, SSRF-checked target companies, Telegram deep-link pairing, and signed R2 screenshot proof modal showing `AUTO` / `MANUAL` badges.
   - **Applied Jobs & Recently Viewed Tabs**: Server-synchronized `ApplicationRecord` and `ViewedJob` histories.
   - **Insights & Ingestion Sync Tabs**: Recharts visualizations and admin ingestion diagnostics.

### 4.2 End-to-End User Journeys

#### Journey A: Global Job Search & AI Inquiry
```
Candidate Lands on / -> Filters by "Remote" + "Germany" + "Fresher"
-> Clicks Job Card -> Lands on /jobs/[job_id] (ViewTracker logs ViewedJob in PostgreSQL)
-> Opens AIBot chat -> Asks about visa sponsorship
-> /api/chat invokes @google/genai (or HF Router fallback) grounded in JD context
-> Candidate clicks "Apply Now" -> Opens employer career portal or records MANUAL application.
```

#### Journey B: Multi-User Autonomous Application with Centralized 2FA & Private R2 Proofs
```
1. Candidate signs in with Google OAuth on /dashboard and locks their applicationEmail.
2. Candidate clicks "Generate Runner API Key" -> POST /api/user/runner-key stores SHA-256 hash.
3. Candidate clicks "Connect Telegram" -> Opens deep link -> Telegram posts /start <token> to /api/telegram/webhook.
4. Candidate sets RUNNER_API_KEY in auto-applier-ai/.env and starts runner.js.
5. runner.js acquires O_EXCL lock via lockManager.js and calls POST /api/runner/sync with Bearer RUNNER_API_KEY.
6. statelessWorker.js fills application form -> captures pre-submit PNG -> requests PUT URL from POST /api/runner/uploads/presign -> uploads directly to Cloudflare R2 and deletes local file.
7. If 2FA is detected, statelessWorker shelves the tab and registers POST /api/runner/2fa.
8. Next.js server sends central Telegram prompt to user's telegramChatId and candidate replies with PIN.
9. /api/telegram/webhook validates chat ownership, stores code on oldest PENDING TwoFactorChallenge, and telegramRelay.js consumes it once via GET /api/runner/2fa/[id].
10. statelessWorker injects PIN, captures final confirmation proof, uploads to R2, and calls POST /api/user/applications (source: 'AUTO').
11. PostgreSQL locks the User row via SELECT ... FOR UPDATE, enforces the 15/day AUTO cap atomically, and persists the ApplicationRecord.
12. Candidate inspects 3-stage proofs via owner-scoped 300s signed URLs from GET /api/user/applications/[id]/proofs.
```

### 4.3 Key Business Rules & Enforced Logic
- **Atomic Daily Quota**: Hard cap of 15 `SUBMITTED` applications with `source: 'AUTO'` per UTC day, enforced inside `prisma.$transaction` using PostgreSQL `SELECT ... FOR UPDATE` row locks (`201` on create, `429` on limit). `MANUAL`, `FAILED`, and `QUEUED` records do not consume the daily quota.
- **Anti-Abuse Fingerprint & Email Lock**: `sha256(phone|linkedin)` deduplication paired with explicit `applicationEmail` selection before automation runs.
- **SSRF Attack Guard**: Career URLs submitted to `/api/user/companies` undergo DNS resolution to reject private, loopback, and cloud-metadata IPs.
- **Fail-Closed Auth & Private R2 Storage**: Every `/api/user/*` route requires an authenticated session (`401`) or valid `RUNNER_API_KEY`; R2 proof keys are scoped under `proofs/<userId>/` and never publicly exposed.

---

## 5. Database Schema & Data Models

### 5.1 Data Model Architecture (Prisma & PostgreSQL)

```mermaid
erDiagram
    User ||--o| UserPreference : "has 1"
    User ||--o{ TargetCompany : "configures many"
    User ||--o{ ApplicationRecord : "submits many"
    User ||--o{ TelegramLinkToken : "generates"
    User ||--o{ TwoFactorChallenge : "resolves"
    User ||--o{ ViewedJob : "tracks"
    User ||--o{ JobMatchCache : "caches scores"
    JobSource ||--o{ Job : "originates"
    Job ||--o{ ViewedJob : "viewed in"
    Job ||--o{ JobMatchCache : "scored in"
```

### 5.2 Key Table Specifications

#### 1. `User` (Candidate Profile, Quotas & Auth Hashes)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | String | PK, @default(uuid) | Unique user identifier |
| `email` | String | Unique, Not Null | Authenticated login email address |
| `applicationEmail` | String | Nullable | Explicitly confirmed application email |
| `emailPreferenceLocked` | Boolean | Not Null, @default(false) | Prevents silent fallback between emails |
| `runnerApiKeyHash` | String | Unique, Nullable | SHA-256 hash of local `RUNNER_API_KEY` |
| `fingerprintHash` | String | Unique, Nullable | `sha256(phone\|linkedin)` anti-abuse identity hash |
| `dailyApplicationsCount` | Int | Not Null, @default(0) | Atomic UTC daily `AUTO` counter |
| `lastApplicationDate` | String | Nullable | UTC date (`YYYY-MM-DD`) for counter reset |
| `telegramChatId` | String | Unique, Nullable | Linked Telegram chat ID |

#### 2. `ApplicationRecord` (Autonomous & Manual Audit Trail)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | String | PK, @default(uuid) | Unique application record ID |
| `userId` | String | FK -> User.id | Candidate owner ID |
| `jobId` | String | Nullable | Associated Job ID if known |
| `company` | String | Not Null | Company applied to |
| `title` | String | Not Null | Role title applied for |
| `url` | String | Not Null | Application URL |
| `status` | String | Not Null, @default("SUBMITTED") | `'QUEUED'`, `'SUBMITTED'`, `'FAILED'`, `'2FA_FAILED'` |
| `source` | String | Not Null, @default("AUTO") | `'AUTO'` (quota-counted) or `'MANUAL'` (uncounted) |
| `preSubmitScreenshot` | String | Nullable | Private R2 object key (`proofs/...`) |
| `codeFilledScreenshot` | String | Nullable | Private R2 object key (`proofs/...`) |
| `finalScreenshot` | String | Nullable | Private R2 object key (`proofs/...`) |
| `appliedAt` | DateTime | Not Null, @default(now()) | Submission timestamp |

#### 3. `TwoFactorChallenge` (Centralized Multi-User 2FA Queue)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | String | PK, @default(uuid) | Unique 2FA challenge ID |
| `userId` | String | FK -> User.id | Candidate owner ID |
| `tabId` | String | Not Null | Local runner shelved tab identifier |
| `company` | String | Not Null | Target employer name |
| `jobTitle` | String | Not Null | Position title |
| `screenshotKey` | String | Nullable | Private R2 object key for prompt screenshot |
| `code` | String | Nullable | User-submitted PIN from Telegram webhook |
| `status` | String | Not Null, @default("PENDING") | `'PENDING'`, `'ANSWERED'`, `'CONSUMED'`, `'EXPIRED'` |
| `expiresAt` | DateTime | Not Null | Strict 10-minute expiration timestamp |
| `createdAt` | DateTime | Not Null, @default(now()) | Challenge creation timestamp |

#### 4. `ViewedJob` (Synchronized Candidate Browsing History)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | String | PK, @default(uuid) | Unique view record ID |
| `userId` | String | FK -> User.id | Candidate owner ID |
| `jobId` | String | FK -> Job.job_id | Viewed listing ID |
| `viewedAt` | DateTime | Not Null, @default(now()) | Updated on repeated visits |
*Unique Constraint*: `@@unique([userId, jobId])`

---

## 6. API Routes & Backend Functions

### 6.1 Route Specification Matrix

| Method | Path | Summary / Responsibility | Auth Required | Expected Request Body | Response Structure |
|---|---|---|---|---|---|
| `GET/POST` | `/api/user/profile` | Fetches or updates candidate profile, email lock, and SHA-256 fingerprint | Session (`401`) | `{ name, phone, linkedin, applicationEmail, resumeUrl }` | `{ user: UserProfileObject }` |
| `POST` | `/api/user/runner-key` | Issues a fresh `RUNNER_API_KEY` and persists its SHA-256 hash | Session (`401`) | None | `{ runnerApiKey, maskedHint }` |
| `GET/POST` | `/api/user/views` | Lists recently viewed jobs or upserts a `ViewedJob` record | Session (`401`) | `{ jobId }` | `{ views }` or `{ view }` |
| `GET/POST` | `/api/user/applications` | Fetches history/quota or creates/updates record under `SELECT ... FOR UPDATE` lock | Session or `RUNNER_API_KEY` | `{ company, title, url, status, source, preSubmitScreenshot, ... }` | `201 { application }` or `429` |
| `GET` | `/api/user/applications/[id]/proofs` | Issues 300s presigned R2 GET URLs for owner-verified screenshots | Session (`401`/`403`/`404`) | None | `{ preSubmitUrl, codeFilledUrl, finalUrl }` |
| `POST` | `/api/runner/uploads/presign` | Generates user-scoped presigned R2 PUT upload URLs for PNG proofs | `RUNNER_API_KEY` | `{ stage, contentType }` | `{ uploadUrl, objectKey }` |
| `POST` | `/api/runner/2fa` | Registers a 2FA challenge and dispatches central Telegram prompt | `RUNNER_API_KEY` | `{ tabId, company, jobTitle, screenshotKey }` | `{ challengeId, expiresAt }` |
| `GET/POST` | `/api/runner/2fa/[id]` | Atomically consumes `'ANSWERED'` code (`CONSUMED`) or resolves manually | `RUNNER_API_KEY` | `{ code }` on POST | `{ status, code }` |
| `POST` | `/api/runner/sync` | Syncs runner heartbeat, active config, quota, and queued applications | `RUNNER_API_KEY` | `{ runnerStatus }` | `{ success, user, quota, preferences, targetCompanies, queuedJobs }` |
| `GET/DELETE` | `/api/telegram/link` | Generates 15-minute pairing deep link or unlinks `telegramChatId` | Session (`401`) | None | `{ isLinked, token, deepLink }` |
| `POST` | `/api/telegram/webhook` | Central Telegram webhook validating secret header, `/start`, and 2FA codes | `TELEGRAM_WEBHOOK_SECRET` | Telegram Update payload | `{ ok: true, action }` |
| `POST` | `/api/telegram/verify` | Internal token verification binding Telegram chat to user | `TELEGRAM_WEBHOOK_SECRET` | `{ token, chatId }` | `{ success, userName }` |
| `POST` | `/api/chat` | Context-grounded job Q&A via `@google/genai` and HF Router fallback | Public / Job Context | `{ messages, jobContext }` | `{ content: string, provider: 'gemini' \| 'huggingface' }` |

---

## 7. Security Hardening & Next-Phase Enhancements

### 7.1 Completed Production Hardening (v3.0)
- **Strict Session & Runner Key Isolation**: Replaced all unauthenticated query parameters and personal fallback defaults with `requireSessionUser` session checks and SHA-256 hashed `RUNNER_API_KEY` tokens. All `/api/user/*` and `/api/runner/*` routes are strictly scoped to the authenticated owner.
- **Centralized Webhook Telegram Architecture**: Eliminated local Telegraf polling and `TELEGRAM_BOT_TOKEN` from `auto-applier-ai`, preventing `409 Conflict` across concurrent users and validating all webhook updates with `TELEGRAM_WEBHOOK_SECRET`.
- **Private Cloudflare R2 Proof Pipeline**: Runner screenshots upload via presigned PUT URLs to private user-prefixed R2 keys (`proofs/<userId>/...`) and delete temporary local PNGs unless `KEEP_LOCAL_SCREENSHOTS=true`.
- **Atomic Quota & Lockfile Integrity**: Eliminated daily quota TOCTOU races with PostgreSQL `SELECT ... FOR UPDATE` row locks (`AUTO` submissions capped at `15/day`) and replaced non-atomic lockfile creation with `O_EXCL ('wx')` PID-aware self-healing in `lockManager.js`.
- **Upgraded AI & Brand Imagery**: Migrated both repositories to `@google/genai`, OpenAI-compatible HuggingFace Inference Router (`https://router.huggingface.co/v1/chat/completions`), and Logo.dev with deterministic monogram fallback.

### 7.2 Remaining Optional Enhancements
1. **Live Forex Rate Synchronization**: Replace static currency conversion constants in `src/lib/ingestion/shared.ts` with a cached daily feed from an open forex API.
2. **Multimodal Native PDF Resume Extraction**: Upgrade candidate resume extraction with native server-side PDF text extraction or multimodal LLM parsing.

---
*End of Complete Architecture & Product Specification Document.*
