import { ChartNoAxesColumnIncreasing } from 'lucide-react';
import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';

import { Button, Field, Input } from '../../components/ui';

const VerifyOTP = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const email = location.state?.email; // Retrieve email from the previous step

  const [otp, setOtp] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState({});

  const validateField = (field, value) => {
    const newErrors = { ...errors };

    switch (field) {
      case 'otp':
        if (!value) {
          newErrors.otp = 'OTP is required';
        } else if (!/^\d{6}$/.test(value)) {
          newErrors.otp = 'OTP must be a 6-digit number';
        } else {
          delete newErrors.otp;
        }
        break;

      default:
        break;
    }

    setErrors(newErrors);
  };

  const handleChange = e => {
    const { name, value } = e.target;
    setOtp(value);
    validateField(name, value);
  };

  const handleSubmit = async e => {
    e.preventDefault();

    // Validate OTP
    validateField('otp', otp);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch(`${import.meta.env.VITE_BACKEND_URL}/auth/verify-otp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, otp }),
      });

      if (response.ok) {
        toast.success('OTP verified successfully! Redirecting to reset password...');
        setTimeout(() => {
          navigate('/reset-password', { state: { email } });
        }, 1500);
      } else {
        const errorData = await response.json();
        toast.error(errorData.message || 'Invalid OTP');
      }
    } catch (error) {
      console.error('An error occurred:', error);
      toast.error('Network error. Please try again later.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-light-bg px-4 py-10 transition-colors duration-300 dark:bg-dark-bg">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(21,101,192,0.14),transparent_38%),radial-gradient(circle_at_82%_85%,rgba(2,132,199,0.12),transparent_36%)] dark:bg-[radial-gradient(circle_at_20%_15%,rgba(21,101,192,0.2),transparent_38%),radial-gradient(circle_at_82%_85%,rgba(2,132,199,0.14),transparent_36%)]"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-md rounded-card border border-light-border bg-light-card p-7 text-light-text shadow-pop dark:border-dark-border dark:bg-dark-card dark:text-dark-text sm:p-8"
      >
        <div className="mb-7 flex flex-col items-center text-center">
          <span className="mb-4 grid h-12 w-12 place-items-center rounded-[13px] bg-primary text-white shadow-brand">
            <ChartNoAxesColumnIncreasing className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="text-[24px] font-semibold tracking-[-0.03em]">Verify OTP</h2>
          <p className="mt-1 text-[13.5px] text-gray-500 dark:text-gray-400">
            Enter the OTP sent to{' '}
            <strong className="font-semibold text-primary dark:text-primary-light">{email}</strong>{' '}
            for password reset
          </p>
        </div>

        <Field label="OTP" htmlFor="verify-otp" error={errors.otp}>
          <Input
            id="verify-otp"
            type="text"
            name="otp"
            value={otp}
            onChange={handleChange}
            invalid={Boolean(errors.otp)}
            placeholder="Enter 6-digit OTP"
            inputMode="numeric"
          />
        </Field>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={isLoading}
          className="mt-6 w-full"
        >
          {isLoading ? 'Verifying…' : 'Verify OTP'}
        </Button>
      </form>
    </div>
  );
};

export default VerifyOTP;
