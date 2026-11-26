import { useEffect, useRef } from 'react';
import api from './api';

// Shared across tabs via localStorage (a timestamp only — not a secret, and the server is the authority).
const KEY = 'auth:lastActivity';
const EVENTS = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click', 'wheel'];
const HEARTBEAT_MS = 10_000; // server allows +15s grace, so a throttled heartbeat can't cause false logouts

const read = () => {
  try {
    const v = Number(localStorage.getItem(KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
};
const write = (ts) => {
  try {
    localStorage.setItem(KEY, String(ts));
  } catch {
    /* storage unavailable: per-tab memory still works */
  }
};
export const clearSharedActivity = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
};

/**
 * Called after login (fresh) or after a session restore (server tells us how much time is left).
 * Restoring NEVER grants a fresh 60s: that is what stops "reload to stay logged in".
 */
export function seedActivity({ timeoutMs, remainingMs }, { fresh = false } = {}) {
  const now = Date.now();
  if (fresh) return write(now);
  const fromServer = now - (timeoutMs - remainingMs);
  write(Math.max(read() ?? 0, fromServer));
}

export function useInactivityLogout({ enabled, timeoutMs, onTimeout }) {
  const cb = useRef(onTimeout);
  cb.current = onTimeout;

  useEffect(() => {
    if (!enabled) return undefined;

    let mem = read() ?? Date.now();
    let lastWrite = 0;
    let lastBeat = 0;
    let fired = false;

    const lastActivity = () => Math.max(read() ?? 0, mem);
    const expired = () => Date.now() - lastActivity() >= timeoutMs;
    const check = () => {
      if (!fired && expired()) {
        fired = true;
        cb.current();
      }
    };

    const onActivity = () => {
      if (fired) return;
      if (expired()) return check(); // activity after the deadline must not revive the session
      const now = Date.now();
      mem = now;
      if (now - lastWrite >= 1000) {
        lastWrite = now;
        write(now);
      }
      if (now - lastBeat >= HEARTBEAT_MS) {
        lastBeat = now;
        api.post('/auth/activity').catch(() => {}); // 401s are handled by the api interceptor
      }
    };
    const onVisible = () => document.visibilityState === 'visible' && check();

    const timer = setInterval(check, 1000);
    EVENTS.forEach((e) => window.addEventListener(e, onActivity, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', onVisible);
    check();

    return () => {
      clearInterval(timer);
      EVENTS.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }));
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, timeoutMs]);
}
