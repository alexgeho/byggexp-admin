import { describe, expect, it } from 'vitest';
import { mergePrefill } from './dagbokApi';

describe('mergePrefill', () => {
  it('fills only the empty crew fields, never the weather (owner 08.12)', () => {
    expect(mergePrefill(
      { weather: '', temperature: '+5', personnel: ' ', crewCount: 0 },
      { weather: 'Regn', temperature: '3–8 °C', personnel: 'Anna 8 h', crewCount: 1 },
    )).toEqual({ personnel: 'Anna 8 h', crewCount: 1 });
  });

  it('keeps a typed crew count and skips empty suggestions', () => {
    expect(mergePrefill({ crewCount: 3 }, { crewCount: 2, weather: '' })).toEqual({});
  });
});
