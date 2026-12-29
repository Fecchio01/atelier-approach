import { describe, expect, test } from 'vitest';

import { buildQueue, filterQueue, snoozeAt, type QueueSources, type QueueLead } from '../../lib/today';

// Tuesday, 29/12/2026, 10h in Brasília.
const now = new Date('2026-12-29T13:00:00Z');
const at = (iso: string) => new Date(`${iso}:00-03:00`);
const lead = (id: string, extra: Partial<QueueLead> = {}): QueueLead => ({
  id, name: `Empresa ${id}`, phone: null, whatsapp: null, stage: 'CONTACTED', version: 1,
  stageEnteredAt: at('2026-12-01T10:00'), lastMeaningfulInteractionAt: null, postFollowUpAt: null, meetingAt: null, wonAt: null, wonById: null, ...extra
});
const empty: QueueSources = { followUps: [], tasks: [], meetings: [], stalled: [], clients: [] };
const followUp = (id: string, company: QueueLead, dueDate: Date, extra = {}) => ({ id, dueDate, ownerId: 'ana', returnStage: null, note: 'Retomar', lead: company, ...extra });
const task = (id: string, company: QueueLead, dueDate: Date, extra = {}) => ({ id, title: 'Enviar material', priority: 'NORMAL' as const, dueDate, assigneeId: 'bia', updatedAt: at('2026-12-28T09:00'), lead: company, ...extra });

describe('the queue of today', () => {
  test('shows a company once, led by its most urgent reason, with the others summed up', () => {
    const company = lead('a', { stage: 'PROPOSAL' });
    const [item, ...rest] = buildQueue({
      ...empty,
      tasks: [task('t', company, at('2026-12-29T15:00'))],
      followUps: [followUp('f', company, at('2026-12-26T09:00'))],
      stalled: [company]
    }, now);

    expect(rest).toEqual([]);
    expect(item.reasons.map((reason) => reason.kind)).toEqual(['FOLLOW_UP', 'TASK', 'PROPOSAL']);
    expect(item.reasons[0].title).toBe('Retorno atrasado há 3 dias');
    expect(item.reasons[1].title).toBe('Tarefa hoje às 15h');
    expect(item.reasons[2].title).toBe('Proposta sem resposta há 28 dias');
  });

  test('orders meetings of today, late work, work of today, then what stopped moving and quiet clients', () => {
    const queue = buildQueue({
      followUps: [followUp('f1', lead('hoje'), at('2026-12-29T09:00')), followUp('f2', lead('atrasado'), at('2026-12-28T09:00')), followUp('f3', lead('muito-atrasado'), at('2026-12-20T09:00'))],
      tasks: [],
      meetings: [
        lead('reuniao-velha', { stage: 'MEETING', meetingAt: at('2026-12-22T14:00') }),
        lead('reuniao-hoje', { stage: 'MEETING', meetingAt: at('2026-12-29T16:00') })
      ],
      stalled: [lead('parada', { stage: 'IN_CONVERSATION', stageEnteredAt: at('2026-12-20T10:00') }), lead('proposta', { stage: 'PROPOSAL', stageEnteredAt: at('2026-12-25T10:00') })],
      clients: [lead('cliente', { stage: 'WON', wonAt: at('2026-10-01T10:00'), stageEnteredAt: at('2026-10-01T10:00'), wonById: 'ana' })]
    }, now);

    expect(queue.map((item) => item.leadId)).toEqual(['reuniao-hoje', 'muito-atrasado', 'atrasado', 'hoje', 'reuniao-velha', 'proposta', 'parada', 'cliente']);
    expect(queue.map((item) => item.reasons[0].title)).toEqual([
      'Reunião hoje às 16h', 'Retorno atrasado há 9 dias', 'Retorno atrasado há 1 dia', 'Retorno hoje às 9h',
      'Reunião de 22/12 sem resultado', 'Proposta sem resposta há 4 dias', 'Conversa parada há 9 dias', 'Cliente sem contato há 89 dias'
    ]);
    expect(queue.at(-1)!.reasons[0].ownerId).toBe('ana');
    expect(queue[5].reasons[0].ownerId).toBeNull();
  });

  test('counts days on the Brasília calendar', () => {
    // 23h30 of the 28th in Brasília is already the 29th in UTC.
    const [item] = buildQueue({ ...empty, followUps: [followUp('f', lead('a'), new Date('2026-12-29T02:30:00Z'))] }, now);
    expect(item.reasons[0].title).toBe('Retorno atrasado há 1 dia');
  });

  test('says what a return that answers a proposal or a first approach is about', () => {
    const queue = buildQueue({ ...empty, followUps: [
      followUp('p', lead('p'), at('2026-12-27T09:00'), { returnStage: 'PROPOSAL' }),
      followUp('c', lead('c'), at('2026-12-29T09:00'), { returnStage: 'CONTACTED' })
    ] }, now);
    expect(queue.map((item) => item.reasons[0].title)).toEqual(['Proposta sem resposta · retorno atrasado há 2 dias', 'Abordagem sem resposta · retorno hoje às 9h']);
  });

  test('puts a high priority task before the others of its group', () => {
    const queue = buildQueue({ ...empty, tasks: [
      task('n', lead('normal'), at('2026-12-20T09:00')),
      task('h', lead('alta'), at('2026-12-28T09:00'), { priority: 'HIGH' })
    ] }, now);
    expect(queue.map((item) => item.leadId)).toEqual(['alta', 'normal']);
  });
});

describe('mine or the team\'s', () => {
  const company = lead('a', { stage: 'PROPOSAL' });
  const queue = buildQueue({
    ...empty,
    followUps: [followUp('f', company, at('2026-12-26T09:00'), { ownerId: 'ana' })],
    tasks: [task('t', company, at('2026-12-29T15:00'), { assigneeId: 'bia' }), task('u', lead('b'), at('2026-12-28T09:00'), { assigneeId: 'bia' })],
    stalled: [lead('sem-dono', { stage: 'QUALIFIED' })]
  }, now);

  test('"Minhas" leads each company with what is mine and leaves out what nobody owns', () => {
    const mine = filterQueue(queue, 'mine', 'bia');
    expect(mine.map((item) => [item.leadId, item.reasons[0].id])).toEqual([['b', 'u'], ['a', 't']]);
    expect(mine[1].reasons).toHaveLength(2);
  });

  test('"Da equipe" is everything', () => {
    expect(filterQueue(queue, 'team', 'bia').map((item) => item.leadId)).toEqual(['a', 'b', 'sem-dono']);
  });
});

describe('putting something off', () => {
  const due = at('2026-12-28T14:30');
  // Thursday, 31/12/2026.
  const thursday = new Date('2026-12-31T13:00:00Z');

  test.each([
    ['tomorrow', now, '2026-12-30T14:30'],
    ['two-business-days', thursday, '2027-01-04T14:30'],
    ['next-week', now, '2027-01-04T14:30'],
    ['next-week', new Date('2027-01-04T13:00:00Z'), '2027-01-11T14:30']
  ] as const)('%s from %s keeps the hour', (option, from, expected) => {
    expect(snoozeAt(option, from, due)).toEqual(at(expected));
  });

  test('is at 9h when there was no hour, and takes a chosen date only if it is ahead', () => {
    expect(snoozeAt('tomorrow', now, null)).toEqual(at('2026-12-30T09:00'));
    expect(snoozeAt('2027-02-10', now, due)).toEqual(at('2027-02-10T14:30'));
    expect(snoozeAt('2026-12-29', now, due)).toBeNull();
    expect(snoozeAt('', now, due)).toBeNull();
  });
});
