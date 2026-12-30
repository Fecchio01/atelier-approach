import { createHmac } from 'node:crypto';

/** A mark of which password someone signed in with. It says nothing about the password itself. */
export const credentialStamp = (passwordHash: string | null | undefined) =>
  passwordHash ? createHmac('sha256', process.env.AUTH_SECRET!).update(passwordHash).digest('base64url').slice(0, 22) : '';
