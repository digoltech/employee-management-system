// eslint-disable-next-line import/no-unresolved -- Bun provides this module at runtime.
import { expect, test } from 'bun:test';

import { updateUrlParam } from './useUrlState';

test('URL filters preserve the selected tab and other filters', () => {
  const previous = new URLSearchParams('tab=past&department=Design&search=old');
  const next = updateUrlParam(previous, 'search', 'Rahil & team', '');
  expect(next.get('tab')).toBe('past');
  expect(next.get('department')).toBe('Design');
  expect(next.get('search')).toBe('Rahil & team');
  expect(previous.get('search')).toBe('old');
});

test('changing a filter clears pagination and clearing a filter retains the tab', () => {
  const previous = new URLSearchParams('tab=requests&page=3&status=approved');
  const next = updateUrlParam(previous, 'status', 'all', 'all', true);
  expect(next.get('tab')).toBe('requests');
  expect(next.has('status')).toBe(false);
  expect(next.has('page')).toBe(false);
});
