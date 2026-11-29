const API = import.meta.env.VITE_TEAM_API_URL || '/api/v1';

export async function apiRaw(path, { token, ...opts } = {}) {
  const authToken = token || localStorage.getItem('astittva_team_token') || localStorage.getItem('astittva_token');
  const res = await fetch(API + path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(opts.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Error(body.message || `Request failed (${res.status})`);
  return body;
}

export async function api(path, options = {}) {
  const body = await apiRaw(path, options);
  return body.data ?? body;
}

export const DESIGNATION_LABELS = {
  GENERAL_MANAGER: 'General Manager',
  MANAGER: 'Manager',
  DEPUTY_MANAGER: 'Deputy Manager',
  SALES_EXECUTIVE: 'Sales Executive',
  TELECALLER: 'Telecaller',
};

export const DESIGNATIONS = Object.entries(DESIGNATION_LABELS).map(([value, label]) => ({
  value,
  label,
}));

export function formatINR(value) {
  const num = Number(value || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(num) ? num : 0);
}
