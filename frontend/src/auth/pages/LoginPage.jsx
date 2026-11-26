import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { clearNotice, readNotice, useAuth } from '../AuthContext';
import { errorCode, errorMessage } from '../api';
import { Alert, Button, Card, Field } from './ui';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [form, setForm] = useState({ email: state?.email ?? '', password: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(() => readNotice()); // e.g. the inactivity message
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice(null);
    setLoading(true);
    try {
      await login(form);
      navigate(state?.from?.pathname ?? '/', { replace: true });
    } catch (err) {
      if (errorCode(err) === 'EMAIL_NOT_VERIFIED') {
        clearNotice();
        navigate('/verify-email', { state: { email: form.email.trim().toLowerCase(), autoResend: true } });
        return;
      }
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card title="Log in">
      <Alert kind="info">{notice}</Alert>
      <Alert kind="success">{state?.verified ? 'Email verified. You can now log in.' : ''}</Alert>
      <Alert>{error}</Alert>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email" type="email" value={form.email} onChange={set('email')} required autoComplete="email" />
        <Field label="Password" type="password" value={form.password} onChange={set('password')} required autoComplete="current-password" />
        <Button type="submit" loading={loading}>Log in</Button>
      </form>
      <p className="mt-4 text-center text-sm text-gray-600">
        No account? <Link className="text-blue-600" to="/register">Sign up</Link>
      </p>
    </Card>
  );
}
