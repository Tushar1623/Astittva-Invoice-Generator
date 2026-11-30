import React from 'react';
import { 
  PlusCircle, 
  History, 
  LayoutDashboard, 
  Settings as SettingsIcon,
  UploadCloud,
  Trash2,
  Database,
  User,
  LogOut,
  FileText,
  Users,
  Award,
  TrendingUp
} from 'lucide-react';

export default function Header({ 
  activeModule = 'invoicing',
  setActiveModule,
  currentTeamSubPage = 'dashboard',
  onSelectTeamSubPage = null,
  activeTab, 
  setActiveTab, 
  onOpenSettings, 
  onOpenImport, 
  onOpenTrash,
  currentUser = null,
  onLogout = null
}) {
  return (
    <header className="app-header no-print">
      <div className="header-inner">
        {/* Brand Logo & Title */}
        <div className="brand-section" onClick={() => { setActiveModule('invoicing'); setActiveTab('dashboard'); }} title="Back to Dashboard">
          <div className="brand-logo-container">
            <img src="/logo.png" alt="ASTITTVA Logo" className="brand-logo-img" />
          </div>
          <div className="brand-title-group">
            <h1>
              <span>ASTITTVA MARKETING</span>
            </h1>
            <div className="brand-subtitle-row">
              <span className="brand-subtitle">
                {activeModule === 'team' ? 'Team Management System' : 'Tax Invoice Engine'}
              </span>
              <span className="brand-status-chip">
                <span className="status-dot"></span>
                <span>MongoDB Atlas</span>
              </span>
            </div>
          </div>
        </div>

        {/* Center: Module Switcher (Invoice Engine vs Team Management) */}
        <div className="segmented-control">
          <button
            type="button"
            onClick={() => setActiveModule('invoicing')}
            className={`segmented-control-btn ${activeModule === 'invoicing' ? 'active-invoice' : ''}`}
            title="Tax Invoice Generation & Billing Engine"
          >
            <FileText size={15} />
            <span>Tax Invoices</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveModule('team')}
            className={`segmented-control-btn ${(activeModule === 'team' && currentTeamSubPage !== 'incentives') ? 'active-team' : ''}`}
            title="Team & Hierarchy Management"
          >
            <Users size={15} />
            <span>Team Management</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveModule('team');
              if (onSelectTeamSubPage) onSelectTeamSubPage('incentives');
            }}
            className={`segmented-control-btn ${(activeModule === 'team' && currentTeamSubPage === 'incentives') ? 'active-incentive' : ''}`}
            title="Incentive Policy & Slabs"
          >
            <Award size={15} />
            <span>Incentive Policy &amp; Slabs</span>
          </button>
        </div>

        {/* Navigation Tabs & Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          {activeModule === 'invoicing' && (
            <>
              <nav className="header-nav">
                <button
                  onClick={() => setActiveTab('dashboard')}
                  className={`nav-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
                >
                  <LayoutDashboard size={16} />
                  <span>Dashboard</span>
                </button>

                <button
                  onClick={() => setActiveTab('create')}
                  className={`nav-btn ${activeTab === 'create' ? 'active' : ''}`}
                >
                  <PlusCircle size={16} />
                  <span>Create Invoice</span>
                </button>

                <button
                  onClick={() => setActiveTab('history')}
                  className={`nav-btn ${activeTab === 'history' ? 'active' : ''}`}
                >
                  <History size={16} />
                  <span>Records</span>
                </button>

                <button
                  onClick={() => setActiveTab('commissions')}
                  className={`nav-btn ${activeTab === 'commissions' ? 'active' : ''}`}
                >
                  <TrendingUp size={16} />
                  <span>Commission &amp; CTC</span>
                </button>
              </nav>

              {/* Import Receipts Button */}
              <button
                onClick={onOpenImport}
                className="btn btn-secondary"
                style={{ padding: '0.45rem 0.85rem', fontSize: '0.84rem', fontWeight: 700 }}
                title="Import Historical Receipt PDFs and Images"
              >
                <UploadCloud size={16} color="var(--gold-600)" />
                <span>Import</span>
              </button>

              {/* Trash Button */}
              <button
                onClick={onOpenTrash}
                className="header-settings-btn"
                title="Manage Trash & Soft-deleted Invoices"
                aria-label="Trash"
              >
                <Trash2 size={16} />
              </button>

              {/* Company & Bank Settings */}
              <button
                onClick={onOpenSettings}
                className="header-settings-btn"
                title="Configure Company, Bank & Tax Settings"
                aria-label="Settings"
              >
                <SettingsIcon size={16} />
              </button>
            </>
          )}

          {/* User Profile Pill & Logout */}
          {currentUser && (
            <div className="user-profile-badge">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <div style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '50%',
                  background: '#fef3c7',
                  color: '#b45309',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: '0.75rem'
                }}>
                  {currentUser.name ? currentUser.name[0].toUpperCase() : 'A'}
                </div>
                <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>
                  {currentUser.name || 'Admin'}
                </span>
                <span className="badge badge-gold" style={{ fontSize: '0.62rem', padding: '0.1rem 0.4rem' }}>
                  {currentUser.role || 'ADMIN'}
                </span>
              </div>

              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#94a3b8',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    padding: '0.2rem',
                    marginLeft: '0.15rem',
                    borderRadius: '4px',
                    transition: 'color 0.15s ease'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.color = '#ef4444'}
                  onMouseLeave={(e) => e.currentTarget.style.color = '#94a3b8'}
                  title="Log Out of System"
                >
                  <LogOut size={15} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
