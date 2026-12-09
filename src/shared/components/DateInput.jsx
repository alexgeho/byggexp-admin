import React from 'react';
import { DatePicker } from 'antd';
import dayjs from 'dayjs';

// Date field that always shows and types year-month-day (2026-11-23), whatever
// the browser's language. The native date input draws the date in the browser
// locale (07/27/2026 on an English Mac) — owner 23.11: «должно быть
// год-месяц-день во всех местах» (design-system: «Даты в формах … ГГГГ-ММ-ДД»).
//
// Drop-in for the native date input: value is a 'YYYY-MM-DD' string ('' when
// empty) and onChange gets an event-like { target: { value } }, so antd
// Form.Item and `e.target.value` handlers keep working unchanged. min/max are
// 'YYYY-MM-DD' strings like on the native input.
export const DATE_FORMAT = 'YYYY-MM-DD';

// The calendar always opens downward and slides to stay inside the window,
// never cut off (owner 09.12: opened upward, the month header with the arrows
// was hidden above the window edge). Used by every date picker in the admin.
// No flip and no vertical shift: DatePickerRoom scrolls the field up instead.
const fit = { adjustX: 1, adjustY: 0, shiftX: true, shiftY: false };
export const DATE_PLACEMENTS = {
  bottomLeft: { points: ['tl', 'bl'], offset: [0, 4], overflow: fit },
  bottomRight: { points: ['tr', 'br'], offset: [0, 4], overflow: fit },
  topLeft: { points: ['bl', 'tl'], offset: [0, -4], overflow: fit },
  topRight: { points: ['br', 'tr'], offset: [0, -4], overflow: fit },
};

export default function DateInput({ value, onChange, min, max, style, ...rest }) {
  const parsed = value ? dayjs(value, DATE_FORMAT) : null;
  const disabledDate = (d) =>
    Boolean((min && d.isBefore(dayjs(min, DATE_FORMAT), 'day')) || (max && d.isAfter(dayjs(max, DATE_FORMAT), 'day')));
  return (
    <DatePicker
      builtinPlacements={DATE_PLACEMENTS}
      {...rest}
      format={DATE_FORMAT}
      value={parsed && parsed.isValid() ? parsed : null}
      onChange={(d) => onChange?.({ target: { value: d ? d.format(DATE_FORMAT) : '' } })}
      disabledDate={min || max ? disabledDate : undefined}
      // An empty «to» field opens on its «from» month, not on today (owner 09.12).
      defaultPickerValue={!parsed && min ? dayjs(min, DATE_FORMAT) : undefined}
      placeholder="ÅÅÅÅ-MM-DD"
      style={{ width: '100%', ...style }}
    />
  );
}
