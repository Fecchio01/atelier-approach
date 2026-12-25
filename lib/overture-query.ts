import { DuckDBInstance } from '@duckdb/node-api';
import { mkdir } from 'node:fs/promises';

import type { ExternalBusiness, SearchBounds } from './osm';
import { cleanSearchTerms, normalizeSearchTerm } from './research/niche-terms';
import {
  DEFAULT_OVERTURE_NICHE, MAX_OVERTURE_RESULTS, buildDuckDbInstanceConfig,
  buildOvertureQuery, buildStacFileQuery, getMinOvertureConfidence, getOvertureRelease,
  isOverturePlaceFile, normalizeOverturePlaces, stringValue,
  type CachedValue, type OvertureAreaResult, type OvertureRow, type OvertureSearchCriteria
} from './overture';

// Only search execution and workflow steps need the native DuckDB bindings.
const OVERTURE_QUERY_TIMEOUT_MS = 45_000;
const QUERY_CACHE_TTL_MS = 10 * 60_000;
const queryCache = new Map<string, CachedValue<OvertureAreaResult>>();
let duckDbPromise: Promise<DuckDBInstance> | null = null;

export async function searchOvertureBusinesses(
  bounds: SearchBounds,
  criteria: OvertureSearchCriteria = { niche: DEFAULT_OVERTURE_NICHE }
): Promise<ExternalBusiness[]> {
  return (await searchOvertureArea(bounds, criteria)).businesses;
}

export async function searchOvertureArea(
  bounds: SearchBounds,
  criteria: OvertureSearchCriteria = { niche: DEFAULT_OVERTURE_NICHE },
  timeoutMs = OVERTURE_QUERY_TIMEOUT_MS
): Promise<OvertureAreaResult> {
  const key = `${bounds.west},${bounds.south},${bounds.east},${bounds.north}:${normalizeSearchTerm(criteria.niche)}:${normalizeSearchTerm(criteria.businessName ?? '')}:${cleanSearchTerms(criteria.terms).join('|')}:${criteria.release ?? 'latest'}:${getMinOvertureConfidence()}`;
  const cached = queryCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const release = criteria.release ?? await getOvertureRelease();
  const files = (await executeDuckDbQuery(buildStacFileQuery(bounds, release), timeoutMs))
    .map((row) => stringValue(row.url))
    .filter((url): url is string => Boolean(url && isOverturePlaceFile(url, release)));
  if (!files.length) return { businesses: [], hitLimit: false };
  const rows = await executeDuckDbQuery(buildOvertureQuery(bounds, release, files, criteria), timeoutMs);
  const result = { businesses: normalizeOverturePlaces(rows, criteria), hitLimit: rows.length >= MAX_OVERTURE_RESULTS };
  queryCache.set(key, { value: result, expiresAt: Date.now() + QUERY_CACHE_TTL_MS });
  removeExpiredQueries();
  return result;
}

async function executeDuckDbQuery(sql: string, timeoutMs = OVERTURE_QUERY_TIMEOUT_MS): Promise<OvertureRow[]> {
  duckDbPromise ??= createDuckDbInstance();
  const instance = await duckDbPromise;
  const connection = await instance.connect();
  let timeout: ReturnType<typeof setTimeout> | undefined;

  try {
    await connection.run("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET s3_region='us-west-2';");
    const queryPromise = connection.runAndReadAll(sql);
    const queryTimeout = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        connection.interrupt();
        reject(new Error('A consulta Overture excedeu o tempo limite.'));
      }, timeoutMs);
    });
    const reader = await Promise.race([queryPromise, queryTimeout]);
    return reader.getRowObjectsJS() as OvertureRow[];
  } finally {
    if (timeout) clearTimeout(timeout);
    connection.closeSync();
  }
}

async function createDuckDbInstance() {
  const config = buildDuckDbInstanceConfig();
  await mkdir(config.extension_directory, { recursive: true });
  return DuckDBInstance.fromCache(':memory:', config);
}

function removeExpiredQueries() {
  const now = Date.now();
  for (const [key, cached] of queryCache) {
    if (cached.expiresAt <= now) queryCache.delete(key);
  }
  while (queryCache.size > 30) queryCache.delete(queryCache.keys().next().value!);
}
