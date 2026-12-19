import { clearSession } from './auth';

// Wraps fetch() so every call to the staff API carries the session. The JWT
// lives in an HttpOnly cookie the browser sends automatically — we just need
// credentials: 'include' so it's attached (and so any Set-Cookie is stored).
// The PHP backend reads that cookie (see backend/auth_guard.php).
//
// A 401 means the session is over. When that happens while loading a screen we
// go to the login page, instead of leaving empty tables that look like lost
// data. A failed save stays put: the form shows the server's message, so
// nothing the user typed is thrown away.
export async function authFetch(url, options = {}) {
  const res = await fetch(url, { ...options, credentials: 'include' });
  if (res.status === 401 && (options.method || 'GET').toUpperCase() === 'GET') {
    clearSession();
    if (window.location.pathname !== '/login') window.location.assign('/login?expired=1');
  }
  return res;
}

/**
 * Loads a list and throws a readable Error if the server did not return one,
 * so a failure is never mistaken for "no records".
 */
export async function fetchList(url) {
  let res;
  try {
    res = await authFetch(url);
  } catch {
    throw new Error('Could not reach the server. Check your internet connection and refresh the page.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data)) {
    throw new Error(data?.error || `The server could not load this (error ${res.status}). Please refresh the page.`);
  }
  return data;
}

/** POSTs a form. Returns the reply, or throws an Error saying what went wrong. */
export async function postForm(url, fields) {
  const fd = new FormData();
  Object.entries(fields).forEach(([k, v]) => fd.append(k, v ?? ''));
  let res;
  try {
    res = await authFetch(url, { method: 'POST', body: fd });
  } catch {
    throw new Error('Could not reach the server. Please check your connection and try again.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || `The server could not do this (error ${res.status}). Please try again in a moment.`);
  }
  return data;
}
