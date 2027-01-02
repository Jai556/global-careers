import { notFound } from 'next/navigation';
import { PICTURE_SIZES, renderJobPicture } from '@/lib/jobPicture';
import { prisma } from '@/lib/prisma';

export const alt = 'Job title, company, location and pay';
export const size = PICTURE_SIZES.wide;
export const contentType = 'image/png';

export default async function JobPreviewImage({ params }: { params: Promise<{ job_id: string }> }) {
  const job = await prisma.job.findUnique({ where: { job_id: (await params).job_id } });
  if (!job) notFound();
  return renderJobPicture(job, 'wide');
}
