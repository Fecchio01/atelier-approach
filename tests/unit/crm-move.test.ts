import { describe, expect, test } from 'vitest';

import { edgeScrollStep, planMove } from '../../lib/crm-move';

describe('what moving a company asks for', () => {
  test('moves at once between ordinary stages, including recovering from the trash', () => {
    expect(planMove('CONTACTED', 'PROPOSAL')).toBe('move');
    expect(planMove('DISCARDED', 'CONTACTED')).toBe('move');
    expect(planMove('PROPOSAL', 'DISCARDED')).toBe('move');
  });

  test('asks for the sale or the meeting date instead of skipping the rule', () => {
    expect(planMove('PROPOSAL', 'WON')).toBe('sale');
    expect(planMove('QUALIFIED', 'MEETING')).toBe('meeting');
  });

  test('does nothing when the company stays in the same column, old stages included', () => {
    expect(planMove('CONTACTED', 'CONTACTED')).toBe('none');
    expect(planMove('NEW', 'CONTACTED')).toBe('none');
    expect(planMove('INTEREST', 'IN_CONVERSATION')).toBe('none');
  });
});

describe('scrolling while dragging near an edge', () => {
  test('stays still in the middle and speeds up towards each edge', () => {
    expect(edgeScrollStep(500, 0, 1000)).toBe(0);
    expect(edgeScrollStep(32, 0, 1000)).toBe(-9);
    expect(edgeScrollStep(968, 0, 1000)).toBe(9);
    expect(edgeScrollStep(1200, 0, 1000)).toBe(18);
    expect(edgeScrollStep(-50, 0, 1000)).toBe(-18);
  });
});
