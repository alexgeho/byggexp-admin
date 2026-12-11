// One column grid for the document lists (Offerter, Fakturor — owner 11.12):
// the same columns sit in the same place with the same width, so switching
// lists does not make the table jump. Order on every list:
// Nr | Kund | Datum | second date | text column | Totalt | Status | ⋮
export const DOC_COLUMN_WIDTH = {
  number: 70,
  customer: 'auto', // takes the free space (fits a 1470px MacBook Air)
  date: 115,
  text: 170,
  // Amount + 16px extra gap on the right so it does not touch the Status badge.
  amount: 178,
  // Longest status in full: ACCEPTERAD / FÖRSENAD / MAKULERAD.
  status: 155,
};

const AMOUNT_GAP_STYLE = { style: { paddingRight: 32 } };

export const docAmountColumnProps = {
  width: DOC_COLUMN_WIDTH.amount,
  align: 'right',
  onHeaderCell: () => AMOUNT_GAP_STYLE,
  onCell: () => AMOUNT_GAP_STYLE,
};
