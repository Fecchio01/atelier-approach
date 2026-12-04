import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  generateText: vi.fn(),
  createDarwinGoalSuggestion: vi.fn(),
  buildReport: vi.fn(),
  buildRecommendations: vi.fn(),
  prisma: {
    researchCampaign: { findUnique: vi.fn() },
    agentAutomationSettings: { findUnique: vi.fn() },
    goal: { findMany: vi.fn() },
    lead: { findUnique: vi.fn() },
    serviceCatalogItem: { findMany: vi.fn() }
  }
}));

vi.mock('@/lib/auth', () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/agents/gemini', () => ({
  GEMINI_MODEL_ID: 'gemini-test-model',
  isGeminiFreeTierConfigured: () => process.env.CHAT_TEST_GEMINI === 'true'
}));
vi.mock('@/lib/agents/goal-planner', () => ({ createDarwinGoalSuggestion: mocks.createDarwinGoalSuggestion }));
vi.mock('@/lib/research/autonomous', () => ({ getSaoPauloDateKey: () => '2026-12-03' }));
vi.mock('@/lib/reports', () => ({
  getRecentReportRange: () => ({ from: new Date('2026-11-30T03:00:00.000Z'), to: new Date('2026-12-07T03:00:00.000Z') }),
  buildReport: mocks.buildReport,
  buildRecommendations: mocks.buildRecommendations
}));
vi.mock('@ai-sdk/google', () => ({ createGoogle: vi.fn(() => vi.fn(() => 'mock-google-model')) }));
vi.mock('ai', () => ({ generateText: mocks.generateText, Output: { object: vi.fn(() => ({})) } }));

import { POST } from '../../app/api/agents/chat/route';

const selectedLead = {
  id: 'lead-test-1', name: 'Oficina Horizonte', category: 'Oficina mecânica', stage: 'PROPOSAL',
  website: null, instagram: null, whatsapp: 'https://wa.me/5511999999999', phone: null, address: null, discardedAt: null
};

function post(body: unknown) {
  return POST(new Request('http://localhost/api/agents/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  }));
}

describe('Darwin chat route and local reply', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CHAT_TEST_GEMINI = 'false';
    mocks.getCurrentUser.mockResolvedValue({ id: 'member-test' });
    mocks.generateText.mockReset();
    mocks.createDarwinGoalSuggestion.mockResolvedValue({ kind: 'WEEKLY', status: 'saved', metricsSaved: 1, unavailableMetrics: [], projectedMetrics: [], estimatedMetrics: [] });
    mocks.buildReport.mockResolvedValue({
      period: { from: new Date('2026-11-30T03:00:00.000Z'), to: new Date('2026-12-07T03:00:00.000Z') },
      conversion: { approaches: 12, wins: 1, rate: 0.08 },
      goalActuals: { interests: 3, meetings: 1, proposalsSent: 1, sales: 1 },
      revenue: { sales: 1200, mrr: 300 },
      followUps: { pending: 4, completed: 2, overdue: 1 },
      funnel: [],
      imports: { batchCount: 0 }
    });
    mocks.buildRecommendations.mockReturnValue([]);
    mocks.prisma.researchCampaign.findUnique.mockResolvedValue(null);
    mocks.prisma.agentAutomationSettings.findUnique.mockResolvedValue({ prospectingTime: '09:00', prospectingEnabled: true, paused: false });
    mocks.prisma.goal.findMany.mockResolvedValue([]);
    mocks.prisma.lead.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => where.id === selectedLead.id ? selectedLead : null);
    mocks.prisma.serviceCatalogItem.findMany.mockResolvedValue([]);
  });

  afterEach(() => {
    delete process.env.CHAT_TEST_GEMINI;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  });

  test('does not create a draft just because a normal question contains “mensagem”', async () => {
    const response = await post({ message: 'O que eu deveria fazer com a mensagem de erro que apareceu no sistema?', leadId: selectedLead.id });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.draftText).toBeUndefined();
    expect(body.reply).toContain('Não há detalhes desse erro');
    expect(body.reply).not.toContain('Para Oficina Horizonte, na etapa');
    expect(body.sources.lead).toMatchObject({ id: selectedLead.id, name: selectedLead.name });
  });

  test('answers a simple greeting briefly without querying or exposing CRM status', async () => {
    const response = await post({ message: 'oi' });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply).toBe('Oi! Como posso ajudar?');
    expect(body.sources.showDetails).toBe(false);
    expect(mocks.buildReport).not.toHaveBeenCalled();
    expect(mocks.prisma.researchCampaign.findUnique).not.toHaveBeenCalled();
  });

  test('routes casual conversation through Gemini when the free-tier model is configured', async () => {
    process.env.CHAT_TEST_GEMINI = 'true';
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'test-key';
    mocks.generateText.mockResolvedValue({ text: 'Estou bem, obrigado! Como posso ajudar você hoje?' });

    const response = await post({ message: 'você está bem?' });
    const body = await response.json();
    const prompt = mocks.generateText.mock.calls[0]?.[0]?.prompt;

    expect(response.status).toBe(200);
    expect(body.reply).toBe('Estou bem, obrigado! Como posso ajudar você hoje?');
    expect(body.sources.engine).toBe('GEMINI');
    expect(body.sources.showDetails).toBe(false);
    expect(prompt).toContain('interactionType');
    expect(prompt).not.toContain('45 abordagens');
    expect(mocks.buildReport).not.toHaveBeenCalled();
  });

  test('answers “você está bem?” briefly without model or CRM data when Gemini is unavailable', async () => {
    const response = await post({ message: 'você está bem?' });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply).toBe('Estou bem, obrigado por perguntar! Como posso ajudar?');
    expect(body.sources.engine).toBe('LOCAL');
    expect(mocks.buildReport).not.toHaveBeenCalled();
  });

  test('keeps a greeting attached to a real question and routes the question normally', async () => {
    const response = await post({ message: 'Oi, quantas abordagens tivemos nesta semana?' });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply).toContain('12 abordagens');
  });

  test('asks for context when it cannot interpret a message instead of dumping unrelated CRM status', async () => {
    const response = await post({ message: 'way' });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply).toBe('Não entendi direito. Pode me explicar um pouco mais?');
    expect(body.reply).not.toMatch(/pesquisa|abordagens|relatório/i);
    expect(body.sources.showDetails).toBe(false);
  });

  test('does not assume every mention of the system asks for a CRM analysis', async () => {
    const response = await post({ message: 'Tenho uma dúvida sobre o sistema.' });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply).toBe('Não entendi direito. Pode me explicar um pouco mais?');
    expect(body.reply).not.toMatch(/relatório|abordagens|pontos de atenção/i);
    expect(body.sources.showDetails).toBe(false);
  });

  test('does not treat the word “mensagem” in a normal question as an approach request', async () => {
    const response = await post({ message: 'O que eu deveria fazer com a mensagem de erro que apareceu no sistema?' });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.draftText).toBeUndefined();
    expect(body.reply).not.toContain('Dica: personalize a abertura');
  });

  test('uses the recent conversation when the model is unavailable and the user asks what to do next', async () => {
    const response = await post({
      message: 'e o que faço agora?',
      conversation: [
        { role: 'user', text: 'Como devo lidar com o follow-up que ficou atrasado?' },
        { role: 'assistant', text: 'Há um follow-up atrasado; priorize esse retorno e registre o resultado.' }
      ]
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.sources.engine).toBe('LOCAL');
    expect(body.reply.toLocaleLowerCase('pt-BR')).toContain('comece pelos 1 follow-up atrasado');
    expect(body.reply).not.toContain('Se você me disser o que quer entender');
  });

  test('answers a simple report question with the available CRM numbers', async () => {
    const response = await post({ message: 'Quantas abordagens tivemos nesta semana?' });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply).toContain('12 abordagens');
    expect(body.sources.engine).toBe('LOCAL');
    expect(body.sources.fallbackReason).toBe('NOT_CONFIGURED');
  });

  test('shortens the previous answer instead of resetting the conversation', async () => {
    const response = await post({
      message: 'faz uma versão mais curta',
      conversation: [
        { role: 'user', text: 'O que faço com o follow-up atrasado?' },
        { role: 'assistant', text: 'Há um follow-up atrasado; priorize esse retorno hoje e registre o resultado.' }
      ]
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply.toLocaleLowerCase('pt-BR')).toContain('versão curta');
    expect(body.reply).toContain('priorize esse retorno');
  });

  test('keeps a local shortened reply compact when the previous turn is long', async () => {
    const longReply = 'O relatório semanal registrou 12 abordagens e 4 follow-ups pendentes. Priorize o follow-up atrasado, registre a resposta e marque a próxima data para manter o histórico atualizado.';
    const response = await post({
      message: 'faz isso menor',
      conversation: [
        { role: 'user', text: 'Como estão os números?' },
        { role: 'assistant', text: longReply }
      ]
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply.length).toBeLessThan(150);
    expect(body.reply).toContain('12 abordagens');
  });

  test('returns a selected lead from the server and answers about that lead without drafting', async () => {
    const response = await post({ message: 'O que sabemos desta empresa?', leadId: selectedLead.id });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.sources.lead).toMatchObject({ id: selectedLead.id, name: selectedLead.name, stage: 'PROPOSAL' });
    expect(body.reply).toContain(selectedLead.name);
    expect(body.draftText).toBeUndefined();
  });

  test('answers a CRM channel question from the selected lead without inventing unavailable details', async () => {
    const response = await post({ message: 'Essa empresa tem WhatsApp?', leadId: selectedLead.id });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply).toContain('tem um WhatsApp informado');
    expect(body.reply).not.toContain('5511999999999');
    expect(body.sources.lead.hasPhone).toBe(false);
  });

  test('names the missing field when the selected-lead context does not include an address', async () => {
    const response = await post({ message: 'Qual é o endereço dessa empresa?', leadId: selectedLead.id });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply).toContain('O endereço não está incluído');
    expect(body.reply).not.toContain('Rua');
  });

  test('creates an editable, unsent draft only after a clear draft request', async () => {
    const response = await post({ message: 'Preparar rascunho de abordagem', leadId: selectedLead.id });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.draftText).toContain(selectedLead.name);
    expect(body.reply).toContain('não envia mensagens');
    expect(body.sources.engine).toBe('LOCAL');
  });

  test('uses the local report when Gemini is enabled but unavailable', async () => {
    process.env.CHAT_TEST_GEMINI = 'true';
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'test-key';
    mocks.generateText.mockRejectedValue(new Error('simulated model outage'));

    const response = await post({ message: 'Quantas abordagens tivemos nesta semana?' });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.generateText).toHaveBeenCalledTimes(1);
    expect(body.sources.engine).toBe('LOCAL');
    expect(body.sources.fallbackReason).toBe('REQUEST_ERROR');
    expect(body.reply).toContain('12 abordagens');
  });

  test('marks a model timeout separately from other Gemini request errors', async () => {
    process.env.CHAT_TEST_GEMINI = 'true';
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'test-key';
    const timeout = new Error('simulated deadline reached');
    timeout.name = 'TimeoutError';
    mocks.generateText.mockRejectedValue(timeout);

    const response = await post({ message: 'Quantas abordagens tivemos nesta semana?' });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.sources.engine).toBe('LOCAL');
    expect(body.sources.fallbackReason).toBe('TIMEOUT');
  });

  test('sends recent turns to Gemini in order and keeps the current question separate', async () => {
    process.env.CHAT_TEST_GEMINI = 'true';
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'test-key';
    mocks.generateText.mockResolvedValue({ text: 'A resposta considera o histórico.' });

    const response = await post({
      message: 'e o que faço agora?',
      conversation: [
        { role: 'user', text: 'Quantas abordagens tivemos?' },
        { role: 'assistant', text: 'Foram 12 abordagens.' },
        { role: 'user', text: 'O que faço com o follow-up atrasado?' },
        { role: 'assistant', text: 'Priorize o retorno atrasado.' }
      ]
    });
    const body = await response.json();
    const prompt = mocks.generateText.mock.calls[0]?.[0]?.prompt;

    expect(response.status).toBe(200);
    expect(body.sources.engine).toBe('GEMINI');
    expect(prompt.indexOf('Usuário: Quantas abordagens tivemos?')).toBeLessThan(prompt.indexOf('Darwin: Foram 12 abordagens.'));
    expect(prompt.indexOf('Darwin: Priorize o retorno atrasado.')).toBeLessThan(prompt.indexOf('Nova pergunta:\ne o que faço agora?'));
  });

  test('says the report is unavailable instead of inventing a missing count', async () => {
    mocks.buildReport.mockRejectedValue(new Error('simulated report unavailable'));

    const response = await post({ message: 'Qual foi o total de abordagens da semana?' });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply).toContain('Não consegui consultar a contagem de abordagens');
    expect(body.reply).not.toContain('12 abordagens');
  });

  test('answers a follow-up count from report data without requiring the word “relatório”', async () => {
    const response = await post({ message: 'Quantos follow-ups temos?' });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply).toContain('4 follow-ups pendentes');
    expect(body.reply).toContain('1 atrasado');
  });

  test('continues an overdue follow-up discussion after “e depois?”', async () => {
    const response = await post({
      message: 'e depois?',
      conversation: [
        { role: 'user', text: 'Como devo lidar com o follow-up que ficou atrasado?' },
        { role: 'assistant', text: 'Há um follow-up atrasado; comece por ele.' }
      ]
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply).toContain('follow-up');
    expect(body.reply).toContain('Registre cada retorno');
  });

  test('uses the selected lead stage to answer “e depois?”', async () => {
    const response = await post({ message: 'e depois?', leadId: selectedLead.id });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.reply).toContain('Para Oficina Horizonte');
    expect(body.reply).toContain('Proposta enviada');
  });

  test('keeps an authenticated goal-write request routed to the existing goal planner', async () => {
    const response = await post({ message: 'Crie as metas semanais' });

    expect(response.status).toBe(200);
    expect(mocks.createDarwinGoalSuggestion).toHaveBeenCalledWith('WEEKLY', expect.any(Date), expect.objectContaining({ refreshTargets: true }));
  });

  test('does not perform a goal write for an unauthenticated chat request', async () => {
    mocks.getCurrentUser.mockResolvedValue(null);

    const response = await post({ message: 'Crie as metas semanais' });

    expect(response.status).toBe(401);
    expect(mocks.createDarwinGoalSuggestion).not.toHaveBeenCalled();
  });
});
