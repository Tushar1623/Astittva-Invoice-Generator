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
  const teamToken = localStorage.getItem('astittva_team_token');
  const mainToken = localStorage.getItem('astittva_token');
  const authToken = token || teamToken || mainToken;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const targetUrl = API + normalizedPath;

  const doFetch = async (bearer) => {
    const headers = {
      'Content-Type': 'application/json',
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(opts.headers || {}),
    };

    try {
      return await fetch(targetUrl, { ...opts, headers });
    } catch (netErr) {
      // If remote URL fails, attempt relative failover (useful if deployed behind a reverse proxy)
      if (API.startsWith('http')) {
        try {
          return await fetch(`/api/v1${normalizedPath}`, { ...opts, headers });
        } catch (fallbackErr) {
          throw Error(`Network error connecting to Team API: ${netErr.message}`);
        }
      }
      throw Error(`Network error connecting to Team API: ${netErr.message}`);
    }
  };

  let res = await doFetch(authToken);

  // If the stored team token is expired/invalid, clear it and retry once with main astittva_token
  if (res.status === 401 && !normalizedPath.startsWith('/auth/login')) {
    if (teamToken && mainToken && authToken !== mainToken) {
      localStorage.removeItem('astittva_team_token');
      res = await doFetch(mainToken);
    }
    if (res.status === 401 && typeof window !== 'undefined') {
      localStorage.removeItem('astittva_team_token');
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
