import React, { useEffect, useState } from 'react';
import { api } from './api';
import DashboardPage from './pages/DashboardPage';
import DirectoryPage from './pages/DirectoryPage';
import AddEmployeePage from './pages/AddEmployeePage';
import EmployeeProfilePage from './pages/EmployeeProfilePage';
import PositionsPage from './pages/PositionsPage';
import DivisionsPage from './pages/DivisionsPage';
import GmDashboardPage from './pages/GmDashboardPage';
import HierarchyPage from './pages/HierarchyPage';
import HistoryPage from './pages/HistoryPage';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'gm-dashboard', label: 'GM Dashboard' },
  { id: 'divisions', label: 'Division Management' },
  { id: 'directory', label: 'Employee Directory' },
  { id: 'add-employee', label: 'Add Employee' },
  { id: 'positions', label: 'Position Management' },
  { id: 'hierarchy', label: 'Organizational Hierarchy' },
  { id: 'history', label: 'Employee History' },
];

export default function App() {
  const [email, setEmail] = useState('admin@astittva.com');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState(() => localStorage.getItem('astittva_token') || '');
  const [user, setUser] = useState(null);
  const [page, setPage] = useState('dashboard');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onExpired = () => {
      localStorage.removeItem('astittva_token');
      localStorage.removeItem('astittva_team_token');
      setToken('');
      setUser(null);
      setError('Your session expired. Please sign in again.');
    };
    window.addEventListener('astittva:session-expired', onExpired);
    return () => window.removeEventListener('astittva:session-expired', onExpired);
  }, []);

  useEffect(() => {
    if (token && !user) {
      api('/auth/me', { token })
        .then(setUser)
        .catch(() => {
          localStorage.removeItem('astittva_token');
          setToken('');
        });
    }
  }, [token, user]);

  async function login(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const d = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      localStorage.setItem('astittva_token', d.token);
      setToken(d.token);
      setUser(d.user);
      setPassword('');
    } catch (x) {
      setError(x.message);
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    localStorage.removeItem('astittva_token');
    setToken('');
    setUser(null);
    setPage('dashboard');
  }

  function openEmployee(id) {
    setSelectedEmployeeId(id);
    setPage('profile');
    setSidebarOpen(false);
  }

  function navigate(target) {
    setPage(target);
    setSidebarOpen(false);
  }

  if (!token || !user) {
    return (
      <main className="login">
        <div className="brand">
          <div className="mark">A</div>
          <h1>Astittva</h1>
          <p>Team Management System</p>
        </div>
        <form className="panel" onSubmit={login}>
          <h2>Sign in to your account</h2>
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="username"
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </label>
          {error && <p className="error">{error}</p>}
          <button disabled={busy}>{busy ? 'Signing in…' : 'Sign In'}</button>
          <small>Administrator account is created by the backend seed command.</small>
        </form>
      </main>
    );
  }

  return (
    <div className="shell">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-head">
          <div className="mark">A</div>
          <div>
            <strong>Astittva</strong>
            <div className="muted">Team Management</div>
          </div>
        </div>
        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              className={`nav-btn ${page === item.id ? 'active' : ''}`}
              onClick={() => navigate(item.id)}
            >
              {item.label}
            </button>
          ))}
          <a
            href={import.meta.env.VITE_INVOICE_APP_URL || 'http://localhost:5173'}
            target="_blank"
            rel="noopener noreferrer"
            className="nav-btn"
            style={{ marginTop: 8, borderTop: '1px solid #223044', paddingTop: 12, textDecoration: 'none', display: 'flex', alignItems: 'center' }}
          >
            Invoice Generator ↗
          </a>
        </nav>
        <div className="sidebar-foot">
          <div>{user.email}</div>
          <div>{user.role}{user.branch?.name ? ` · ${user.branch.name}` : ''}</div>
        </div>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <div className="actions-row">
            <button className="secondary sm mobile-only" onClick={() => setSidebarOpen(!sidebarOpen)}>
              ☰ Menu
            </button>
            <strong>Employee, GM &amp; Division Management</strong>
          </div>
          <button className="secondary sm" onClick={signOut}>Sign out</button>
        </header>

        <main className="content">
          {page === 'dashboard' && (
            <DashboardPage token={token} onNavigate={navigate} onOpenEmployee={openEmployee} />
          )}
          {page === 'gm-dashboard' && (
            <GmDashboardPage token={token} onOpenEmployee={openEmployee} />
          )}
          {page === 'divisions' && (
            <DivisionsPage token={token} userRole={user.role} onOpenEmployee={openEmployee} />
          )}
          {page === 'directory' && (
            <DirectoryPage token={token} canViewSalary={user.canViewSalary} onNavigate={navigate} onOpenEmployee={openEmployee} />
          )}
          {page === 'add-employee' && (
            <AddEmployeePage token={token} userRole={user.role} onNavigate={navigate} onCreated={openEmployee} />
          )}
          {page === 'profile' && selectedEmployeeId && (
            <EmployeeProfilePage
              token={token}
              employeeId={selectedEmployeeId}
              userRole={user.role}
              canViewSalary={user.canViewSalary}
              onBack={() => navigate('directory')}
              onOpenEmployee={openEmployee}
            />
          )}
          {page === 'positions' && (
            <PositionsPage token={token} userRole={user.role} />
          )}
          {page === 'hierarchy' && (
            <HierarchyPage token={token} userRole={user.role} onOpenEmployee={openEmployee} />
          )}
          {page === 'history' && (
            <HistoryPage token={token} userRole={user.role} onOpenEmployee={openEmployee} />
          )}
        </main>
      </div>
    </div>
  );
}
