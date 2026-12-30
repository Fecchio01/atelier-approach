import type { DefaultSession } from 'next-auth';

declare module 'next-auth' {
  interface Session {
    user: DefaultSession['user'] & { id: string; organizationId: string; remember?: boolean; pw?: string };
  }

  interface User {
    organizationId?: string;
    /** Which password was used, to end what was remembered when it changes. */
    pw?: string;
    /** False when the person asked this device not to remember them. */
    keep?: boolean;
  }
}
