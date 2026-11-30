const PRIMARY_API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';
const FALLBACK_API = 'http://localhost:5000/api/v1';

export async function apiRaw(path, { token, ...opts } = {}) {
  const authToken = token || localStorage.getItem('astittva_team_token') || localStorage.getItem('astittva_token');
  const headers = {
    'Content-Type': 'application/json',
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...(opts.headers || {}),
  };

  let res;
  try {
    res = await fetch(PRIMARY_API + path, { ...opts, headers });
  } catch (err) {
    if (PRIMARY_API !== FALLBACK_API) {
      try {
        res = await fetch(FALLBACK_API + path, { ...opts, headers });
      } catch (fallbackErr) {
        throw Error('Failed to connect to Team Management backend server on port 5000 or 5001.');
      }
    } else {
      throw Error('Failed to connect to backend server. Please verify port 5000 is running.');
    }
  }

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
