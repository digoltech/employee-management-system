// eslint-disable-next-line import/no-unresolved -- Bun provides this module at runtime.
import { expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import AttendanceCorrections from './attendanceCorrections';

test('admin corrections start with a compact pending view and hidden advanced filters', () => {
  const html = renderToStaticMarkup(<AttendanceCorrections admin />);
  expect(html).toContain('Review requests');
  expect(html).toContain('No pending corrections to review');
  expect(html).toContain('New employee requests will appear here.');
  expect(html).not.toContain('Employee name, code or email');
  expect(html).not.toContain('Page 1 · 0 requests');
});
