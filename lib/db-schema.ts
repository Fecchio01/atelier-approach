import { Prisma } from '@prisma/client';

/**
 * A table name for raw queries, with its schema. Behind the production pooler a connection may not
 * carry the schema Prisma chose, so an unqualified name fails now and then.
 */
export function table(name: Prisma.ModelName) {
  const configured = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).searchParams.get('schema') : null;
  const schema = configured && /^[a-z_][a-z0-9_]*$/i.test(configured) ? configured : 'atelier';
  return Prisma.raw(`"${schema}"."${name}"`);
}
