const PRIMARY_API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';
const FALLBACK_API = 'http://localhost:5000/api/v1';

export async function apiRaw(path, { token, ...opts } = {}) {
  const teamToken = localStorage.getItem('astittva_team_token');
  const mainToken = localStorage.getItem('astittva_token');
  const authToken = token || teamToken || mainToken;

  const doFetch = async (bearer) => {
    const headers = {
      'Content-Type': 'application/json',
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(opts.headers || {}),
    };

    try {
      return await fetch(PRIMARY_API + path, { ...opts, headers });
    } catch (err) {
      if (PRIMARY_API !== FALLBACK_API) {
        try {
          return await fetch(FALLBACK_API + path, { ...opts, headers });
        } catch (fallbackErr) {
          throw Error('Failed to connect to Team Management backend server on port 5000 or 5001.');
        }
      }
      throw Error('Failed to connect to backend server. Please verify port 5000 is running.');
    }
  };

  let res = await doFetch(authToken);

  if (res.status === 401 && !path.startsWith('/auth/login')) {
    if (teamToken && mainToken && authToken !== mainToken) {
      localStorage.removeItem('astittva_team_token');
      res = await doFetch(mainToken);
    }
    if (res.status === 401 && typeof window !== 'undefined') {
      localStorage.removeItem('astittva_team_token');
      localStorage.removeItem('astittva_token');
      window.dispatchEvent(new CustomEvent('astittva:session-expired'));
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
