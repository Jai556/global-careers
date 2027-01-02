import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { formatDisclosedCompensation } from '@/lib/compensation';
import type { DisplayCurrency } from '@/lib/currency';
import { formatDisplayLocation, type DisplayJobLocationInput } from '@/lib/jobDisplay';

type PictureJob = DisplayJobLocationInput & Parameters<typeof formatDisclosedCompensation>[0] & { job_title: string; company_name: string };

/** Story fills an Instagram story or WhatsApp status. Wide is the preview shown when someone pastes the link. */
export const PICTURE_SIZES = { story: { width: 1080, height: 1920 }, wide: { width: 1200, height: 630 } } as const;
export type PictureShape = keyof typeof PICTURE_SIZES;

const cut = (text: string, max: number) => (text.length <= max ? text : text.slice(0, max - 1).trimEnd() + '…');

export async function renderJobPicture(
  job: PictureJob,
  shape: PictureShape,
  { currency = 'ORIGINAL', ratesToInr, headers }: { currency?: DisplayCurrency; ratesToInr?: Record<string, number>; headers?: Record<string, string> } = {}
) {
  const logo = `data:image/png;base64,${(await readFile(join(process.cwd(), 'public', 'brand-mark.png'))).toString('base64')}`;
  const pay = formatDisclosedCompensation(job, currency, ratesToInr);
  const story = shape === 'story';
  const title = cut(job.job_title.trim(), story ? 110 : 90);
  const titleSize = story ? (title.length > 70 ? 78 : title.length > 36 ? 92 : 112) : title.length > 60 ? 50 : 62;
  const small = story ? 44 : 28;
  const place = cut(formatDisplayLocation(job), story ? 90 : 70);
  const remote = job.remote_status === 'remote' && !/remote/i.test(place);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
          // Instagram covers the top and bottom of a story with its own buttons.
          padding: story ? '270px 84px 300px' : '54px 68px',
          background: story
            ? 'linear-gradient(180deg, #050a1a 0%, #0a1d52 62%, #12378f 100%)'
            : 'linear-gradient(135deg, #050a1a 0%, #0a1d52 65%, #12378f 100%)',
          color: '#ffffff'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: story ? 24 : 16 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logo} alt="" width={story ? 84 : 54} height={story ? 84 : 54} />
          <div style={{ display: 'flex', fontSize: story ? 48 : 32, fontWeight: 700 }}>
            <span>Global</span><span style={{ color: '#a9c6ff' }}>Careers</span>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: story ? 34 : 16 }}>
          <div style={{ display: 'flex', fontSize: small, color: '#c3d3f5' }}>{cut(job.company_name, 60)}</div>
          <div style={{ display: 'flex', fontSize: titleSize, fontWeight: 700, lineHeight: 1.1, letterSpacing: '-0.03em' }}>{title}</div>
          <div style={{ display: 'flex', fontSize: small, color: '#c3d3f5', lineHeight: 1.35 }}>{place + (remote ? ' · Remote' : '')}</div>
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: story ? 20 : 4 }}>
            <div style={{ display: 'flex', fontSize: story ? 66 : 40, fontWeight: 700, color: pay.formattedSalary ? '#ffc48f' : '#9fb4e0' }}>
              {pay.formattedSalary ? `${pay.formattedSalary}${pay.periodLabel ? ` / ${pay.periodLabel}` : ''}` : 'Pay not disclosed'}
            </div>
            {pay.formattedEquivalent && (
              <div style={{ display: 'flex', fontSize: story ? 40 : 26, color: '#9fb4e0', marginTop: story ? 12 : 6 }}>{`About ${pay.formattedEquivalent}`}</div>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', fontSize: story ? 50 : 30, fontWeight: 700 }}>globalcareers.page</div>
      </div>
    ),
    { ...PICTURE_SIZES[shape], headers }
  );
}
