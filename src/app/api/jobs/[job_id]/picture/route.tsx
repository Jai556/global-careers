import { FALLBACK_RATES_TO_INR, isValidDisplayCurrency } from '@/lib/currency';
import { getExchangeRatesToInr } from '@/lib/ingestion/forex';
import { renderJobPicture } from '@/lib/jobPicture';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ job_id: string }> }) {
  const { job_id } = await params;
  const currency = new URL(request.url).searchParams.get('currency');
  const [job, rates] = await Promise.all([
    prisma.job.findUnique({
      where: { job_id },
      select: {
        job_title: true, company_name: true, city: true, country: true, location: true, locationTextOriginal: true, remote_status: true,
        salary_disclosed: true, salary_min: true, salary_max: true, salary_currency: true, salary_period: true, salary_inr_min: true, salary_inr_max: true
      }
    }),
    getExchangeRatesToInr().catch(() => null)
  ]);
  if (!job) return Response.json({ error: 'Job not found' }, { status: 404 });
  return renderJobPicture(job, 'story', {
    currency: isValidDisplayCurrency(currency) ? currency : 'ORIGINAL',
    ratesToInr: rates?.rates ?? FALLBACK_RATES_TO_INR,
    headers: { 'Cache-Control': 'public, max-age=300, s-maxage=3600' }
  });
}
