import { Building, CreditCard, Palette, Shield, User, UserCog } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';

import Header from '../../../../components/pageHeader';
import { Card, LoadingState, PageTabs } from '../../../../components/ui';
import UISettings from '../../../../components/uiSettings';

const Settings = () => {
  const IST_OFFSET_MINUTES = 330;
  const toIstInputDate = dateValue => {
    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) return '';
    const shifted = new Date(date.getTime() + IST_OFFSET_MINUTES * 60 * 1000);
    return shifted.toISOString().split('T')[0];
  };
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = [
    'personalInfo',
    'professionalInfo',
    'bankAccountInfo',
    'identificationInfo',
    'ui',
  ].includes(searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'personalInfo';
  const setActiveTab = tab => setSearchParams({ tab });
  const [formData, setFormData] = useState({
    personalInfo: {
      name: '',
      email: '',
      phoneNumber: '',
      dateofBirth: '',
      address: '',
      state: '',
      city: '',
      district: '',
      pinCode: '',
    },
    professionalInfo: {
      designation: '',
      department: '',
      employmentType: '',
      workLocation: '',
      joinedDate: '',
      serviceTime: '',
      predefinedCheckInTime: '',
    },
    bankAccountInfo: {
      bankName: '',
      branchName: '',
      bankAccountNumber: '',
      ifscCode: '',
    },
    identificationInfo: {
      aadharNumber: '',
      panNumber: '',
      licenseInfo: '',
    },
  });

  const [loading, setLoading] = useState(false);
  const BASE_URL = import.meta.env.VITE_BACKEND_URL;

  const fetchUserProfile = async () => {
    try {
      setLoading(true);
      const response = await fetch(`${BASE_URL}/employee/my-profile`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });

      if (!response.ok) throw new Error('Failed to fetch profile data');

      const { employee } = await response.json();
      setFormData({
        personalInfo: {
          name: employee.name || '',
          email: employee.email || '',
          phoneNumber: employee.phoneNumber || '',
          dateofBirth: employee.dateofBirth ? toIstInputDate(employee.dateofBirth) : '',
          address: employee.address || '',
          state: employee.state || '',
          city: employee.city || '',
          district: employee.district || '',
          pinCode: employee.pinCode || '',
        },
        professionalInfo: {
          designation: employee.designation || '',
          department: employee.department || '',
          employmentType: employee.employmentType || '',
          workLocation: employee.workLocation || '',
          joinedDate: employee.joinedDate ? toIstInputDate(employee.joinedDate) : '',
          serviceTime: employee.serviceTime || '',
          predefinedCheckInTime: employee.predefinedCheckInTime || '',
        },
        bankAccountInfo: {
          bankName: employee.bankName || '',
          branchName: employee.branchName || '',
          bankAccountNumber: employee.bankAccountNumber || '',
          ifscCode: employee.ifscCode || '',
        },
        identificationInfo: {
          aadharNumber: employee.aadharNumber || '',
          panNumber: employee.panNumber || '',
          licenseInfo: employee.licenseInfo || '',
        },
      });
    } catch (error) {
      console.error('Error fetching profile data:', error);
      toast.error(error.message || 'Failed to fetch profile data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUserProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tabs = [
    { id: 'ui', label: 'UI', icon: Palette, color: 'text-primary' },
    {
      id: 'personalInfo',
      label: 'Personal Info',
      icon: User,
      color: 'text-success',
    },
    {
      id: 'professionalInfo',
      label: 'Professional Info',
      icon: Building,
      color: 'text-warning',
    },
    {
      id: 'bankAccountInfo',
      label: 'Bank Info',
      icon: CreditCard,
      color: 'text-info',
    },
    {
      id: 'identificationInfo',
      label: 'Identification',
      icon: Shield,
      color: 'text-secondary',
    },
  ];

  const formatLabel = key => {
    const customLabels = {
      dateofBirth: 'Date of Birth',
      phoneNumber: 'Phone Number',
      pinCode: 'PIN Code',
      joinedDate: 'Joining Date',
      serviceTime: 'Service Time',
      predefinedCheckInTime: 'Predefined Check-In Time',
      employmentType: 'Employment Type',
      workLocation: 'Work Location',
      bankAccountNumber: 'Bank Account Number',
      ifscCode: 'IFSC Code',
      bankName: 'Bank Name',
      branchName: 'Branch Name',
      aadharNumber: 'Aadhar Number',
      panNumber: 'PAN Number',
      licenseInfo: 'License Info',
    };
    if (customLabels[key]) return customLabels[key];
    return key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
  };

  const formatValue = (key, value) => {
    if (!value) return 'Not provided';
    if (key === 'aadharNumber' && value.length >= 4) {
      return '•••• •••• ' + value.slice(-4);
    }
    if (key === 'bankAccountNumber' && value.length >= 4) {
      return '••••••••' + value.slice(-4);
    }
    if (key === 'panNumber' && value.length >= 4) {
      return '••••••' + value.slice(-4);
    }
    return value;
  };

  const renderFields = (section, fields) => (
    <Card pad={false}>
      <Card.Header title={tabs.find(entry => entry.id === section)?.label || 'Information'} />
      <dl className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
        {Object.entries(fields || {}).map(([key, value]) => (
          <div
            key={key}
            className="min-w-0 rounded-ctl border border-light-border bg-slate-50/60 p-3.5 dark:border-dark-border dark:bg-white/[0.03]"
          >
            <dt className="mb-1 text-[12px] font-medium text-gray-500 dark:text-gray-400">
              {formatLabel(key)}
            </dt>
            <dd className="break-words text-[13.5px] text-light-text dark:text-dark-text">
              {formatValue(key, value)}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );

  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-7xl space-y-5">
        <Header
          title="Settings"
          description="Manage your profile settings and information."
          icon={<UserCog className="h-8 w-8 text-primary dark:text-primary-light" />}
        />

        <Card>
          <PageTabs
            variant="underline"
            ariaLabel="Settings sections"
            active={activeTab}
            onChange={setActiveTab}
            className="mb-5"
            tabs={tabs.map(tab => ({
              id: tab.id,
              label: tab.label,
              icon: <tab.icon className={`h-4 w-4 ${tab.color}`} />,
            }))}
          />

          {activeTab === 'ui' ? (
            <UISettings />
          ) : loading ? (
            <LoadingState label="Loading profile data…" />
          ) : (
            renderFields(activeTab, formData[activeTab])
          )}
        </Card>
      </div>
    </div>
  );
};

export default Settings;
