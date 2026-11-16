// eslint-disable-next-line import/no-unresolved -- Bun provides this module at runtime.
import { expect, test } from 'bun:test';

import { normalizeProfileValue, validateProfileField } from './profileValidation';

test('profile fields trim extra spaces and default Indian phone numbers to +91', () => {
  expect(normalizeProfileValue('name', '  Anu   Sharma  ')).toBe('Anu Sharma');
  expect(normalizeProfileValue('phoneNumber', ' 98765 43210 ')).toBe('+919876543210');
  expect(normalizeProfileValue('phoneNumber', '+91 98765-43210')).toBe('+919876543210');
  expect(validateProfileField('phoneNumber', '+919876543210')).toBe('');
  expect(validateProfileField('phoneNumber', '+9198765')).toContain('10-digit');
  expect(validateProfileField('email', 'invalid')).toContain('valid email');
});
