import { afterEach, expect, test, vi } from 'vitest';

import { credentialStamp } from '@/lib/credential-stamp';

afterEach(() => vi.unstubAllEnvs());

// The mark is also kept in the database: made with the secret, whoever had changed their password
// could never sign in again after the secret changed.
test('the mark of a password outlives a new AUTH_SECRET', () => {
  vi.stubEnv('AUTH_SECRET', 'one');
  const before = credentialStamp('scrypt$salt$hash');
  vi.stubEnv('AUTH_SECRET', 'two');
  expect(credentialStamp('scrypt$salt$hash')).toBe(before);
  expect(credentialStamp('scrypt$salt$other')).not.toBe(before);
  expect(credentialStamp(null)).toBe('');
});
