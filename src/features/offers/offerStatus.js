// Changing an offer's status from the list ⋮ (owner 11.12).
export const OFFER_STATUSES = ['draft', 'sent', 'accepted', 'rejected'];

// Server-owned fields stay out of the PUT body.
const SERVER_FIELDS = ['_id', 'id', '__v', 'companyId', 'createdByUserId', 'offerNumber', 'createdAt', 'updatedAt', 'country', 'currency', 'subtotal', 'vat', 'total'];
const stripIds = (rows) => (Array.isArray(rows)
  ? rows.map((row) => { const copy = { ...row }; delete copy._id; return copy; })
  : rows);

export function offerStatusPayload(offer, status) {
  const payload = { ...offer };
  SERVER_FIELDS.forEach((field) => { delete payload[field]; });
  payload.items = stripIds(offer.items);
  payload.contactPersons = stripIds(offer.contactPersons);
  payload.status = status;
  return payload;
}
