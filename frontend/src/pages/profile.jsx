import { Loader2, UserRound } from 'lucide-react';
import React from 'react';

import Header from '../components/pageHeader';
import { useAuth } from '../context/authContext';

const sections = [
  [
    'Account',
    [
      ['name', 'Name'],
      ['username', 'Username'],
      ['employeeCode', 'Employee code'],
      ['email', 'Email'],
      ['phoneNumber', 'Phone number'],
      ['role', 'Role'],
    ],
  ],
  [
    'Personal information',
    [
      ['dateofBirth', 'Date of birth'],
      ['address', 'Address'],
      ['city', 'City'],
      ['district', 'District'],
      ['state', 'State'],
      ['pinCode', 'PIN code'],
      ['emergencyContactName', 'Emergency contact'],
      ['emergencyContactPhone', 'Emergency contact phone'],
    ],
  ],
  [
    'Employment',
    [
      ['department', 'Department'],
      ['designation', 'Designation'],
      ['employmentType', 'Employment type'],
      ['workLocation', 'Work location'],
      ['joinedDate', 'Joining date'],
      ['serviceTime', 'Service time'],
      ['predefinedCheckInTime', 'Scheduled check-in'],
      ['employmentStatus', 'Employment status'],
      ['onboardingStatus', 'Onboarding status'],
      ['isActive', 'Active account'],
      ['relievedDate', 'Relieved on'],
      ['reliefReason', 'Relief reason'],
    ],
  ],
  [
    'Bank information',
    [
      ['bankName', 'Bank name'],
      ['branchName', 'Branch'],
      ['bankAccountNumber', 'Account number'],
      ['ifscCode', 'IFSC code'],
    ],
  ],
  [
    'Identification',
    [
      ['aadharNumber', 'Aadhaar number'],
      ['panNumber', 'PAN number'],
      ['licenseInfo', 'License information'],
    ],
  ],
];
const hasValue = value => value !== undefined && value !== null && value !== '';
const formatValue = (key, value) => {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (['dateofBirth', 'joinedDate', 'relievedDate'].includes(key)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? '—'
      : date.toLocaleDateString('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        });
  }
  return ['employmentStatus', 'onboardingStatus'].includes(key)
    ? String(value).replaceAll('_', ' ')
    : String(value);
};

export default function Profile() {
  const {
    accountProfile: profile,
    profileLoading,
    profileError,
    checkProfile,
    userRole,
  } = useAuth();
  return (
    <div className="min-h-screen bg-light-bg dark:bg-dark-bg px-4 py-4 sm:px-6 sm:py-6 lg:ml-16 text-light-text dark:text-dark-text">
      <div className="max-w-7xl mx-auto">
        <Header
          title="My profile"
          description="Your account and personal information."
          icon={<UserRound className="h-8 w-8 text-primary" />}
        />
        <div className="max-w-4xl mx-auto">
          {profileLoading ? (
            <div role="status" className="flex items-center justify-center gap-3 py-24">
              <Loader2 className="h-5 w-5 animate-spin" />
              Loading your profile…
            </div>
          ) : profileError || !profile ? (
            <div
              role="alert"
              className="rounded-xl border border-light-border dark:border-dark-border p-8 text-center"
            >
              <p>{profileError || 'Your profile is unavailable.'}</p>
              <button
                type="button"
                onClick={() => checkProfile(localStorage.getItem('token'), userRole)}
                className="mt-4 rounded-lg border border-light-border dark:border-dark-border px-4 py-3"
              >
                Try again
              </button>
            </div>
          ) : (
            <article className="rounded-xl border border-light-border dark:border-dark-border bg-light-card dark:bg-dark-card px-5 sm:px-9">
              <div className="flex flex-wrap items-center gap-4 border-b border-light-border dark:border-dark-border py-8">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xl font-semibold text-primary dark:text-blue-300">
                  {(profile.name || profile.username || '?').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl font-semibold break-words">
                    {profile.name || profile.username || 'My profile'}
                  </h2>
                  <p className="mt-1 text-sm break-all text-light-text/70 dark:text-dark-text/70">
                    {profile.email}
                  </p>
                </div>
                <span className="rounded-full border border-light-border dark:border-dark-border px-3 py-1 text-xs">
                  View only
                </span>
              </div>
              {sections.map(([title, fields]) => {
                const visible = fields.filter(([key]) => hasValue(profile[key]));
                if (!visible.length) return null;
                return (
                  <section
                    key={title}
                    className="border-b last:border-b-0 border-light-border dark:border-dark-border py-7"
                  >
                    <h3 className="text-sm font-semibold mb-5">{title}</h3>
                    <dl className="grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-2">
                      {visible.map(([key, label]) => (
                        <div key={key} className="min-w-0">
                          <dt className="text-xs text-light-text/60 dark:text-dark-text/60">
                            {label}
                          </dt>
                          <dd className="mt-1 break-words whitespace-pre-line text-sm">
                            {formatValue(key, profile[key])}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                );
              })}
              {profile.documents?.length > 0 ? (
                <section className="py-7">
                  <h3 className="text-sm font-semibold mb-5">Documents</h3>
                  <ul className="space-y-4">
                    {profile.documents.map((document, index) => (
                      <li key={document._id || index}>
                        <p className="text-sm font-medium">
                          {document.title || document.fileName || 'Document'}
                        </p>
                        <p className="text-xs text-light-text/60 dark:text-dark-text/60 break-words">
                          {[document.fileName, document.type?.replaceAll('-', ' ')]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </article>
          )}
        </div>
      </div>
    </div>
  );
}
