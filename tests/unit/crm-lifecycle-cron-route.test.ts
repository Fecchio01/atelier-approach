import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  processCrmLifecycleForPageRequest: vi.fn(),
  closeDailyReportForDate: vi.fn(async () => ({ created: true })),
  createDarwinGoalSuggestions: vi.fn(async () => ({ weekly: false, monthly: true })),
  // The route's own list of companies: the ones left in the test database must not change the answer.
  companies: ['arvello']
}));

vi.mock('@/lib/organizations', () => ({
  forEachOrganization: (work: (id: string) => Promise<Response>) => Promise.all(mocks.companies.map(work))
}));

vi.mock('@/lib/daily-reports', () => ({ closeDailyReportForDate: mocks.closeDailyReportForDate }));
vi.mock('@/lib/agents/goal-planner', () => ({ createDarwinGoalSuggestions: mocks.createDarwinGoalSuggestions }));

vi.mock('../../lib/crm-lifecycle-page-request', () => ({
  processCrmLifecycleForPageRequest: mocks.processCrmLifecycleForPageRequest
}));

import { GET } from '../../app/api/cron/crm-lifecycle/route';

const SECRET = 'cron-secret-value';
const counts = { movedToFollowUp: 3, discardedForInactivity: 2, permanentlyDeleted: 1 };

function request(authorization?: string) {
  return new Request('http://localhost/api/cron/crm-lifecycle', {
    headers: authorization === undefined ? undefined : { authorization }
  });
}

describe('GET /api/cron/crm-lifecycle', () => {
  beforeEach(() => {
    vi.stubEnv('CRON_SECRET', SECRET);
    mocks.processCrmLifecycleForPageRequest.mockReset().mockResolvedValue(counts);
    mocks.companies = ['arvello'];
  });

  test('answers for each company when there is more than one', async () => {
    mocks.companies = ['arvello', 'outra'];

    const response = await GET(request(`Bearer ${SECRET}`));

    expect((await response.json()).companies).toHaveLength(2);
    expect(mocks.processCrmLifecycleForPageRequest).toHaveBeenCalledTimes(2);
  });

  test('processes lifecycle once for the exact configured bearer token and returns only counts', async () => {
    const response = await GET(request(`Bearer ${SECRET}`));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ...counts, dailyReportArchived: true, goalsCreated: { weekly: false, monthly: true } });
    expect(mocks.processCrmLifecycleForPageRequest).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['absent header', undefined],
    ['malformed bearer header', 'Basic some-token'],
    ['incorrect token', 'Bearer wrong-token']
  ])('rejects %s without processing', async (_label, authorization) => {
    const response = await GET(request(authorization));

    expect(response.status).toBe(401);
    expect(mocks.processCrmLifecycleForPageRequest).not.toHaveBeenCalled();
  });

  test('fails closed when the server secret is absent', async () => {
    vi.stubEnv('CRON_SECRET', '');

    const response = await GET(request(`Bearer ${SECRET}`));

    expect(response.status).toBe(401);
    expect(mocks.processCrmLifecycleForPageRequest).not.toHaveBeenCalled();
  });

  test('returns a generic failure without exposing secret or lead data when processing rejects', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.processCrmLifecycleForPageRequest.mockRejectedValue(new Error(`${SECRET} failed for lead sensitive-lead`));

    try {
      const response = await GET(request(`Bearer ${SECRET}`));
      const body = await response.text();

      expect(response.status).toBe(500);
      expect(body).not.toContain(SECRET);
      expect(body).not.toContain('sensitive-lead');
      expect(log).toHaveBeenCalledWith('[api/cron/crm-lifecycle] Processing failed');
    } finally {
      log.mockRestore();
    }
  });
});
