import { execFileSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

const client = (url: string) => new PrismaClient({ datasources: { db: { url } } });

/** Recreates the usage database from the committed migrations, the same way production is built. */
export async function resetDatabase(url: string) {
  const target = new URL(url);
  const database = target.pathname.slice(1);
  if (!/^\w+$/.test(database)) throw new Error('O nome do banco deve ter só letras, números e _.');
  const admin = new URL(url);
  admin.pathname = '/postgres';
  admin.search = '';

  const server = client(admin.toString());
  try {
    const role = await server.$queryRaw<unknown[]>`SELECT 1 FROM pg_roles WHERE rolname = 'atelier_app'`;
    if (!role.length) await server.$executeRawUnsafe('CREATE ROLE atelier_app');
    const existing = await server.$queryRaw<unknown[]>`SELECT 1 FROM pg_database WHERE datname = ${database}`;
    if (!existing.length) await server.$executeRawUnsafe(`CREATE DATABASE "${database}"`);
  } finally {
    await server.$disconnect();
  }

  const db = client(url);
  try {
    await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS atelier CASCADE');
    await db.$executeRawUnsafe('CREATE SCHEMA atelier');
  } finally {
    await db.$disconnect();
  }

  execFileSync('./node_modules/.bin/prisma', ['migrate', 'deploy'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
}
