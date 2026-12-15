import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockHandlersGet = vi.fn();
const mockHandlersPost = vi.fn();

vi.mock('@/auth', () => ({
  handlers: {
    GET: (...args: unknown[]) => mockHandlersGet(...args),
    POST: (...args: unknown[]) => mockHandlersPost(...args)
  }
}));

import { GET } from '@/app/api/auth/[...nextauth]/route';

describe('NextAuth route GET handler', () => {
  beforeEach(() => {
    mockHandlersGet.mockReset();
    mockHandlersPost.mockReset();
  });

  it('redirects direct GET /api/auth/signin/:provider to /api/auth/signin preserving safe relative callbackUrl', async () => {
    const req = new NextRequest(
      'https://www.globalcareers.page/api/auth/signin/google?callbackUrl=%2Fdashboard%3Ftab%3Dprofile'
    );
    const res = await GET(req);

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(
      'https://www.globalcareers.page/api/auth/signin?callbackUrl=%2Fdashboard%3Ftab%3Dprofile'
    );
    expect(mockHandlersGet).not.toHaveBeenCalled();
  });

  it('drops external and protocol-relative callbackUrl when redirecting GET /api/auth/signin/:provider', async () => {
    for (const unsafeUrl of ['https%3A%2F%2Fevil.example', '%2F%2Fevil.example']) {
      const req = new NextRequest(
        `https://www.globalcareers.page/api/auth/signin/google?callbackUrl=${unsafeUrl}`
      );
      const res = await GET(req);

      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('https://www.globalcareers.page/api/auth/signin');
      expect(mockHandlersGet).not.toHaveBeenCalled();
    }
  });

  it('passes valid OAuth callbacks through to NextAuth handlers.GET', async () => {
    mockHandlersGet.mockResolvedValue(new Response('ok', { status: 200 }));
    const req = new NextRequest(
      'https://www.globalcareers.page/api/auth/callback/google?code=abc&state=xyz'
    );
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(mockHandlersGet).toHaveBeenCalledTimes(1);
  });
});
