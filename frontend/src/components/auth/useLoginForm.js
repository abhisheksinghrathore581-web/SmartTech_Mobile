import { useState } from 'react';
import { useERP } from '../../context/ERPContext';

/**
 * Shared authentication form state and submission handler for Store and Super Admin portals.
 */
export function useLoginForm({ superAdmin = false } = {}) {
  const { login, backendHealth, checkBackendHealth } = useERP();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password.trim()) {
      setError('Enter both email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await login(email, password, { superAdmin });
      if (!res.ok) setError(res.error);
    } finally {
      setSubmitting(false);
    }
  };

  return {
    email,
    setEmail,
    password,
    setPassword,
    showPassword,
    toggleShowPassword: () => setShowPassword((prev) => !prev),
    error,
    submitting,
    backendHealth,
    checkBackendHealth,
    handleSubmit,
  };
}
