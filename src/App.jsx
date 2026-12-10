import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import Header from './components/Header';
import Dashboard from './components/Dashboard';
import ConfirmDialog from './components/ConfirmDialog';
import Login from './components/Login';
import { api } from './services/api';
import { getStoredCompanyDetails, saveCompanyDetails } from './data/companyDetails';
import { CheckCircle2, AlertTriangle, X, FileText, PlusCircle } from 'lucide-react';

const InvoiceForm = lazy(() => import('./components/InvoiceForm'));
const InvoicePreview = lazy(() => import('./components/InvoicePreview'));
const InvoiceHistory = lazy(() => import('./components/InvoiceHistory'));
const SettingsModal = lazy(() => import('./components/SettingsModal'));
const ImportReceiptsModal = lazy(() => import('./components/ImportReceiptsModal'));
const TrashModal = lazy(() => import('./components/TrashModal'));
const TeamManagement = lazy(() => import('./components/team/TeamManagement'));
const CommissionDashboard = lazy(() => import('./components/incentives/CommissionDashboard'));
const TemplateEditorPage = lazy(() => import('./components/templates/TemplateEditorPage'));

function ModuleFallback({ label = 'Loading module...' }) {
  return (
    <div className="card empty-state-box" role="status" aria-live="polite">
      <div className="skeleton-line lg" style={{ margin: '0 auto 0.75rem' }} />
      <div className="skeleton-line sm" style={{ margin: '0 auto' }} />
      <p className="empty-state-desc" style={{ marginTop: '0.85rem' }}>{label}</p>
    </div>
  );
}

const STORAGE_KEY_INVOICES = 'astittva_invoices';

export default function App() {
  // Authentication State (Single Authorized User)
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const savedUser = localStorage.getItem('astittva_user');
      const token = localStorage.getItem('astittva_token');
      if (token && savedUser) return JSON.parse(savedUser);
    } catch (e) {}
    return null;
  });

  const handleLoginSuccess = (user) => {
    setCurrentUser(user);
    showToast(`Welcome back, ${user.name || 'Admin'}!`);
    loadInvoicesFromBackend();
    loadSettingsFromBackend();
  };

  const handleLogout = () => {
    api.logout();
    setCurrentUser(null);
    showToast('You have been signed out successfully.');
  };

  // Active top-level module: 'invoicing' | 'team'
  const [activeModule, setActiveModule] = useState('invoicing');
  const [teamPage, setTeamPage] = useState('dashboard');

  // Navigation tabs: 'dashboard' | 'create' | 'preview' | 'history'
  const [activeTab, setActiveTab] = useState('dashboard');

  // Modals
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isTrashOpen, setIsTrashOpen] = useState(false);

  // Company Settings
  const [companyDetails, setCompanyDetails] = useState(getStoredCompanyDetails);

  // Toast Notification State
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = (message, type = 'success') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4000);
  };

  useEffect(() => {
    const handleSessionExpired = () => {
      api.logout();
      setCurrentUser(null);
      showToast('Your session expired. Please sign in again.', 'error');
    };
    window.addEventListener('astittva:session-expired', handleSessionExpired);
    return () => {
      window.removeEventListener('astittva:session-expired', handleSessionExpired);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Double-save guard
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);

  // In-app Confirm Dialog State
  const [confirmState, setConfirmState] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Confirm',
    variant: 'danger',
    onConfirm: null,
  });

  const closeConfirm = () => {
    setConfirmState((prev) => ({ ...prev, isOpen: false, onConfirm: null }));
  };

  // Invoices List
  const [invoices, setInvoices] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_INVOICES);
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return [];
  });

  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [isLoadingInvoices, setIsLoadingInvoices] = useState(true);

  // Fetch Invoices and Settings from MongoDB on mount
  useEffect(() => {
    loadInvoicesFromBackend();
    loadSettingsFromBackend();
  }, []);

  const loadInvoicesFromBackend = async () => {
    setIsLoadingInvoices(true);
    try {
      const res = await api.getInvoices();
      if (res.success && res.invoices) {
        setInvoices(res.invoices);
        localStorage.setItem(STORAGE_KEY_INVOICES, JSON.stringify(res.invoices));
      }
    } catch (err) {
      console.warn('Backend offline or connecting; using LocalStorage cache:', err.message);
    } finally {
      setIsLoadingInvoices(false);
    }
  };

  const loadSettingsFromBackend = async () => {
    try {
      const res = await api.getSettings();
      if (res.success && res.settings) {
        setCompanyDetails(res.settings);
        saveCompanyDetails(res.settings);
      }
    } catch (err) {
      console.warn('Could not load backend settings:', err.message);
    }
  };

  // Save or update company details
  const handleSaveCompanyDetails = async (newDetails) => {
    setCompanyDetails(newDetails);
    saveCompanyDetails(newDetails);
    try {
      await api.updateSettings(newDetails);
    } catch (err) {
      console.warn('Backend settings update warning:', err.message);
    }
    showToast('Company, Bank & Tax settings updated successfully!');
  };

  // Create or Update Invoice
  const handleSaveInvoice = async (invoiceObj, andPreview = false) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    try {
      let savedInvoice = invoiceObj;
      const invoiceId = invoiceObj._id || invoiceObj.id;
      const isExisting = Boolean(invoiceId);

      if (isExisting) {
        const res = await api.updateInvoice(String(invoiceId), invoiceObj);
        if (res.success && res.invoice) savedInvoice = res.invoice;
      } else {
        const res = await api.createInvoice(invoiceObj);
        if (res.success && res.invoice) savedInvoice = res.invoice;
      }

      await loadInvoicesFromBackend();
      setSelectedInvoice(savedInvoice);

      if (andPreview) {
        setActiveTab('preview');
        showToast(`Invoice ${savedInvoice.invoiceNumber} saved! Opening A4 preview.`);
      } else {
        showToast(`Invoice ${savedInvoice.invoiceNumber} recorded and saved to MongoDB Atlas!`);
        setActiveTab('dashboard');
      }
    } catch (err) {
      showToast(`Error saving invoice: ${err.message}`, 'error');
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  // Move Invoice to Trash
  const handleTrashInvoice = (targetOrId) => {
    const id = (targetOrId && typeof targetOrId === 'object') 
      ? (targetOrId._id || targetOrId.id) 
      : targetOrId;

    const target = (targetOrId && typeof targetOrId === 'object' && targetOrId.invoiceNumber)
      ? targetOrId
      : (invoices.find(i => (i._id === id || i.id === id)) || null);

    const num = target?.invoiceNumber || (typeof targetOrId === 'object' ? targetOrId.invoiceNumber : null) || 'this invoice';

    setConfirmState({
      isOpen: true,
      title: 'Move Invoice to Trash',
      message: `Move invoice "${num}" to Trash?\n\nYou can restore it anytime from the Trash bin.`,
      confirmText: 'Move to Trash',
      variant: 'danger',
      onConfirm: async () => {
        closeConfirm();
        try {
          if (id) {
            setInvoices(prev => prev.filter(i => (i._id !== id && i.id !== id)));
          }
          if (selectedInvoice?._id === id || selectedInvoice?.id === id) {
            setSelectedInvoice(null);
          }

          const res = await api.trashInvoice(id);
          await loadInvoicesFromBackend();
          showToast(res.message || `Invoice ${num} moved to Trash. You can restore it from Trash.`);
        } catch (err) {
          await loadInvoicesFromBackend();
          showToast(err.message, 'error');
        }
      },
    });
  };

  // Duplicate Invoice Workflow
  const handleDuplicateInvoice = async (inv) => {
    const today = new Date().toISOString().slice(0, 10);
    const duplicated = {
      ...inv,
      _id: undefined,
      id: undefined,
      invoiceNumber: '',
      autoAllocate: true,
      invoiceDate: today
    };
    setSelectedInvoice(duplicated);
    setActiveTab('create');
    showToast(`Cloned invoice details. Ready to issue next sequential number.`);
  };

  // Edit Previous Invoice
  const handleEditInvoice = (inv) => {
    setSelectedInvoice(inv);
    setActiveTab('create');
  };

  // View Invoice Preview
  const handleViewInvoice = (inv) => {
    setSelectedInvoice(inv);
    setActiveTab('preview');
  };

  // Start fresh new invoice
  const handleCreateNew = () => {
    setSelectedInvoice(null);
    setActiveTab('create');
  };

  // Handle successful import or removal from modal
  const handleImportVerified = async (newInv) => {
    await loadInvoicesFromBackend();
    if (newInv && newInv.invoiceNumber) {
      showToast(`Imported receipt verified and added as invoice ${newInv.invoiceNumber}!`);
    }
  };

  // Consolidated Toast + ConfirmDialog wrapper
  return (
    <>
      {!currentUser ? (
        <Login onLoginSuccess={handleLoginSuccess} />
      ) : (
        <div className="app-container">
          <Header 
            activeModule={activeModule}
            setActiveModule={setActiveModule}
            currentTeamSubPage={teamPage}
            onSelectTeamSubPage={(p) => setTeamPage(p)}
            activeTab={activeTab} 
            setActiveTab={setActiveTab} 
            onOpenSettings={() => setIsSettingsOpen(true)}
            onOpenImport={() => setIsImportOpen(true)}
            onOpenTrash={() => setIsTrashOpen(true)}
            currentUser={currentUser}
            onLogout={handleLogout}
          />

          {activeModule === 'team' ? (
            <Suspense fallback={<ModuleFallback label="Loading Team Management..." />}>
              <TeamManagement
                token={localStorage.getItem('astittva_team_token') || localStorage.getItem('astittva_token')}
                currentUser={currentUser}
                page={teamPage}
                onNavigate={(p) => setTeamPage(p)}
                onShowToast={showToast}
              />
            </Suspense>
          ) : (
            <main className="main-content">
              {activeTab === 'dashboard' && (
                <Dashboard
                  invoices={invoices}
                  isLoading={isLoadingInvoices}
                  companyDetails={companyDetails}
                  onCreateNew={handleCreateNew}
                  onViewInvoice={handleViewInvoice}
                  onEditInvoice={handleEditInvoice}
                  onDuplicateInvoice={handleDuplicateInvoice}
                  onDeleteInvoice={handleTrashInvoice}
                  onOpenSettings={() => setIsSettingsOpen(true)}
                  onOpenImport={() => setIsImportOpen(true)}
                />
              )}

              {activeTab === 'create' && (
                <Suspense fallback={<ModuleFallback label="Loading Invoice Editor..." />}>
                  <InvoiceForm
                    key={selectedInvoice?._id || selectedInvoice?.id || 'new'}
                    initialInvoice={selectedInvoice}
                    companyDetails={companyDetails}
                    lastInvoice={invoices && invoices.length > 0 ? invoices[0] : null}
                    isSaving={isSaving}
                    onSave={(inv) => handleSaveInvoice(inv, false)}
                    onSaveAndPreview={(inv) => handleSaveInvoice(inv, true)}
                    onCancel={() => {
                      setSelectedInvoice(null);
                      setActiveTab('dashboard');
                    }}
                  />
                </Suspense>
              )}

              {activeTab === 'preview' && (
                selectedInvoice ? (
                  <Suspense fallback={<ModuleFallback label="Loading A4 Invoice Preview..." />}>
                    <InvoicePreview
                      invoice={selectedInvoice}
                      companyDetails={companyDetails}
                      onEdit={handleEditInvoice}
                      onBack={() => setActiveTab('dashboard')}
                    />
                  </Suspense>
                ) : (
                  <div className="card empty-state-box">
                    <FileText size={44} className="empty-state-icon" />
                    <h3 className="empty-state-title">No Invoice Selected for Preview</h3>
                    <p className="empty-state-desc">
                      Select an invoice from your records to preview or download its A4 PDF, or create a new invoice.
                    </p>
                    <div className="empty-state-actions">
                      <button
                        type="button"
                        onClick={() => setActiveTab('history')}
                        className="btn btn-secondary"
                      >
                        <FileText size={16} />
                        <span>Go to invoices</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCreateNew}
                        className="btn btn-primary"
                      >
                        <PlusCircle size={16} />
                        <span>Create New Invoice</span>
                      </button>
                    </div>
                  </div>
                )
              )}

              {activeTab === 'history' && (
                <Suspense fallback={<ModuleFallback label="Loading Invoice Records..." />}>
                  <InvoiceHistory
                    invoices={invoices}
                    isLoading={isLoadingInvoices}
                    onViewInvoice={handleViewInvoice}
                    onEditInvoice={handleEditInvoice}
                    onDuplicateInvoice={handleDuplicateInvoice}
                    onDeleteInvoice={handleTrashInvoice}
                    onCreateNew={handleCreateNew}
                    onImportBackup={(arr) => { setInvoices(arr); showToast(`Restored ${arr.length} records.`); }}
                    onShowToast={showToast}
                  />
                </Suspense>
              )}

              {activeTab === 'commissions' && (
                <Suspense fallback={<ModuleFallback label="Loading Commission & CTC Analytics..." />}>
                  <CommissionDashboard
                    onCreateInvoice={handleCreateNew}
                    onNavigateToInvoice={(inv) => handleEditInvoice(inv)}
                    onShowToast={showToast}
                  />
                </Suspense>
              )}

              {activeTab === 'templates' && (
                <Suspense fallback={<ModuleFallback label="Loading Templates & Materials Library..." />}>
                  <TemplateEditorPage
                    companyDetails={companyDetails}
                    onShowToast={showToast}
                  />
                </Suspense>
              )}
            </main>
          )}

          {/* Settings Modal */}
          <Suspense fallback={null}>
            {isSettingsOpen && (
              <SettingsModal
                isOpen={isSettingsOpen}
                onClose={() => setIsSettingsOpen(false)}
                companyDetails={companyDetails}
                onSaveDetails={handleSaveCompanyDetails}
              />
            )}

            {/* Historical Receipts Import Modal */}
            {isImportOpen && (
              <ImportReceiptsModal
                isOpen={isImportOpen}
                onClose={() => setIsImportOpen(false)}
                onImportSuccess={handleImportVerified}
              />
            )}

            {/* Trash Management Modal */}
            {isTrashOpen && (
              <TrashModal
                isOpen={isTrashOpen}
                onClose={() => setIsTrashOpen(false)}
                onRestoreSuccess={async (num) => {
                  await loadInvoicesFromBackend();
                  showToast(`Invoice ${num} restored to active records.`);
                }}
                onDeleteSuccess={async (num) => {
                  await loadInvoicesFromBackend();
                  showToast(`Invoice ${num} permanently deleted.`);
                }}
              />
            )}
          </Suspense>
        </div>
      )}

      {/* Global In-App Confirmation Dialog */}
      <ConfirmDialog
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        confirmText={confirmState.confirmText}
        variant={confirmState.variant}
        onConfirm={confirmState.onConfirm}
        onCancel={closeConfirm}
      />

      {/* Consolidated Floating Toast Notification */}
      {toast && (
        <div className="toast-container no-print" role="status" aria-live="polite">
          <div className={`toast ${toast.type === 'error' ? 'toast-error' : ''}`}>
            {toast.type === 'error' ? (
              <AlertTriangle size={16} color="var(--danger)" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={16} color="var(--gold-400)" aria-hidden="true" />
            )}
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="toast-close"
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
