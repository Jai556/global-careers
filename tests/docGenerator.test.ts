import { describe, it, expect } from 'vitest';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const BUILD_SCRIPT_DIR = path.resolve(
  'C:/Users/PRAVEEN/.gemini/antigravity/brain/6ec4bd05-489b-4ec0-89ea-fadfcfc11d33/scratch'
);

describe('FIX 8: Markdown Documentation Generator Table & Emphasis Regression Tests', () => {
  it('preserves escaped pipes, backtick pipes, and wildcards inside code spans', () => {
    const sampleMd = [
      '# Sample Regression Doc',
      '',
      'Endpoints under `/api/user/*` and `/api/runner/*` require authentication.',
      '',
      '| Method | Route | Response Shape |',
      '|---|---|---|',
      "| `POST` | `/api/chat` | `{ content: string, provider: 'gemini' \\| 'huggingface' }` |",
      "| `POST` | `/api/user/*` | `{ union: 'a' | 'b' }` |"
    ].join('\n');

    const pyCode = [
      'import json, sys',
      `sys.path.insert(0, ${JSON.stringify(BUILD_SCRIPT_DIR)})`,
      'import build_overview_docs',
      'md = sys.stdin.read()',
      'html_doc, _css, body_html = build_overview_docs.generate_html_content(md)',
      'print(body_html)'
    ].join('\n');

    const renderedBody = execFileSync('python', ['-c', pyCode], {
      input: sampleMd,
      encoding: 'utf8'
    });

    // Wildcards inside inline code must never produce stray <i> tags
    expect(renderedBody).not.toContain('<i>');
    expect(renderedBody).not.toContain('</i>');
    expect(renderedBody).toContain('<code>/api/user/*</code>');
    expect(renderedBody).toContain('<code>/api/runner/*</code>');

    // Both table data rows must have strictly 3 <td> cells (neither pipe split the 3rd column)
    const rowMatches = renderedBody.match(/<tr><td>[\s\S]*?<\/tr>/g) || [];
    expect(rowMatches.length).toBe(2);
    for (const rowHtml of rowMatches) {
      const tdCount = (rowHtml.match(/<td>/g) || []).length;
      expect(tdCount).toBe(3);
    }
    expect(renderedBody).toContain("provider: 'gemini' | 'huggingface'");
    expect(renderedBody).toContain("union: 'a' | 'b'");
  });

  it('produces clean app_complete_overview.html with no broken <i> inside inline <code>', () => {
    const htmlPath = path.resolve(process.cwd(), 'app_complete_overview.html');
    const html = fs.readFileSync(htmlPath, 'utf8');

    // Every table row should have consistent cell counts inside its parent <table>
    const tableBlocks = html.match(/<table>[\s\S]*?<\/table>/g) || [];
    expect(tableBlocks.length).toBeGreaterThanOrEqual(4);

    for (const table of tableBlocks) {
      const rows = table.match(/<tr>[\s\S]*?<\/tr>/g) || [];
      expect(rows.length).toBeGreaterThan(1);
      const headerRow = rows[0] ?? '';
      const headerCols = (headerRow.match(/<th>/g) || []).length;
      for (const dataRow of rows.slice(1)) {
        const dataCols = (dataRow.match(/<td>/g) || []).length;
        expect(dataCols).toBe(headerCols);
      }
    }

    // No <code> element may contain stray <i> or </i> tags from wildcard patterns
    const codeTags = html.match(/<code>[\s\S]*?<\/code>/g) || [];
    for (const codeTag of codeTags) {
      expect(codeTag).not.toContain('<i>');
      expect(codeTag).not.toContain('</i>');
    }
  });
});
