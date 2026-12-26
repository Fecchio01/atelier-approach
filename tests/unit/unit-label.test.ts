import { describe, expect, it } from 'vitest';

import { unitLabels, withoutRepeats } from '@/lib/unit-label';

const at = (osmId: string, address: string, latitude: number) => ({ osmId, name: 'Càm O’n Thai Food', address, latitude, longitude: -43.2 });

describe('companies listed more than once', () => {
  it('drops the same door and names the street of each unit', () => {
    const list = withoutRepeats([at('a', 'Rua A, 10, Rio de Janeiro, RJ', -22.9), at('b', 'R. A 10, Rio de Janeiro', -22.9001), at('c', 'Rua B, Rio de Janeiro, RJ', -22.95)]);
    expect(list.map(({ osmId }) => osmId)).toEqual(['a', 'c']);
    expect([...unitLabels(list).values()]).toEqual(['Rua A, 10', 'Rua B']);
    expect(unitLabels([list[0]]).size).toBe(0);
  });
});
