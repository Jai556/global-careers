import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { parsePublicHttpUrl, resolvePublicUrl } from './urlValidator';

const MAX_BYTES = 1_500_000;
const REDIRECT_CODES = new Set([301, 302, 303, 307, 308]);

export async function fetchCareerPage(source: string) {
  const signal = AbortSignal.timeout(15_000);
  let target = source;
  for (let redirects = 0; redirects <= 4; redirects++) {
    const url = parsePublicHttpUrl(target);
    if (!url) return null;
    const address = await resolvePublicUrl(url);
    signal.throwIfAborted();
    const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const result = await new Promise<{ location?: string; html?: string }>((resolve, reject) => {
      const req = request(url, {
        agent: false,
        family: address.family,
        lookup: (_host, _options, callback) => callback(null, address.address, address.family),
        signal,
        headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'GlobalCareers/1.0' }
      }, response => {
        response.on('error', reject);
        if (REDIRECT_CODES.has(response.statusCode ?? 0) && response.headers.location) {
          response.destroy();
          resolve({ location: response.headers.location });
          return;
        }
        const contentType = response.headers['content-type'] ?? '';
        if (response.statusCode !== 200 || !/^(text\/html|application\/xhtml\+xml)(?:;|$)/i.test(contentType)) {
          response.destroy();
          resolve({});
          return;
        }
        const chunks: Buffer[] = [];
        let bytes = 0;
        response.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > MAX_BYTES) {
            response.destroy(new Error('Career page is too large'));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => resolve({ html: Buffer.concat(chunks).toString('utf8') }));
      });
      req.on('error', reject);
      req.end();
    });
    if (!result.location) return result.html === undefined ? null : { url: url.href, html: result.html };
    target = new URL(result.location, url).href;
  }
  return null;
}
