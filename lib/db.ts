import { PrismaClient } from '@prisma/client';

import { currentOrganizationId } from './tenant';
import { isScopedModel, scopeArgs } from './tenant-scope';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function getRuntimeDatabaseUrl() {
  const configuredUrl = process.env.DATABASE_URL;
  if (!configuredUrl) return undefined;

  const url = new URL(configuredUrl);

  // Supabase's shared session pooler has a hard client limit. Vercel functions
  // are short-lived and scale horizontally, so route pooled Supabase URLs
  // through transaction mode and keep Prisma's per-instance pool small.
  if (url.hostname.endsWith('.pooler.supabase.com')) {
    if (url.port === '5432') url.port = '6543';
    url.searchParams.set('pgbouncer', 'true');
  }
  url.searchParams.set('connection_limit', '1');

  return url.toString();
}

const runtimeDatabaseUrl = getRuntimeDatabaseUrl();
const globalForClient = globalThis as unknown as { unscoped?: PrismaClient };
/** Sees every company. Only for finding which company a background job belongs to. */
export const unscopedPrisma = globalForClient.unscoped ?? new PrismaClient(runtimeDatabaseUrl ? { datasources: { db: { url: runtimeDatabaseUrl } } } : undefined);
if (process.env.NODE_ENV !== 'production') globalForClient.unscoped = unscopedPrisma;

function createClient() {
  const client = unscopedPrisma;
  // Every query on company data is limited to the company of whoever is asking.
  return client.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!isScopedModel(model)) return query(args);
          return query(scopeArgs(model, operation, args, await currentOrganizationId()) as typeof args);
        }
      }
    }
  }) as unknown as PrismaClient;
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
