import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: { id: 'quota-ana', role: 'OWNER' }, generate: vi.fn() }));
vi.mock('../../lib/auth', () => ({ getCurrentUser: async () => mocks.user }));
// The model is the only thing replaced: the question, the count and the settings are real.
vi.mock('ai', () => ({ generateText: mocks.generate, Output: { object: () => null } }));

import { POST } from '../../app/api/agents/chat/route';
import { prisma } from '../../lib/db';

const ask = async (message: string) => {
  const response = await POST(new Request('http://localhost/api/agents/chat', { method: 'POST', body: JSON.stringify({ message }) }));
  return { status: response.status, body: await response.json() as { reply: string; sources: { engine: string } } };
};

beforeEach(async () => {
  await prisma.attemptLimit.deleteMany();
  mocks.user = { id: 'quota-ana', role: 'OWNER' };
  mocks.generate.mockReset().mockResolvedValue({ text: 'Resposta da IA.', output: { actions: [] } });
  vi.stubEnv('GEMINI_ASSISTANT_ENABLED', 'true');
  vi.stubEnv('GEMINI_PROJECT_TIER', 'free');
  vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'test');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T09:00:00-03:00'));
});
afterAll(async () => { vi.useRealTimers(); vi.unstubAllEnvs(); await prisma.attemptLimit.deleteMany(); });

describe('questions to Darwin in a day', () => {
  test('a hundred per person with AI; after that a clear message, and commands without AI go on', async () => {
    for (let index = 0; index < 100; index += 1) await ask('Resumo do funil');
    expect(mocks.generate).toHaveBeenCalledTimes(100);

    const over = await ask('Resumo do funil');
    expect(over.status).toBe(200);
    expect(over.body.reply).toMatch(/limite de 100 perguntas/);
    expect(mocks.generate).toHaveBeenCalledTimes(100);

    const command = await ask('Faça a pesquisa diária às 11h');
    expect(command.body.reply).toMatch(/11:00/);
    expect(mocks.generate).toHaveBeenCalledTimes(100);

    mocks.user = { id: 'quota-bia', role: 'OWNER' };
    expect((await ask('Resumo do funil')).body.reply).toBe('Resposta da IA.');
    mocks.user = { id: 'quota-ana', role: 'OWNER' };
    vi.setSystemTime(new Date('2026-12-30T09:00:00-03:00'));
    expect((await ask('Resumo do funil')).body.reply).toBe('Resposta da IA.');
  }, 120_000);
});
