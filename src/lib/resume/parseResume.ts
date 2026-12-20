import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib';
import type { PDFParse as PDFParseClass } from 'pdf-parse';
import { getErrorMessage } from '@/lib/errorMessage';

function ensurePdfJsPolyfills() {
  const g = globalThis as Record<string, unknown>;

  if (typeof g.DOMMatrix === 'undefined') {
    class DOMMatrixPolyfill {
      a: number;
      b: number;
      c: number;
      d: number;
      e: number;
      f: number;

      constructor(init?: number[] | string | { a?: number; b?: number; c?: number; d?: number; e?: number; f?: number }) {
        this.a = 1;
        this.b = 0;
        this.c = 0;
        this.d = 1;
        this.e = 0;
        this.f = 0;

        if (Array.isArray(init)) {
          if (init.length === 6) {
            [this.a, this.b, this.c, this.d, this.e, this.f] = init;
          } else if (init.length === 16) {
            this.a = init[0] ?? 1;
            this.b = init[1] ?? 0;
            this.c = init[4] ?? 0;
            this.d = init[5] ?? 1;
            this.e = init[12] ?? 0;
            this.f = init[13] ?? 0;
          }
        } else if (init && typeof init === 'object') {
          this.a = init.a ?? 1;
          this.b = init.b ?? 0;
          this.c = init.c ?? 0;
          this.d = init.d ?? 1;
          this.e = init.e ?? 0;
          this.f = init.f ?? 0;
        }
      }

      get m11() { return this.a; }
      get m12() { return this.b; }
      get m21() { return this.c; }
      get m22() { return this.d; }
      get m41() { return this.e; }
      get m42() { return this.f; }
      get is2D() { return true; }
      get isIdentity() {
        return this.a === 1 && this.b === 0 && this.c === 0 && this.d === 1 && this.e === 0 && this.f === 0;
      }

      static fromMatrix(other?: DOMMatrixPolyfill) {
        return new DOMMatrixPolyfill(other);
      }

      multiply(other: DOMMatrixPolyfill) {
        return new DOMMatrixPolyfill([
          this.a * other.a + this.c * other.b,
          this.b * other.a + this.d * other.b,
          this.a * other.c + this.c * other.d,
          this.b * other.c + this.d * other.d,
          this.a * other.e + this.c * other.f + this.e,
          this.b * other.e + this.d * other.f + this.f,
        ]);
      }

      multiplySelf(other: DOMMatrixPolyfill) {
        const res = this.multiply(other);
        this.a = res.a; this.b = res.b; this.c = res.c;
        this.d = res.d; this.e = res.e; this.f = res.f;
        return this;
      }

      preMultiplySelf(other: DOMMatrixPolyfill) {
        const res = new DOMMatrixPolyfill(other).multiply(this);
        this.a = res.a; this.b = res.b; this.c = res.c;
        this.d = res.d; this.e = res.e; this.f = res.f;
        return this;
      }

      translate(tx = 0, ty = 0) {
        return this.multiply(new DOMMatrixPolyfill([1, 0, 0, 1, tx, ty]));
      }

      translateSelf(tx = 0, ty = 0) {
        return this.multiplySelf(new DOMMatrixPolyfill([1, 0, 0, 1, tx, ty]));
      }

      scale(sx = 1, sy = sx) {
        return this.multiply(new DOMMatrixPolyfill([sx, 0, 0, sy, 0, 0]));
      }

      scaleSelf(sx = 1, sy = sx) {
        return this.multiplySelf(new DOMMatrixPolyfill([sx, 0, 0, sy, 0, 0]));
      }

      invertSelf() {
        const det = this.a * this.d - this.b * this.c;
        if (!det) {
          this.a = NaN; this.b = NaN; this.c = NaN; this.d = NaN; this.e = NaN; this.f = NaN;
          return this;
        }
        const a = this.d / det;
        const b = -this.b / det;
        const c = -this.c / det;
        const d = this.a / det;
        const e = (this.c * this.f - this.d * this.e) / det;
        const f = (this.b * this.e - this.a * this.f) / det;
        this.a = a; this.b = b; this.c = c; this.d = d; this.e = e; this.f = f;
        return this;
      }

      inverse() {
        return new DOMMatrixPolyfill(this).invertSelf();
      }

      transformPoint(point?: { x?: number; y?: number; z?: number; w?: number }) {
        const x = point?.x ?? 0;
        const y = point?.y ?? 0;
        return {
          x: this.a * x + this.c * y + this.e,
          y: this.b * x + this.d * y + this.f,
          z: point?.z ?? 0,
          w: point?.w ?? 1,
        };
      }
    }
    g.DOMMatrix = DOMMatrixPolyfill;
  }

  if (typeof g.ImageData === 'undefined') {
    class ImageDataPolyfill {
      data: Uint8ClampedArray;
      width: number;
      height: number;
      colorSpace = 'srgb';

      constructor(dataOrWidth: Uint8ClampedArray | number, widthOrHeight: number, height?: number) {
        if (typeof dataOrWidth === 'number') {
          this.width = dataOrWidth;
          this.height = widthOrHeight;
          this.data = new Uint8ClampedArray(this.width * this.height * 4);
        } else {
          this.data = dataOrWidth;
          this.width = widthOrHeight;
          this.height = height ?? Math.floor(dataOrWidth.length / (widthOrHeight * 4));
        }
      }
    }
    g.ImageData = ImageDataPolyfill;
  }

  if (typeof g.Path2D === 'undefined') {
    class Path2DPolyfill {
      addPath() {}
      closePath() {}
      moveTo() {}
      lineTo() {}
      bezierCurveTo() {}
      quadraticCurveTo() {}
      arc() {}
      arcTo() {}
      ellipse() {}
      rect() {}
      roundRect() {}
    }
    g.Path2D = Path2DPolyfill;
  }
}

export interface ParsedResumeResult {
  name: string | null;
  email: string | null;
  phone: string | null;
  github: string | null;
  linkedin: string | null;
  skills: string[];
  extractedLinks: string[];
  suggestedRoles: string[];
  suggestedCities: string[];
  suggestedWorkModes: Array<'remote' | 'onsite' | 'hybrid'>;
  experienceLevel: 'intern' | 'graduate' | 'entry' | 'mid' | 'senior';
  rawText: string;
}

const COMMON_SKILLS = [
  'Python', 'JavaScript', 'TypeScript', 'React', 'Next.js', 'Node.js', 'Angular', 'Vue',
  'Express', 'NestJS', 'FastAPI', 'Django', 'Flask', 'Spring Boot', 'Java', 'Go', 'Rust',
  'C++', 'C#', '.NET', 'Ruby', 'Rails', 'PHP', 'Laravel', 'Swift', 'Kotlin', 'Flutter',
  'React Native', 'PostgreSQL', 'MySQL', 'SQL', 'MongoDB', 'Redis', 'Elasticsearch',
  'Kafka', 'RabbitMQ', 'Docker', 'Kubernetes', 'Terraform', 'AWS', 'GCP', 'Azure',
  'Linux', 'CI/CD', 'Git', 'GitHub', 'REST API', 'GraphQL', 'Microservices', 'System Design',
  'Machine Learning', 'Deep Learning', 'PyTorch', 'TensorFlow', 'NLP', 'LLM', 'LangChain',
  'Data Science', 'Pandas', 'NumPy', 'Spark', 'Airflow', 'Tableau', 'Power BI',
  'Tailwind', 'HTML', 'CSS', 'Figma', 'Playwright', 'Selenium', 'Jest', 'Vitest'
];

const KNOWN_CITIES = [
  'Bengaluru', 'Bangalore', 'Hyderabad', 'Pune', 'Mumbai', 'Chennai', 'Delhi', 'Noida',
  'Gurgaon', 'Gurugram', 'Kolkata', 'Ahmedabad', 'San Francisco', 'New York', 'Seattle',
  'Austin', 'Boston', 'Los Angeles', 'Chicago', 'London', 'Berlin', 'Munich', 'Amsterdam',
  'Singapore', 'Toronto', 'Vancouver', 'Tokyo', 'Sydney', 'Melbourne', 'Dubai', 'Remote'
];

function normalizePhoneMatch(text: string): string | null {
  const candidates = text.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?){2,4}\d{3,5}/g) || [];
  for (const raw of candidates) {
    const clean = raw.trim();
    const digits = clean.replace(/\D/g, '');
    // Reject dates/years/ZIP ranges; accept realistic phone numbers (10-15 digits)
    if (digits.length >= 10 && digits.length <= 15 && !/^(19|20)\d{2}/.test(digits)) {
      return clean;
    }
  }
  return null;
}

function normalizeUrlMatch(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/[),.;]+$/, '');
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed.replace(/^\/+/, '')}`;
}

export function inferExperienceLevelFromText(rawText: string): 'intern' | 'graduate' | 'entry' | 'mid' | 'senior' {
  const lower = rawText.toLowerCase();

  let maxYears = 0;
  const yearMatches = Array.from(lower.matchAll(/(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp)?/g));
  for (const m of yearMatches) {
    const num = parseFloat(m[1]);
    if (Number.isFinite(num) && num < 40 && num > maxYears) {
      maxYears = num;
    }
  }

  if (maxYears >= 5 || /\b(staff|principal|lead engineer|senior engineer|senior developer|engineering manager|architect)\b/i.test(lower)) {
    return 'senior';
  }
  if (maxYears >= 2) {
    return 'mid';
  }
  if (
    maxYears === 0 &&
    /\b(intern|internship|undergraduate|student|pursuing|graduating\s+202[6-9]|202[6-9]\s+batch)\b/i.test(lower) &&
    !/\bfull[- ]?time\s+(software|backend|frontend|full[- ]?stack)/i.test(lower)
  ) {
    return 'intern';
  }
  if (
    maxYears <= 1 &&
    /\b(new grad|recent graduate|graduate engineer|graduate developer|fresher|campus hire|b\.tech|b\.e\.|bachelor|master|mca|m\.tech)\b/i.test(lower)
  ) {
    return 'graduate';
  }
  return 'entry';
}

export function inferRolesFromResume(rawText: string, skills: string[]): string[] {
  const lower = rawText.toLowerCase();
  const skillSet = new Set(skills.map(s => s.toLowerCase()));
  const roles: string[] = [];

  const hasFrontend = ['react', 'next.js', 'angular', 'vue', 'tailwind', 'html', 'css'].some(s => skillSet.has(s)) || /\bfront[- ]?end\b/.test(lower);
  const hasBackend = ['node.js', 'express', 'nestjs', 'django', 'fastapi', 'flask', 'spring boot', 'java', 'go', 'postgresql', 'sql', 'mongodb', 'microservices'].some(s => skillSet.has(s)) || /\bback[- ]?end\b/.test(lower);
  const hasML = ['machine learning', 'deep learning', 'pytorch', 'tensorflow', 'nlp', 'llm', 'langchain', 'data science'].some(s => skillSet.has(s)) || /\b(ai|machine learning|data scientist)\b/.test(lower);
  const hasDevOps = ['docker', 'kubernetes', 'terraform', 'aws', 'gcp', 'azure', 'ci/cd'].some(s => skillSet.has(s)) && /\b(devops|sre|cloud|platform|infrastructure)\b/.test(lower);
  const hasMobile = ['react native', 'flutter', 'swift', 'kotlin'].some(s => skillSet.has(s)) || /\b(android|ios|mobile developer)\b/.test(lower);
  const hasData = ['pandas', 'numpy', 'spark', 'airflow', 'tableau', 'power bi', 'sql'].some(s => skillSet.has(s)) && /\b(data analyst|data engineer|analytics)\b/.test(lower);
  const hasPM = /\bproduct manager|product management\b/.test(lower);
  const hasDesign =
    ['figma', 'sketch', 'adobe xd'].some(s => skillSet.has(s)) ||
    /\b(ui\/ux|ux\/ui|product designer|ui designer|ux designer|user research|wireframing|design systems)\b/.test(lower);
  const hasQA = ['playwright', 'selenium', 'jest', 'vitest'].some(s => skillSet.has(s)) && /\b(qa|test engineer|sdet|automation engineer)\b/.test(lower);

  if (hasFrontend && hasBackend) {
    roles.push('Full Stack Developer', 'Software Engineer', 'Backend Developer', 'Frontend Developer');
  } else if (hasBackend) {
    roles.push('Backend Developer', 'Software Engineer', 'SDE');
  } else if (hasFrontend) {
    roles.push('Frontend Developer', 'React Developer', 'Software Engineer');
  }

  if (hasDesign) roles.push('Product Designer', 'UI/UX Designer');
  if (hasML) roles.push('AI / ML Engineer', 'Data Scientist');
  if (hasDevOps) roles.push('DevOps / Cloud Engineer', 'Site Reliability Engineer');
  if (hasMobile) roles.push('Mobile App Developer');
  if (hasData) roles.push('Data Engineer', 'Data Analyst');
  if (hasQA) roles.push('QA / SDET Engineer');
  if (hasPM) roles.push('Product Manager');

  if (roles.length === 0) {
    roles.push('Software Engineer', 'SDE', 'Backend Developer');
  }

  return Array.from(new Set(roles)).slice(0, 5);
}

/**
 * Extracts embedded clickable hyperlinks from PDF annotations (/Annots -> /URI).
 * This captures links from Canva, Word, and Google Docs PDFs where the text
 * is just "GitHub" or "Portfolio" and the real URL is in the annotation stream.
 */
export async function extractHyperlinksFromPDF(pdfBuffer: Buffer): Promise<string[]> {
  const links: string[] = [];
  try {
    const pdfDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    const pages = pdfDoc.getPages();

    for (const page of pages) {
      const annots = page.node.Annots();
      if (!annots) continue;

      for (let i = 0; i < annots.size(); i++) {
        try {
          const annot = annots.lookup(i);
          if (!(annot instanceof PDFDict)) continue;
          const action = annot.lookup(PDFName.of('A'));
          if (!(action instanceof PDFDict)) continue;
          const uri = action.lookup(PDFName.of('URI'));
          if (uri instanceof PDFString || uri instanceof PDFHexString) {
            const url = uri.decodeText().trim();
            if (url.startsWith('http://') || url.startsWith('https://')) links.push(url);
          }
        } catch {
          // Skip corrupted annotation object
        }
      }
    }
  } catch (err) {
    console.warn('[PDF Hyperlink Extractor Warning]:', getErrorMessage(err));
  }

  return Array.from(new Set(links));
}

/**
 * Extracts full plaintext from PDF document using PDFParse.
 */
export async function extractTextFromPDF(pdfBuffer: Buffer): Promise<string> {
  let parser: PDFParseClass | null = null;
  try {
    ensurePdfJsPolyfills();
    const { PDFParse } = await import('pdf-parse');
    const uint8 = new Uint8Array(pdfBuffer);
    parser = new PDFParse(uint8);
    const result = await parser.getText();
    return typeof result?.text === 'string' ? result.text : '';
  } catch (err) {
    console.warn('[PDF Text Extractor Warning]:', getErrorMessage(err) || String(err));
    return '';
  } finally {
    await parser?.destroy?.().catch(() => {});
  }
}

/**
 * Parses full resume document: extracts text, metadata, deep hyperlinks,
 * candidate experience level, cities, and suggested roles/work modes.
 */
export async function parseResumeBuffer(pdfBuffer: Buffer): Promise<ParsedResumeResult> {
  const [links, rawText] = await Promise.all([
    extractHyperlinksFromPDF(pdfBuffer),
    extractTextFromPDF(pdfBuffer)
  ]);

  const githubLink = normalizeUrlMatch(
    links.find(l => /github\.com\/[a-zA-Z0-9._-]+/i.test(l)) ||
      rawText.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[a-zA-Z0-9._-]+/i)?.[0] ||
      null
  );

  const linkedinLink = normalizeUrlMatch(
    links.find(l => /linkedin\.com\/in\/[a-zA-Z0-9._-]+/i.test(l)) ||
      rawText.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9._-]+/i)?.[0] ||
      null
  );

  const email =
    rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/i)?.[0] ||
    null;

  const phone = normalizePhoneMatch(rawText);

  const lines = rawText.split('\n').map(l => l.trim()).filter(Boolean);
  let name: string | null = null;
  if (lines.length > 0) {
    const firstLine = lines[0];
    if (firstLine.length < 55 && !firstLine.includes('@') && !firstLine.includes('http')) {
      name = firstLine.replace(/[|•]/g, ' ').replace(/\s+/g, ' ').trim();
    }
  }

  const lowerText = rawText.toLowerCase();
  const matchedSkills = COMMON_SKILLS.filter(skill => {
    const escaped = skill.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, 'i');
    return regex.test(lowerText);
  });

  const suggestedCities = KNOWN_CITIES.filter(city => {
    if (city === 'Remote') return false;
    const regex = new RegExp(`\\b${city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    return regex.test(rawText);
  }).slice(0, 5);

  const suggestedWorkModes: Array<'remote' | 'onsite' | 'hybrid'> = ['remote', 'onsite', 'hybrid'];
  const experienceLevel = inferExperienceLevelFromText(rawText);
  const suggestedRoles = inferRolesFromResume(rawText, matchedSkills);

  return {
    name,
    email,
    phone,
    github: githubLink,
    linkedin: linkedinLink,
    skills: matchedSkills,
    extractedLinks: links,
    suggestedRoles,
    suggestedCities,
    suggestedWorkModes,
    experienceLevel,
    rawText
  };
}
