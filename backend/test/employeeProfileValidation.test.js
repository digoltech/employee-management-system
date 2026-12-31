import { expect, test } from 'bun:test';

import { validateEmployeeFields } from '../src/controllers/employeeController.js';

test('employee profile updates accept compact Indian phone numbers and reject invalid values', () => {
  const valid = validateEmployeeFields(
    { phoneNumber: ' +91 98765 43210 ', name: ' Anu Sharma ' },
    { isUpdate: true }
  );
  expect(valid.errors).toEqual([]);
  expect(valid.normalized.phoneNumber).toBe('+919876543210');
  expect(valid.normalized.name).toBe('Anu Sharma');

  const invalid = validateEmployeeFields({ phoneNumber: '+91 123' }, { isUpdate: true });
  expect(invalid.errors[0]).toContain('10-digit');
});
