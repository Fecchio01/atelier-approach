import type { NextAuthConfig } from 'next-auth';

const authConfig = {
  trustHost: true,
  pages: { signIn: '/login' },
  session: { strategy: 'jwt' },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) token.org = user.organizationId;
      return token;
    },
    session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
        // Sessions opened before companies were separated all belong to the primary one.
        session.user.organizationId = typeof token.org === 'string' ? token.org : 'arvello';
      }
      return session;
    }
  }
} satisfies NextAuthConfig;

export default authConfig;
