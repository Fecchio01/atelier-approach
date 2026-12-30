import { createHash } from 'node:crypto';

/**
 * A mark of which password someone signed in with. It says nothing about the password: it is taken
 * from the salted hash. It must not depend on AUTH_SECRET, because the database keeps it too.
 */
export const credentialStamp = (passwordHash: string | null | undefined) =>
  passwordHash ? createHash('sha256').update(`credential-stamp:${passwordHash}`).digest('base64url').slice(0, 22) : '';
