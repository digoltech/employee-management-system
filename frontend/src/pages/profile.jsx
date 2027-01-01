import { ArrowUpRight, UserRound } from 'lucide-react';
import React from 'react';
import { Link } from 'react-router-dom';

import Header from '../components/pageHeader';
import { Button, Card, ErrorState, LoadingState } from '../components/ui';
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
    <div className="min-h-screen">
      <div className="mx-auto max-w-7xl space-y-5">
        <Header
          title="My profile"
          description="Your account and personal information."
          icon={<UserRound className="h-8 w-8 text-primary dark:text-primary-light" />}
        />
        <div className="mx-auto max-w-4xl">
          {profileLoading ? (
            <Card>
              <LoadingState label="Loading your profile…" />
            </Card>
          ) : profileError || !profile ? (
            <Card>
              <ErrorState
                title="Profile unavailable"
                description={profileError || 'Your profile is unavailable.'}
                action={
                  <Button onClick={() => checkProfile(localStorage.getItem('token'), userRole)}>
                    Try again
                  </Button>
                }
              />
            </Card>
          ) : (
            <div className="space-y-4">
              <Card className="p-5 sm:p-7">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-card bg-primary/10 text-primary dark:text-primary-light">
                    <UserRound className="h-7 w-7" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="break-words text-xl font-semibold tracking-[-0.01em]">
                      {profile.name || profile.username || 'My profile'}
                    </h2>
                    <p className="mt-1 break-all text-sm text-gray-600 dark:text-gray-300">
                      {profile.email}
                    </p>
                  </div>
                  {userRole === 'admin' ? (
                    <Link
                      to="/admin/dashboard/settings?tab=profile"
                      className="inline-flex min-h-11 items-center gap-2 rounded-ctl border border-light-border bg-white px-4 py-2 text-sm font-medium text-gray-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-dark-border dark:bg-dark-card dark:text-gray-300 dark:hover:bg-white/5"
                    >
                      Edit account <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  ) : null}
                </div>
              </Card>
              {sections.map(([title, fields]) => {
                const visible = fields.filter(([key]) => hasValue(profile[key]));
                if (!visible.length) return null;
                return (
                  <Card key={title}>
                    <Card.Header title={title} />
                    <dl className="grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-2">
                      {visible.map(([key, label]) => (
                        <div key={key} className="min-w-0">
                          <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
                          <dd className="mt-1 whitespace-pre-line break-words text-sm">
                            {formatValue(key, profile[key])}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </Card>
                );
              })}
              {profile.documents?.length > 0 ? (
                <Card>
                  <Card.Header title="Documents" />
                  <ul className="space-y-4">
                    {profile.documents.map((document, index) => (
                      <li key={document._id || index}>
                        <p className="text-sm font-medium">
                          {document.title || document.fileName || 'Document'}
                        </p>
                        <p className="break-words text-xs text-gray-500 dark:text-gray-400">
                          {[document.fileName, document.type?.replaceAll('-', ' ')]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </li>
                    ))}
                  </ul>
                </Card>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
