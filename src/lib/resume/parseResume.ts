import { PDFDocument } from 'pdf-lib';
import { PDFParse } from 'pdf-parse';

export interface ParsedResumeResult {
  name: string | null;
  email: string | null;
  phone: string | null;
  github: string | null;
  linkedin: string | null;
  skills: string[];
  extractedLinks: string[];
  rawText: string;
}

const COMMON_SKILLS = [
  'Python', 'JavaScript', 'TypeScript', 'React', 'Next.js', 'Node.js',
  'PostgreSQL', 'SQL', 'MongoDB', 'Docker', 'Kubernetes', 'AWS', 'GCP',
  'Git', 'GitHub', 'REST API', 'GraphQL', 'Tailwind', 'Java', 'C++', 'C#'
];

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
          const annot = annots.lookup(i) as any;
          if (!annot) continue;

          const action = annot.get?.('A') || annot.dict?.get?.('A');
          const uriAction = action?.get?.('URI') || action?.dict?.get?.('URI');

          if (uriAction) {
            const uriValue = uriAction.value || uriAction.toString();
            if (uriValue && typeof uriValue === 'string') {
              const cleanUri = uriValue.replace(/^\(|\)$/g, '').trim();
              if (cleanUri.startsWith('http://') || cleanUri.startsWith('https://')) {
                links.push(cleanUri);
              }
            }
          }
        } catch {
          // Skip corrupted annotation object
        }
      }
    }
  } catch (err: any) {
    console.warn('[PDF Hyperlink Extractor Warning]:', err.message);
  }

  return Array.from(new Set(links));
}

/**
 * Extracts full plaintext from PDF document using PDFParse.
 */
export async function extractTextFromPDF(pdfBuffer: Buffer): Promise<string> {
  try {
    const uint8 = new Uint8Array(pdfBuffer);
    const parser = new PDFParse(uint8);
    const result = await parser.getText();
    return typeof result?.text === 'string' ? result.text : '';
  } catch (err: any) {
    console.warn('[PDF Text Extractor Warning]:', err.message);
    return '';
  }
}

/**
 * Parses full resume document: extracts text, metadata, and deep hyperlinks.
 */
export async function parseResumeBuffer(pdfBuffer: Buffer): Promise<ParsedResumeResult> {
  const [links, rawText] = await Promise.all([
    extractHyperlinksFromPDF(pdfBuffer),
    extractTextFromPDF(pdfBuffer)
  ]);

  // Extract GitHub link
  const githubLink =
    links.find(l => /github\.com\/[a-zA-Z0-9_-]+/i.test(l)) ||
    rawText.match(/https?:\/\/(www\.)?github\.com\/[a-zA-Z0-9_-]+/i)?.[0] ||
    null;

  // Extract LinkedIn link
  const linkedinLink =
    links.find(l => /linkedin\.com\/in\/[a-zA-Z0-9_-]+/i.test(l)) ||
    rawText.match(/https?:\/\/(www\.)?linkedin\.com\/in\/[a-zA-Z0-9_-]+/i)?.[0] ||
    null;

  // Extract Email
  const email =
    rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/i)?.[0] ||
    null;

  // Extract Phone Number (Standard formats)
  const phone =
    rawText.match(/(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/)?.[0] ||
    null;

  // Extract candidate name from first non-empty line
  const lines = rawText.split('\n').map(l => l.trim()).filter(Boolean);
  let name: string | null = null;
  if (lines.length > 0) {
    const firstLine = lines[0];
    if (firstLine.length < 50 && !firstLine.includes('@') && !firstLine.includes('http')) {
      name = firstLine;
    }
  }

  // Detect technical skills (properly escaping metacharacters like C++ and C#)
  const lowerText = rawText.toLowerCase();
  const matchedSkills = COMMON_SKILLS.filter(skill => {
    const escaped = skill.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, 'i');
    return regex.test(lowerText);
  });

  return {
    name,
    email,
    phone,
    github: githubLink,
    linkedin: linkedinLink,
    skills: matchedSkills,
    extractedLinks: links,
    rawText
  };
}
