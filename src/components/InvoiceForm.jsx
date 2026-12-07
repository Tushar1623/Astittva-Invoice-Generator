import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  FileText, 
  Home, 
  Percent, 
  RotateCcw, 
  Save, 
  Eye, 
  AlertCircle,
  Sparkles,
  Calendar,
  MapPin,
  User,
  Hash,
  RefreshCw,
  Edit2,
  Landmark
} from 'lucide-react';
import { calculateInvoiceFinancials, generateItemDescription, formatINR } from '../utils/calculations';
import { api } from '../services/api';
import { defaultBankAccounts } from '../data/companyDetails';
import Calculator from './Calculator';

export default function InvoiceForm({ 
  initialInvoice = null, 
  companyDetails, 
  lastInvoice = null,
  isSaving = false,
  onSave, 
  onSaveAndPreview, 
  onCancel 
}) {
  const isEditing = Boolean(initialInvoice?._id || initialInvoice?.id);

  // Available bank accounts (Account 1: AU Small Finance Bank, Account 2: ICICI Bank Limited)
  const availableBankAccounts = (companyDetails?.bankAccounts && companyDetails.bankAccounts.length > 0)
    ? companyDetails.bankAccounts
    : defaultBankAccounts;

  const defaultAccount = availableBankAccounts.find(a => a.isDefault) || availableBankAccounts[0];

  const computePreviousBill = (lastInv) => {
    if (lastInv) {
      if (lastInv.displayInvoiceNumber) return lastInv.displayInvoiceNumber;
      if (lastInv.clientName && !lastInv.invoiceNumber.includes(lastInv.clientName)) {
        return `${lastInv.clientName} ${lastInv.invoiceNumber}`;
      }
      return lastInv.invoiceNumber;
    }
    return 'Aparajita Das 008/11/2026';
  };

  const [previousBill, setPreviousBill] = useState(() => computePreviousBill(lastInvoice));
  const [teamEmployees, setTeamEmployees] = useState([]);

  useEffect(() => {
    api.getTeamEmployees()
      .then((res) => {
        if (res?.success && Array.isArray(res.employees)) setTeamEmployees(res.employees);
      })
      .catch(() => {});
  }, []);

  // Form State
  const [formData, setFormData] = useState(() => {
    if (initialInvoice) {
      const initialBankDetails = initialInvoice.bankDetails || defaultAccount;
      const initialBankId = initialInvoice.selectedBankAccountId || initialBankDetails.accountId || defaultAccount.id;
      return { 
        ...initialInvoice,
        selectedBankAccountId: initialBankId,
        bankDetails: initialBankDetails,
        isManualInvoiceNumber: true
      };
    }
    const today = new Date().toISOString().slice(0, 10);
    return {
      // Invoice Details
      invoiceNumber: '',
      autoAllocate: true,
      isManualInvoiceNumber: false,
      invoiceDate: today,
      placeOfSupply: '19 – West Bengal',

      // Customer Details (Bill To)
      customerName: 'NK Realtors Private Limited',
      billingAddress: 'DN-52, PS Srijan Tech Park, Salt Lake, Sector V, Kolkata:-700091,\nWest Bengal',
      customerGstin: '19AABCN7336G1ZC',
      customerState: '19 – West Bengal',

      // Property Details
      clientName: 'Aparajita Das',
      projectName: 'Vayu',
      flatNumber: 'B12',
      cvAmount: 5172400,
      brokeragePercentage: 2,

      // Item & Pricing
      itemDescription: '',
      isCustomDescription: false,
      hsnSac: companyDetails?.defaultHsn || '1164',
      quantity: 1,
      pricePerUnit: 103448,
      cgstRate: companyDetails?.defaultCgstRate || 9,
      sgstRate: companyDetails?.defaultSgstRate || 9,

      // Bank Account Selection (Default Account 1: AU Small Finance Bank)
      selectedBankAccountId: defaultAccount.id,
      bankDetails: defaultAccount,

      // Team Management Attribution
      teamEmployeeId: '',
      teamEmployeeName: ''
    };
  });

  // Keep form synchronized when switching editing target
  useEffect(() => {
    if (initialInvoice) {
      const initialBankDetails = initialInvoice.bankDetails || defaultAccount;
      const initialBankId = initialInvoice.selectedBankAccountId || initialBankDetails.accountId || defaultAccount.id;
      setFormData({
        ...initialInvoice,
        teamEmployeeId: initialInvoice.teamEmployeeId || '',
        teamEmployeeName: initialInvoice.teamEmployeeName || '',
        selectedBankAccountId: initialBankId,
        bankDetails: initialBankDetails,
        isManualInvoiceNumber: true
      });
      if (initialInvoice.invoiceNumber) {
        setPreviewNumber(initialInvoice.invoiceNumber);
      }
    }
  }, [initialInvoice]);

  const [previewNumber, setPreviewNumber] = useState('');
  const [loadingNumber, setLoadingNumber] = useState(false);

  // Helper to extract effective client name for prefixing invoice number
  const getEffectiveClientName = (client, customer) => {
    const cName = (client || '').trim();
    if (cName) return cName;
    const custName = (customer || '').trim();
    if (custName && custName !== 'NK Realtors Private Limited') return custName;
    return custName || '';
  };

  // Synchronize Previous Bill and suggest next Invoice Number
  useEffect(() => {
    let isMounted = true;
    if (isEditing) {
      if (formData.invoiceNumber) {
        setPreviewNumber(formData.invoiceNumber);
      }
      return;
    }

    const effectiveName = getEffectiveClientName(formData.clientName, formData.customerName);

    async function fetchNext() {
      setLoadingNumber(true);
      try {
        const res = await api.peekNextNumber(effectiveName, formData.invoiceDate, formData.customerName);
        if (isMounted && res.success) {
          setPreviewNumber(res.invoiceNumber);
          if (res.previousBill) {
            setPreviousBill(res.previousBill);
          }
          // Pre-fill invoice number if not manually edited by user
          setFormData(prev => {
            if (prev.isManualInvoiceNumber && prev.invoiceNumber) {
              return prev;
            }
            return {
              ...prev,
              invoiceNumber: res.invoiceNumber,
              autoAllocate: true
            };
          });
        }
      } catch (err) {
        console.warn('Could not peek next invoice number:', err.message);
      } finally {
        if (isMounted) setLoadingNumber(false);
      }
    }

    fetchNext();
    return () => { isMounted = false; };
  }, [formData.clientName, formData.customerName, formData.invoiceDate, isEditing]);

  // Handle clientName change (updates suggested invoiceNumber if not manually typed)
  const handleClientNameChange = (val) => {
    setFormData(prev => {
      const effective = val.trim();
      const currentFull = prev.invoiceNumber || previewNumber || '';
      const coreMatch = currentFull.match(/(\d{2,4}\/\d{1,2}\/\d{2,4})$/);
      const coreSeq = coreMatch ? coreMatch[1] : '';
      const syncd = coreSeq ? (effective ? `${effective} ${coreSeq}` : coreSeq) : currentFull;
      if (syncd && !isEditing) {
        setPreviewNumber(syncd);
      }
      return {
        ...prev,
        clientName: val,
        invoiceNumber: !prev.isManualInvoiceNumber && !isEditing && syncd ? syncd : prev.invoiceNumber
      };
    });
  };

  const handleCustomerNameChange = (val) => {
    setFormData(prev => {
      const effective = getEffectiveClientName(prev.clientName, val);
      const currentFull = prev.invoiceNumber || previewNumber || '';
      const coreMatch = currentFull.match(/(\d{2,4}\/\d{1,2}\/\d{2,4})$/);
      const coreSeq = coreMatch ? coreMatch[1] : '';
      const syncd = coreSeq ? (effective ? `${effective} ${coreSeq}` : coreSeq) : currentFull;
      if (syncd && !isEditing) {
        setPreviewNumber(syncd);
      }
      return {
        ...prev,
        customerName: val,
        invoiceNumber: !prev.isManualInvoiceNumber && !isEditing && syncd ? syncd : prev.invoiceNumber
      };
    });
  };

  // Financial Calculation State
  const [calculation, setCalculation] = useState(() => {
    return calculateInvoiceFinancials({
      quantity: formData.quantity,
      pricePerUnit: formData.pricePerUnit,
      cgstRate: formData.cgstRate,
      sgstRate: formData.sgstRate
    });
  });

  // Handle CV or Brokerage % change -> auto-update price per unit
  const handlePropertyPricingChange = (field, value) => {
    setFormData(prev => {
      const updated = { ...prev, [field]: value };
      const cv = Number(field === 'cvAmount' ? value : updated.cvAmount);
      const bPercent = Number(field === 'brokeragePercentage' ? value : updated.brokeragePercentage);

      if (cv > 0 && bPercent > 0) {
        const calculatedPrice = Math.round((cv * (bPercent / 100)) * 100) / 100;
        updated.pricePerUnit = calculatedPrice;
      }
      return updated;
    });
  };

  // Recalculate whenever quantity, price, or GST rates change
  useEffect(() => {
    const res = calculateInvoiceFinancials({
      quantity: formData.quantity,
      pricePerUnit: formData.pricePerUnit,
      cgstRate: formData.cgstRate,
      sgstRate: formData.sgstRate
    });
    setCalculation(res);
  }, [formData.quantity, formData.pricePerUnit, formData.cgstRate, formData.sgstRate]);

  // Auto-generate description if not manually edited
  useEffect(() => {
    if (!formData.isCustomDescription) {
      const desc = generateItemDescription({
        clientName: formData.clientName,
        projectName: formData.projectName,
        flatNumber: formData.flatNumber,
        brokeragePercentage: formData.brokeragePercentage,
        cvAmount: formData.cvAmount
      });
      setFormData(prev => ({ ...prev, itemDescription: desc }));
    }
  }, [
    formData.clientName,
    formData.projectName,
    formData.flatNumber,
    formData.brokeragePercentage,
    formData.cvAmount,
    formData.isCustomDescription
  ]);

  const handleApplyPresetNK = () => {
    setFormData(prev => ({
      ...prev,
      customerName: 'NK Realtors Private Limited',
      billingAddress: 'DN-52, PS Srijan Tech Park, Salt Lake, Sector V, Kolkata:-700091,\nWest Bengal',
      customerGstin: '19AABCN7336G1ZC',
      customerState: '19 – West Bengal'
    }));
  };

  const handleManualRegenerate = async () => {
    try {
      setLoadingNumber(true);
      const effectiveName = getEffectiveClientName(formData.clientName, formData.customerName);
      const res = await api.peekNextNumber(effectiveName, formData.invoiceDate, formData.customerName);
      if (res.success) {
        setFormData(prev => ({ ...prev, invoiceNumber: res.invoiceNumber, autoAllocate: true }));
        setPreviewNumber(res.invoiceNumber);
      }
    } catch (err) {
      console.warn('Manual regenerate error:', err);
    } finally {
      setLoadingNumber(false);
    }
  };

  const handleBankAccountSelect = (accountId) => {
    const chosen = availableBankAccounts.find(a => a.id === accountId);
    if (chosen) {
      setFormData(prev => ({
        ...prev,
        selectedBankAccountId: chosen.id,
        bankDetails: {
          accountId: chosen.id,
          bankName: chosen.bankName,
          accountNumber: chosen.accountNumber,
          ifsc: chosen.ifsc || chosen.ifscCode,
          ifscCode: chosen.ifscCode || chosen.ifsc,
          accountHolder: chosen.accountHolder || chosen.accountHolderName,
          accountHolderName: chosen.accountHolderName || chosen.accountHolder,
          branch: chosen.branch || ''
        }
      }));
    }
  };

  const buildCompleteInvoiceObject = () => {
    const finalCalculations = calculateInvoiceFinancials({
      quantity: formData.quantity,
      pricePerUnit: formData.pricePerUnit,
      cgstRate: formData.cgstRate,
      sgstRate: formData.sgstRate
    });

    const isManual = Boolean(formData.isManualInvoiceNumber);
    const invoiceId = formData._id || formData.id || initialInvoice?._id || initialInvoice?.id;

    return {
      ...formData,
      ...(invoiceId && { _id: invoiceId, id: invoiceId }),
      selectedBankAccountId: formData.selectedBankAccountId || 'account_1',
      bankDetails: formData.bankDetails,
      allocateNewNumber: !isEditing && !isManual && formData.autoAllocate,
      financials: finalCalculations,
      companySnapshot: { 
        ...companyDetails,
        bankName: formData.bankDetails?.bankName || companyDetails?.bankName,
        accountNumber: formData.bankDetails?.accountNumber || companyDetails?.accountNumber,
        ifsc: formData.bankDetails?.ifsc || companyDetails?.ifsc,
        accountHolder: formData.bankDetails?.accountHolder || companyDetails?.accountHolder
      }
    };
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const fullInvoice = buildCompleteInvoiceObject();
    onSave(fullInvoice);
  };

  const handleSaveAndPreview = (e) => {
    e.preventDefault();
    const fullInvoice = buildCompleteInvoiceObject();
    onSaveAndPreview(fullInvoice);
  };

  return (
    <div className="invoice-form-container" style={{ maxWidth: '1080px', margin: '0 auto' }}>
      {/* Form Page Header */}
      <div className="card" style={{ padding: '1.5rem 1.75rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1.25rem' }}>
          <div>
            <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--slate-900)', display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <FileText size={22} color="var(--gold-600)" />
              <span>{isEditing ? `Edit Invoice: ${formData.invoiceNumber}` : 'Create New Tax Invoice'}</span>
            </h2>
            <p style={{ fontSize: '0.88rem', color: 'var(--slate-600)', marginTop: '0.25rem' }}>
              Reference previous bill and enter or customize client name and invoice number: <code>Client Name + XXX/MM/YY</code>.
            </p>
          </div>

          <div style={{
            background: 'linear-gradient(135deg, #fefce8 0%, #fef3c7 100%)',
            border: '2px solid #f59e0b',
            borderRadius: '12px',
            padding: '0.75rem 1.25rem',
            boxShadow: '0 3px 12px rgba(245, 158, 11, 0.15)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem'
          }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '9px',
              background: '#d97706',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}>
              <FileText size={20} />
            </div>
            <div>
              <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#92400e', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Previous Created Bill
              </div>
              <div className="font-mono" style={{ fontSize: '1.1rem', fontWeight: 800, color: '#78350f', letterSpacing: '-0.01em', marginTop: '0.1rem' }}>
                {previousBill || (lastInvoice ? computePreviousBill(lastInvoice) : 'Aparajita Das 008/11/26')}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Section Quick Jump Navigation */}
      <div className="form-sticky-nav">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--slate-500)', textTransform: 'uppercase', letterSpacing: '0.05em', marginRight: '0.2rem' }}>
            Jump To:
          </span>
          <button
            type="button"
            onClick={() => document.getElementById('sec-invoice-supply')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="form-jump-pill"
          >
            <span>1. Supply &amp; Date</span>
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('sec-customer-billto')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="form-jump-pill"
          >
            <span>2. Bill To Customer</span>
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('sec-property-team')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="form-jump-pill"
          >
            <span>3. Property &amp; Team</span>
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('sec-tax-pricing')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="form-jump-pill"
          >
            <span>4. Pricing &amp; GST</span>
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('sec-bank-account')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="form-jump-pill"
          >
            <span>5. Bank Details</span>
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.82rem', color: 'var(--slate-600)' }}>
            Invoice Total: <strong className="font-mono" style={{ color: 'var(--slate-900)', fontSize: '0.96rem' }}>₹ {formatINR(calculation.finalTotal)}</strong>
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit}>
        {/* SECTION 1: INVOICE & SUPPLY DETAILS */}
        <div id="sec-invoice-supply" className="card">
          <div className="section-badge-header">
            <span className="section-number-pill">1</span>
            <span className="section-title-text">Invoice & Place of Supply</span>
          </div>

          <div className="form-grid">
            {/* Invoice Number */}
            <div className="form-group" style={{ gridColumn: 'span 2' }}>
              <label className="form-label required">
                <span style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--slate-900)' }}>Invoice Number</span>
                <span style={{ fontSize: '0.78rem', color: '#b48528', fontWeight: 700, textTransform: 'none' }}>
                  (Manually enter or edit: Client Name XXX/MM/YY)
                </span>
              </label>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'stretch' }}>
                <input
                  type="text"
                  required
                  value={formData.invoiceNumber || ''}
                  onChange={(e) => setFormData(prev => ({
                    ...prev,
                    invoiceNumber: e.target.value,
                    isManualInvoiceNumber: true,
                    autoAllocate: false
                  }))}
                  placeholder="e.g. Aparajita Das 009/11/26"
                  className="form-input font-mono"
                  style={{
                    fontSize: '1.1rem',
                    fontWeight: 800,
                    letterSpacing: '0.02em',
                    backgroundColor: '#ffffff',
                    color: 'var(--slate-900)',
                    border: '2px solid var(--slate-300)',
                    padding: '0.75rem 1rem'
                  }}
                  title="Manually enter or edit the client name and invoice number."
                />
                <button
                  type="button"
                  onClick={handleManualRegenerate}
                  className="btn btn-secondary"
                  title="Auto-fill next sequential number"
                  style={{ padding: '0.65rem 1.15rem', display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, whiteSpace: 'nowrap' }}
                >
                  <RefreshCw size={15} className={loadingNumber ? 'spin' : ''} />
                  <span>Next Number</span>
                </button>
              </div>
              <span className="form-helper-text" style={{ color: 'var(--slate-600)', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem', marginTop: '0.3rem' }}>
                <Sparkles size={14} color="#b48528" />
                <span>Format: <code>Client Name XXX/MM/YY</code>. You can customize the client name and sequential number directly.</span>
              </span>
            </div>

            {/* Invoice Date */}
            <div className="form-group">
              <label className="form-label required">Invoice Date</label>
              <div className="input-with-icon-wrapper">
                <span className="input-prefix-icon">
                  <Calendar size={16} />
                </span>
                <input
                  type="date"
                  required
                  value={formData.invoiceDate}
                  onChange={(e) => setFormData({ ...formData, invoiceDate: e.target.value })}
                  className="form-input has-icon"
                />
              </div>
            </div>

            {/* Place of Supply */}
            <div className="form-group">
              <label className="form-label required">Place of Supply</label>
              <div className="input-with-icon-wrapper">
                <span className="input-prefix-icon">
                  <MapPin size={16} />
                </span>
                <input
                  type="text"
                  required
                  value={formData.placeOfSupply}
                  onChange={(e) => setFormData({ ...formData, placeOfSupply: e.target.value })}
                  placeholder="19 – West Bengal"
                  className="form-input has-icon"
                />
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 2: CLIENT / DEVELOPER DETAILS (BILL TO) */}
        <div id="sec-customer-billto" className="card">
          <div className="section-badge-header">
            <span className="section-number-pill">2</span>
            <span className="section-title-text">Bill To (Customer / Developer)</span>
          </div>

          {/* Quick preset bar */}
          <div className="quick-fill-bar">
            <span style={{ fontSize: '0.72rem', color: 'var(--slate-500)', fontWeight: 600 }}>Quick Presets:</span>
            <button
              type="button"
              onClick={handleApplyPresetNK}
              className="quick-fill-btn"
            >
              NK Realtors Private Limited
            </button>
          </div>

          <div className="form-grid">
            {/* Customer Name */}
            <div className="form-group col-span-2">
              <label className="form-label required">Customer / Company Name</label>
              <div className="input-with-icon-wrapper">
                <span className="input-prefix-icon">
                  <Building2 size={15} />
                </span>
                <input
                  type="text"
                  required
                  value={formData.customerName}
                  onChange={(e) => handleCustomerNameChange(e.target.value)}
                  placeholder="e.g. NK Realtors Private Limited"
                  className="form-input has-icon"
                  style={{ fontWeight: 600 }}
                />
              </div>
            </div>

            {/* Customer GSTIN */}
            <div className="form-group">
              <label className="form-label required">Customer GSTIN</label>
              <div className="input-with-icon-wrapper">
                <span className="input-prefix-icon">
                  <Hash size={15} />
                </span>
                <input
                  type="text"
                  required
                  value={formData.customerGstin}
                  onChange={(e) => setFormData({ ...formData, customerGstin: e.target.value.toUpperCase() })}
                  placeholder="19AABCN7336G1ZC"
                  className="form-input has-icon font-mono"
                />
              </div>
            </div>

            {/* Customer State */}
            <div className="form-group">
              <label className="form-label required">Customer State</label>
              <input
                type="text"
                required
                value={formData.customerState}
                onChange={(e) => setFormData({ ...formData, customerState: e.target.value })}
                placeholder="19 – West Bengal"
                className="form-input"
              />
            </div>

            {/* Billing Address */}
            <div className="form-group col-span-full">
              <label className="form-label required">Billing Address</label>
              <textarea
                rows={2}
                required
                value={formData.billingAddress}
                onChange={(e) => setFormData({ ...formData, billingAddress: e.target.value })}
                placeholder="DN-52, PS Srijan Tech Park, Salt Lake, Sector V, Kolkata:-700091, West Bengal"
                className="form-textarea"
              />
            </div>
          </div>
        </div>

        {/* SECTION 3: BROKERAGE & PROPERTY DETAILS */}
        <div id="sec-property-team" className="card">
          <div className="section-badge-header">
            <span className="section-number-pill">3</span>
            <span className="section-title-text">Brokerage & Property Details</span>
          </div>

          <div className="form-grid">
            {/* Buyer / Client Name */}
            <div className="form-group">
              <label className="form-label required">Buyer / Client Name</label>
              <div className="input-with-icon-wrapper">
                <span className="input-prefix-icon">
                  <User size={15} />
                </span>
                <input
                  type="text"
                  required
                  value={formData.clientName}
                  onChange={(e) => handleClientNameChange(e.target.value)}
                  placeholder="e.g. Aparajita Das"
                  className="form-input has-icon"
                />
              </div>
            </div>

            {/* Project Name */}
            <div className="form-group">
              <label className="form-label required">Project Name</label>
              <div className="input-with-icon-wrapper">
                <span className="input-prefix-icon">
                  <Home size={15} />
                </span>
                <input
                  type="text"
                  required
                  value={formData.projectName}
                  onChange={(e) => setFormData({ ...formData, projectName: e.target.value })}
                  placeholder="e.g. Vayu"
                  className="form-input has-icon"
                />
              </div>
            </div>

            {/* Flat / Unit Number */}
            <div className="form-group">
              <label className="form-label required">Unit / Flat / Tower</label>
              <input
                type="text"
                required
                value={formData.flatNumber}
                onChange={(e) => setFormData({ ...formData, flatNumber: e.target.value })}
                placeholder="e.g. B12 (or Unit - B12, 2th Floor)"
                className="form-input"
              />
            </div>

            {/* Team / Sales Member (from Team Management System) */}
            <div className="form-group" style={{ gridColumn: 'span 2' }}>
              <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 700, color: 'var(--slate-900)' }}>
                  Team Member Attribution (Sales &amp; Incentive Policy)
                </span>
                <span style={{ fontSize: '0.75rem', color: '#16a34a', fontWeight: 600 }}>
                  Linked to CTC Commission &amp; Slabs
                </span>
              </label>
              <select
                value={formData.teamEmployeeId || ''}
                onChange={(e) => {
                  const chosen = teamEmployees.find((emp) => emp.employeeId === e.target.value || emp._id === e.target.value);
                  setFormData({
                    ...formData,
                    teamEmployeeId: chosen ? chosen.employeeId : '',
                    teamEmployeeName: chosen ? chosen.name : '',
                  });
                }}
                className="form-input"
                style={{
                  borderColor: formData.teamEmployeeId ? '#22c55e' : undefined,
                  backgroundColor: formData.teamEmployeeId ? '#f0fdf4' : undefined,
                  fontWeight: 600
                }}
              >
                <option value="">-- Unassigned (No team member credited) --</option>
                {teamEmployees.map((emp) => (
                  <option key={emp._id} value={emp.employeeId}>
                    {emp.name} ({emp.employeeId} · {emp.designation?.replace('_', ' ')}{emp.divisionName ? ` · ${emp.divisionName}` : ''})
                  </option>
                ))}
              </select>

              {/* Dynamic Employee Attribution Card */}
              {(() => {
                const emp = teamEmployees.find(e => e.employeeId === formData.teamEmployeeId || e._id === formData.teamEmployeeId);
                if (!emp) return null;
                const monthly = Number(emp.monthlySalary || 0);
                const halfCtc = Number(emp.halfYearlyCtc || (monthly * 6) || 0);
                const invoiceBrokerage = Number(formData.pricePerUnit || 0) * Number(formData.quantity || 1);
                const ctcPercent = halfCtc > 0 ? ((invoiceBrokerage / halfCtc) * 100).toFixed(1) : 0;
                return (
                  <div style={{
                    marginTop: '0.65rem',
                    background: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)',
                    border: '1.5px solid #22c55e',
                    borderRadius: '10px',
                    padding: '0.75rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.75rem'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <div style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '50%',
                        background: '#16a34a',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: '0.9rem'
                      }}>
                        {emp.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800, color: '#166534', fontSize: '0.92rem' }}>
                            {emp.name}
                          </span>
                          <span style={{
                            fontSize: '0.7rem',
                            background: '#bbf7d0',
                            color: '#14532d',
                            padding: '2px 7px',
                            borderRadius: '999px',
                            fontWeight: 700
                          }}>
                            {emp.employeeId}
                          </span>
                          <span style={{
                            fontSize: '0.7rem',
                            background: '#dbeafe',
                            color: '#1e40af',
                            padding: '2px 7px',
                            borderRadius: '999px',
                            fontWeight: 700
                          }}>
                            {emp.designation?.replace('_', ' ')}
                          </span>
                          {emp.divisionName && (
                            <span style={{
                              fontSize: '0.7rem',
                              background: '#fef3c7',
                              color: '#92400e',
                              padding: '2px 7px',
                              borderRadius: '999px',
                              fontWeight: 700
                            }}>
                              {emp.divisionName}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: '#15803d', marginTop: '0.2rem' }}>
                          Monthly Salary: ₹{monthly.toLocaleString('en-IN')} · Half-Yearly CTC: ₹{halfCtc.toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', fontSize: '0.78rem', color: '#166534' }}>
                      <div style={{ fontWeight: 700 }}>✓ Credited to Employee's CTC Slabs</div>
                      <div style={{ color: '#15803d', fontSize: '0.74rem' }}>
                        Deal Brokerage: ₹{invoiceBrokerage.toLocaleString('en-IN')} {halfCtc > 0 ? `(${ctcPercent}% of Half-Yearly CTC)` : ''}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Consideration Value (CV) */}
            <div className="form-group">
              <label className="form-label required">
                <span>Consideration Value (CV)</span>
                {formData.cvAmount > 0 && (
                  <span style={{ fontSize: '0.7rem', color: 'var(--gold-600)', fontWeight: 600 }}>
                    ₹ {formatINR(formData.cvAmount)}
                  </span>
                )}
              </label>
              <div className="input-with-icon-wrapper">
                <span className="input-prefix-icon font-mono" style={{ fontWeight: 700 }}>₹</span>
                <input
                  type="number"
                  required
                  min="0"
                  step="any"
                  value={formData.cvAmount}
                  onChange={(e) => handlePropertyPricingChange('cvAmount', e.target.value)}
                  placeholder="5172400"
                  className="form-input has-icon font-mono"
                />
              </div>
            </div>

            {/* Brokerage Percentage */}
            <div className="form-group">
              <label className="form-label required">Brokerage Percentage (%)</label>
              <div className="input-with-icon-wrapper">
                <span className="input-prefix-icon">
                  <Percent size={14} />
                </span>
                <input
                  type="number"
                  required
                  min="0"
                  max="100"
                  step="0.01"
                  value={formData.brokeragePercentage}
                  onChange={(e) => handlePropertyPricingChange('brokeragePercentage', e.target.value)}
                  placeholder="2"
                  className="form-input has-icon font-mono"
                />
              </div>
            </div>

            {/* Calculated Brokerage Pill */}
            <div className="form-group" style={{ justifyContent: 'center' }}>
              <div style={{
                background: 'var(--gold-50)',
                border: '1px solid var(--gold-200)',
                borderRadius: '8px',
                padding: '0.65rem 0.85rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center'
              }}>
                <span style={{ fontSize: '0.68rem', color: 'var(--gold-700)', fontWeight: 700, textTransform: 'uppercase' }}>
                  Auto Calculated Brokerage Fee:
                </span>
                <span className="font-mono" style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--gold-800)' }}>
                  ₹ {formatINR(formData.pricePerUnit)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 4: TAXABLE ITEM & GST CONFIGURATION */}
        <div id="sec-tax-pricing" className="card">
          <div className="section-badge-header">
            <span className="section-number-pill">4</span>
            <span className="section-title-text">Tax Invoice Item & GST Rates</span>
          </div>

          <div className="form-grid" style={{ marginBottom: '1.25rem' }}>
            <div className="form-group">
              <label className="form-label required">HSN / SAC Code</label>
              <input
                type="text"
                required
                value={formData.hsnSac}
                onChange={(e) => setFormData({ ...formData, hsnSac: e.target.value })}
                placeholder="1164"
                className="form-input font-mono"
              />
            </div>

            <div className="form-group">
              <label className="form-label required">Quantity</label>
              <input
                type="number"
                required
                min="1"
                step="1"
                value={formData.quantity}
                onChange={(e) => setFormData({ ...formData, quantity: Number(e.target.value) })}
                className="form-input font-mono"
              />
            </div>

            <div className="form-group">
              <label className="form-label required">Price / Unit (Taxable)</label>
              <div className="input-with-icon-wrapper">
                <span className="input-prefix-icon font-mono">₹</span>
                <input
                  type="number"
                  required
                  min="0"
                  step="any"
                  value={formData.pricePerUnit}
                  onChange={(e) => setFormData({ ...formData, pricePerUnit: Number(e.target.value) })}
                  className="form-input has-icon font-mono"
                  style={{ fontWeight: 700 }}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label required">CGST Rate (%)</label>
              <input
                type="number"
                required
                min="0"
                max="50"
                step="0.5"
                value={formData.cgstRate}
                onChange={(e) => setFormData({ ...formData, cgstRate: Number(e.target.value) })}
                className="form-input font-mono"
              />
            </div>

            <div className="form-group">
              <label className="form-label required">SGST Rate (%)</label>
              <input
                type="number"
                required
                min="0"
                max="50"
                step="0.5"
                value={formData.sgstRate}
                onChange={(e) => setFormData({ ...formData, sgstRate: Number(e.target.value) })}
                className="form-input font-mono"
              />
            </div>
          </div>

          {/* Item Description Box */}
          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <label className="form-label required" style={{ margin: 0 }}>Item Description (Printed on Invoice)</label>
              <button
                type="button"
                onClick={() => setFormData(prev => ({ ...prev, isCustomDescription: !prev.isCustomDescription }))}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  color: 'var(--gold-600)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem'
                }}
              >
                <Edit2 size={12} />
                <span>{formData.isCustomDescription ? 'Reset to Auto-Generated' : 'Customize Description Manually'}</span>
              </button>
            </div>
            <textarea
              rows={2}
              required
              value={formData.itemDescription}
              onChange={(e) => setFormData({ ...formData, itemDescription: e.target.value, isCustomDescription: true })}
              className="form-textarea font-mono"
              style={{ fontSize: '0.82rem' }}
            />
          </div>
        </div>

        {/* SECTION 5: BANK ACCOUNT DETAILS */}
        <div id="sec-bank-account" className="card">
          <div className="section-badge-header">
            <span className="section-number-pill">5</span>
            <span className="section-title-text">Bank Account Details</span>
          </div>

          <p style={{ fontSize: '0.88rem', color: 'var(--slate-600)', marginBottom: '1.25rem' }}>
            Choose which company bank account appears in the Bank Details section of the generated invoice PDF.
          </p>

          <div className="bank-cards-grid" style={{ marginBottom: '1.5rem' }}>
            {availableBankAccounts.map((acc) => {
              const isSelected = formData.selectedBankAccountId === acc.id;
              return (
                <div
                  key={acc.id}
                  onClick={() => handleBankAccountSelect(acc.id)}
                  className={`bank-card-option ${isSelected ? 'selected' : ''}`}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <div className="bank-card-radio">
                        <div className="bank-card-radio-inner" />
                      </div>
                      <span style={{ fontWeight: 800, fontSize: '1.1rem', color: isSelected ? '#78350f' : 'var(--slate-900)' }}>
                        {acc.bankName}
                      </span>
                    </div>
                    {acc.isDefault ? (
                      <span className="badge badge-gold" style={{ fontSize: '0.74rem', padding: '0.25rem 0.6rem' }}>Account 1 (Default)</span>
                    ) : (
                      <span className="badge badge-secondary" style={{ fontSize: '0.74rem', padding: '0.25rem 0.6rem' }}>Account 2</span>
                    )}
                  </div>

                  <div style={{ fontSize: '0.88rem', color: 'var(--slate-700)', lineHeight: 1.7, paddingLeft: '1.85rem' }}>
                    <div>
                      <span style={{ color: 'var(--slate-500)', fontWeight: 600 }}>Account Holder:</span>{' '}
                      <strong style={{ color: 'var(--slate-900)' }}>{acc.accountHolder || acc.accountHolderName}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--slate-500)', fontWeight: 600 }}>Account Number:</span>{' '}
                      <strong className="font-mono" style={{ color: 'var(--slate-900)', fontSize: '1.02rem' }}>{acc.accountNumber}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--slate-500)', fontWeight: 600 }}>IFSC Code:</span>{' '}
                      <strong className="font-mono" style={{ color: 'var(--slate-900)', fontSize: '0.94rem' }}>{acc.ifsc || acc.ifscCode}</strong>
                    </div>
                    {acc.branch && (
                      <div>
                        <span style={{ color: 'var(--slate-500)', fontWeight: 600 }}>Branch:</span> {acc.branch}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active selection summary pill */}
          <div style={{
            background: 'var(--slate-100)',
            border: '1.5px solid var(--slate-300)',
            borderRadius: '10px',
            padding: '0.95rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.65rem',
            fontSize: '0.92rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <Landmark size={18} color="var(--gold-600)" />
              <span style={{ color: 'var(--slate-600)', fontWeight: 600 }}>Active on Invoice:</span>
              <strong style={{ color: 'var(--slate-900)', fontSize: '0.98rem' }}>
                {formData.bankDetails?.bankName || 'AU Small Finance Bank'}
              </strong>
              <span className="font-mono" style={{ color: 'var(--slate-600)', fontWeight: 700 }}>
                ({formData.bankDetails?.accountNumber})
              </span>
            </div>
            <span style={{ fontSize: '0.84rem', color: 'var(--slate-600)' }}>
              IFSC: <strong className="font-mono" style={{ color: 'var(--slate-900)' }}>{formData.bankDetails?.ifsc || formData.bankDetails?.ifscCode}</strong>
            </span>
          </div>
        </div>

        {/* REAL-TIME CALCULATOR PANEL */}
        <Calculator calculation={calculation} title="Live Real-time GST & Total Calculator" />

        {/* BOTTOM ACTION BUTTONS */}
        <div className="action-buttons">
          <button
            type="button"
            onClick={onCancel}
            className="btn btn-secondary"
            style={{ padding: '0.75rem 1.4rem' }}
          >
            <RotateCcw size={16} />
            <span>Cancel</span>
          </button>

          <button
            type="submit"
            disabled={isSaving}
            aria-busy={isSaving}
            className="btn btn-dark"
            style={{ padding: '0.75rem 1.6rem' }}
          >
            <Save size={18} />
            <span>{isSaving ? 'Saving...' : 'Save & Issue to Database'}</span>
          </button>

          <button
            type="button"
            onClick={handleSaveAndPreview}
            disabled={isSaving}
            aria-busy={isSaving}
            className="btn btn-primary"
            style={{ padding: '0.75rem 1.85rem' }}
          >
            <Eye size={18} />
            <span>{isSaving ? 'Saving...' : 'Issue & Preview A4 PDF'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
