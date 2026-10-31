import { mockApiRequest } from './mockApi';

// ── Configuration ─────────────────────────────────────────────
// Set VITE_MOCK_API=true in frontend/.env.local to run without backend.
// Remove it (or set false) when connecting to a real server.
const USE_MOCK = import.meta.env.VITE_MOCK_API === 'true';

// Exposed so UI can hide mock-only affordances when talking to a real backend.
export const IS_MOCK = USE_MOCK;

export const API_URL = import.meta.env.DEV
  ? (import.meta.env.VITE_API_URL || 'http://localhost:5000/api')
  : (import.meta.env.VITE_API_URL && !import.meta.env.VITE_API_URL.includes('localhost') ? import.meta.env.VITE_API_URL : '/recruitment/api');
export const API_BASE_URL = API_URL;

/**
 * Unified API request function.
 * Routes to mock handler or real backend based on VITE_MOCK_API env variable.
 */
async function apiRequest(endpoint, options = {}) {
  // ── MOCK MODE ────────────────────────────────────────────────
  if (USE_MOCK) {
    return mockApiRequest(endpoint, options);
  }

  // ── REAL BACKEND MODE ─────────────────────────────────────────
  const token = localStorage.getItem('token');

  const headers = { ...options.headers };

  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers
  });

  // Handle expired/invalid token
  if (response.status === 401 && token) {
    let staff = false;
    try { staff = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_USER', 'ADMIN', 'COMMITTEE_MEMBER'].includes(JSON.parse(localStorage.getItem('user') || '{}').role); } catch { /* ignore */ }
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = `${import.meta.env.BASE_URL}${staff ? 'admin/login' : 'login'}`;
    throw new Error('Session expired. Please log in again.');
  }

  const contentType = response.headers.get('content-type') || '';
  let data;
  if (contentType.includes('application/json')) {
    data = await response.json();
  } else {
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`Server API Error (${response.status}: ${response.statusText}). Please check server logs.`);
    }
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const failure = new Error(typeof data === 'object' && data.error ? data.error : `Request failed with status ${response.status}`);
    // Callers that need more than the message (clash lists, error codes) read these.
    failure.status = response.status;
    failure.data = typeof data === 'object' ? data : null;
    throw failure;
  }

  return data;
}

/** Fetches a protected file with the Authorization header (never a URL token) and returns { blob, filename }. */
async function fetchProtectedFile(endpoint) {
  const token = localStorage.getItem('token');
  const response = await fetch(`${API_URL}${endpoint}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
  if (response.status === 401 && token) {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = `${import.meta.env.BASE_URL}login`;
    throw new Error('Session expired. Please log in again.');
  }
  if (!response.ok) {
    let message = `Could not open the file (${response.status}).`;
    try {
      const body = await response.json();
      if (body?.error) message = body.error;
    } catch { /* not JSON */ }
    throw new Error(message);
  }
  const disposition = response.headers.get('content-disposition') || '';
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  return { blob: await response.blob(), filename: match ? decodeURIComponent(match[1]) : '' };
}

/** Opens a protected file (PDF / image) in a new tab. */
export async function openFile(endpoint) {
  const { blob } = await fetchProtectedFile(endpoint);
  const url = URL.createObjectURL(blob);
  // 'noopener' in the features string makes window.open return null even on success, so detach manually.
  const win = window.open(url, '_blank');
  if (win) win.opener = null;
  else window.location.assign(url); // pop-up blocked
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Saves a protected file to disk. The server's filename wins over `fallbackName`. */
export async function downloadFile(endpoint, fallbackName = 'download') {
  const { blob, filename } = await fetchProtectedFile(endpoint);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Resolves a media / poster path to a fully accessible URL.
 * Handles data URIs, absolute URLs, and relative upload paths.
 */
export function getMediaUrl(path) {
  if (!path) return '';
  if (path.startsWith('data:') || path.startsWith('blob:') || path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const baseUrl = import.meta.env.VITE_API_URL || 
    (import.meta.env.DEV ? 'http://localhost:5000' : '/recruitment');
  // Remove /api suffix if present to get the server root
  const serverBase = baseUrl.replace(/\/api\/?$/, '');
  return `${serverBase}${path.startsWith('/') ? path : '/' + path}`;
}

export { apiRequest };

