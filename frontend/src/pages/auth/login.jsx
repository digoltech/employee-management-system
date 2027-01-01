import { ChartNoAxesColumnIncreasing, Moon, Sun } from 'lucide-react';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';

import { Button, Field, Input } from '../../components/ui';
import { useAuth } from '../../context/authContext';
import { useTheme } from '../../context/themeContext';

const Login = () => {
  const [formData, setFormData] = useState({
    identifier: '',
    password: '',
  });
  const [errors, setErrors] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const { login } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const validateForm = () => {
    const newErrors = {};
    if (!formData.identifier) {
      newErrors.identifier = 'Email or employee ID is required';
    }
    if (!formData.password) {
      newErrors.password = 'Password is required';
    }
    return newErrors;
  };

  const handleSubmit = async e => {
    e.preventDefault();

    const validationErrors = validateForm();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setIsLoading(true);

    try {
      const response = await fetch(`${import.meta.env.VITE_BACKEND_URL}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          identifier: formData.identifier,
          password: formData.password,
        }),
        credentials: 'include',
      });

      if (response.ok) {
        const result = await response.json();
        login(result.token, result.role, result._id, result.email);
        toast.success('Login successful! Redirecting to dashboard...');
        if (result.role === 'admin') {
          setTimeout(() => {
            navigate('/admin/dashboard/attendance');
          }, 1000);
        } else if (result.role === 'employee') {
          setTimeout(() => {
            navigate('/employee/dashboard/attendance');
          }, 1000);
        }
      } else {
        const errorData = await response.json();
        setErrors({ apiError: errorData.message || 'Invalid credentials' });
        toast.error(errorData.message || 'Invalid credentials');
      }
    } catch (error) {
      setErrors({ apiError: 'Network error. Please try again later.' });
      toast.error('Network error. Please try again later.', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = e => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-light-bg px-4 py-10 transition-colors duration-300 dark:bg-dark-bg">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(21,101,192,0.14),transparent_38%),radial-gradient(circle_at_82%_85%,rgba(2,132,199,0.12),transparent_36%)] dark:bg-[radial-gradient(circle_at_20%_15%,rgba(21,101,192,0.2),transparent_38%),radial-gradient(circle_at_82%_85%,rgba(2,132,199,0.14),transparent_36%)]"
      />

      <button
        onClick={toggleTheme}
        className="absolute right-4 top-4 z-20 grid h-10 w-10 place-items-center rounded-ctl border border-light-border bg-white text-gray-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-dark-border dark:bg-dark-card dark:text-gray-300 dark:hover:bg-white/5"
        aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
      >
        {theme === 'light' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
      </button>

      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-md rounded-card border border-light-border bg-light-card p-7 text-light-text shadow-pop dark:border-dark-border dark:bg-dark-card dark:text-dark-text sm:p-8"
      >
        <div className="mb-7 flex flex-col items-center text-center">
          <span className="mb-4 grid h-12 w-12 place-items-center rounded-[13px] bg-primary text-white shadow-brand">
            <ChartNoAxesColumnIncreasing className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500">
            Employee Management System
          </p>
          <h2 className="mt-2 text-[24px] font-semibold tracking-[-0.03em]">Welcome back</h2>
          <p className="mt-1 text-[13.5px] text-gray-500 dark:text-gray-400">
            Sign in to your workspace to continue.
          </p>
        </div>

        {errors.apiError && (
          <p
            role="alert"
            className="mb-5 rounded-ctl border border-red-200 bg-red-50 px-3 py-2.5 text-center text-[13px] font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
          >
            {errors.apiError}
          </p>
        )}

        <div className="space-y-4">
          <Field label="Email or Employee ID" htmlFor="login-identifier" error={errors.identifier}>
            <Input
              id="login-identifier"
              type="text"
              name="identifier"
              value={formData.identifier}
              onChange={handleChange}
              invalid={Boolean(errors.identifier)}
              placeholder="Enter your email or employee ID"
              autoComplete="username"
            />
          </Field>
          <Field label="Password" htmlFor="login-password" error={errors.password}>
            <Input
              id="login-password"
              type="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              invalid={Boolean(errors.password)}
              placeholder="Enter your password"
              autoComplete="current-password"
            />
          </Field>
        </div>

        <div className="mb-5 mt-3 text-right">
          <a
            href="/forgot-password"
            className="text-[13px] font-medium text-primary hover:underline dark:text-primary-light"
          >
            Forgot Password?
          </a>
        </div>

        <Button type="submit" variant="primary" size="lg" loading={isLoading} className="w-full">
          {isLoading ? 'Logging in…' : 'Log In'}
        </Button>
      </form>
    </div>
  );
};

export default Login;
