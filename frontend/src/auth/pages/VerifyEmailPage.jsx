import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { errorMessage } from '../api';
import { Alert, Button, Card, Field } from './ui';

export default function VerifyEmailPage() {
  const { verifyEmail, resendCode } = useAuth();
  const { state } = useLocation();
  const navigate = useNavigate();
  const email = state?.email;
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(state?.autoResend ? 0 : 60);
  const autoSent = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const resend = async () => {
    setError('');
    setInfo('');
    try {
      await resendCode({ email });
      setInfo('A new code has been sent.');
      setCooldown(60);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  // Arriving from a "please verify" login attempt: send a fresh code once.
  useEffect(() => {
    if (state?.autoResend && email && !autoSent.current) {
      autoSent.current = true;
      resend();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!email) return <Navigate to="/register" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      await verifyEmail({ email, code });
      navigate('/login', { replace: true, state: { verified: true, email } });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card title="Verify your email" subtitle={`Enter the 6-digit code sent to ${email}. It expires in 5 minutes.`}>
      <Alert>{error}</Alert>
      <Alert kind="success">{info}</Alert>
      <form onSubmit={submit} className="space-y-4">
        <Field
          label="Verification code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123456"
          required
          pattern="\d{6}"
        />
        <Button type="submit" loading={loading} disabled={code.length !== 6}>Verify</Button>
      </form>
      <div className="mt-4 flex items-center justify-between text-sm">
        <button type="button" onClick={resend} disabled={cooldown > 0} className="text-blue-600 disabled:text-gray-400">
          {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
        </button>
        <Link className="text-gray-600" to="/register">Use a different email</Link>
      </div>
    </Card>
  );
}
