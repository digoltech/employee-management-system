import 'react-toastify/dist/ReactToastify.css';

import React from 'react';
import { ToastContainer } from 'react-toastify';

import { useTheme } from '../../context/themeContext';

/**
 * The app's single toast host. Rendered once near the root; pages call
 * `toast.success(...)` / `toast.error(...)` without mounting their own
 * container (the old per-page containers disagreed on timing and limit).
 */
const AppToaster = () => {
  const { theme } = useTheme();
  return (
    <ToastContainer
      position="top-right"
      autoClose={2500}
      newestOnTop
      closeOnClick
      pauseOnHover
      limit={3}
      theme={theme === 'dark' ? 'dark' : 'light'}
      toastClassName="text-[13.5px]"
      style={{ top: 76 }}
    />
  );
};

export default AppToaster;
