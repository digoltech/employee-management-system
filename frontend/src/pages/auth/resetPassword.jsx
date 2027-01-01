import { ChartNoAxesColumnIncreasing } from 'lucide-react';
import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';

import { Button, Field, Input } from '../../components/ui';

const ResetPassword = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const email = location.state?.email; // Retrieve email from the ForgotPassword component

  const [formData, setFormData] = useState({
    password: '',
    confirmPassword: '',
  });

  const [errors, setErrors] = useState({});
  const [isLoading, setIsLoading] = useState(false);

  const validateField = (field, value) => {
    const newErrors = { ...errors };

    switch (field) {
      case 'password':
        if (!value) {
          newErrors.password = 'Password is required';
        } else if (
          !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/.test(value)
        ) {
          newErrors.password =
            'Password must be at least 8 characters, include uppercase, lowercase, number, and a symbol';
        } else {
          delete newErrors.password;
        }
        break;

      case 'confirmPassword':
        if (!value) {
          newErrors.confirmPassword = 'Confirm Password is required';
        } else if (value !== formData.password) {
          newErrors.confirmPassword = 'Passwords do not match';
        } else {
          delete newErrors.confirmPassword;
        }
        break;

      default:
        break;
    }

    setErrors(newErrors);
  };

  const handleChange = e => {
    const { name, value } = e.target;
    setFormData(prevFormData => ({
      ...prevFormData,
      [name]: value,
    }));
    validateField(name, value);
  };

  const handleSubmit = async e => {
    e.preventDefault();
    Object.keys(formData).forEach(key => {
      validateField(key, formData[key]);
    });

    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch(`${import.meta.env.VITE_BACKEND_URL}/auth/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password: formData.password }),
      });

      if (response.ok) {
        toast.success('Password reset successfully! Redirecting to login...');
        setTimeout(() => {
          navigate('/login');
        }, 1500);
      } else {
        const errorData = await response.json();
        toast.error(errorData.message || 'Failed to reset password');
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
          <h2 className="text-[24px] font-semibold tracking-[-0.03em]">Reset password</h2>
          <p className="mt-1 text-[13.5px] text-gray-500 dark:text-gray-400">
            Resetting password for{' '}
            <strong className="font-semibold text-primary dark:text-primary-light">{email}</strong>
          </p>
        </div>

        <div className="space-y-4">
          <Field label="New Password" htmlFor="reset-password" error={errors.password}>
            <Input
              id="reset-password"
              type="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              invalid={Boolean(errors.password)}
              placeholder="Enter new password"
            />
          </Field>
          <Field label="Confirm Password" htmlFor="reset-confirm" error={errors.confirmPassword}>
            <Input
              id="reset-confirm"
              type="password"
              name="confirmPassword"
              value={formData.confirmPassword}
              onChange={handleChange}
              invalid={Boolean(errors.confirmPassword)}
              placeholder="Confirm your password"
            />
          </Field>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={isLoading}
          className="mt-6 w-full"
        >
          {isLoading ? 'Resetting…' : 'Reset Password'}
        </Button>
      </form>
    </div>
  );
};

export default ResetPassword;
