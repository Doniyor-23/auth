import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { authClient, errorCode, refreshSession, setAccessToken, setAuthFailureHandler } from './api';
import { clearSharedActivity, seedActivity, useInactivityLogout } from './inactivity';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

const NOTICE_KEY = 'auth:notice';
export const INACTIVITY_MESSAGE = 'Your session has expired due to inactivity. Please log in again.';
const noticeFor = (code) => (code === 'SESSION_INACTIVE' ? INACTIVITY_MESSAGE : 'Your session has ended. Please log in again.');

export const readNotice = () => {
  try {
    return sessionStorage.getItem(NOTICE_KEY);
  } catch {
    return null;
  }
};
export const clearNotice = () => {
  try {
    sessionStorage.removeItem(NOTICE_KEY);
  } catch {
    /* ignore */
  }
};

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState('loading'); // loading | authenticated | unauthenticated
  const [user, setUser] = useState(null);
  const [timeoutMs, setTimeoutMs] = useState(60_000);
  const statusRef = useRef(status);
  statusRef.current = status;
  const channel = useRef(null);

  const applySession = useCallback((data, { fresh = false } = {}) => {
    setAccessToken(data.accessToken);
    setUser(data.user);
    setTimeoutMs(data.inactivity.timeoutMs);
    seedActivity(data.inactivity, { fresh });
    setStatus('authenticated');
  }, []);

  const clearLocal = useCallback((code) => {
    setAccessToken(null);
    setUser(null);
    clearSharedActivity();
    setStatus('unauthenticated');
    if (code) {
      try {
        sessionStorage.setItem(NOTICE_KEY, noticeFor(code));
      } catch {
        /* ignore */
      }
    }
  }, []);

  const endSession = useCallback(
    (code) => {
      clearLocal(code);
      channel.current?.postMessage({ type: 'logout', code });
      navigate('/login', { replace: true });
    },
    [clearLocal, navigate]
  );

  // Failures detected by the api layer (revoked / inactive / reuse) -> same path as a manual logout.
  useEffect(() => {
    setAuthFailureHandler((code) => {
      if (statusRef.current !== 'unauthenticated') endSession(code);
    });
  }, [endSession]);

  // Restore the session on page load via the HttpOnly refresh cookie.
  useEffect(() => {
    let cancelled = false;
    refreshSession()
      .then((data) => !cancelled && applySession(data))
      .catch((err) => {
        if (cancelled) return;
        const code = errorCode(err);
        clearLocal(code === 'SESSION_INACTIVE' ? code : null);
      });
    return () => {
      cancelled = true;
    };
  }, [applySession, clearLocal]);

  // Multi-tab sync.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const ch = new BroadcastChannel('auth');
    channel.current = ch;
    ch.onmessage = ({ data }) => {
      if (data?.type === 'logout' && statusRef.current !== 'unauthenticated') {
        clearLocal(data.code);
        navigate('/login', { replace: true });
      } else if (data?.type === 'login' && statusRef.current !== 'authenticated') {
        refreshSession().then((d) => applySession(d)).catch(() => {});
      }
    };
    return () => {
      ch.close();
      channel.current = null;
    };
  }, [applySession, clearLocal, navigate]);

  const logout = useCallback(async () => {
    try {
      await authClient.post('/auth/logout'); // server revokes the session + clears the cookie
    } catch {
      /* the server-side inactivity/expiry rules still apply */
    }
    endSession(null);
  }, [endSession]);

  const logoutAll = useCallback(async () => {
    try {
      await api.post('/auth/logout-all');
    } catch {
      /* ignore */
    }
    endSession(null);
  }, [endSession]);

  const onInactive = useCallback(async () => {
    try {
      await authClient.post('/auth/logout'); // revoke refresh token on the server
    } catch {
      /* server enforces the same timeout anyway */
    }
    endSession('SESSION_INACTIVE');
  }, [endSession]);

  useInactivityLogout({ enabled: status === 'authenticated', timeoutMs, onTimeout: onInactive });

  const login = useCallback(
    async ({ email, password }) => {
      const { data } = await authClient.post('/auth/login', { email, password });
      applySession(data, { fresh: true });
      clearNotice();
      channel.current?.postMessage({ type: 'login' });
      return data.user;
    },
    [applySession]
  );

  const register = useCallback(({ name, email, password }) => authClient.post('/auth/register', { name, email, password }), []);
  const verifyEmail = useCallback(({ email, code }) => authClient.post('/auth/verify-email', { email, code }), []);
  const resendCode = useCallback(({ email }) => authClient.post('/auth/resend-code', { email }), []);

  const value = useMemo(
    () => ({ status, user, isAuthenticated: status === 'authenticated', login, logout, logoutAll, register, verifyEmail, resendCode }),
    [status, user, login, logout, logoutAll, register, verifyEmail, resendCode]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
