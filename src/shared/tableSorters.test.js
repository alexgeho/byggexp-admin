import { describe, it, expect } from 'vitest';
import React from 'react';
import { autoSorter } from './tableSorters';

describe('autoSorter', () => {
  it('sorts by field value', () => {
    const rows = [{ city: 'Uppsala' }, { city: 'Borås' }, { city: '' }];
    expect([...rows].sort(autoSorter({ dataIndex: 'city' })).map((r) => r.city)).toEqual(['Borås', 'Uppsala', '']);
  });

  it('sorts a render-only column by the text it shows (Kunder «Namn», owner 11.12)', () => {
    const column = {
      key: 'name',
      render: (_, r) => React.createElement('span', null, r.companyName || `${r.firstName} ${r.lastName}`),
    };
    const rows = [{ companyName: 'Hagby Gård AB' }, { firstName: 'Anders', lastName: 'Wikström' }, { companyName: 'BRF Lönnen' }];
    expect([...rows].sort(autoSorter(column)).map((r) => r.companyName || r.firstName))
      .toEqual(['Anders', 'BRF Lönnen', 'Hagby Gård AB']);
  });
});
