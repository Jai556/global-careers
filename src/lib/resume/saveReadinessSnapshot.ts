import { prisma } from '@/lib/prisma';
import { computeResumeReadiness, type ResumeReadinessReport } from './readinessAudit';

/**
 * Recomputes and persists User.readinessScore and User.readinessReportJson from DB state.
 */
export async function refreshAndPersistUserReadiness(userId: string): Promise<ResumeReadinessReport | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { preferences: true }
  });
  if (!user) return null;

  const report = computeResumeReadiness({
    resumeText: user.resumeParsedText,
    targetRoles: user.preferences?.targetRoles || [],
    hasGithub: Boolean(user.github),
    hasLinkedin: Boolean(user.linkedin),
    hasPhone: Boolean(user.phone),
    hasEmail: Boolean(user.email || user.applicationEmail),
    hasCampusProfile: Boolean(user.collegeName || user.graduationYear || user.degreeBranch)
  });

  await prisma.user.update({
    where: { id: user.id },
    data: {
      readinessScore: report.overallScore,
      readinessReportJson: JSON.stringify(report)
    }
  });

  return report;
}
