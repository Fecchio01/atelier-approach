import type { NextAuthConfig } from 'next-auth';

const unrememberedFor = 12 * 60 * 60_000;

const authConfig = {
  trustHost: true,
  pages: { signIn: '/login' },
  session: { strategy: 'jwt' },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.org = user.organizationId;
        token.pw = user.pw;
        // Nobody asked to remember it: it ends with the browser, and in any case within the day.
        if (user.keep === false) Object.assign(token, { keep: false, until: Date.now() + unrememberedFor });
      }
      if (typeof token.until === 'number' && token.until < Date.now()) return null;
      return token;
    },
    session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
        // Sessions opened before companies were separated all belong to the primary one.
        session.user.organizationId = typeof token.org === 'string' ? token.org : 'arvello';
        session.user.remember = token.keep !== false;
        session.user.pw = typeof token.pw === 'string' ? token.pw : undefined;
      }
      return session;
    }
  }
} satisfies NextAuthConfig;

export default authConfig;
