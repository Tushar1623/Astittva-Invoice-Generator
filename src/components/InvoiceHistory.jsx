import React, { useState, useRef } from 'react';
import { 
  History, 
  Search, 
  Eye, 
  Edit3, 
  Copy, 
  Trash2, 
  Download, 
  Upload, 
  FileSpreadsheet,
  FileText,
  Calendar,
  Building,
  CheckCircle2,
  X,
  Printer,
  PlusCircle
} from 'lucide-react';
import { formatINR } from '../utils/calculations';
import { downloadInvoicePDF } from '../utils/pdfGenerator';

export default function InvoiceHistory({ 
  invoices = [], 
  isLoading = false,
  onViewInvoice, 
  onEditInvoice, 
  onDuplicateInvoice, 
  onDeleteInvoice,
  onCreateNew,
  onImportBackup,
  onShowToast
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedNumber, setCopiedNumber] = useState(null);
  const fileInputRef = useRef(null);

  const filteredInvoices = invoices.filter(inv => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return true;
    return (
      inv.invoiceNumber?.toLowerCase().includes(q) ||
      inv.customerName?.toLowerCase().includes(q) ||
      inv.clientName?.toLowerCase().includes(q) ||
      inv.projectName?.toLowerCase().includes(q) ||
      inv.customerGstin?.toLowerCase().includes(q)
    );
  });

  const totalValue = filteredInvoices.reduce((sum, inv) => sum + (inv.financials?.finalTotal || 0), 0);

  // Export JSON Backup
  const handleExportJSON = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(invoices, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `astittva_invoices_backup_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  // Import JSON Backup
  const handleImportFile = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target.result);
        if (Array.isArray(parsed)) {
          onImportBackup(parsed);
          if (onShowToast) onShowToast(`Successfully imported ${parsed.length} invoices!`);
        } else {
          if (onShowToast) onShowToast('Invalid backup format: expected an array of invoices.', 'error');
        }
      } catch (err) {
        if (onShowToast) onShowToast('Failed to parse backup JSON file.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = null; // reset input
  };

  const handleCopyNumber = (num, e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(num);
    setCopiedNumber(num);
    setTimeout(() => setCopiedNumber(null), 1800);
  };

  return (
    <div className="history-container">
      {/* Header and Backup Controls */}
      <div className="card">
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div className="card-title-icon-badge">
              <History size={18} />
            </div>
            <div>
              <h3 className="card-title" style={{ margin: 0 }}>Invoice Records & History</h3>
              <span style={{ fontSize: '0.84rem', color: 'var(--slate-600)' }}>
                {invoices.length} total invoice records backed by MongoDB Atlas
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button 
              onClick={handleExportJSON} 
              className="btn btn-secondary" 
              style={{ fontSize: '0.85rem', padding: '0.55rem 1rem', fontWeight: 700 }}
              title="Download all invoice records as JSON backup"
            >
              <Download size={15} />
              <span>Export JSON Backup</span>
            </button>

            <button 
              onClick={() => fileInputRef.current?.click()} 
              className="btn btn-secondary" 
              style={{ fontSize: '0.85rem', padding: '0.55rem 1rem', fontWeight: 700 }}
              title="Restore invoice records from JSON file"
            >
              <Upload size={15} />
              <span>Restore Backup</span>
            </button>
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleImportFile} 
              accept=".json" 
              style={{ display: 'none' }} 
            />
          </div>
        </div>

        {/* Filter and Summary Bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.85rem', marginBottom: '1.5rem' }}>
          {/* Search Box */}
          <div style={{ position: 'relative', width: '380px', maxWidth: '100%' }}>
            <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--slate-400)' }} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by invoice number, customer, buyer, or project..."
              className="form-input has-icon"
              style={{ fontSize: '0.9rem', paddingRight: searchTerm ? '32px' : '12px', paddingLeft: '38px' }}
            />
            {searchTerm && (
              <button 
                onClick={() => setSearchTerm('')} 
                style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--slate-400)' }}
              >
                <X size={15} />
              </button>
            )}
          </div>

          {/* Quick Metrics */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', fontSize: '0.9rem' }}>
            <span style={{ color: 'var(--slate-600)' }}>
              Showing: <strong style={{ color: 'var(--slate-900)' }}>{filteredInvoices.length}</strong> records
            </span>
            <span style={{ color: 'var(--slate-600)' }}>
              Total Filtered: <strong className="font-mono" style={{ color: 'var(--slate-900)', fontSize: '1.02rem', fontWeight: 800 }}>₹ {formatINR(totalValue)}</strong>
            </span>
          </div>
        </div>

        {/* Invoices Table */}
        {isLoading && invoices.length === 0 ? (
          <div className="table-responsive" aria-busy="true" aria-label="Loading invoice records">
            <table className="modern-table">
              <thead>
                <tr>
                  <th>Invoice No.</th>
                  <th>Date</th>
                  <th>Customer (Bill To)</th>
                  <th>GSTIN</th>
                  <th>Buyer / Property</th>
                  <th style={{ textAlign: 'right' }}>Taxable Base</th>
                  <th style={{ textAlign: 'right' }}>Total (INR)</th>
                  <th style={{ textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {[1, 2, 3, 4].map((row) => (
                  <tr key={row}>
                    <td><div className="skeleton-line" style={{ width: '90px' }} /></td>
                    <td><div className="skeleton-line sm" /></td>
                    <td><div className="skeleton-line" style={{ width: '150px' }} /></td>
                    <td><div className="skeleton-line sm" /></td>
                    <td><div className="skeleton-line" style={{ width: '130px' }} /></td>
                    <td><div className="skeleton-line sm" style={{ marginLeft: 'auto' }} /></td>
                    <td><div className="skeleton-line sm" style={{ marginLeft: 'auto' }} /></td>
                    <td><div className="skeleton-line" style={{ width: '100px', margin: '0 auto' }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : filteredInvoices.length === 0 ? (
          <div className="empty-state-box">
            <FileText size={40} className="empty-state-icon" />
            <h4 className="empty-state-title">No Invoice Records Found</h4>
            <p className="empty-state-desc">
              {searchTerm
                ? 'No invoices matched your current search filters.'
                : 'Generated invoices are permanently recorded and stored here.'}
            </p>
            <div className="empty-state-actions">
              {searchTerm ? (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="btn btn-secondary"
                >
                  Clear Search Filter
                </button>
              ) : onCreateNew && (
                <button
                  type="button"
                  onClick={onCreateNew}
                  className="btn btn-primary"
                >
                  <PlusCircle size={16} />
                  <span>Create your first invoice</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="modern-table">
              <thead>
                <tr>
                  <th>Invoice No.</th>
                  <th>Date</th>
                  <th>Customer (Bill To)</th>
                  <th>GSTIN</th>
                  <th>Buyer / Property</th>
                  <th style={{ textAlign: 'right' }}>Taxable Base</th>
                  <th style={{ textAlign: 'right' }}>Total (INR)</th>
                  <th style={{ textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.map((inv) => (
                  <tr key={inv._id || inv.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <span className="badge badge-gold font-mono" style={{ fontWeight: 800, fontSize: '0.88rem', padding: '0.35rem 0.65rem' }}>
                          {inv.invoiceNumber}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => handleCopyNumber(inv.invoiceNumber, e)}
                          title="Copy Invoice Number"
                          aria-label={`Copy invoice number ${inv.invoiceNumber}`}
                          style={{
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            color: copiedNumber === inv.invoiceNumber ? 'var(--success)' : 'var(--slate-400)',
                            padding: '3px'
                          }}
                        >
                          <Copy size={14} />
                        </button>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--slate-700)', fontSize: '0.88rem', fontWeight: 600 }}>
                        <Calendar size={14} color="var(--slate-400)" />
                        <span>{inv.invoiceDate ? inv.invoiceDate.split('-').reverse().join('-') : '—'}</span>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 800, color: 'var(--slate-900)', fontSize: '0.94rem' }}>{inv.customerName}</div>
                    </td>
                    <td>
                      <span className="font-mono" style={{ fontSize: '0.82rem', color: 'var(--slate-700)', fontWeight: 600 }}>
                        {inv.customerGstin || '—'}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontSize: '0.88rem' }}>
                        <span style={{ fontWeight: 700, color: 'var(--slate-900)' }}>{inv.clientName || '—'}</span>
                        {inv.projectName && (
                          <div style={{ fontSize: '0.8rem', color: 'var(--slate-500)', marginTop: '0.1rem' }}>
                            {inv.projectName} {inv.flatNumber ? `• Unit ${inv.flatNumber}` : ''}
                          </div>
                        )}
                        {inv.teamEmployeeName && (
                          <div style={{ marginTop: '0.25rem' }}>
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              background: '#dcfce7',
                              color: '#15803d',
                              padding: '2px 7px',
                              borderRadius: '6px'
                            }}>
                              👤 {inv.teamEmployeeName}
                            </span>
                          </div>
                        )}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right' }} className="font-mono">
                      <span style={{ color: 'var(--slate-700)', fontSize: '0.92rem', fontWeight: 600 }}>
                        ₹ {formatINR(inv.financials?.taxableAmount || 0)}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }} className="font-mono">
                      <span style={{ fontWeight: 800, color: 'var(--slate-900)', fontSize: '1.02rem' }}>
                        ₹ {formatINR(inv.financials?.finalTotal || 0)}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'center' }}>
                        <div className="action-buttons-group">
                          <button
                            type="button"
                            onClick={() => onViewInvoice(inv)}
                            className="action-btn view"
                            title="Preview & Print A4 PDF"
                            aria-label={`Preview invoice ${inv.invoiceNumber}`}
                          >
                            <Eye size={15} />
                          </button>

                          <button
                            type="button"
                            onClick={() => onEditInvoice(inv)}
                            className="action-btn edit"
                            title="Edit Invoice"
                            aria-label={`Edit invoice ${inv.invoiceNumber}`}
                          >
                            <Edit3 size={15} />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDuplicateInvoice(inv)}
                            className="action-btn duplicate"
                            title="Duplicate as New Invoice"
                            aria-label={`Duplicate invoice ${inv.invoiceNumber}`}
                          >
                            <Copy size={15} />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteInvoice(inv._id || inv.id || inv)}
                            className="action-btn delete"
                            title="Move to Trash"
                            aria-label={`Move invoice ${inv.invoiceNumber} to Trash`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
