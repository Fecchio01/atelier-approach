import NextAuth, { CredentialsSignin } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { cache } from 'react';

import authConfig from './auth-config';
import { signInMember } from './login';
import { ensureMemberProfile } from './member-profile';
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
        password: { label: 'Senha', type: 'password' }
      },
      async authorize(credentials, request) {
        if (typeof credentials?.email !== 'string' || typeof credentials.password !== 'string') {
          return null;
        }

        const result = await signInMember(credentials.email, credentials.password, request.headers);
        if (result.status === 'blocked') throw new TooManyAttempts();
        return result.status === 'ok' ? result.member : null;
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

  return { ...session.user, role: profile.role, name: profile.name, email: profile.email, image: profile.avatarUrl, imageVersion: profile.updatedAt.getTime() };
});
