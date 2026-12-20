import { PDFArray, PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib';
import { expect, it } from 'vitest';
import { extractHyperlinksFromPDF } from '@/lib/resume/parseResume';

it('extracts embedded HTTP links from PDF annotations and skips other schemes', async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  const urls = [
    PDFString.of('https://example.com/portfolio'),
    PDFHexString.fromText('https://example.com/profile'),
    PDFString.of('mailto:someone@example.com')
  ];
  const annotations = PDFArray.withContext(pdf.context);
  for (const url of urls) {
    const action = pdf.context.register(pdf.context.obj({ S: 'URI', URI: url }));
    annotations.push(pdf.context.register(pdf.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 100, 20], A: action
    })));
  }
  page.node.set(PDFName.of('Annots'), annotations);

  const links = await extractHyperlinksFromPDF(Buffer.from(await pdf.save()));

  expect(links).toEqual(['https://example.com/portfolio', 'https://example.com/profile']);
});
