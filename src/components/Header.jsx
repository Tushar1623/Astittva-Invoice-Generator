import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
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
  TrendingUp,
  Menu,
  X,
  ChevronRight,
  Shield,
  Sparkles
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const drawerRef = useRef(null);
  const toggleBtnRef = useRef(null);

  // Close mobile drawer automatically on any route/module/tab change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [activeModule, activeTab, currentTeamSubPage]);

  // Lock background scroll, trap focus inside mobile drawer, & handle ESC key
  useEffect(() => {
    if (!mobileMenuOpen) {
      document.body.style.overflow = '';
      return;
    }

    document.body.style.overflow = 'hidden';
    const focusTimer = setTimeout(() => {
      const closeBtn = drawerRef.current?.querySelector('[aria-label="Close menu"]');
      closeBtn?.focus();
    }, 10);

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMobileMenuOpen(false);
        toggleBtnRef.current?.focus();
        return;
      }

      if (e.key === 'Tab' && drawerRef.current) {
        const focusable = Array.from(
          drawerRef.current.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const handleSelectModule = (mod, subpage = null) => {
    setActiveModule(mod);
    if (subpage && onSelectTeamSubPage) {
      onSelectTeamSubPage(subpage);
    }
    setMobileMenuOpen(false);
  };

  const handleSelectTab = (tab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <header className="app-header no-print">
      {/* TIER 1: Primary Enterprise Header Bar */}
      <div className="header-top-bar">
        {/* Brand Section */}
        <div 
          className="brand-section" 
          onClick={() => { setActiveModule('invoicing'); setActiveTab('dashboard'); }} 
          title="Astittva Invoice & ERP Suite"
        >
          <div className="brand-logo-container">
            <img src="/logo.png" alt="ASTITTVA Logo" className="brand-logo-img" />
          </div>
          <div className="brand-title-group">
            <h1>
              <span>ASTITTVA MARKETING</span>
            </h1>
            <div className="brand-subtitle-row">
              <span className="brand-subtitle">
                {activeModule === 'team' ? 'Team Management' : 'Invoice & Billing Engine'}
              </span>
              <span className="brand-status-chip">
                <span className="status-dot"></span>
                <span>Live Atlas</span>
              </span>
            </div>
          </div>
        </div>

        {/* Center: Module Switcher (Desktop) */}
        <div className="header-module-nav">
          <div className="segmented-control">
            <button
              type="button"
              onClick={() => handleSelectModule('invoicing')}
              className={`segmented-control-btn ${activeModule === 'invoicing' ? 'active-invoice' : ''}`}
              title="Tax Invoice Generation & Billing Engine"
            >
              <FileText size={15} />
              <span>Tax Invoices</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectModule('team', 'dashboard')}
              className={`segmented-control-btn ${(activeModule === 'team' && currentTeamSubPage !== 'incentives') ? 'active-team' : ''}`}
              title="Team & Hierarchy Management"
            >
              <Users size={15} />
              <span>Team Management</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectModule('team', 'incentives')}
              className={`segmented-control-btn ${(activeModule === 'team' && currentTeamSubPage === 'incentives') ? 'active-incentive' : ''}`}
              title="Incentive Policy & Marginal CTC Slabs"
            >
              <Award size={15} />
              <span>Incentive Policy</span>
            </button>
          </div>
        </div>

        {/* Right: Actions, Utilities & User Profile (Desktop) */}
        <div className="header-desktop-actions">
          {activeModule === 'invoicing' && (
            <div className="header-invoice-actions">
              <button
                type="button"
                onClick={onOpenImport}
                className="btn btn-secondary header-import-btn"
                title="Import Historical Receipt PDFs and Images"
              >
                <UploadCloud size={15} color="var(--gold-600)" />
                <span>Import</span>
              </button>

              <button
                type="button"
                onClick={onOpenTrash}
                className="header-settings-btn"
                title="Manage Trash & Deleted Invoices"
                aria-label="Trash"
              >
                <Trash2 size={16} />
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                className="header-settings-btn"
                title="Configure Company, Bank & Tax Settings"
                aria-label="Settings"
              >
                <SettingsIcon size={16} />
              </button>
            </div>
          )}

          {/* User Profile Pill */}
          {currentUser && (
            <div className="user-profile-badge">
              <div className="header-user-info">
                <div className="user-avatar-initial">
                  {currentUser.name ? currentUser.name[0].toUpperCase() : 'A'}
                </div>
                <div className="header-user-meta">
                  <span className="header-user-name">
                    {currentUser.name || 'Admin'}
                  </span>
                  <span className="header-user-role">
                    {currentUser.role || 'ADMIN'}
                  </span>
                </div>
              </div>

              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="user-logout-btn"
                  title="Sign Out of Astittva System"
                  aria-label="Sign Out of Astittva System"
                >
                  <LogOut size={15} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right: Mobile Elements (< 1024px) */}
        <div className="header-mobile-controls">
          {activeModule === 'invoicing' && (
            <button
              type="button"
              onClick={() => handleSelectTab('create')}
              className="btn btn-primary header-mobile-create-btn"
              title="Create New Invoice"
            >
              <PlusCircle size={15} />
              <span>+ Invoice</span>
            </button>
          )}

          <button
            ref={toggleBtnRef}
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="header-mobile-toggle"
            aria-label="Toggle Navigation Menu"
            aria-expanded={mobileMenuOpen}
            title="Menu"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {/* TIER 2: Secondary View Navigation (Shown for Tax Invoices) */}
      {activeModule === 'invoicing' && (
        <div className="header-subnav-bar">
          <div className="header-subnav-inner">
            <nav className="header-subnav-tabs">
              <button
                onClick={() => handleSelectTab('dashboard')}
                className={`subnav-tab-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
              >
                <LayoutDashboard size={15} />
                <span>Dashboard</span>
              </button>

              <button
                onClick={() => handleSelectTab('create')}
                className={`subnav-tab-btn create-tab ${activeTab === 'create' ? 'active' : ''}`}
              >
                <PlusCircle size={15} />
                <span>Create Invoice</span>
              </button>

              <button
                onClick={() => handleSelectTab('history')}
                className={`subnav-tab-btn ${activeTab === 'history' ? 'active' : ''}`}
              >
                <History size={15} />
                <span>Invoice Records</span>
              </button>

              <button
                onClick={() => handleSelectTab('commissions')}
                className={`subnav-tab-btn ${activeTab === 'commissions' ? 'active' : ''}`}
              >
                <TrendingUp size={15} />
                <span>Commission &amp; CTC</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTab('templates')}
                className={`subnav-tab-btn ${activeTab === 'templates' ? 'active' : ''}`}
                aria-label="Invoice Templates"
              >
                <FileText size={15} />
                <span>Invoice Templates</span>
              </button>
            </nav>

            <div className="header-subnav-meta">
              <span className="subnav-meta-chip">
                <span className="status-dot"></span>
                <span>MongoDB Atlas Sync</span>
              </span>
              <span className="subnav-rera-text">
                RERA: <strong>WBRERA/A/NOR/2026/001132</strong>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* MOBILE DRAWER OVERLAY & MENU (Rendered via React Portal at document.body) */}
      {mobileMenuOpen && typeof document !== 'undefined' && createPortal(
        <>
          <div 
            className="mobile-drawer-overlay" 
            onClick={() => setMobileMenuOpen(false)} 
          />
          <div ref={drawerRef} className="mobile-drawer" role="dialog" aria-modal="true" aria-label="Navigation Menu">
            {/* Drawer Header */}
            <div className="mobile-drawer-header">
              <div className="mobile-drawer-brand">
                <img src="/logo.png" alt="ASTITTVA" className="mobile-drawer-logo" />
                <div>
                  <div className="mobile-drawer-brand-title">ASTITTVA ERP</div>
                  <div className="mobile-drawer-brand-sub">Management Suite</div>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setMobileMenuOpen(false)} 
                className="header-settings-btn mobile-drawer-close-btn"
                aria-label="Close menu"
              >
                <X size={18} />
              </button>
            </div>

            {/* Drawer User Card */}
            {currentUser && (
              <div className="mobile-drawer-user">
                <div className="mobile-drawer-user-row">
                  <div className="user-avatar-initial mobile-drawer-user-avatar">
                    {currentUser.name ? currentUser.name[0].toUpperCase() : 'A'}
                  </div>
                  <div>
                    <div className="mobile-drawer-user-name">
                      {currentUser.name || 'Admin'}
                    </div>
                    <div className="mobile-drawer-user-email">
                      {currentUser.email || 'admin@astittva.com'} · <span className="badge badge-gold">{currentUser.role || 'ADMIN'}</span>
                    </div>
                  </div>
                </div>

                {onLogout && (
                  <button
                    type="button"
                    onClick={() => { onLogout(); setMobileMenuOpen(false); }}
                    className="btn btn-secondary mobile-drawer-logout-btn"
                  >
                    <LogOut size={14} />
                    <span>Sign Out</span>
                  </button>
                )}
              </div>
            )}

            {/* Drawer Sections */}
            <div className="mobile-drawer-content">
              {/* ERP Module Section */}
              <div className="mobile-drawer-section">
                <div className="mobile-section-title">ERP Core Modules</div>
                <div className="mobile-nav-list">
                  <button
                    type="button"
                    onClick={() => handleSelectModule('invoicing')}
                    className={`mobile-nav-item ${activeModule === 'invoicing' ? 'active' : ''}`}
                  >
                    <FileText size={17} color={activeModule === 'invoicing' ? '#d97706' : '#64748b'} />
                    <span>Tax Invoice Engine</span>
                    <ChevronRight size={14} className="mobile-nav-chevron" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectModule('team', 'dashboard')}
                    className={`mobile-nav-item ${(activeModule === 'team' && currentTeamSubPage !== 'incentives') ? 'active' : ''}`}
                  >
                    <Users size={17} color={(activeModule === 'team' && currentTeamSubPage !== 'incentives') ? '#2563eb' : '#64748b'} />
                    <span>Team Management</span>
                    <ChevronRight size={14} className="mobile-nav-chevron" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectModule('team', 'incentives')}
                    className={`mobile-nav-item ${(activeModule === 'team' && currentTeamSubPage === 'incentives') ? 'active' : ''}`}
                  >
                    <Award size={17} color={(activeModule === 'team' && currentTeamSubPage === 'incentives') ? '#059669' : '#64748b'} />
                    <span>Incentive Policy &amp; Slabs</span>
                    <ChevronRight size={14} className="mobile-nav-chevron" />
                  </button>
                </div>
              </div>

              {/* Invoicing Views (if active) */}
              {activeModule === 'invoicing' && (
                <div className="mobile-drawer-section">
                  <div className="mobile-section-title">Invoice Views</div>
                  <div className="mobile-nav-list">
                    <button
                      type="button"
                      onClick={() => handleSelectTab('dashboard')}
                      className={`mobile-nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
                    >
                      <LayoutDashboard size={16} />
                      <span>Dashboard Overview</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectTab('create')}
                      className={`mobile-nav-item ${activeTab === 'create' ? 'active' : ''}`}
                    >
                      <PlusCircle size={16} color="var(--gold-600)" />
                      <span>+ Create New Invoice</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectTab('history')}
                      className={`mobile-nav-item ${activeTab === 'history' ? 'active' : ''}`}
                    >
                      <History size={16} />
                      <span>Invoice Records</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectTab('commissions')}
                      className={`mobile-nav-item ${activeTab === 'commissions' ? 'active' : ''}`}
                    >
                      <TrendingUp size={16} />
                      <span>Commission &amp; CTC Analytics</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectTab('templates')}
                      className={`mobile-nav-item ${activeTab === 'templates' ? 'active' : ''}`}
                      aria-label="Invoice Templates"
                    >
                      <FileText size={16} />
                      <span>Invoice Templates</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Utilities & Config */}
              <div className="mobile-drawer-section">
                <div className="mobile-section-title">Utilities &amp; Tools</div>
                <div className="mobile-nav-list">
                  <button
                    type="button"
                    onClick={() => { onOpenImport(); setMobileMenuOpen(false); }}
                    className="mobile-nav-item"
                  >
                    <UploadCloud size={16} color="var(--gold-600)" />
                    <span>Import Historical Receipts</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { onOpenTrash(); setMobileMenuOpen(false); }}
                    className="mobile-nav-item"
                  >
                    <Trash2 size={16} color="var(--danger)" />
                    <span>Recycle Bin &amp; Trash</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { onOpenSettings(); setMobileMenuOpen(false); }}
                    className="mobile-nav-item"
                  >
                    <SettingsIcon size={16} />
                    <span>Company &amp; Bank Settings</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="mobile-drawer-footer">
              <div className="mobile-drawer-status">
                <span className="status-dot"></span>
                <span>MongoDB Atlas Database Connected</span>
              </div>
              <div className="mobile-drawer-rera">
                WBRERA/A/NOR/2026/001132 · Astittva Enterprise
              </div>
            </div>
          </div>
        </>,
        document.body
      )}
    </header>
  );
}
