import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockSignOut = vi.fn();
vi.mock('next-auth/react', () => ({
  signOut: (...args: unknown[]) => mockSignOut(...args)
}));

import { handleStaleUnauthorized } from '@/lib/auth/clearStaleSession';

describe('handleStaleUnauthorized', () => {
  beforeEach(() => {
    mockSignOut.mockReset();
  });

  it('ignores non-401 status codes without signing out', () => {
    expect(handleStaleUnauthorized(200)).toBe(false);
    expect(handleStaleUnauthorized(403)).toBe(false);
    expect(handleStaleUnauthorized(500)).toBe(false);
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('deduplicates concurrent 401 responses into a single signOut call', async () => {
    let resolveSignOut!: () => void;
    mockSignOut.mockReturnValue(
      new Promise<void>(resolve => {
        resolveSignOut = resolve;
      })
    );

    expect(handleStaleUnauthorized(401)).toBe(true);
    expect(handleStaleUnauthorized(401)).toBe(true);
    expect(handleStaleUnauthorized(401)).toBe(true);
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(mockSignOut).toHaveBeenCalledWith({ redirect: false });

    resolveSignOut();
    await new Promise(resolve => setTimeout(resolve, 0));

    mockSignOut.mockResolvedValue(undefined);
    expect(handleStaleUnauthorized(401)).toBe(true);
    expect(mockSignOut).toHaveBeenCalledTimes(2);
  });
});
