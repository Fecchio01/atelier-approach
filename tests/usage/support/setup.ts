import { mkdirSync, rmSync } from 'node:fs';

import { resetDatabase } from './database';
import { dataDir, usageDatabaseUrl } from './env';
import { seed } from './seed';

export default async function setup() {
  // Only the folder this harness owns; the report folder itself may be anywhere.
  rmSync(dataDir, { recursive: true, force: true });
  mkdirSync(dataDir, { recursive: true });
  const url = usageDatabaseUrl();
  await resetDatabase(url);
  await seed(url);
}
