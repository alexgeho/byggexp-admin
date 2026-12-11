import { describe, expect, it } from 'vitest';
import { offerStatusPayload } from './offerStatus';

describe('offerStatusPayload', () => {
  it('keeps every field, changes only the status and drops server fields', () => {
    const offer = {
      _id: 'o1', companyId: 'c1', offerNumber: 7, total: 100, companyName: 'BRF Ek', subtitle: 'Tak',
      status: 'sent', items: [{ _id: 'i1', description: 'Rivning', price: 10 }], contactPersons: [{ _id: 'p1', name: 'Roger' }],
    };
    const payload = offerStatusPayload(offer, 'accepted');
    expect(payload).toEqual({
      companyName: 'BRF Ek', subtitle: 'Tak', status: 'accepted',
      items: [{ description: 'Rivning', price: 10 }], contactPersons: [{ name: 'Roger' }],
    });
    expect(offer.status).toBe('sent');
  });
});
