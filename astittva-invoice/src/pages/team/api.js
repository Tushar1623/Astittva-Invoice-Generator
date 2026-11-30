export function getTeamApiBase() {
  const customTeamUrl = import.meta.env.VITE_TEAM_API_URL;
  if (customTeamUrl && (customTeamUrl.startsWith('http://') || customTeamUrl.startsWith('https://'))) {
    return customTeamUrl.replace(/\/$/, '');
  }

  // If VITE_API_URL is configured as a remote URL (e.g. on Render)
  const mainApiUrl = import.meta.env.VITE_API_URL;
  if (mainApiUrl && (mainApiUrl.startsWith('http://') || mainApiUrl.startsWith('https://'))) {
    const origin = mainApiUrl.replace(/\/api\/?$/, '').replace(/\/$/, '');
    return `${origin}/api/v1`;
  }

  return (customTeamUrl && customTeamUrl.trim()) || '/api/v1';
}

export const API = getTeamApiBase();

export async function apiRaw(path, { token, ...opts } = {}) {
  const authToken = token || localStorage.getItem('astittva_team_token') || localStorage.getItem('astittva_token');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const targetUrl = API + normalizedPath;

  let res;
  try {
    res = await fetch(targetUrl, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(opts.headers || {}),
      },
    });
  } catch (netErr) {
    // If remote URL fails, attempt relative failover (useful if deployed behind a reverse proxy)
    if (API.startsWith('http')) {
      try {
        res = await fetch(`/api/v1${normalizedPath}`, {
          ...opts,
          headers: {
            'Content-Type': 'application/json',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
            ...(opts.headers || {}),
          },
        });
      } catch (fallbackErr) {
        throw Error(`Network error connecting to Team API: ${netErr.message}`);
      }
    } else {
      throw Error(`Network error connecting to Team API: ${netErr.message}`);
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
