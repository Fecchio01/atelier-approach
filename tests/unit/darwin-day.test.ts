import { afterEach, describe, expect, test, vi } from 'vitest';

import { explainShortfall } from '../../lib/research/campaign-recovery';

const now = new Date('2026-12-29T15:00:00-03:00');
const campaign = (over: Record<string, unknown> = {}) => ({
  ownerId: 'team', idempotencyKey: 'autonomous:2026-12-29', niche: 'barbearia', region: 'Campinas, SP', city: 'Campinas',
  maxCandidates: 10, criteria: { pinnedCity: false }, status: 'COMPLETED', error: null as string | null, checkpoint: {}, ...over
});
const explain = (checkpoint: object, over: Record<string, unknown> = {}, options = {}) =>
  explainShortfall(campaign({ checkpoint, ...over }), 3, { now, ...options });

afterEach(() => vi.unstubAllEnvs());

describe('why the list of the day is short', () => {
  test('says nothing for a full list or a search still going on', () => {
    expect(explainShortfall(campaign(), 10, { now })).toBeNull();
    expect(explain({}, { status: 'RUNNING' })).toBeNull();
    expect(explain({}, { status: 'QUEUED' })).toBeNull();
  });

  test('names the daily limit of paid lookups', () => {
    const result = explain({ paidLimitReached: true, shortfall: 'PARTIAL' });
    expect(result).toMatchObject({ reason: 'PAID_LIMIT', canRetry: false, title: 'O limite de buscas pagas de hoje acabou.' });
    expect(result?.next).toBe('Amanhã o Darwin volta a pesquisar.');
  });

  test('tells a source that did not answer, without technical names', () => {
    expect(explain({ apifyFailed: true, shortfall: 'SOURCE_DOWN' })?.title).toBe('O Google Maps não respondeu.');
    const open = explain({ fsqUnavailable: true, shortfall: 'SOURCE_DOWN' });
    expect(open).toMatchObject({ reason: 'SOURCE_DOWN', title: 'Uma das listas de empresas não respondeu.' });
    expect(open?.next).toBe('O Darwin tenta de novo sozinho na próxima hora.');
    expect(open?.canRetry).toBe(true);
    expect(explain({ geocoderUnavailable: true })?.title).toBe('O serviço que localiza as cidades não respondeu.');
  });

  test('tells a niche that ran out and leaves no retry', () => {
    vi.stubEnv('APIFY_API_TOKEN', 'x');
    vi.stubEnv('APIFY_PROSPECTING_ENABLED', 'true');
    const result = explain({ apifyAttempted: true, shortfall: 'EXHAUSTED' });
    expect(result).toMatchObject({ reason: 'EXHAUSTED', canRetry: false, title: 'Não há mais empresas novas de barbearia em Campinas.' });
    expect(result?.next).toBe('Para trazer outras, mude o nicho ou a cidade.');
  });

  test('a partial list can be tried again, but not right after a round', () => {
    expect(explain({ shortfall: 'PARTIAL' })).toMatchObject({ reason: 'PARTIAL', canRetry: true });
    const recent = explain({ shortfall: 'PARTIAL', resumedAt: new Date(now.getTime() - 60_000).toISOString() });
    expect(recent).toMatchObject({ canRetry: false, next: 'O Darwin tentou há pouco e volta a procurar na próxima hora.' });
    expect(explain({ shortfall: 'PARTIAL', resumeRounds: 6 })).toMatchObject({ canRetry: false, next: 'As tentativas de hoje terminaram.' });
  });

  test('does not promise a new try while the automations are stopped', () => {
    expect(explain({ shortfall: 'PARTIAL' }, {}, { paused: true })).toMatchObject({ canRetry: false, next: 'As automações estão pausadas: ele não tenta de novo até alguém retomar.' });
    expect(explain({ shortfall: 'PARTIAL' }, {}, { routineEnabled: false })?.canRetry).toBe(false);
    // Turning the routine off keeps what was asked for in the chat.
    expect(explain({ shortfall: 'PARTIAL' }, { idempotencyKey: 'autonomous:2026-12-29:plan-1' }, { routineEnabled: false })?.canRetry).toBe(true);
  });

  test('a search that stopped shows what the server recorded', () => {
    const result = explain({}, { status: 'FAILED', error: 'A fonte de empresas não respondeu. O Darwin tentará de novo na próxima hora.' });
    expect(result).toMatchObject({ reason: 'STOPPED', canRetry: false, title: 'A fonte de empresas não respondeu. O Darwin tentará de novo na próxima hora.', next: null });
  });
});
