import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const alt = 'Global Careers: global and startup tech jobs';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default async function OpenGraphImage() {
  const logoBytes = await readFile(join(process.cwd(), 'public', 'brand-mark.png'));
  const logoDataUri = `data:image/png;base64,${logoBytes.toString('base64')}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'linear-gradient(135deg, #0f172a 0%, #0c4a6e 60%, #0284c7 100%)',
          color: '#ffffff',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
          <div
            style={{
              width: '88px',
              height: '88px',
              borderRadius: '22px',
              background: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '8px',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoDataUri} alt="Global Careers" width={72} height={72} />
          </div>
          <div style={{ display: 'flex', fontSize: '42px', fontWeight: 800, letterSpacing: '-0.02em' }}>
            <span>Global</span>
            <span style={{ color: '#38bdf8' }}>Careers</span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div style={{ fontSize: '56px', fontWeight: 800, lineHeight: 1.12, maxWidth: '980px' }}>
            Global &amp; startup tech jobs, with pay in your currency
          </div>
          <div style={{ fontSize: '26px', color: '#bae6fd', lineHeight: 1.35 }}>
            Graduate and visa filters • Telegram job alerts • AI resume help
          </div>
        </div>

        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
          {['Remote', 'Graduate / Fresher', 'Startups', 'Internships'].map(tag => (
            <div
              key={tag}
              style={{
                background: 'rgba(255, 255, 255, 0.14)',
                border: '1px solid rgba(186, 230, 253, 0.35)',
                borderRadius: '999px',
                padding: '10px 22px',
                fontSize: '21px',
                fontWeight: 600,
                color: '#f0f9ff',
              }}
            >
              {tag}
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
