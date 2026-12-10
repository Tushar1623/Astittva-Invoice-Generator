import React, { useEffect, useState } from 'react';
import {
  FileText,
  Plus,
  Copy,
  Star,
  Archive,
  Save,
  Package,
  Eye,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import InvoicePreview from '../InvoicePreview';
import { defaultBankAccounts } from '../../data/companyDetails';
import { calculateInvoiceFinancials } from '../../utils/calculations';

function getAuthHeaders() {
  const token = localStorage.getItem('astittva_token') || localStorage.getItem('astittva_team_token') || '';
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function getApiBase() {
  const remote = import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/api` : null;
  return import.meta.env.DEV ? '/api' : (remote || '/api');
}

export default function TemplateEditorPage({ companyDetails, onShowToast }) {
  const [templates, setTemplates] = useState([]);
  const [items, setItems] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(true);

  const [form, setForm] = useState({
    name: 'ASTITTVA Standard Tax Invoice',
    description: '',
    isDefault: false,
    version: 1,
    bankAccountKey: 'account_1',
    terms: ['Payment due within 15 days of invoice date.', 'All disputes subject to Kolkata jurisdiction.'],
    notes: '',
    defaultGstRate: 18,
    lineItemDefaults: [],
    columns: { hsnSac: true, unit: false, discount: false },
  });

  // New per-project item form
  const [newItem, setNewItem] = useState({
    projectName: '',
    name: '',
    hsnSac: '1164',
    unit: 'Unit',
    defaultRate: 100000,
    gstRate: 18,
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [tplRes, itemRes] = await Promise.all([
        fetch(`${getApiBase()}/v1/templates`, { headers: getAuthHeaders() }).then((r) => r.json()),
        fetch(`${getApiBase()}/v1/items`, { headers: getAuthHeaders() }).then((r) => r.json()),
      ]);
      if (tplRes?.success && Array.isArray(tplRes.templates)) {
        setTemplates(tplRes.templates);
        if (!selectedId && tplRes.templates.length > 0) {
          selectTemplate(tplRes.templates[0]);
        }
      }
      if (itemRes?.success && Array.isArray(itemRes.items)) {
        setItems(itemRes.items);
      }
    } catch (err) {
      if (onShowToast) onShowToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const selectTemplate = (tpl) => {
    setSelectedId(String(tpl._id));
    setForm({
      name: tpl.name || '',
      description: tpl.description || '',
      isDefault: Boolean(tpl.isDefault),
      version: tpl.version || 1,
      bankAccountKey: tpl.bankAccountKey || 'account_1',
      terms: Array.isArray(tpl.terms) ? tpl.terms : [],
      notes: tpl.notes || '',
      defaultGstRate: tpl.defaultGstRate ?? 18,
      lineItemDefaults: Array.isArray(tpl.lineItemDefaults) ? tpl.lineItemDefaults : [],
      columns: {
        hsnSac: tpl.columns?.hsnSac !== false,
        unit: Boolean(tpl.columns?.unit),
        discount: Boolean(tpl.columns?.discount),
      },
    });
  };

  const handleSaveTemplate = async () => {
    setSaving(true);
    try {
      if (!selectedId) {
        const res = await fetch(`${getApiBase()}/v1/templates`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(form),
        });
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error || 'Failed to create template');
        if (onShowToast) onShowToast(`Template "${json.template.name}" created (v${json.template.version}).`);
        selectTemplate(json.template);
      } else {
        const res = await fetch(`${getApiBase()}/v1/templates/${selectedId}`, {
          method: 'PATCH',
          headers: getAuthHeaders(),
          body: JSON.stringify({ version: form.version, changes: form }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error || 'Failed to save template');
        if (onShowToast) onShowToast(`Saved new template version v${json.template.version}.`);
        selectTemplate(json.template);
      }
      await loadAll();
    } catch (err) {
      if (onShowToast) onShowToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (!selectedId) return;
    try {
      const res = await fetch(`${getApiBase()}/v1/templates/${selectedId}/duplicate`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ name: `${form.name} (Copy)` }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Duplicate failed');
      if (onShowToast) onShowToast(`Duplicated as "${json.template.name}".`);
      selectTemplate(json.template);
      await loadAll();
    } catch (err) {
      if (onShowToast) onShowToast(err.message, 'error');
    }
  };

  const handleSetDefault = async () => {
    if (!selectedId) return;
    try {
      const res = await fetch(`${getApiBase()}/v1/templates/${selectedId}/set-default`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Set default failed');
      if (onShowToast) onShowToast(`"${json.template.name}" set as default template.`);
      selectTemplate(json.template);
      await loadAll();
    } catch (err) {
      if (onShowToast) onShowToast(err.message, 'error');
    }
  };

  const handleArchive = async () => {
    if (!selectedId) return;
    try {
      const res = await fetch(`${getApiBase()}/v1/templates/${selectedId}/archive`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Archive failed');
      if (onShowToast) onShowToast('Template archived.');
      setSelectedId('');
      await loadAll();
    } catch (err) {
      if (onShowToast) onShowToast(err.message, 'error');
    }
  };

  const handleCreateItem = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${getApiBase()}/v1/items`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(newItem),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to create project item');
      if (onShowToast) onShowToast(`Added "${json.item.name}" for project ${json.item.projectName}.`);
      setNewItem({ projectName: newItem.projectName, name: '', hsnSac: '1164', unit: 'Unit', defaultRate: 100000, gstRate: 18 });
      await loadAll();
    } catch (err) {
      if (onShowToast) onShowToast(err.message, 'error');
    }
  };

  const handleDeactivateItem = async (itemId) => {
    try {
      const res = await fetch(`${getApiBase()}/v1/items/${itemId}/deactivate`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to deactivate item');
      if (onShowToast) onShowToast('Item deactivated.');
      await loadAll();
    } catch (err) {
      if (onShowToast) onShowToast(err.message, 'error');
    }
  };

  const availableBanks = companyDetails?.bankAccounts?.length ? companyDetails.bankAccounts : defaultBankAccounts;
  const chosenBank = availableBanks.find((b) => b.id === form.bankAccountKey) || availableBanks[0];
  const halfGst = Number(form.defaultGstRate || 18) / 2;
  const samplePrice = form.lineItemDefaults[0]?.rate || 100000;
  const sampleQty = form.lineItemDefaults[0]?.quantity || 1;
  const previewInvoice = {
    invoiceNumber: 'SAMPLE 001/12/26',
    invoiceDate: new Date().toISOString().slice(0, 10),
    placeOfSupply: '19 – West Bengal',
    customerName: 'Sample Developer Pvt. Ltd.',
    customerGstin: '19AABCN7336G1ZC',
    customerState: '19 – West Bengal',
    billingAddress: 'Salt Lake, Sector V, Kolkata - 700091',
    clientName: 'Sample Buyer',
    projectName: form.lineItemDefaults[0]?.projectName || 'Vayu',
    flatNumber: 'A-101',
    hsnSac: form.lineItemDefaults[0]?.hsnSac || '1164',
    quantity: sampleQty,
    pricePerUnit: samplePrice,
    itemDescription: form.lineItemDefaults[0]?.name || 'Real Estate Brokerage Services (Template Preview)',
    financials: calculateInvoiceFinancials({ quantity: sampleQty, pricePerUnit: samplePrice, cgstRate: halfGst, sgstRate: halfGst }),
    bankDetails: chosenBank,
    selectedBankAccountId: chosenBank?.id,
    templateSnapshot: {
      terms: form.terms,
      notes: form.notes,
      columns: form.columns,
    },
  };

  return (
    <div className="template-editor-container">
      <div className="card" style={{ padding: '1.35rem 1.5rem', marginBottom: '1.25rem' }}>
        <div className="policy-calc-header" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="policy-calc-title">
              <FileText size={22} color="var(--gold-600)" />
              <span>Invoice Templates &amp; Per-Project Materials Library</span>
            </h2>
            <p className="policy-calc-sub">
              Manage versioned invoice templates (bank, terms, notes, GST, columns) and per-project line items. Layout stays fixed.
            </p>
          </div>
          <div className="policy-calc-toggles">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSelectedId('');
                setForm({
                  name: 'New Invoice Template',
                  description: '',
                  isDefault: false,
                  version: 1,
                  bankAccountKey: 'account_1',
                  terms: ['Payment due within 15 days of invoice date.'],
                  notes: '',
                  defaultGstRate: 18,
                  lineItemDefaults: [],
                  columns: { hsnSac: true, unit: false, discount: false },
                });
              }}
            >
              <Plus size={15} />
              <span>New Template</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowPreview((p) => !p)}
            >
              <Eye size={15} />
              <span>{showPreview ? 'Hide Live PDF Preview' : 'Show Live PDF Preview'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="template-editor-grid">
        {/* Left: Template Picker + Editor + Per-Project Items */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Template List */}
          <div className="card" style={{ padding: '1.25rem' }}>
            <h3 className="card-title" style={{ marginBottom: '0.75rem' }}>Saved Templates</h3>
            {loading ? (
              <div className="skeleton-line lg" />
            ) : templates.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
                No templates saved yet. Edit the fields below and click Save Template.
              </p>
            ) : (
              <div className="template-pill-list">
                {templates.map((t) => (
                  <button
                    key={t._id}
                    type="button"
                    onClick={() => selectTemplate(t)}
                    className={`btn ${selectedId === String(t._id) ? 'btn-primary' : 'btn-secondary'}`}
                    style={{ fontSize: '0.8rem' }}
                  >
                    {t.isDefault && <Star size={13} />}
                    <span>{t.name} (v{t.version})</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Template Form Sections */}
          <div className="card" style={{ padding: '1.25rem' }}>
            <div className="form-grid">
              <div className="form-group">
                <label className="form-label required">Template Name</label>
                <input
                  type="text"
                  className="form-input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Header &amp; Bank Account</label>
                <select
                  className="form-select"
                  value={form.bankAccountKey}
                  onChange={(e) => setForm({ ...form, bankAccountKey: e.target.value })}
                >
                  {availableBanks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bankName} ({b.accountNumber})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Default Total GST (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  className="form-input font-mono"
                  value={form.defaultGstRate}
                  onChange={(e) => setForm({ ...form, defaultGstRate: Number(e.target.value) })}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Column Options</label>
                <div className="template-checkbox-row">
                  <label><input type="checkbox" checked={form.columns.hsnSac} onChange={(e) => setForm({ ...form, columns: { ...form.columns, hsnSac: e.target.checked } })} /> HSN/SAC</label>
                  <label><input type="checkbox" checked={form.columns.unit} onChange={(e) => setForm({ ...form, columns: { ...form.columns, unit: e.target.checked } })} /> Unit</label>
                  <label><input type="checkbox" checked={form.columns.discount} onChange={(e) => setForm({ ...form, columns: { ...form.columns, discount: e.target.checked } })} /> Discount</label>
                </div>
              </div>

              <div className="form-group col-span-full">
                <label className="form-label">Terms &amp; Conditions (one per line)</label>
                <textarea
                  rows={3}
                  className="form-textarea"
                  value={form.terms.join('\n')}
                  onChange={(e) => setForm({ ...form, terms: e.target.value.split('\n').filter((x) => x.trim() !== '') })}
                />
              </div>

              <div className="form-group col-span-full">
                <label className="form-label">Default Notes</label>
                <textarea
                  rows={2}
                  className="form-textarea"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Optional footer notes..."
                />
              </div>
            </div>

            <div className="template-editor-actions">
              <button type="button" disabled={saving} onClick={handleSaveTemplate} className="btn btn-primary">
                <Save size={15} />
                <span>{selectedId ? `Save as v${form.version + 1}` : 'Create Template'}</span>
              </button>
              {selectedId && (
                <>
                  <button type="button" onClick={handleDuplicate} className="btn btn-secondary">
                    <Copy size={15} />
                    <span>Save as New</span>
                  </button>
                  <button type="button" onClick={handleSetDefault} className="btn btn-secondary">
                    <Star size={15} />
                    <span>Set Default</span>
                  </button>
                  <button type="button" onClick={handleArchive} className="btn btn-danger">
                    <Archive size={15} />
                    <span>Archive</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Per-Project Materials Library */}
          <div className="card" style={{ padding: '1.25rem' }}>
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <Package size={18} color="var(--gold-600)" />
              <span>Materials &amp; Line Items Library (Strictly Per Project)</span>
            </h3>

            <form onSubmit={handleCreateItem} className="form-grid" style={{ marginBottom: '1rem' }}>
              <div className="form-group">
                <label className="form-label required">Project Name</label>
                <input
                  type="text"
                  required
                  className="form-input"
                  value={newItem.projectName}
                  onChange={(e) => setNewItem({ ...newItem, projectName: e.target.value })}
                  placeholder="e.g. Vayu"
                />
              </div>
              <div className="form-group">
                <label className="form-label required">Item Name</label>
                <input
                  type="text"
                  required
                  className="form-input"
                  value={newItem.name}
                  onChange={(e) => setNewItem({ ...newItem, name: e.target.value })}
                  placeholder="e.g. Brokerage 2%"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Default Rate (₹)</label>
                <input
                  type="number"
                  className="form-input font-mono"
                  value={newItem.defaultRate}
                  onChange={(e) => setNewItem({ ...newItem, defaultRate: Number(e.target.value) })}
                />
              </div>
              <div className="form-group" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-dark">
                  <Plus size={15} />
                  <span>Add Project Item</span>
                </button>
              </div>
            </form>

            <div className="table-responsive">
              <table className="modern-table">
                <thead>
                  <tr>
                    <th>Project</th>
                    <th>Item</th>
                    <th>HSN</th>
                    <th style={{ textAlign: 'right' }}>Rate</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 ? (
                    <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No project items added yet.</td></tr>
                  ) : (
                    items.map((it) => (
                      <tr key={it._id}>
                        <td style={{ fontWeight: 700 }}>{it.projectName}</td>
                        <td>{it.name}</td>
                        <td className="font-mono">{it.hsnSac}</td>
                        <td className="font-mono" style={{ textAlign: 'right' }}>₹ {Number(it.defaultRate || 0).toLocaleString('en-IN')}</td>
                        <td>{it.active ? <span className="badge badge-success">Active</span> : <span className="badge">Inactive</span>}</td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.35rem' }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem' }}
                              onClick={() => {
                                setForm((f) => ({
                                  ...f,
                                  lineItemDefaults: [{
                                    itemId: String(it._id),
                                    name: it.name,
                                    projectName: it.projectName,
                                    hsnSac: it.hsnSac,
                                    unit: it.unit,
                                    rate: it.defaultRate,
                                    gstRate: it.gstRate,
                                    quantity: 1,
                                  }],
                                }));
                              }}
                            >
                              <CheckCircle2 size={12} />
                              <span>Use in Template</span>
                            </button>
                            {it.active && (
                              <button
                                type="button"
                                className="btn btn-danger"
                                style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem' }}
                                onClick={() => handleDeactivateItem(it._id)}
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right: Live PDF Renderer Preview */}
        {showPreview && (
          <div className="template-preview-pane">
            <InvoicePreview
              invoice={previewInvoice}
              companyDetails={companyDetails}
              onEdit={() => {}}
              onBack={() => setShowPreview(false)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
