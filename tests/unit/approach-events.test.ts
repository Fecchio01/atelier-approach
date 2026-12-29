import { describe, expect, test } from 'vitest';

import { getApproachEvents } from '../../lib/approach-events';

const at = (time: string) => new Date(`2041-03-05T${time}Z`);
const contact = (actorId: string, time: string, channel?: 'WHATSAPP' | 'PHONE' | 'OTHER') => ({ actorId, type: 'CONTACT', channel, createdAt: at(time) });
const stageNote = (actorId: string, time: string) => ({ actorId, type: 'STAGE_CHANGE', note: 'Etapa alterada para CONTACTED.', createdAt: at(time) });
const move = (actorId: string, fromStage: string, toStage: string, time: string) => ({ actorId, fromStage, toStage, createdAt: at(time) });

describe('approach counting', () => {
  test('a move to Abordado recorded as stage history plus two activities is one approach', () => {
    expect(getApproachEvents(
      [stageNote('ana', '12:00:00.100'), contact('ana', '12:00:00.200', 'OTHER')],
      [move('ana', 'NEW', 'CONTACTED', '12:00:00.000')]
    )).toEqual([{ actorId: 'ana', createdAt: at('12:00:00.000'), channel: 'OTHER' }]);
  });

  test('later contacts and re-entries do not count again', () => {
    expect(getApproachEvents(
      [contact('ana', '10:00:00', 'WHATSAPP'), contact('bia', '15:00:00', 'PHONE'), stageNote('bia', '18:00:00')],
      [move('ana', 'NEW', 'CONTACTED', '10:00:00'), move('ana', 'CONTACTED', 'INTEREST', '14:00:00'), move('bia', 'INTEREST', 'CONTACTED', '18:00:00')]
    )).toEqual([{ actorId: 'ana', createdAt: at('10:00:00'), channel: 'WHATSAPP' }]);
  });

  test('returning from a follow-up is not an approach, even when the first one left no record', () => {
    expect(getApproachEvents(
      [stageNote('ana', '12:00:00.100'), contact('ana', '12:00:00.200', 'OTHER')],
      [move('ana', 'FOLLOW_UP', 'CONTACTED', '12:00:00.000')]
    )).toEqual([]);
  });

  test('a contact registered outside the funnel counts once', () => {
    expect(getApproachEvents([contact('ana', '09:00:00', 'PHONE'), contact('ana', '11:00:00', 'PHONE')]))
      .toEqual([{ actorId: 'ana', createdAt: at('09:00:00'), channel: 'PHONE' }]);
  });
});
