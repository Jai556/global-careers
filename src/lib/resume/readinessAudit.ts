export interface ReadinessCheckItem {
  id: string;
  label: string;
  passed: boolean;
  hint: string;
}

export interface ResumeReadinessReport {
  overallScore: number;
  gradeLabel: 'Excellent' | 'Competitive' | 'Developing' | 'Starter';
  breakdown: {
    profileScore: number;   // max 25
    atsScore: number;       // max 25
    skillMatchScore: number; // max 50
  };
  matchedSkills: string[];
  missingSkills: string[];
  checks: ReadinessCheckItem[];
  actionItems: string[];
  wordCount: number;
}

export interface ComputeReadinessInput {
  resumeText?: string | null;
  targetRoles?: string[];
  hasGithub?: boolean;
  hasLinkedin?: boolean;
  hasPhone?: boolean;
  hasEmail?: boolean;
  hasCampusProfile?: boolean;
}

const ROLE_SKILL_BENCHMARKS: Array<{
  pattern: RegExp;
  skills: string[];
}> = [
  {
    pattern: /\b(full[- ]?stack|web)\b/i,
    skills: ['TypeScript', 'React', 'Next.js', 'Node.js', 'PostgreSQL', 'REST API', 'Docker', 'Git']
  },
  {
    pattern: /\b(front[- ]?end|react|ui)\b/i,
    skills: ['TypeScript', 'JavaScript', 'React', 'Next.js', 'HTML', 'CSS', 'REST API', 'Git']
  },
  {
    pattern: /\b(back[- ]?end|server|api)\b/i,
    skills: ['Node.js', 'Python', 'Java', 'PostgreSQL', 'SQL', 'Redis', 'Docker', 'REST API', 'System Design']
  },
  {
    pattern: /\b(ai|ml|machine learning|llm|data scientist)\b/i,
    skills: ['Python', 'PyTorch', 'TensorFlow', 'SQL', 'Machine Learning', 'LLM', 'Docker', 'Git']
  },
  {
    pattern: /\b(data engineer|analytics|data analyst)\b/i,
    skills: ['Python', 'SQL', 'PostgreSQL', 'Spark', 'Airflow', 'Docker', 'AWS']
  },
  {
    pattern: /\b(devops|cloud|sre|platform)\b/i,
    skills: ['Docker', 'Kubernetes', 'Terraform', 'AWS', 'Linux', 'CI/CD', 'Python', 'Git']
  },
  {
    pattern: /\b(qa|sdet|test)\b/i,
    skills: ['Playwright', 'Selenium', 'TypeScript', 'Python', 'Jest', 'CI/CD', 'REST API']
  },
  {
    pattern: /\b(mobile|android|ios|flutter)\b/i,
    skills: ['React Native', 'Flutter', 'Kotlin', 'Swift', 'REST API', 'Git']
  }
];

const DEFAULT_BENCHMARK_SKILLS = [
  'TypeScript', 'Python', 'Java', 'React', 'Node.js', 'SQL', 'PostgreSQL', 'Git', 'Docker', 'REST API'
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractSkillsPresentInText(text: string, candidates: string[]): string[] {
  const lower = (text || '').toLowerCase();
  return candidates.filter(skill => {
    const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(skill.toLowerCase())}(?=$|[^a-z0-9])`, 'i');
    return rx.test(lower);
  });
}

function resolveBenchmarkSkillsForRoles(targetRoles: string[]): string[] {
  const collected: string[] = [];
  const seen = new Set<string>();

  for (const role of targetRoles) {
    for (const group of ROLE_SKILL_BENCHMARKS) {
      if (group.pattern.test(role)) {
        for (const sk of group.skills) {
          if (!seen.has(sk.toLowerCase())) {
            seen.add(sk.toLowerCase());
            collected.push(sk);
          }
        }
      }
    }
  }

  if (collected.length === 0) {
    return DEFAULT_BENCHMARK_SKILLS;
  }
  return collected.slice(0, 12);
}

/**
 * Pure deterministic Campus & Early-Career Resume Readiness scorer and skill-gap analyzer.
 */
export function computeResumeReadiness(input: ComputeReadinessInput): ResumeReadinessReport {
  const text = (input.resumeText || '').trim();
  const words = text ? text.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const lower = text.toLowerCase();

  // 1. Profile Completeness (max 25 pts)
  const hasEmail = Boolean(input.hasEmail || /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(text));
  const hasPhone = Boolean(input.hasPhone || /(?:\+?\d{1,3}[\s.-]?)?\d{10}/.test(text));
  const hasLinkedin = Boolean(input.hasLinkedin || /linkedin\.com\/in\//i.test(text));
  const hasGithub = Boolean(input.hasGithub || /github\.com\/[a-z0-9._-]+/i.test(text));
  const hasGoodLength = wordCount >= 120 && wordCount <= 1400;

  let profileScore = 0;
  if (hasEmail) profileScore += 5;
  if (hasPhone) profileScore += 5;
  if (hasLinkedin) profileScore += 5;
  if (hasGithub) profileScore += 5;
  if (hasGoodLength) profileScore += 5;

  // 2. ATS Structure & Impact (max 25 pts)
  const hasQuantifiedMetrics = /\b\d+(?:\.\d+)?%|\b\d+x\b|\b\d{2,}\+?\s*(?:users|requests|ms|latency|students|projects|repos)\b|\bcgpa\b|\bgpa\b/i.test(text);
  const sectionHits = ['experience', 'project', 'education', 'skill'].filter(sec =>
    new RegExp(`\\b${sec}s?\\b`, 'i').test(lower)
  ).length;
  const hasStructuredSections = sectionHits >= 3;
  const hasLiveLinks = /https?:\/\/|vercel\.app|netlify\.app|github\.io/i.test(lower);

  let atsScore = 0;
  if (hasQuantifiedMetrics) atsScore += 10;
  if (hasStructuredSections) atsScore += 10;
  else if (sectionHits >= 1) atsScore += 5;
  if (hasLiveLinks) atsScore += 5;

  // 3. Target Role Skill Coverage (max 50 pts)
  const targetRoles = Array.isArray(input.targetRoles) ? input.targetRoles : [];
  const benchmarkSkills = resolveBenchmarkSkillsForRoles(targetRoles);
  const matchedSkills = extractSkillsPresentInText(text, benchmarkSkills);
  const missingSkills = benchmarkSkills.filter(
    sk => !matchedSkills.some(m => m.toLowerCase() === sk.toLowerCase())
  );

  const ratio = benchmarkSkills.length > 0 ? matchedSkills.length / benchmarkSkills.length : 0;
  const skillMatchScore = text ? Math.min(50, Math.round(ratio * 50)) : 0;

  const overallScore = Math.min(100, Math.max(0, profileScore + atsScore + skillMatchScore));
  const gradeLabel: ResumeReadinessReport['gradeLabel'] =
    overallScore >= 80 ? 'Excellent' :
    overallScore >= 60 ? 'Competitive' :
    overallScore >= 35 ? 'Developing' : 'Starter';

  const checks: ReadinessCheckItem[] = [
    {
      id: 'github',
      label: 'GitHub Portfolio Link',
      passed: hasGithub,
      hint: hasGithub ? 'GitHub link detected.' : 'Add your GitHub URL with 2–3 pinned projects.'
    },
    {
      id: 'linkedin',
      label: 'LinkedIn Profile Link',
      passed: hasLinkedin,
      hint: hasLinkedin ? 'LinkedIn profile verified.' : 'Add your linkedin.com/in/ link for recruiters.'
    },
    {
      id: 'metrics',
      label: 'Quantified Impact / Metrics',
      passed: hasQuantifiedMetrics,
      hint: hasQuantifiedMetrics ? 'Measurable impact metrics found.' : 'Include numbers (%, latency reduction, user count, CGPA).'
    },
    {
      id: 'sections',
      label: 'Core Resume Sections',
      passed: hasStructuredSections,
      hint: hasStructuredSections ? 'Education, Skills & Projects sections present.' : 'Ensure clear Experience, Projects, Skills & Education headings.'
    },
    {
      id: 'length',
      label: 'ATS Word Count (120–1400 words)',
      passed: hasGoodLength,
      hint: wordCount === 0 ? 'Upload a readable text-based PDF resume.' : `Current word count: ${wordCount} words.`
    }
  ];

  const actionItems: string[] = [];
  if (!text) {
    actionItems.push('Upload your PDF resume to unlock personalized ATS readiness and role gap diagnostics.');
  } else {
    if (!hasGithub) actionItems.push('Add your GitHub URL in Profile & Resume so startups can review code.');
    if (!hasLinkedin) actionItems.push('Add your LinkedIn URL in Profile & Resume.');
    if (!hasQuantifiedMetrics) actionItems.push('Add 2+ quantified outcomes in bullet points (e.g., "Reduced API latency by 35%" or "Built for 500+ students").');
    if (!hasStructuredSections) actionItems.push('Include clear headings for Education, Projects, Experience, and Skills.');
    if (missingSkills.length > 0) {
      actionItems.push(`Close high-signal gaps for ${targetRoles[0] || 'target roles'}: add hands-on projects using ${missingSkills.slice(0, 4).join(', ')}.`);
    }
    if (actionItems.length === 0) {
      actionItems.push('Strong resume profile! Apply quickly to newly opened Graduate/Startup roles and track interviews in Applications.');
    }
  }

  return {
    overallScore,
    gradeLabel,
    breakdown: {
      profileScore,
      atsScore,
      skillMatchScore
    },
    matchedSkills,
    missingSkills: missingSkills.slice(0, 8),
    checks,
    actionItems: actionItems.slice(0, 4),
    wordCount
  };
}

export interface JobSkillGapResult {
  hasResume: boolean;
  matchPercent: number;
  matchedSkills: string[];
  missingSkills: string[];
}

/**
 * Computes skill gap between a single Job listing and a candidate's resume text.
 */
export function computeJobSkillGap(
  jobSkills: string[],
  jobDescription: string,
  resumeText?: string | null
): JobSkillGapResult {
  const resume = (resumeText || '').trim();
  if (!resume) {
    return { hasResume: false, matchPercent: 0, matchedSkills: [], missingSkills: [] };
  }

  const benchmarkFromDesc = extractSkillsPresentInText(
    jobDescription || '',
    [...DEFAULT_BENCHMARK_SKILLS, 'Kubernetes', 'AWS', 'Next.js', 'Redis', 'GraphQL', 'FastAPI', 'Go', 'PyTorch', 'C++']
  );

  const combinedRequired = Array.from(
    new Set(
      [...(jobSkills || []), ...benchmarkFromDesc]
        .map(s => s.trim())
        .filter(Boolean)
    )
  ).slice(0, 12);

  if (combinedRequired.length === 0) {
    return { hasResume: true, matchPercent: 75, matchedSkills: [], missingSkills: [] };
  }

  const matchedSkills = extractSkillsPresentInText(resume, combinedRequired);
  const missingSkills = combinedRequired.filter(
    req => !matchedSkills.some(m => m.toLowerCase() === req.toLowerCase())
  );
  const matchPercent = Math.round((matchedSkills.length / combinedRequired.length) * 100);

  return {
    hasResume: true,
    matchPercent,
    matchedSkills,
    missingSkills
  };
}
