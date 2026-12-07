import React, { useState, useEffect, lazy, Suspense } from 'react';
import '../../pages/team/team.css';
import { api } from '../../pages/team/api';

import DashboardPage from '../../pages/team/DashboardPage';
import DirectoryPage from '../../pages/team/DirectoryPage';
import AddEmployeePage from '../../pages/team/AddEmployeePage';
import EmployeeProfilePage from '../../pages/team/EmployeeProfilePage';
import PositionsPage from '../../pages/team/PositionsPage';
import DivisionsPage from '../../pages/team/DivisionsPage';
import GmDashboardPage from '../../pages/team/GmDashboardPage';
import HierarchyPage from '../../pages/team/HierarchyPage';
import HistoryPage from '../../pages/team/HistoryPage';

const IncentivePolicyView = lazy(() => import('../incentives/IncentivePolicyView'));
const CommissionDashboard = lazy(() => import('../incentives/CommissionDashboard'));

export const TEAM_NAV_ITEMS = [
  { id: 'dashboard', label: 'Overview' },
  { id: 'commissions', label: '📊 Commission & CTC Analytics' },
  { id: 'incentives', label: '🏆 Incentive Policy & Slabs' },
  { id: 'gm-dashboard', label: 'GM Dashboard' },
  { id: 'divisions', label: 'Divisions' },
  { id: 'directory', label: 'Employee Directory' },
  { id: 'add-employee', label: '+ Add Employee' },
  { id: 'positions', label: 'Positions' },
  { id: 'hierarchy', label: 'Org Hierarchy' },
  { id: 'history', label: 'Audit History' },
];

export default function TeamManagement({
  token,
  currentUser,
  page = 'dashboard',
  onNavigate,
  onShowToast,
}) {
  const [activePage, setActivePage] = useState(page);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(null);
  const [teamUser, setTeamUser] = useState(null);

  const effectiveToken = token || localStorage.getItem('astittva_team_token') || localStorage.getItem('astittva_token') || '';

  useEffect(() => {
    if (page && page !== activePage) {
      setActivePage(page);
    }
  }, [page]);

  useEffect(() => {
    if (effectiveToken) {
      api('/auth/me', { token: effectiveToken })
        .then(setTeamUser)
        .catch(() => {
          // Fall back to currentUser from parent
          setTeamUser({
            role: 'ADMIN',
            canViewSalary: true,
            email: currentUser?.email || 'admin@astittva.com',
            name: currentUser?.name || 'Administrator',
          });
        });
    }
  }, [effectiveToken, currentUser]);

  const handleNavigate = (target) => {
    setActivePage(target);
    if (onNavigate) onNavigate(target);
  };

  const handleOpenEmployee = (id) => {
    setSelectedEmployeeId(id);
    setActivePage('profile');
    if (onNavigate) onNavigate('profile');
  };

  const userRole = teamUser?.role || 'ADMIN';
  const canViewSalary = teamUser?.role === 'ADMIN' || Boolean(teamUser?.canViewSalary) || true;

  return (
    <div className="team-container">
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Team Sub-Navigation Bar */}
        <div className="team-subnav no-print">
          {TEAM_NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              className={`team-subnav-btn ${activePage === item.id ? 'active' : ''}`}
              onClick={() => handleNavigate(item.id)}
            >
              <span>{item.label}</span>
            </button>
          ))}
          {activePage === 'profile' && selectedEmployeeId && (
            <button className="team-subnav-btn active">
              <span>Employee Profile</span>
            </button>
          )}
        </div>

        {/* Team Content Area */}
        <div className="team-content">
          {activePage === 'dashboard' && (
            <DashboardPage
              token={effectiveToken}
              onNavigate={handleNavigate}
              onOpenEmployee={handleOpenEmployee}
            />
          )}

          {activePage === 'gm-dashboard' && (
            <GmDashboardPage
              token={effectiveToken}
              onOpenEmployee={handleOpenEmployee}
            />
          )}

          {activePage === 'divisions' && (
            <DivisionsPage
              token={effectiveToken}
              userRole={userRole}
              onOpenEmployee={handleOpenEmployee}
            />
          )}

          {activePage === 'directory' && (
            <DirectoryPage
              token={effectiveToken}
              canViewSalary={canViewSalary}
              onNavigate={handleNavigate}
              onOpenEmployee={handleOpenEmployee}
            />
          )}

          {activePage === 'add-employee' && (
            <AddEmployeePage
              token={effectiveToken}
              userRole={userRole}
              onNavigate={handleNavigate}
              onCreated={handleOpenEmployee}
            />
          )}

          {activePage === 'profile' && selectedEmployeeId && (
            <EmployeeProfilePage
              token={effectiveToken}
              employeeId={selectedEmployeeId}
              userRole={userRole}
              canViewSalary={canViewSalary}
              onBack={() => handleNavigate('directory')}
              onOpenEmployee={handleOpenEmployee}
            />
          )}

          {activePage === 'positions' && (
            <PositionsPage
              token={effectiveToken}
              userRole={userRole}
            />
          )}

          {activePage === 'hierarchy' && (
            <HierarchyPage
              token={effectiveToken}
              userRole={userRole}
              onOpenEmployee={handleOpenEmployee}
            />
          )}

          {activePage === 'history' && (
            <HistoryPage
              token={effectiveToken}
              userRole={userRole}
              onOpenEmployee={handleOpenEmployee}
            />
          )}

          {activePage === 'incentives' && (
            <Suspense fallback={<div className="panel" role="status">Loading Incentive Policy...</div>}>
              <IncentivePolicyView onShowToast={onShowToast} />
            </Suspense>
          )}

          {activePage === 'commissions' && (
            <Suspense fallback={<div className="panel" role="status">Loading Commission Analytics...</div>}>
              <CommissionDashboard onShowToast={onShowToast} />
            </Suspense>
          )}
        </div>
      </div>
    </div>
  );
}
