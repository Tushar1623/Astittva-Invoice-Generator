import React, { useState, useEffect, lazy, Suspense } from 'react';
import { 
  Award, 
  FileText, 
  Edit3, 
  Calculator, 
  Save, 
  RotateCcw, 
  Printer, 
  Plus, 
  Trash2, 
  CheckCircle2, 
  TrendingUp, 
  Users, 
  PhoneCall, 
  UserCheck, 
  Briefcase, 
  ShieldCheck,
  ChevronRight,
  Info
} from 'lucide-react';
import { api } from '../../services/api';
import ConfirmDialog from '../ConfirmDialog';

const CommissionDashboard = lazy(() => import('./CommissionDashboard'));
const PolicyVersionCalculator = lazy(() => import('./PolicyVersionCalculator'));
const QuarterlyCalculatorPage = lazy(() => import('./QuarterlyCalculatorPage'));
const QuarterlyRunsPanel = lazy(() => import('./QuarterlyRunsPanel'));

const DEFAULT_POLICY = {
  companyName: 'ASTITTVA MARKETING PVT. LTD.',
  title: 'Sales & Marketing Incentive Policy',
  effectiveDate: '1st November, 2026',
  incentiveCycle: 'Half-yearly',
  policyAuthority: 'Management, Astittva Marketing Pvt. Ltd.',
  cycles: [
    { name: 'Cycle 1', period: '1st April – 30th September', duration: '6 months' },
    { name: 'Cycle 2', period: '1st October – 31st March', duration: '6 months' }
  ],
  eligibilityConditions: {
    minClientPaymentPercent: 20,
    probationRulesText: 'Incentives earned on eligible deals from the employee’s date of joining, including during the probation period, shall be calculated in accordance with this policy, but shall not be paid during the probation period. Upon successful completion of probation and confirmation as a permanent employee, the entire incentive accrued for the probation period, calculated from the date of joining, shall be paid together in a single lump-sum payment, subject to the terms of this policy.',
    revenueRecognitionRules: [
      'The agreement between the client and the developer has been duly executed.',
      'The client has paid at least 20% of the applicable payment amount to the developer, or the property registry has been completed, whichever occurs first.',
      'Astittva Marketing Pvt. Ltd. has received the corresponding commission or incentive payment from the developer.',
      'The deal and revenue have been verified by Finance and approved by Management.'
    ]
  },
  telecallerSlabs: [
    { minDeals: 1, maxDeals: 5, label: '1–5 deals', ratePerDeal: 3000 },
    { minDeals: 6, maxDeals: 10, label: '6–10 deals', ratePerDeal: 5000 },
    { minDeals: 11, maxDeals: 15, label: '11–15 deals', ratePerDeal: 8000 }
  ],
  telecallerAbove15Text: 'For more than 15 eligible deals, the applicable incentive rate shall be determined by Management in writing.',
  salesExecutiveSlabs: [
    { ctcMultiplierMin: 0, ctcMultiplierMax: 3, label: 'Up to 3× half-yearly CTC', ratePercent: 5 },
    { ctcMultiplierMin: 3, ctcMultiplierMax: 6, label: 'Above 3× to 6× CTC', ratePercent: 10 },
    { ctcMultiplierMin: 6, ctcMultiplierMax: 9, label: 'Above 6× to 9× CTC', ratePercent: 12 },
    { ctcMultiplierMin: 9, ctcMultiplierMax: 15, label: 'Above 9× to 15× CTC', ratePercent: 15 },
    { ctcMultiplierMin: 15, ctcMultiplierMax: null, label: 'Above 15× CTC', ratePercent: 18 }
  ],
  managerPolicy: {
    ownSalesStructure: 'Same marginal slab structure as Sales Executives, based on the Manager’s own half-yearly CTC.',
    teamIncentiveRatePercent: 5,
    teamSalaryDeductionMultiplier: 1,
    teamIncentiveFormulaDescription: 'Manager’s Team Incentive = 5% × max (0, Team Revenue − Total Executive Half-Yearly Salaries)'
  },
  gmPolicy: {
    gmIncentiveRatePercent: 3,
    gmSalaryDeductionMultiplier: 2,
    gmIncentiveFormulaDescription: 'GM Incentive = 3% × max (0, Team Revenue − 2 × Total Half-Yearly Salaries of Executives and Manager)'
  },
  generalTerms: [
    'Revenue verification: All eligible revenue shall be verified by Finance before incentive calculations are finalised.',
    'Management approval: Incentive calculations and payments are subject to final approval by Management.',
    'Payment schedule: Approved incentives shall be processed after the completion of each half-yearly cycle, within the timeline communicated by Management.',
    'Employee status: Employees must be actively employed on the incentive payout date, unless Management approves an exception in writing.',
    'Deal attribution: Revenue shall be credited to the employee or team officially recorded as responsible for the deal in the company’s CRM or other approved records.',
    'Cancellations and reversals: Deals cancelled, refunded, reversed, or found to be ineligible before payout shall be excluded from incentive calculations. Any subsequent adjustment or recovery shall be subject to applicable law and Management approval.',
    'No duplicate claims: The same revenue shall not be counted more than once for the same employee under the same incentive category.',
    'Disputes: Any dispute regarding deal attribution, revenue eligibility, or incentive calculation shall be referred to Management, whose decision shall be final, subject to applicable law.',
    'Confidentiality: Employees shall maintain the confidentiality of incentive calculations, company revenue, client information, and internal financial records.',
    'Leaving without valid reason: If an employee leaves the company without a valid reason, no incentive shall be payable. This applies equally to permanent employees and employees on probation.'
  ],
  managementRights: [
    'Right to amend: Management reserves the right to modify, revise, suspend, replace, or withdraw this policy, including incentive rates, slabs, eligibility criteria, and calculation methods, at any time, subject to applicable law.',
    'Written communication: Any policy amendment shall be communicated through an official company notice, circular, or other written communication.',
    'Exceptional cases: Management may review and decide exceptional cases not specifically covered by this policy.',
    'No automatic entitlement: Incentives are variable compensation and are not part of fixed salary or guaranteed remuneration.',
    'Policy interpretation: Management shall be responsible for interpreting and administering this policy, subject to applicable law.',
    'Applicable law: All provisions of this policy shall be interpreted in accordance with applicable Indian laws and regulations.'
  ],
  signatory: {
    title: 'For Astittva Marketing Pvt. Ltd.',
    authorisedSignatory: 'Management',
    name: 'ASTITTVA Management',
    designation: 'Director / Management Authority',
    date: '1st November, 2026'
  }
};

export default function IncentivePolicyView({ onShowToast }) {
  // Main modes: 'document' (view) | 'edit' (edit all numbers & text) | 'calculator' (interactive)
  const [activeTab, setActiveTab] = useState('document');
  const [policy, setPolicy] = useState(DEFAULT_POLICY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [teamEmployees, setTeamEmployees] = useState([]);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Calculator State
  const [calcRole, setCalcRole] = useState('SALES_EXECUTIVE');
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [calcInputs, setCalcInputs] = useState({
    dealsCount: 8,
    monthlySalary: 33333,
    halfYearlyCtc: 200000,
    eligibleRevenue: 1200000,
    teamRevenue: 2000000,
    executiveSalaries: 600000,
    managerSalary: 300000
  });
  const [calcResult, setCalcResult] = useState(null);

  useEffect(() => {
    loadPolicy();
    loadEmployees();
  }, []);

  const loadPolicy = async () => {
    setLoading(true);
    try {
      const res = await api.getIncentivePolicy();
      if (res.success && res.policy) {
        setPolicy(res.policy);
      }
    } catch (err) {
      console.warn('Using default policy fallback:', err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadEmployees = async () => {
    try {
      const res = await api.getTeamEmployees();
      if (res.success && res.employees) {
        setTeamEmployees(res.employees);
      }
    } catch (e) {
      console.warn('Could not load employees for calculator:', e);
    }
  };

  // Re-run calculation whenever inputs or role change
  useEffect(() => {
    runCalculation();
  }, [calcRole, calcInputs, policy]);

  const runCalculation = async () => {
    try {
      const res = await api.calculateIncentive({
        role: calcRole,
        ...calcInputs,
        customPolicy: policy
      });
      if (res.success && res.result) {
        setCalcResult(res.result);
      }
    } catch (err) {
      console.error('Calculation error:', err);
    }
  };

  const handleSavePolicy = async () => {
    setSaving(true);
    try {
      const res = await api.updateIncentivePolicy(policy);
      if (res.success && res.policy) {
        setPolicy(res.policy);
        if (onShowToast) onShowToast('Incentive policy and slabs saved successfully to MongoDB Atlas!');
        setActiveTab('document');
      }
    } catch (err) {
      if (onShowToast) onShowToast(`Error saving policy: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPolicy = () => {
    setConfirmResetOpen(true);
  };

  const executeResetPolicy = async () => {
    setConfirmResetOpen(false);
    setSaving(true);
    try {
      const res = await api.resetIncentivePolicy();
      if (res.success && res.policy) {
        setPolicy(res.policy);
        if (onShowToast) onShowToast('Policy successfully reset to official defaults!');
      }
    } catch (err) {
      if (onShowToast) onShowToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Auto-fill from selected employee
  const handleSelectEmployee = (empId) => {
    setSelectedEmpId(empId);
    if (!empId) return;
    const emp = teamEmployees.find(e => e.employeeId === empId);
    if (!emp) return;

    let role = 'SALES_EXECUTIVE';
    if (emp.designation === 'TELECALLER') role = 'TELECALLER';
    else if (emp.designation === 'GENERAL_MANAGER') role = 'GENERAL_MANAGER';
    else if (emp.designation === 'MANAGER' || emp.designation === 'DEPUTY_MANAGER') role = 'MANAGER';

    setCalcRole(role);
    // If salary available or default
    const monthly = emp.monthlySalary || 35000;
    const hCtc = monthly * 6;
    setCalcInputs(prev => ({
      ...prev,
      monthlySalary: monthly,
      halfYearlyCtc: hCtc,
      eligibleRevenue: hCtc * 6
    }));
  };

  const formatINR = (val) => {
    const num = Number(val || 0);
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(num);
  };

  // Slab manipulation helpers
  const handleAddTelecallerSlab = () => {
    const last = policy.telecallerSlabs[policy.telecallerSlabs.length - 1];
    const newMin = last ? (last.maxDeals || last.minDeals) + 1 : 1;
    const newMax = newMin + 4;
    setPolicy({
      ...policy,
      telecallerSlabs: [
        ...policy.telecallerSlabs,
        { minDeals: newMin, maxDeals: newMax, label: `${newMin}–${newMax} deals`, ratePerDeal: 10000 }
      ]
    });
  };

  const handleRemoveTelecallerSlab = (index) => {
    const updated = policy.telecallerSlabs.filter((_, idx) => idx !== index);
    setPolicy({ ...policy, telecallerSlabs: updated });
  };

  const handleAddExecutiveSlab = () => {
    const last = policy.salesExecutiveSlabs[policy.salesExecutiveSlabs.length - 1];
    const newMin = last ? (last.ctcMultiplierMax || last.ctcMultiplierMin) : 15;
    const newMax = newMin + 5;
    setPolicy({
      ...policy,
      salesExecutiveSlabs: [
        ...policy.salesExecutiveSlabs,
        { ctcMultiplierMin: newMin, ctcMultiplierMax: newMax, label: `Above ${newMin}× to ${newMax}× CTC`, ratePercent: 20 }
      ]
    });
  };

  const handleRemoveExecutiveSlab = (index) => {
    const updated = policy.salesExecutiveSlabs.filter((_, idx) => idx !== index);
    setPolicy({ ...policy, salesExecutiveSlabs: updated });
  };

  return (
    <div className="incentive-policy-container">
      {/* Top Banner & Control Bar */}
      <div className="incentive-policy-banner">
        <div className="incentive-policy-brand">
          <div className="incentive-policy-icon">
            <Award size={26} />
          </div>
          <div>
            <h1 className="incentive-policy-title">
              Sales &amp; Marketing Incentive Policy &amp; Calculator
            </h1>
            <p style={{ margin: '3px 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>
              Official ASTITTVA MARKETING Commission Framework · Fully Configurable &amp; Reactive
            </p>
          </div>
        </div>

        {/* View Switcher Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setActiveTab('analytics')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '8px',
              border: activeTab === 'analytics' ? '1px solid #a855f7' : '1px solid #334155',
              background: activeTab === 'analytics' ? '#6b21a8' : '#1e293b',
              color: activeTab === 'analytics' ? '#f3e8ff' : '#cbd5e1',
              fontWeight: 700,
              fontSize: '0.86rem',
              cursor: 'pointer'
            }}
          >
            <TrendingUp size={16} />
            <span>📊 Commission &amp; CTC Analytics</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('document')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '8px',
              border: activeTab === 'document' ? '1px solid #3b82f6' : '1px solid #334155',
              background: activeTab === 'document' ? '#1e3a8a' : '#1e293b',
              color: activeTab === 'document' ? '#93c5fd' : '#cbd5e1',
              fontWeight: 600,
              fontSize: '0.86rem',
              cursor: 'pointer'
            }}
          >
            <FileText size={16} />
            <span>Official Policy</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('calculator')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '8px',
              border: activeTab === 'calculator' ? '1px solid #f59e0b' : '1px solid #334155',
              background: activeTab === 'calculator' ? '#78350f' : '#1e293b',
              color: activeTab === 'calculator' ? '#fde68a' : '#cbd5e1',
              fontWeight: 600,
              fontSize: '0.86rem',
              cursor: 'pointer'
            }}
          >
            <Calculator size={16} />
            <span>Live Calculator</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('version-compare')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '8px',
              border: activeTab === 'version-compare' ? '1px solid #10b981' : '1px solid #334155',
              background: activeTab === 'version-compare' ? '#064e3b' : '#1e293b',
              color: activeTab === 'version-compare' ? '#a7f3d0' : '#cbd5e1',
              fontWeight: 600,
              fontSize: '0.86rem',
              cursor: 'pointer'
            }}
          >
            <TrendingUp size={16} />
            <span>Version Compare &amp; Diff</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('quarterly-calculator')}
            className={`quarterly-tab-btn ${activeTab === 'quarterly-calculator' ? 'active' : ''}`}
          >
            <Calculator size={16} />
            <span>Quarterly Calculator (Nov 2026)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('quarterly-runs')}
            className={`quarterly-tab-btn ${activeTab === 'quarterly-runs' ? 'active' : ''}`}
          >
            <FileText size={16} />
            <span>Quarterly Runs &amp; Audit</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('edit')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              borderRadius: '8px',
              border: activeTab === 'edit' ? '1px solid #10b981' : '1px solid #334155',
              background: activeTab === 'edit' ? '#064e3b' : '#1e293b',
              color: activeTab === 'edit' ? '#a7f3d0' : '#cbd5e1',
              fontWeight: 600,
              fontSize: '0.86rem',
              cursor: 'pointer'
            }}
          >
            <Edit3 size={16} />
            <span>Edit Policy &amp; Numbers</span>
          </button>

          {activeTab === 'document' && (
            <button
              type="button"
              onClick={() => window.print()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1px solid #334155',
                background: '#0f172a',
                color: '#94a3b8',
                fontWeight: 600,
                fontSize: '0.84rem',
                cursor: 'pointer'
              }}
              title="Print Policy Document"
            >
              <Printer size={15} />
              <span>Print</span>
            </button>
          )}
        </div>
      </div>

      {/* ========================================================================================= */}
      {/* TAB 0: COMMISSION ANALYTICS & CTC CHARTS (REAL-TIME ENGINE)                               */}
      {/* ========================================================================================= */}
      {activeTab === 'analytics' && (
        <Suspense fallback={<div className="card empty-state-box" role="status">Loading Commission Dashboard...</div>}>
          <CommissionDashboard onShowToast={onShowToast} />
        </Suspense>
      )}

      {/* ========================================================================================= */}
      {/* TAB 1: LIVE INCENTIVE CALCULATOR                                                          */}
      {/* ========================================================================================= */}
      {activeTab === 'calculator' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '1.5rem' }}>
          <div style={{
            background: '#111c2c',
            border: '1px solid #26364a',
            borderRadius: '14px',
            padding: '1.5rem'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <h2 style={{ fontSize: '1.2rem', margin: 0, color: '#f8fafc', fontWeight: 700 }}>
                  Role-Based Incentive Calculator
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>
                  Select an employee or customize inputs to calculate payout under current policy rules.
                </p>
              </div>

              {/* Employee Quick Pick */}
              {teamEmployees.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.82rem', color: '#94a3b8' }}>Auto-fill from Employee:</span>
                  <select
                    value={selectedEmpId}
                    onChange={(e) => handleSelectEmployee(e.target.value)}
                    style={{
                      background: '#1e293b',
                      border: '1px solid #3b82f6',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      padding: '6px 10px',
                      fontSize: '0.84rem',
                      fontWeight: 600
                    }}
                  >
                    <option value="">-- Choose Employee --</option>
                    {teamEmployees.map(emp => (
                      <option key={emp._id} value={emp.employeeId}>
                        {emp.name} ({emp.designation})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Role Switcher Pills */}
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '1.5rem' }}>
              {[
                { id: 'TELECALLER', label: 'Telecaller', icon: PhoneCall },
                { id: 'SALES_EXECUTIVE', label: 'Sales Executive', icon: Briefcase },
                { id: 'MANAGER', label: 'Sales Manager', icon: Users },
                { id: 'GENERAL_MANAGER', label: 'General Manager', icon: Award }
              ].map(r => {
                const Icon = r.icon;
                const isSelected = calcRole === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => { setCalcRole(r.id); setSelectedEmpId(''); }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 16px',
                      borderRadius: '8px',
                      border: isSelected ? '1px solid #f59e0b' : '1px solid #334155',
                      background: isSelected ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.2) 0%, rgba(217, 119, 6, 0.1) 100%)' : '#1e293b',
                      color: isSelected ? '#fbbf24' : '#94a3b8',
                      fontWeight: 700,
                      fontSize: '0.88rem',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <Icon size={16} />
                    <span>{r.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Inputs Grid */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: '1rem',
              background: '#0d1624',
              border: '1px solid #223044',
              borderRadius: '12px',
              padding: '1.25rem',
              marginBottom: '1.5rem'
            }}>
              {calcRole === 'TELECALLER' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 600, marginBottom: '6px' }}>
                    Eligible Deals Completed in 6-Month Cycle
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={calcInputs.dealsCount}
                    onChange={(e) => setCalcInputs({ ...calcInputs, dealsCount: parseInt(e.target.value, 10) || 0 })}
                    style={{
                      width: '100%',
                      background: '#182536',
                      border: '1px solid #3b4d63',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      padding: '8px 12px',
                      fontSize: '1rem',
                      fontWeight: 700
                    }}
                  />
                  <small style={{ color: '#94a3b8', fontSize: '0.72rem', marginTop: '4px', display: 'block' }}>
                    Policy tiers: 1–5: ₹3,000/deal · 6–10: ₹5,000/deal · 11–15: ₹8,000/deal
                  </small>
                </div>
              )}

              {(calcRole === 'SALES_EXECUTIVE' || calcRole === 'MANAGER') && (
                <>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 600, marginBottom: '6px' }}>
                      Half-Yearly CTC (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={calcInputs.halfYearlyCtc}
                      onChange={(e) => setCalcInputs({ ...calcInputs, halfYearlyCtc: parseFloat(e.target.value) || 0 })}
                      style={{
                        width: '100%',
                        background: '#182536',
                        border: '1px solid #3b4d63',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        padding: '8px 12px',
                        fontSize: '1rem',
                        fontWeight: 700
                      }}
                    />
                    <small style={{ color: '#94a3b8', fontSize: '0.72rem', marginTop: '4px', display: 'block' }}>
                      Equivalent monthly: {formatINR((calcInputs.halfYearlyCtc || 0) / 6)}
                    </small>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 600, marginBottom: '6px' }}>
                      {calcRole === 'MANAGER' ? 'Manager Personal Eligible Revenue (₹)' : 'Eligible Half-Yearly Revenue (₹)'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={calcInputs.eligibleRevenue}
                      onChange={(e) => setCalcInputs({ ...calcInputs, eligibleRevenue: parseFloat(e.target.value) || 0 })}
                      style={{
                        width: '100%',
                        background: '#182536',
                        border: '1px solid #3b4d63',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        padding: '8px 12px',
                        fontSize: '1rem',
                        fontWeight: 700
                      }}
                    />
                    <small style={{ color: '#94a3b8', fontSize: '0.72rem', marginTop: '4px', display: 'block' }}>
                      Multiple of CTC: {calcInputs.halfYearlyCtc > 0 ? ((calcInputs.eligibleRevenue || 0) / calcInputs.halfYearlyCtc).toFixed(2) : 0}×
                    </small>
                  </div>
                </>
              )}

              {(calcRole === 'MANAGER' || calcRole === 'GENERAL_MANAGER') && (
                <>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 600, marginBottom: '6px' }}>
                      Eligible Team Revenue (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={calcInputs.teamRevenue}
                      onChange={(e) => setCalcInputs({ ...calcInputs, teamRevenue: parseFloat(e.target.value) || 0 })}
                      style={{
                        width: '100%',
                        background: '#182536',
                        border: '1px solid #3b4d63',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        padding: '8px 12px',
                        fontSize: '1rem',
                        fontWeight: 700
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 600, marginBottom: '6px' }}>
                      Total Half-Yearly Salaries of Sales Executives (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={calcInputs.executiveSalaries}
                      onChange={(e) => setCalcInputs({ ...calcInputs, executiveSalaries: parseFloat(e.target.value) || 0 })}
                      style={{
                        width: '100%',
                        background: '#182536',
                        border: '1px solid #3b4d63',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        padding: '8px 12px',
                        fontSize: '1rem',
                        fontWeight: 700
                      }}
                    />
                  </div>
                </>
              )}

              {calcRole === 'GENERAL_MANAGER' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 600, marginBottom: '6px' }}>
                    Sales Manager Half-Yearly Salary (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={calcInputs.managerSalary}
                    onChange={(e) => setCalcInputs({ ...calcInputs, managerSalary: parseFloat(e.target.value) || 0 })}
                    style={{
                      width: '100%',
                      background: '#182536',
                      border: '1px solid #3b4d63',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      padding: '8px 12px',
                      fontSize: '1rem',
                      fontWeight: 700
                    }}
                  />
                  <small style={{ color: '#94a3b8', fontSize: '0.72rem', marginTop: '4px', display: 'block' }}>
                    GM formula deducts 2 × (Executive Salaries + Manager Salary)
                  </small>
                </div>
              )}
            </div>

            {/* Live Result Card */}
            {calcResult && (
              <div style={{
                background: 'linear-gradient(135deg, rgba(30, 58, 138, 0.25) 0%, rgba(15, 23, 42, 0.4) 100%)',
                border: '1px solid #3b82f6',
                borderRadius: '12px',
                padding: '1.5rem'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1rem' }}>
                  <div>
                    <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#93c5fd', fontWeight: 700 }}>
                      Calculated Payout for {calcRole.replace(/_/g, ' ')}
                    </span>
                    <div style={{ fontSize: '2.2rem', fontWeight: 800, color: '#38bdf8', marginTop: '4px' }}>
                      {formatINR(calcResult.calculatedIncentive)}
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <span className="badge badge-gold" style={{ fontSize: '0.8rem', padding: '4px 10px' }}>
                      Cycle Payout Verified
                    </span>
                  </div>
                </div>

                {/* Formula Text */}
                {calcResult.formula && (
                  <div style={{
                    background: '#0f172a',
                    border: '1px solid #1e293b',
                    borderRadius: '8px',
                    padding: '8px 12px',
                    fontSize: '0.84rem',
                    color: '#e2e8f0',
                    fontFamily: 'monospace',
                    marginBottom: '1rem'
                  }}>
                    <strong>Formula: </strong>{calcResult.formula}
                  </div>
                )}

                {/* Marginal Slab Breakdown Table (For Sales Executive & Manager) */}
                {calcResult.breakdown && calcResult.breakdown.length > 0 && (
                  <div style={{ marginTop: '1rem' }}>
                    <h4 style={{ fontSize: '0.86rem', color: '#cbd5e1', marginBottom: '8px', fontWeight: 600 }}>
                      Marginal Slab Breakdown:
                    </h4>
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ background: '#1e293b', color: '#94a3b8', textAlign: 'left' }}>
                            <th style={{ padding: '8px 10px', borderBottom: '1px solid #334155' }}>Slab</th>
                            <th style={{ padding: '8px 10px', borderBottom: '1px solid #334155' }}>Slab Threshold</th>
                            <th style={{ padding: '8px 10px', borderBottom: '1px solid #334155' }}>Revenue in Slab</th>
                            <th style={{ padding: '8px 10px', borderBottom: '1px solid #334155' }}>Rate</th>
                            <th style={{ padding: '8px 10px', borderBottom: '1px solid #334155' }}>Incentive</th>
                          </tr>
                        </thead>
                        <tbody>
                          {calcResult.breakdown.map((row, idx) => (
                            <tr key={idx} style={{ borderBottom: '1px solid #1e293b' }}>
                              <td style={{ padding: '8px 10px', fontWeight: 600, color: '#f8fafc' }}>{row.label}</td>
                              <td style={{ padding: '8px 10px', color: '#94a3b8' }}>
                                {formatINR(row.slabLowerRev)} – {typeof row.slabUpperRev === 'number' ? formatINR(row.slabUpperRev) : row.slabUpperRev}
                              </td>
                              <td style={{ padding: '8px 10px', color: '#e2e8f0' }}>{formatINR(row.revenueInSlab)}</td>
                              <td style={{ padding: '8px 10px', color: '#f59e0b', fontWeight: 700 }}>{row.ratePercent}%</td>
                              <td style={{ padding: '8px 10px', color: '#38bdf8', fontWeight: 700 }}>{formatINR(row.incentive)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================================= */}
      {/* TAB 2: EDIT POLICY & NUMBERS (EVERY NUMBER & THING IS EDITABLE)                           */}
      {/* ========================================================================================= */}
      {activeTab === 'edit' && (
        <div style={{
          background: '#111c2c',
          border: '1px solid #26364a',
          borderRadius: '14px',
          padding: '1.75rem'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <span className="badge badge-gold" style={{ marginBottom: '6px' }}>Master Configuration Mode</span>
              <h2 style={{ fontSize: '1.25rem', margin: 0, color: '#f8fafc', fontWeight: 800 }}>
                Edit Policy Slabs, Rates &amp; Conditions
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>
                Every single number, slab threshold, percentage rate, deduction formula, and text rule is editable below.
              </p>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleResetPolicy}
                disabled={saving}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: '1px solid #b91c1c',
                  background: 'rgba(185, 28, 28, 0.15)',
                  color: '#fca5a5',
                  fontWeight: 600,
                  fontSize: '0.84rem',
                  cursor: 'pointer'
                }}
              >
                <RotateCcw size={15} />
                <span>Reset to Defaults</span>
              </button>

              <button
                type="button"
                onClick={handleSavePolicy}
                disabled={saving}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 18px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(16, 185, 129, 0.35)'
                }}
              >
                <Save size={16} />
                <span>{saving ? 'Saving to Database…' : 'Save Changes to MongoDB Atlas'}</span>
              </button>
            </div>
          </div>

          {/* Section 1: Meta & General Information */}
          <div style={{ background: '#0d1624', border: '1px solid #223044', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.5rem' }}>
            <h3 style={{ fontSize: '0.95rem', color: '#f59e0b', margin: '0 0 1rem', fontWeight: 700 }}>
              1. Policy Header &amp; Authority
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '4px' }}>Company Name</label>
                <input
                  type="text"
                  value={policy.companyName}
                  onChange={(e) => setPolicy({ ...policy, companyName: e.target.value })}
                  style={{ width: '100%', background: '#182536', border: '1px solid #3b4d63', borderRadius: '6px', padding: '7px 10px', color: '#f8fafc', fontSize: '0.86rem' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '4px' }}>Policy Title</label>
                <input
                  type="text"
                  value={policy.title}
                  onChange={(e) => setPolicy({ ...policy, title: e.target.value })}
                  style={{ width: '100%', background: '#182536', border: '1px solid #3b4d63', borderRadius: '6px', padding: '7px 10px', color: '#f8fafc', fontSize: '0.86rem' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '4px' }}>Effective Date</label>
                <input
                  type="text"
                  value={policy.effectiveDate}
                  onChange={(e) => setPolicy({ ...policy, effectiveDate: e.target.value })}
                  style={{ width: '100%', background: '#182536', border: '1px solid #3b4d63', borderRadius: '6px', padding: '7px 10px', color: '#f8fafc', fontSize: '0.86rem' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '4px' }}>Policy Authority</label>
                <input
                  type="text"
                  value={policy.policyAuthority}
                  onChange={(e) => setPolicy({ ...policy, policyAuthority: e.target.value })}
                  style={{ width: '100%', background: '#182536', border: '1px solid #3b4d63', borderRadius: '6px', padding: '7px 10px', color: '#f8fafc', fontSize: '0.86rem' }}
                />
              </div>
            </div>
          </div>

          {/* Section 2: Telecaller Slabs */}
          <div style={{ background: '#0d1624', border: '1px solid #223044', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h3 style={{ fontSize: '0.95rem', color: '#f59e0b', margin: 0, fontWeight: 700 }}>
                2. Telecaller – Deal-Based Incentive Slabs
              </h3>
              <button
                type="button"
                onClick={handleAddTelecallerSlab}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 10px',
                  borderRadius: '6px',
                  border: '1px solid #3b82f6',
                  background: 'rgba(59, 130, 246, 0.15)',
                  color: '#93c5fd',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                <Plus size={14} />
                <span>Add Telecaller Slab</span>
              </button>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ background: '#162338', color: '#94a3b8', textAlign: 'left' }}>
                    <th style={{ padding: '8px 10px' }}>Min Deals</th>
                    <th style={{ padding: '8px 10px' }}>Max Deals</th>
                    <th style={{ padding: '8px 10px' }}>Label</th>
                    <th style={{ padding: '8px 10px' }}>Incentive Per Deal (₹)</th>
                    <th style={{ padding: '8px 10px', textAlign: 'center' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {policy.telecallerSlabs.map((slab, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid #223044' }}>
                      <td style={{ padding: '8px 10px' }}>
                        <input
                          type="number"
                          value={slab.minDeals}
                          onChange={(e) => {
                            const updated = [...policy.telecallerSlabs];
                            updated[idx].minDeals = parseInt(e.target.value, 10) || 0;
                            setPolicy({ ...policy, telecallerSlabs: updated });
                          }}
                          style={{ width: '80px', background: '#182536', border: '1px solid #3b4d63', borderRadius: '4px', color: '#f8fafc', padding: '5px 8px' }}
                        />
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <input
                          type="number"
                          value={slab.maxDeals ?? ''}
                          onChange={(e) => {
                            const updated = [...policy.telecallerSlabs];
                            updated[idx].maxDeals = e.target.value === '' ? null : parseInt(e.target.value, 10);
                            setPolicy({ ...policy, telecallerSlabs: updated });
                          }}
                          placeholder="No limit"
                          style={{ width: '80px', background: '#182536', border: '1px solid #3b4d63', borderRadius: '4px', color: '#f8fafc', padding: '5px 8px' }}
                        />
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <input
                          type="text"
                          value={slab.label}
                          onChange={(e) => {
                            const updated = [...policy.telecallerSlabs];
                            updated[idx].label = e.target.value;
                            setPolicy({ ...policy, telecallerSlabs: updated });
                          }}
                          style={{ width: '130px', background: '#182536', border: '1px solid #3b4d63', borderRadius: '4px', color: '#f8fafc', padding: '5px 8px' }}
                        />
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <input
                          type="number"
                          value={slab.ratePerDeal}
                          onChange={(e) => {
                            const updated = [...policy.telecallerSlabs];
                            updated[idx].ratePerDeal = parseFloat(e.target.value) || 0;
                            setPolicy({ ...policy, telecallerSlabs: updated });
                          }}
                          style={{ width: '110px', background: '#182536', border: '1px solid #3b4d63', borderRadius: '4px', color: '#f8fafc', padding: '5px 8px', fontWeight: 700 }}
                        />
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleRemoveTelecallerSlab(idx)}
                          style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '4px' }}
                          title="Remove slab"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ marginTop: '10px' }}>
              <label style={{ display: 'block', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '4px' }}>
                Note for &gt; 15 deals
              </label>
              <input
                type="text"
                value={policy.telecallerAbove15Text}
                onChange={(e) => setPolicy({ ...policy, telecallerAbove15Text: e.target.value })}
                style={{ width: '100%', background: '#182536', border: '1px solid #3b4d63', borderRadius: '6px', padding: '7px 10px', color: '#f8fafc', fontSize: '0.84rem' }}
              />
            </div>
          </div>

          {/* Section 3: Sales Executive Slabs */}
          <div style={{ background: '#0d1624', border: '1px solid #223044', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h3 style={{ fontSize: '0.95rem', color: '#f59e0b', margin: 0, fontWeight: 700 }}>
                3. Sales Executive – Marginal CTC Slabs &amp; Incentive Rates
              </h3>
              <button
                type="button"
                onClick={handleAddExecutiveSlab}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '5px 10px',
                  borderRadius: '6px',
                  border: '1px solid #3b82f6',
                  background: 'rgba(59, 130, 246, 0.15)',
                  color: '#93c5fd',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                <Plus size={14} />
                <span>Add Revenue Slab</span>
              </button>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ background: '#162338', color: '#94a3b8', textAlign: 'left' }}>
                    <th style={{ padding: '8px 10px' }}>Min Multiple</th>
                    <th style={{ padding: '8px 10px' }}>Max Multiple</th>
                    <th style={{ padding: '8px 10px' }}>Label</th>
                    <th style={{ padding: '8px 10px' }}>Incentive Rate (%)</th>
                    <th style={{ padding: '8px 10px', textAlign: 'center' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {policy.salesExecutiveSlabs.map((slab, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid #223044' }}>
                      <td style={{ padding: '8px 10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <input
                            type="number"
                            step="any"
                            value={slab.ctcMultiplierMin}
                            onChange={(e) => {
                              const updated = [...policy.salesExecutiveSlabs];
                              updated[idx].ctcMultiplierMin = parseFloat(e.target.value) || 0;
                              setPolicy({ ...policy, salesExecutiveSlabs: updated });
                            }}
                            style={{ width: '65px', background: '#182536', border: '1px solid #3b4d63', borderRadius: '4px', color: '#f8fafc', padding: '5px 8px' }}
                          />
                          <span>× CTC</span>
                        </div>
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <input
                            type="number"
                            step="any"
                            value={slab.ctcMultiplierMax ?? ''}
                            onChange={(e) => {
                              const updated = [...policy.salesExecutiveSlabs];
                              updated[idx].ctcMultiplierMax = e.target.value === '' ? null : parseFloat(e.target.value);
                              setPolicy({ ...policy, salesExecutiveSlabs: updated });
                            }}
                            placeholder="Above"
                            style={{ width: '65px', background: '#182536', border: '1px solid #3b4d63', borderRadius: '4px', color: '#f8fafc', padding: '5px 8px' }}
                          />
                          <span>× CTC</span>
                        </div>
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <input
                          type="text"
                          value={slab.label}
                          onChange={(e) => {
                            const updated = [...policy.salesExecutiveSlabs];
                            updated[idx].label = e.target.value;
                            setPolicy({ ...policy, salesExecutiveSlabs: updated });
                          }}
                          style={{ width: '160px', background: '#182536', border: '1px solid #3b4d63', borderRadius: '4px', color: '#f8fafc', padding: '5px 8px' }}
                        />
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <input
                            type="number"
                            step="0.5"
                            value={slab.ratePercent}
                            onChange={(e) => {
                              const updated = [...policy.salesExecutiveSlabs];
                              updated[idx].ratePercent = parseFloat(e.target.value) || 0;
                              setPolicy({ ...policy, salesExecutiveSlabs: updated });
                            }}
                            style={{ width: '70px', background: '#182536', border: '1px solid #3b4d63', borderRadius: '4px', color: '#f59e0b', padding: '5px 8px', fontWeight: 700 }}
                          />
                          <span style={{ fontWeight: 700, color: '#f59e0b' }}>%</span>
                        </div>
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleRemoveExecutiveSlab(idx)}
                          style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '4px' }}
                          title="Remove slab"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 4: Manager & General Manager Formulas */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem', marginBottom: '1.5rem' }}>
            {/* Sales Manager */}
            <div style={{ background: '#0d1624', border: '1px solid #223044', borderRadius: '12px', padding: '1.25rem' }}>
              <h3 style={{ fontSize: '0.95rem', color: '#f59e0b', margin: '0 0 1rem', fontWeight: 700 }}>
                4. Sales Manager – Team Formula Parameters
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '4px' }}>
                    Team Incentive Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={policy.managerPolicy?.teamIncentiveRatePercent || 5}
                    onChange={(e) => setPolicy({
                      ...policy,
                      managerPolicy: { ...policy.managerPolicy, teamIncentiveRatePercent: parseFloat(e.target.value) || 0 }
                    })}
                    style={{ width: '100%', background: '#182536', border: '1px solid #3b4d63', borderRadius: '6px', padding: '7px 10px', color: '#f8fafc', fontSize: '0.86rem', fontWeight: 700 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '4px' }}>
                    Executive Salary Deduction Multiplier
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={policy.managerPolicy?.teamSalaryDeductionMultiplier || 1}
                    onChange={(e) => setPolicy({
                      ...policy,
                      managerPolicy: { ...policy.managerPolicy, teamSalaryDeductionMultiplier: parseFloat(e.target.value) || 1 }
                    })}
                    style={{ width: '100%', background: '#182536', border: '1px solid #3b4d63', borderRadius: '6px', padding: '7px 10px', color: '#f8fafc', fontSize: '0.86rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '4px' }}>
                    Formula Description Text
                  </label>
                  <input
                    type="text"
                    value={policy.managerPolicy?.teamIncentiveFormulaDescription || ''}
                    onChange={(e) => setPolicy({
                      ...policy,
                      managerPolicy: { ...policy.managerPolicy, teamIncentiveFormulaDescription: e.target.value }
                    })}
                    style={{ width: '100%', background: '#182536', border: '1px solid #3b4d63', borderRadius: '6px', padding: '7px 10px', color: '#f8fafc', fontSize: '0.84rem' }}
                  />
                </div>
              </div>
            </div>

            {/* General Manager */}
            <div style={{ background: '#0d1624', border: '1px solid #223044', borderRadius: '12px', padding: '1.25rem' }}>
              <h3 style={{ fontSize: '0.95rem', color: '#f59e0b', margin: '0 0 1rem', fontWeight: 700 }}>
                5. General Manager – Team Formula Parameters
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '4px' }}>
                    GM Incentive Rate (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={policy.gmPolicy?.gmIncentiveRatePercent || 3}
                    onChange={(e) => setPolicy({
                      ...policy,
                      gmPolicy: { ...policy.gmPolicy, gmIncentiveRatePercent: parseFloat(e.target.value) || 0 }
                    })}
                    style={{ width: '100%', background: '#182536', border: '1px solid #3b4d63', borderRadius: '6px', padding: '7px 10px', color: '#f8fafc', fontSize: '0.86rem', fontWeight: 700 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '4px' }}>
                    Salaries Deduction Multiplier (Default 2×)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={policy.gmPolicy?.gmSalaryDeductionMultiplier || 2}
                    onChange={(e) => setPolicy({
                      ...policy,
                      gmPolicy: { ...policy.gmPolicy, gmSalaryDeductionMultiplier: parseFloat(e.target.value) || 2 }
                    })}
                    style={{ width: '100%', background: '#182536', border: '1px solid #3b4d63', borderRadius: '6px', padding: '7px 10px', color: '#f8fafc', fontSize: '0.86rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', color: '#94a3b8', marginBottom: '4px' }}>
                    Formula Description Text
                  </label>
                  <input
                    type="text"
                    value={policy.gmPolicy?.gmIncentiveFormulaDescription || ''}
                    onChange={(e) => setPolicy({
                      ...policy,
                      gmPolicy: { ...policy.gmPolicy, gmIncentiveFormulaDescription: e.target.value }
                    })}
                    style={{ width: '100%', background: '#182536', border: '1px solid #3b4d63', borderRadius: '6px', padding: '7px 10px', color: '#f8fafc', fontSize: '0.84rem' }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Save Button Footer */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button
              type="button"
              onClick={handleSavePolicy}
              disabled={saving}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 22px',
                borderRadius: '8px',
                border: 'none',
                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: '0.92rem',
                cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(16, 185, 129, 0.4)'
              }}
            >
              <Save size={18} />
              <span>{saving ? 'Saving...' : 'Save All Changes to MongoDB Atlas'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================================= */}
      {/* TAB 3: OFFICIAL POLICY DOCUMENT VIEW (PRINT-READY)                                        */}
      {/* ========================================================================================= */}
      {activeTab === 'document' && (
        <div style={{
          background: '#ffffff',
          color: '#1e293b',
          borderRadius: '12px',
          padding: '2.5rem',
          boxShadow: '0 10px 30px rgba(0, 0, 0, 0.25)',
          fontFamily: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
        }}>
          {/* Header */}
          <div style={{ textAlign: 'center', borderBottom: '2px solid #0f172a', paddingBottom: '1.25rem', marginBottom: '1.5rem' }}>
            <h1 style={{ fontSize: '1.6rem', color: '#0f172a', margin: '0 0 6px', fontWeight: 800, letterSpacing: '0.02em' }}>
              {policy.companyName}
            </h1>
            <h2 style={{ fontSize: '1.15rem', color: '#b45309', margin: '0 0 12px', fontWeight: 700, textTransform: 'uppercase' }}>
              {policy.title}
            </h2>

            <div style={{ display: 'flex', justifyContent: 'center', gap: '2rem', flexWrap: 'wrap', fontSize: '0.86rem', color: '#475569' }}>
              <span><strong>Effective Date:</strong> {policy.effectiveDate}</span>
              <span><strong>Incentive Cycle:</strong> {policy.incentiveCycle}</span>
              <span><strong>Policy Authority:</strong> {policy.policyAuthority}</span>
            </div>
          </div>

          {/* Section 1 */}
          <section style={{ marginBottom: '1.75rem' }}>
            <h3 style={{ fontSize: '1.05rem', color: '#0f172a', borderBottom: '1px solid #cbd5e1', paddingBottom: '6px', margin: '0 0 10px', fontWeight: 700 }}>
              1. Incentive Cycle and Eligibility
            </h3>
            <ol style={{ paddingLeft: '1.25rem', margin: 0, fontSize: '0.88rem', lineHeight: '1.65', color: '#334155' }}>
              <li>
                Incentives shall be calculated in two half-yearly cycles of six (6) months each:
                <ul style={{ listStyleType: 'disc', paddingLeft: '1.2rem', marginTop: '4px' }}>
                  {policy.cycles.map((c, i) => (
                    <li key={i}><strong>{c.name}:</strong> {c.period} ({c.duration})</li>
                  ))}
                </ul>
              </li>
              <li>
                Incentives earned on eligible deals from the employee’s date of joining, including during the probation period, shall be calculated in accordance with this policy, but shall not be paid during the probation period.
              </li>
              <li>
                Upon successful completion of probation and confirmation as a permanent employee, the entire incentive accrued for the probation period, calculated from the date of joining, shall be paid together in a single lump-sum payment, subject to the terms of this policy.
              </li>
              <li>
                Incentives shall be calculated and paid half-yearly, subject to revenue verification by Finance and approval by Management.
              </li>
              <li>
                Only eligible revenue and deals recorded during the applicable incentive cycle shall be considered.
              </li>
              <li>
                Unless otherwise approved in writing by Management, this policy applies to deals that meet the eligibility conditions on or after {policy.effectiveDate}.
              </li>
            </ol>
          </section>

          {/* Section 2 */}
          <section style={{ marginBottom: '1.75rem' }}>
            <h3 style={{ fontSize: '1.05rem', color: '#0f172a', borderBottom: '1px solid #cbd5e1', paddingBottom: '6px', margin: '0 0 10px', fontWeight: 700 }}>
              2. Deal Eligibility and Revenue Recognition
            </h3>
            <p style={{ fontSize: '0.88rem', margin: '0 0 8px', color: '#334155' }}>
              A deal shall qualify for incentive consideration only when all the following conditions are satisfied:
            </p>
            <ol style={{ paddingLeft: '1.25rem', margin: 0, fontSize: '0.88rem', lineHeight: '1.65', color: '#334155' }}>
              {policy.eligibilityConditions?.revenueRecognitionRules?.map((rule, idx) => (
                <li key={idx}>{rule}</li>
              ))}
            </ol>
            <p style={{ fontSize: '0.84rem', color: '#64748b', fontStyle: 'italic', marginTop: '8px' }}>
              The date on which all applicable conditions are fulfilled shall determine the incentive cycle in which the deal is recognised. No incentive shall be payable on bookings, agreements, or revenue that have not met the above eligibility conditions.
            </p>
          </section>

          {/* Section 3 */}
          <section style={{ marginBottom: '1.75rem' }}>
            <h3 style={{ fontSize: '1.05rem', color: '#0f172a', borderBottom: '1px solid #cbd5e1', paddingBottom: '6px', margin: '0 0 10px', fontWeight: 700 }}>
              3. Telecaller – Deal-Based Incentive
            </h3>
            <p style={{ fontSize: '0.88rem', margin: '0 0 10px', color: '#334155' }}>
              Telecallers are eligible for incentives based on the total number of eligible deals completed during each six-month cycle.
            </p>
            <table style={{ width: '100%', maxWidth: '480px', borderCollapse: 'collapse', fontSize: '0.86rem', marginBottom: '10px' }}>
              <thead>
                <tr style={{ background: '#f1f5f9', color: '#0f172a', textAlign: 'left' }}>
                  <th style={{ padding: '8px 12px', border: '1px solid #cbd5e1' }}>Eligible Deals Completed</th>
                  <th style={{ padding: '8px 12px', border: '1px solid #cbd5e1' }}>Incentive Per Deal</th>
                </tr>
              </thead>
              <tbody>
                {policy.telecallerSlabs.map((s, idx) => (
                  <tr key={idx}>
                    <td style={{ padding: '8px 12px', border: '1px solid #cbd5e1', fontWeight: 600 }}>{s.label}</td>
                    <td style={{ padding: '8px 12px', border: '1px solid #cbd5e1', color: '#047857', fontWeight: 700 }}>{formatINR(s.ratePerDeal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ background: '#f8fafc', borderLeft: '4px solid #f59e0b', padding: '10px 14px', fontSize: '0.84rem', color: '#475569', marginBottom: '8px' }}>
              <strong>Calculation Method:</strong> The applicable rate shall be determined by the total number of eligible deals achieved during the cycle. The applicable rate shall be paid for each eligible deal completed within that cycle.<br />
              <em>Example: A Telecaller completes 8 eligible deals during the cycle: 8 deals × ₹5,000 = ₹40,000.</em>
            </div>
            <p style={{ fontSize: '0.82rem', color: '#64748b', fontStyle: 'italic', margin: 0 }}>
              {policy.telecallerAbove15Text}
            </p>
          </section>

          {/* Section 4 */}
          <section style={{ marginBottom: '1.75rem' }}>
            <h3 style={{ fontSize: '1.05rem', color: '#0f172a', borderBottom: '1px solid #cbd5e1', paddingBottom: '6px', margin: '0 0 10px', fontWeight: 700 }}>
              4. Sales Executive – Slab-Wise Incentive
            </h3>
            <p style={{ fontSize: '0.88rem', margin: '0 0 10px', color: '#334155' }}>
              Sales Executives are eligible for incentives on their eligible half-yearly revenue as per the slabs below, determined with reference to their half-yearly Cost to Company (CTC).
            </p>
            <table style={{ width: '100%', maxWidth: '520px', borderCollapse: 'collapse', fontSize: '0.86rem', marginBottom: '10px' }}>
              <thead>
                <tr style={{ background: '#f1f5f9', color: '#0f172a', textAlign: 'left' }}>
                  <th style={{ padding: '8px 12px', border: '1px solid #cbd5e1' }}>Half-Yearly Eligible Revenue</th>
                  <th style={{ padding: '8px 12px', border: '1px solid #cbd5e1' }}>Incentive Rate</th>
                </tr>
              </thead>
              <tbody>
                {policy.salesExecutiveSlabs.map((s, idx) => (
                  <tr key={idx}>
                    <td style={{ padding: '8px 12px', border: '1px solid #cbd5e1', fontWeight: 600 }}>{s.label}</td>
                    <td style={{ padding: '8px 12px', border: '1px solid #cbd5e1', color: '#b45309', fontWeight: 700 }}>{s.ratePercent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ background: '#f8fafc', borderLeft: '4px solid #3b82f6', padding: '10px 14px', fontSize: '0.84rem', color: '#475569' }}>
              <strong>Calculation Method:</strong> Incentive rates apply marginally. Each rate applies only to the revenue falling within its respective slab.<br />
              <em>Example: Half-yearly CTC of ₹2,00,000 and ₹12,00,000 in eligible revenue: First ₹6,00,000 @ 5% (₹30,000) + Next ₹6,00,000 @ 10% (₹60,000) = Total ₹90,000.</em>
            </div>
          </section>

          {/* Section 5 */}
          <section style={{ marginBottom: '1.75rem' }}>
            <h3 style={{ fontSize: '1.05rem', color: '#0f172a', borderBottom: '1px solid #cbd5e1', paddingBottom: '6px', margin: '0 0 10px', fontWeight: 700 }}>
              5. Sales Manager – Own Sales and Team Incentive
            </h3>
            <p style={{ fontSize: '0.88rem', margin: '0 0 6px', color: '#334155' }}>
              <strong>A. Own-Sales Incentive:</strong> {policy.managerPolicy?.ownSalesStructure || 'Same marginal slab structure as Sales Executives, based on the Manager’s own half-yearly CTC.'}
            </p>
            <p style={{ fontSize: '0.88rem', margin: '0 0 8px', color: '#334155' }}>
              <strong>B. Team Incentive:</strong> The Sales Manager shall receive {policy.managerPolicy?.teamIncentiveRatePercent || 5}% of eligible team revenue remaining after deducting the aggregate half-yearly salaries of eligible Sales Executives reporting directly to the Manager.
            </p>
            <div style={{ background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '6px', padding: '8px 12px', fontSize: '0.84rem', fontFamily: 'monospace', color: '#0f172a', marginBottom: '8px' }}>
              Formula: {policy.managerPolicy?.teamIncentiveFormulaDescription || 'Manager’s Team Incentive = 5% × max (0, Team Revenue − Total Executive Half-Yearly Salaries)'}
            </div>
          </section>

          {/* Section 6 */}
          <section style={{ marginBottom: '1.75rem' }}>
            <h3 style={{ fontSize: '1.05rem', color: '#0f172a', borderBottom: '1px solid #cbd5e1', paddingBottom: '6px', margin: '0 0 10px', fontWeight: 700 }}>
              6. General Manager – Sales
            </h3>
            <p style={{ fontSize: '0.88rem', margin: '0 0 8px', color: '#334155' }}>
              The General Manager shall receive {policy.gmPolicy?.gmIncentiveRatePercent || 3}% of eligible team revenue remaining after deducting twice the aggregate half-yearly salaries of the Sales Executives and Sales Manager in the team.
            </p>
            <div style={{ background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: '6px', padding: '8px 12px', fontSize: '0.84rem', fontFamily: 'monospace', color: '#0f172a' }}>
              Formula: {policy.gmPolicy?.gmIncentiveFormulaDescription || 'GM Incentive = 3% × max (0, Team Revenue − 2 × Total Half-Yearly Salaries of Executives and Manager)'}
            </div>
          </section>

          {/* Section 7 & 8 */}
          <section style={{ marginBottom: '1.75rem' }}>
            <h3 style={{ fontSize: '1.05rem', color: '#0f172a', borderBottom: '1px solid #cbd5e1', paddingBottom: '6px', margin: '0 0 10px', fontWeight: 700 }}>
              7. General Terms and Conditions
            </h3>
            <ol style={{ paddingLeft: '1.25rem', margin: 0, fontSize: '0.84rem', lineHeight: '1.65', color: '#475569' }}>
              {policy.generalTerms.map((term, i) => (
                <li key={i}>{term}</li>
              ))}
            </ol>
          </section>

          {/* Signatures */}
          <div style={{ marginTop: '2.5rem', paddingTop: '1.5rem', borderTop: '2px solid #0f172a', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '2rem' }}>
            <div>
              <p style={{ fontWeight: 700, margin: '0 0 4px', color: '#0f172a' }}>{policy.signatory?.title || 'For Astittva Marketing Pvt. Ltd.'}</p>
              <div style={{ height: '40px' }} />
              <p style={{ margin: '0 0 2px', fontSize: '0.86rem', color: '#334155' }}><strong>Authorised Signatory:</strong> {policy.signatory?.authorisedSignatory}</p>
              <p style={{ margin: '0 0 2px', fontSize: '0.86rem', color: '#334155' }}><strong>Name:</strong> {policy.signatory?.name}</p>
              <p style={{ margin: '0 0 2px', fontSize: '0.86rem', color: '#334155' }}><strong>Designation:</strong> {policy.signatory?.designation}</p>
              <p style={{ margin: 0, fontSize: '0.86rem', color: '#334155' }}><strong>Date:</strong> {policy.signatory?.date}</p>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{
                display: 'inline-block',
                border: '2px dashed #94a3b8',
                borderRadius: '8px',
                padding: '12px 20px',
                color: '#64748b',
                fontSize: '0.82rem'
              }}>
                Official Company Seal
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'version-compare' && (
        <Suspense fallback={<div className="card empty-state-box" role="status">Loading Version Calculator...</div>}>
          <PolicyVersionCalculator employees={teamEmployees} />
        </Suspense>
      )}

      {activeTab === 'quarterly-calculator' && (
        <Suspense fallback={<div className="card empty-state-box" role="status">Loading Quarterly Calculator...</div>}>
          <QuarterlyCalculatorPage />
        </Suspense>
      )}

      {activeTab === 'quarterly-runs' && (
        <Suspense fallback={<div className="card empty-state-box" role="status">Loading Quarterly Runs...</div>}>
          <QuarterlyRunsPanel />
        </Suspense>
      )}

      {/* Confirm Reset Dialog */}
      <ConfirmDialog
        isOpen={confirmResetOpen}
        title="Reset Incentive Policy"
        message="Reset all slabs, numbers, and text to standard ASTITTVA MARKETING policy defaults?"
        confirmText="Reset Policy"
        variant="warning"
        onConfirm={executeResetPolicy}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}
