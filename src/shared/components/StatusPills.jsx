import { FilterOutlined } from '@ant-design/icons';
import { Select } from '@/src/ui-kit';
import { useT } from '@/src/i18n/LanguageProvider';

// Status filter of a table: a dropdown like «Alla order» (owner 22.12), not a
// row of pills — so filter, status, buttons and search fit one toolbar row.
// Each option shows its count: «Alla 8», «Inte på jobbet 7».
// The same dropdown is the order filter of Inköpsfakturor / Utlägg (owner
// 01.01): `searchable` + its own icon and label.
export default function StatusPills({
  options = [],
  value = 'all',
  onChange,
  className = '',
  ariaLabel,
  icon,
  searchable = false,
}) {
  const t = useT();
  const selectOptions = options.map((option) => ({
    value: option.value,
    label: `${option.label} ${option.count ?? 0}`,
  }));

  return (
    <Select
      className={['admin-table-filter-select', 'status-pills', value === 'all' && 'status-pills--all', className].filter(Boolean).join(' ')}
      aria-label={ariaLabel || t('Status filters')}
      value={value}
      onChange={(next) => onChange?.(next)}
      options={selectOptions}
      popupMatchSelectWidth={false}
      classNames={{ popup: { root: 'status-pills__popup' } }}
      showSearch={searchable}
      optionFilterProp="label"
      prefix={icon || <FilterOutlined className="status-pills__icon" aria-hidden="true" />}
    />
  );
}
