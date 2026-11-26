import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { errorMessage } from '../api';
import { Alert, Button, Card, Field } from './ui';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await register(form);
      navigate('/verify-email', { state: { email: form.email.trim().toLowerCase() } });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card title="Create account" subtitle="We will email you a 6-digit verification code.">
      <Alert>{error}</Alert>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name" value={form.name} onChange={set('name')} required minLength={2} autoComplete="name" />
        <Field label="Email" type="email" value={form.email} onChange={set('email')} required autoComplete="email" />
        <Field
          label="Password"
          type="password"
          value={form.password}
          onChange={set('password')}
          required
          minLength={8}
          autoComplete="new-password"
        />
        <p className="text-xs text-gray-500">At least 8 characters with an uppercase letter, a lowercase letter and a digit.</p>
        <Button type="submit" loading={loading}>Sign up</Button>
      </form>
      <p className="mt-4 text-center text-sm text-gray-600">
        Already have an account? <Link className="text-blue-600" to="/login">Log in</Link>
      </p>
    </Card>
  );
}
