import NextAuth, { CredentialsSignin } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { cache } from 'react';

import authConfig from './auth-config';
import { signInMember } from './login';
import { ensureMemberProfile } from './member-profile';
import { openSavedAccount, savedAccounts } from './saved-accounts';
import { prisma } from './db';

/** Reaches the sign-in page as `error.code`. */
class TooManyAttempts extends CredentialsSignin {
  code = 'blocked';
}

export const { auth, handlers, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        email: { label: 'E-mail', type: 'email' },
        password: { label: 'Senha', type: 'password' },
        /** '0' when the person asked this device not to remember the account. */
        keep: {}
      },
      async authorize(credentials, request) {
        if (typeof credentials?.email !== 'string' || typeof credentials.password !== 'string') {
          return null;
        }

        const result = await signInMember(credentials.email, credentials.password, request.headers);
        if (result.status === 'blocked') throw new TooManyAttempts();
        if (result.status !== 'ok') return null;
        const { member } = result;
        return { ...member, keep: credentials.keep !== '0' };
      }
    }),
    // An account this device remembers: nothing but the choice comes from the request, and the
    // account is read from the encrypted cookie and checked again.
    Credentials({
      id: 'remembered',
      credentials: { account: {} },
      async authorize(credentials) {
        const account = (await savedAccounts()).find(({ sub }) => sub === credentials?.account);
        const member = account && await openSavedAccount(account);
        if (!account || !member) return null;
        return { id: member.id, name: member.name, email: member.email, organizationId: account.org, pw: account.pw };
      }
    })
  ]
});

export const getCurrentUser = cache(async function getCurrentUser() {
  const session = await auth();

  if (!session?.user?.id) {
    return null;
  }

  const profile = await prisma.memberProfile.findUnique({ where: { id: session.user.id } })
    ?? await ensureMemberProfile({
      id: session.user.id,
      name: session.user.name?.trim() || session.user.email || session.user.id,
      email: session.user.email || `${session.user.id}@atelier.local`
    });

  if (profile.removedAt) return null;
  // Signed in with a password that has been changed since. Sessions older than the mark carry none,
  // and stay until the first change.
  const { pw, ...person } = session.user;
  if (profile.passwordStamp && pw !== profile.passwordStamp) return null;

  return { ...person, role: profile.role, name: profile.name, email: profile.email, image: profile.avatarUrl, imageVersion: profile.updatedAt.getTime() };
});
