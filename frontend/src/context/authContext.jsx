import React, { createContext, useContext, useEffect, useRef, useState } from 'react';

import { useEventCallback } from '../hooks/useEventCallback';
// Create AuthContext
const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(!!localStorage.getItem('token'));
  const [userRole, setUserRole] = useState(localStorage.getItem('role'));
  const [userId, setUserId] = useState(localStorage.getItem('_id'));
  const [email, setEmail] = useState(localStorage.getItem('email'));
  const [isProfileComplete, setIsProfileComplete] = useState(true);
  const [employeeProfile, setEmployeeProfile] = useState(null);
  const [accountProfile, setAccountProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(!!localStorage.getItem('token'));
  const [profileError, setProfileError] = useState('');
  const profileRequest = useRef(0);

  // function to check if token is expired
  const isTokenExpired = token => {
    if (!token) return true;
    try {
      // eslint-disable-next-line no-undef
      const payload = JSON.parse(atob(token.split('.')[1]));
      return Date.now() >= payload.exp * 1000;
    } catch (error) {
      console.error('Error parsing token:', error);
      return true;
    }
  };

  const checkProfile = async (token, role) => {
    const request = ++profileRequest.current;
    if (!['employee', 'admin'].includes(role) || !token) {
      setEmployeeProfile(null);
      setAccountProfile(null);
      setProfileLoading(false);
      setIsProfileComplete(true);
      return;
    }
    setProfileLoading(true);
    setProfileError('');
    try {
      const response = await fetch(`${import.meta.env.VITE_BACKEND_URL}/${role}/my-profile`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const data = await response.json();
        if (request !== profileRequest.current) return;
        const emp = data.employee || data.admin || {};
        setAccountProfile({ ...emp, role: emp.role || role });
        if (role === 'admin') {
          setEmployeeProfile(null);
          setIsProfileComplete(true);
          return;
        }
        setEmployeeProfile(emp);
        const isMissing =
          !emp.bankName ||
          !emp.branchName ||
          !emp.bankAccountNumber ||
          !emp.ifscCode ||
          !emp.aadharNumber ||
          !emp.panNumber ||
          !emp.dateofBirth ||
          !emp.address ||
          !emp.state ||
          !emp.city ||
          !emp.district ||
          !emp.pinCode;

        setIsProfileComplete(!isMissing);
      } else {
        if (request !== profileRequest.current) return;
        setProfileError('Your profile could not be loaded. Please try again.');
        setIsProfileComplete(true);
      }
    } catch (error) {
      if (request !== profileRequest.current) return;
      setProfileError('Your profile could not be loaded. Please try again.');
      console.error('Error checking profile completion:', error);
      setIsProfileComplete(true);
    } finally {
      if (request === profileRequest.current) setProfileLoading(false);
    }
  };

  // Check authentication on mount and update when login/logout happens
  const loginEvent = useEventCallback((...args) => login(...args));
  useEffect(() => {
    const checkAuth = async () => {
      let token = localStorage.getItem('token');

      if (!token || isTokenExpired(token)) {
        logout();
        return;
      }

      if (token) {
        const role = localStorage.getItem('role');
        const _id = localStorage.getItem('_id');
        const email = localStorage.getItem('email');
        loginEvent(token, role, _id, email);

        setIsAuthenticated(true);
        setUserRole(role);
        setUserId(_id);
        setEmail(email);
      } else {
        logout();
      }
    };
    checkAuth();
  }, [loginEvent]);

  const login = (token, role, _id, email) => {
    if (_id !== userId || role !== userRole) {
      setAccountProfile(null);
      setEmployeeProfile(null);
    }
    // Save to localStorage
    localStorage.setItem('token', token);
    localStorage.setItem('role', role);
    localStorage.setItem('_id', _id);
    localStorage.setItem('email', email);
    // console.log(token, role, _id, email);

    // Update state
    setIsAuthenticated(true);
    setUserRole(role);
    setUserId(_id);
    setEmail(email);

    checkProfile(token, role);
  };

  const logout = () => {
    profileRequest.current += 1;
    setAccountProfile(null);
    setProfileLoading(false);
    setProfileError('');
    setEmployeeProfile(null);
    // Clear localStorage
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    localStorage.removeItem('_id');
    localStorage.removeItem('email');

    // Update state
    setIsAuthenticated(false);
    setUserRole(null);
    setUserId(null);
    setEmail(null);
    setIsProfileComplete(true);
  };

  return (
    <AuthContext.Provider
      value={{
        isAuthenticated,
        userRole,
        userId,
        email,
        employeeProfile,
        accountProfile,
        profileLoading,
        profileError,
        isProfileComplete,
        setIsProfileComplete,
        checkProfile,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

// Custom hook to use AuthContext
export const useAuth = () => useContext(AuthContext);
