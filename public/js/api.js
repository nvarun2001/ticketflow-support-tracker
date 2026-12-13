import { getCurrentIdToken, logoutUser } from './auth.js';

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiRequest(endpoint, options = {}) {
  const {
    method = 'GET',
    body = null,
    params = null,
    redirectOnUnauthorized = true
  } = options;

  let url = endpoint.startsWith('/api') ? endpoint : `/api${endpoint}`;
  if (params && typeof params === 'object') {
    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        searchParams.set(key, String(value).trim());
      }
    }
    const qs = searchParams.toString();
    if (qs) {
      url += (url.includes('?') ? '&' : '?') + qs;
    }
  }

  const token = await getCurrentIdToken();
  if (!token) {
    if (redirectOnUnauthorized) {
      window.location.replace('/index.html');
    }
    throw new ApiError(401, 'Authentication required.');
  }

  const headers = {
    Authorization: `Bearer ${token}`
  };

  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new ApiError(0, 'Network connection failed. Please check your internet connection and retry.');
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (response.status === 401 && redirectOnUnauthorized) {
    await logoutUser(false);
    window.location.replace('/index.html?reason=session-expired');
    throw new ApiError(401, payload?.message || 'Your session has expired.');
  }

  if (!response.ok || !payload?.success) {
    throw new ApiError(
      response.status,
      payload?.message || `Request failed with status ${response.status}.`
    );
  }

  return payload;
}

export const api = {
  get: (endpoint, params, options = {}) =>
    apiRequest(endpoint, { method: 'GET', params, ...options }),
  post: (endpoint, body, options = {}) =>
    apiRequest(endpoint, { method: 'POST', body, ...options }),
  patch: (endpoint, body, options = {}) =>
    apiRequest(endpoint, { method: 'PATCH', body, ...options })
};
