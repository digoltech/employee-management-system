import { ChartNoAxesColumnIncreasing } from 'lucide-react';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';

import { Button, Field, Input } from '../../components/ui';

const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const navigate = useNavigate();

  const validateEmail = value => {
    if (!value) {
      return 'Email is required';
    } else if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,4}$/.test(value)) {
      return 'Invalid email address';
    }
    return null;
  };

  const handleSubmit = async e => {
    e.preventDefault();
    const emailError = validateEmail(email);

    if (emailError) {
      setErrors({ email: emailError });
      return;
    }

    setErrors({});
    setIsLoading(true);

    try {
      const response = await fetch(`${import.meta.env.VITE_BACKEND_URL}/auth/forgot-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email }),
      });

      if (response.ok) {
        toast.success('OTP sent successfully! Redirecting to verification...');
        setTimeout(() => {
          navigate('/verify-otp', { state: { email } });
        }, 1500); // Navigate after a delay to allow the toast to display
      } else {
        const errorData = await response.json();
        toast.error(errorData.message || 'Failed to send OTP');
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
          <h2 className="text-[24px] font-semibold tracking-[-0.03em]">Forgot password</h2>
          <p className="mt-1 text-[13.5px] text-gray-500 dark:text-gray-400">
            Enter your email to receive an OTP for password reset.
          </p>
        </div>

        <Field label="Email" htmlFor="forgot-email" error={errors.email}>
          <Input
            id="forgot-email"
            type="email"
            name="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            invalid={Boolean(errors.email)}
            placeholder="Enter your email"
            autoComplete="email"
          />
        </Field>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={isLoading}
          className="mt-6 w-full"
        >
          {isLoading ? 'Sending…' : 'Send OTP'}
        </Button>
      </form>
    </div>
  );
};

export default ForgotPassword;
