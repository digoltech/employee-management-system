export const editableProfileFields = [
  'name',
  'email',
  'phoneNumber',
  'dateofBirth',
  'aadharNumber',
  'panNumber',
  'address',
  'city',
  'district',
  'state',
  'pinCode',
  'onboardingStatus',
  'department',
  'designation',
  'employmentType',
  'workLocation',
  'joinedDate',
  'predefinedCheckInTime',
  'bankName',
  'branchName',
  'bankAccountNumber',
  'ifscCode',
  'emergencyContactName',
  'emergencyContactPhone',
];

export const normalizeProfileValue = (field, value) => {
  const text = String(value ?? '').trim();
  if (field === 'phoneNumber' || field === 'emergencyContactPhone') {
    const compact = text.replace(/[\s()-]/g, '');
    if (!compact) return '';
    const digits = compact.replace(/^\+/, '');
    if (/^\d{10}$/.test(digits)) return `+91${digits}`;
    if (/^91\d{10}$/.test(digits)) return `+${digits}`;
    return compact;
  }
  if (field === 'email') return text.toLowerCase();
  if (field === 'panNumber' || field === 'ifscCode') return text.toUpperCase();
  return text.replace(/\s+/g, ' ');
};

export const validateProfileField = (field, value) => {
  const text = normalizeProfileValue(field, value);
  if (['name', 'email', 'phoneNumber'].includes(field) && !text) return 'This field is required.';
  if (field === 'name' && !/^[A-Za-z][A-Za-z\s.'-]{1,99}$/.test(text)) return 'Enter a valid name.';
  if (field === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text))
    return 'Enter a valid email address.';
  if (
    ['phoneNumber', 'emergencyContactPhone'].includes(field) &&
    text &&
    !/^\+91\d{10}$/.test(text)
  )
    return 'Enter a 10-digit Indian number with +91.';
  if (field === 'aadharNumber' && text && !/^\d{12}$/.test(text))
    return 'Aadhar must have 12 digits.';
  if (field === 'panNumber' && text && !/^[A-Z]{5}\d{4}[A-Z]$/.test(text))
    return 'Enter a valid PAN, such as ABCDE1234F.';
  if (field === 'pinCode' && text && !/^\d{6}$/.test(text)) return 'PIN code must have 6 digits.';
  if (field === 'ifscCode' && text && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(text))
    return 'Enter a valid IFSC.';
  if (field === 'bankAccountNumber' && text && !/^\d{8,20}$/.test(text))
    return 'Account number must have 8–20 digits.';
  if (
    field === 'dateofBirth' &&
    text &&
    (Number.isNaN(Date.parse(text)) || new Date(text) >= new Date())
  )
    return 'Date of birth must be in the past.';
  if (field === 'joinedDate' && text && Number.isNaN(Date.parse(text)))
    return 'Enter a valid joining date.';
  return '';
};
