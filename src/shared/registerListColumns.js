// One column grid for the register lists (Kunder, Artiklar — owner 22.12):
// column N has the same width on every register list, so switching lists does
// not make the table jump and headers stay on one line.
// Kunder:   Kundnr | Namn | Typ      | Org.nr    | Ort    | E-post          | ⋮
// Artiklar: Art.nr | Namn | Grossist | Kontering | Moms % | Pris exkl. moms | ⋮
export const REGISTER_COLUMN_WIDTH = {
  number: 110,
  name: 'auto', // takes the free space
  third: 140,
  // Org.nr 559303-7566 in full (owner 22.12), Kontering «Tjänster 25%».
  fourth: 170,
  fifth: 140,
  // E-post / «Pris exkl. moms» on one header line.
  sixth: 220,
};
