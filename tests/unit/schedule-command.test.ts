import { describe, expect, test } from 'vitest';
import { detectScheduleCommand } from '../../lib/agents/schedule-command';

describe('detectScheduleCommand', () => {
  test('understands the daily close order, typos included', () => {
    expect(detectScheduleCommand('Eu quero que voc feche o dia todos os dias ás 20h')).toEqual({ target: 'DAILY_CLOSE', hour: 20 });
    expect(detectScheduleCommand('encerra o dia às 8 da noite')).toEqual({ target: 'DAILY_CLOSE', hour: 20 });
    expect(detectScheduleCommand('desativa o fechamento automático')).toEqual({ target: 'DAILY_CLOSE', hour: null });
  });

  test('changes the research time', () => {
    expect(detectScheduleCommand('muda a pesquisa para as 8h')).toEqual({ target: 'RESEARCH', hour: 8 });
  });

  test('never writes from questions, reports or missing hours', () => {
    expect(detectScheduleCommand('que horas você fecha o dia?')).toBeNull();
    expect(detectScheduleCommand('fechei o dia 20 com boas vendas')).toBeNull();
    expect(detectScheduleCommand('feche o dia')).toBeNull();
    expect(detectScheduleCommand('não feche o dia às 20h')).toEqual({ target: 'DAILY_CLOSE', hour: null });
    expect(detectScheduleCommand('quero 20 abordagens na pesquisa')).toBeNull();
  });
});
