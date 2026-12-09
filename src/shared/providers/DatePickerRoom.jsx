'use client';

import { useEffect } from 'react';

// Owner 09.12: a date calendar opens downward and is never cut off, so the
// month arrows are always reachable. Calendars don't flip upward
// (DATE_PLACEMENTS); instead, when one opens too close to the window bottom,
// the page or the modal scrolls the field up until the whole calendar fits
// under it. Works for every DatePicker/RangePicker in the admin.

function scrollParent(el) {
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement || document.documentElement;
}

export function makeRoom(picker) {
  const dropdown = [...document.querySelectorAll('.ant-picker-dropdown')].find(
    (d) => !d.classList.contains('ant-picker-dropdown-hidden') && d.offsetHeight > 0,
  );
  if (!dropdown) return;
  const need = picker.getBoundingClientRect().bottom + 4 + dropdown.offsetHeight + 12 - window.innerHeight;
  if (need > 0) scrollParent(picker).scrollBy({ top: need });
}

export default function DatePickerRoom() {
  useEffect(() => {
    const onOpen = (e) => {
      const picker = e.target.closest?.('.ant-picker');
      if (!picker || e.target.closest('.ant-picker-dropdown')) return;
      // Wait one paint for the calendar to render, then measure it.
      setTimeout(() => makeRoom(picker), 30);
    };
    document.addEventListener('mousedown', onOpen, true);
    document.addEventListener('focusin', onOpen, true);
    return () => {
      document.removeEventListener('mousedown', onOpen, true);
      document.removeEventListener('focusin', onOpen, true);
    };
  }, []);
  return null;
}
