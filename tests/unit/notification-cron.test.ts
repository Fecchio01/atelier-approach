import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ research: vi.fn(), close: vi.fn(), notify: vi.fn() }));
vi.mock('@/lib/agents/autonomous-prospecting-cron', () => ({ runAutonomousProspecting: mocks.research }));
vi.mock('@/lib/agents/scheduled-daily-close', () => ({ closeDayIfScheduled: mocks.close }));
vi.mock('@/lib/push/notify', () => ({ sendScheduledNotifications: mocks.notify }));

import { GET } from '../../app/api/cron/autonomous-prospecting-hour/[hour]/route';

const run = (authorization = 'Bearer segredo') => GET(new Request('http://localhost', { headers: { authorization } }), { params: Promise.resolve({ hour: '10' }) });

beforeEach(() => {
  vi.stubEnv('CRON_SECRET', 'segredo');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.research.mockReset().mockResolvedValue(Response.json({ status: 'RUNNING' }));
  mocks.close.mockReset().mockResolvedValue(false);
  mocks.notify.mockReset().mockResolvedValue(undefined);
});

test('the hourly job also sends the notices', async () => {
  await run();
  expect(mocks.notify).toHaveBeenCalledTimes(1);
});

test('a failing notice never disturbs the research', async () => {
  mocks.notify.mockRejectedValue(new Error('down'));
  const response = await run();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: 'RUNNING' });
});
