import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api';

// Access token lives ONLY in memory: not in localStorage, not in the URL, not in a cookie.
let accessToken = null;
export const getAccessToken = () => accessToken;
export const setAccessToken = (t) => {
  accessToken = t;
};

let onAuthFailure = null;
export const setAuthFailureHandler = (fn) => {
  onAuthFailure = fn;
};

const common = {
  baseURL,
  withCredentials: true, // needed so the HttpOnly refresh cookie is sent to /auth/*
  headers: { 'X-Requested-With': 'XMLHttpRequest' }, // CSRF guard header
};

/** Plain client for /auth/* calls (no interceptors => no refresh loops). */
export const authClient = axios.create(common);

/** Use THIS client for all your protected API calls. */
const api = axios.create(common);

export const errorCode = (err) => err?.response?.data?.error?.code;
export const errorMessage = (err) =>
  err?.response?.data?.error?.message ?? (err?.request ? 'Network error. Check your connection.' : 'Something went wrong.');

const FORCE_LOGOUT = new Set([
  'SESSION_INACTIVE',
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'INVALID_REFRESH_TOKEN',
  'REFRESH_TOKEN_REUSED',
]);
const TRY_REFRESH = new Set(['ACCESS_TOKEN_EXPIRED', 'INVALID_ACCESS_TOKEN', 'NO_TOKEN']);

let inflight = null;

/**
 * Single-flight refresh: one request per tab (shared promise) and one per browser
 * (Web Locks), so rotation never races with itself and trips reuse detection.
 */
export function refreshSession() {
  if (inflight) return inflight;
  const run = async () => {
    const { data } = await authClient.post('/auth/refresh');
    setAccessToken(data.accessToken);
    return data;
  };
  const exec = typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('auth-refresh', run) : run();
  inflight = exec
    .catch((err) => {
      if (FORCE_LOGOUT.has(errorCode(err))) {
        setAccessToken(null);
        onAuthFailure?.(errorCode(err));
      }
      throw err;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const { config, response } = error;
    const code = errorCode(error);
    if (response?.status !== 401 || !config) throw error;

    if (TRY_REFRESH.has(code) && !config._retried) {
      config._retried = true;
      await refreshSession(); // throws (and logs out) if the session is gone
      config.headers.Authorization = `Bearer ${accessToken}`;
      return api(config);
    }
    if (FORCE_LOGOUT.has(code)) onAuthFailure?.(code);
    throw error;
  }
);

export default api;
