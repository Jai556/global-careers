# Global Careers

Global Careers combines tech job discovery, company tracking, resume readiness, and Telegram alerts. The web app uses Next.js, Prisma, PostgreSQL, and Google OAuth.

## Local preview

Use Node.js 22 and PostgreSQL. Install Python 3 for the full test suite, which includes a documentation regression test.

1. Run `npm ci`.
2. Copy `.env.example` to `.env.local` and configure a development database. Set `DATABASE_URL` in your shell or in Prisma's `.env` for migration commands. Add `AUTH_SECRET` and Google OAuth credentials to test sign-in.
3. Run `npm run db:deploy` against the development database. Start the app with `npm run dev` and open [localhost:3000](http://localhost:3000).
4. For a production-mode preview with staging data, run `npm run build` followed by `npm start`.

The home, jobs, and companies pages read the listings database. Use the admin dashboard or the authenticated scheduled endpoints to populate it. Search shows 24 results per page and separates annual INR salary from monthly internship stipends.

## Production release

1. Confirm the canonical domain. Set `NEXT_PUBLIC_SITE_URL` and `APP_BASE_URL` to it and update the Google OAuth callback and Telegram webhook configuration. The environment example lists the supported integrations.
2. Rehearse against a fresh staging database and a clone of the existing production schema. For a fresh database, run `npm run db:deploy`. For an existing installation with no Prisma migration history, compare it to `20261217000000_baseline` and confirm the schema matches before recording that baseline with `npx prisma migrate resolve --applied 20261217000000_baseline`. Then run `npm run db:deploy`. Use a direct database connection for migrations and verify a backup before the production run. Reconcile any schema differences or existing migration history before resolving the baseline.
3. Deploy after the additive migration. Verify Google sign-in, search, company pagination, saving a listing, and a closed listing. Set `APP_BASE_URL` and `CRON_SECRET` in GitHub Actions. Vercel runs general ingestion at 03:00 UTC. The workflow adds three general runs, polls startup boards hourly, and processes Telegram alerts twice per hour.
4. Check source health under **Dashboard → Sync**. Check failed workflow runs and validate Telegram with a staging bot. Telegram delivery is retried on network failure. A timeout after Telegram accepts a message can cause a duplicate.

Keep the additive database migration in place if rolling back the application.

## Tests

Run `npm run test:unit` for database-independent checks. For the full suite, apply migrations to a disposable PostgreSQL database and explicitly set `TEST_DATABASE_URL` to it before running `npm test`. CI provisions that database for each run. Tests create and delete fixtures.

Run `npm run typecheck` and `npm run build` for the release checks. `npm run lint` reports repository lint findings.
