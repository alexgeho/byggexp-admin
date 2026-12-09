// The project overview is assembled from these movable blocks. The info card
// and the stats strip at the top are fixed; everything below can be reordered
// (drag) or hidden per user via the shared BlockGrid + BlockCustomizer, backed
// by useBlockLayout (src/shared/components/blocks).
export const OVERVIEW_BLOCKS = [
  { key: 'resources', title: 'Budget & resources', size: 'full' },
  // Owner 09.12: the order's sub-orders seen straight from the overview.
  { key: 'suborders', title: 'Sub-projects', size: 'full' },
  { key: 'paymentplan', title: 'Payment plan', size: 'half' },
  { key: 'taskdeadlines', title: 'Tasks & deadlines', size: 'half' },
  // Owner 07.12: «Tasks» duplicated «Tasks & deadlines» — removed.
  { key: 'shifts', title: 'Shifts', size: 'half' },
  { key: 'finplan', title: 'Financial plan', size: 'full' },
  { key: 'photos', title: 'Recent photos', size: 'third' },
  { key: 'documents', title: 'Documents', size: 'third' },
  { key: 'team', title: 'Team', size: 'third' },
];

export const OVERVIEW_BLOCK_KEYS = OVERVIEW_BLOCKS.map((block) => block.key);

export const OVERVIEW_BLOCK_MAP = Object.fromEntries(
  OVERVIEW_BLOCKS.map((block) => [block.key, block]),
);
