import React, { useEffect, useState } from 'react';
import { Calculator, GitCompare, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';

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

async function safeJson(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Server returned non-JSON (${res.status}): ${text.slice(0, 80)}`);
  }
}

const PRD_EXAMPLES = [
  {
    key: 'ac1',
    label: 'AC-1: Telecaller (5 deals)',
    inputs: {
      role: 'TELECALLER',
      dealsCount: 5,
      dealValueTotal: 0,
      monthlySalary: 0,
      telecallerIncentiveTotal: 0,
      ownDealValueTotal: 0,
      ownTelecallerIncentiveTotal: 0,
      teamRevenue: 0,
      directReportQuarterlySalaries: 0,
      executiveQuarterlySalaries: 0,
      managerMonthlySalary: 0,
    },
  },
  {
    key: 'ac2',
    label: 'AC-2: Executive (₹80,500)',
    inputs: {
      role: 'SALES_EXECUTIVE',
      dealsCount: 5,
      dealValueTotal: 1000000,
      monthlySalary: 20000,
      telecallerIncentiveTotal: 15000,
      ownDealValueTotal: 0,
      ownTelecallerIncentiveTotal: 0,
      teamRevenue: 0,
      directReportQuarterlySalaries: 0,
      executiveQuarterlySalaries: 0,
      managerMonthlySalary: 0,
    },
  },
  {
    key: 'ac3',
    label: 'AC-3: Manager Team (₹45,000)',
    inputs: {
      role: 'MANAGER',
      dealsCount: 0,
      dealValueTotal: 0,
      monthlySalary: 0,
      telecallerIncentiveTotal: 0,
      ownDealValueTotal: 0,
      ownTelecallerIncentiveTotal: 0,
      teamRevenue: 1000000,
      directReportQuarterlySalaries: 100000,
      executiveQuarterlySalaries: 0,
      managerMonthlySalary: 0,
    },
  },
  {
    key: 'ac4',
    label: 'AC-4: GM (₹37,500)',
    inputs: {
      role: 'GENERAL_MANAGER',
      dealsCount: 0,
      dealValueTotal: 0,
      monthlySalary: 0,
      telecallerIncentiveTotal: 0,
      ownDealValueTotal: 0,
      ownTelecallerIncentiveTotal: 0,
      teamRevenue: 1000000,
      directReportQuarterlySalaries: 0,
      executiveQuarterlySalaries: 100000,
      managerMonthlySalary: 50000,
    },
  },
];

export default function QuarterlyCalculatorPage() {
  const [versions, setVersions] = useState([]);
  const [baseVersionId, setBaseVersionId] = useState('prd-default');
  const [compareMode, setCompareMode] = useState(false);
  const [targetVersionId, setTargetVersionId] = useState('prd-default');
  const [inputs, setInputs] = useState(PRD_EXAMPLES[1].inputs);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [previewData, setPreviewData] = useState(null);

  useEffect(() => {
    let active = true;
    async function loadVersions() {
      try {
        const res = await fetch(`${getApiBase()}/v1/incentives/quarterly/policy-versions`, {
          headers: getAuthHeaders(),
        });
        const data = await safeJson(res);
        if (active && res.ok && Array.isArray(data.versions)) {
          setVersions(data.versions);
        }
      } catch {
        // Fallback to prd-default when offline
      }
    }
    loadVersions();
    return () => { active = false; };
  }, []);

  const runPreview = async (overrideInputs = inputs) => {
    setLoading(true);
    setError('');
    try {
      const versionIds = compareMode ? [baseVersionId, targetVersionId] : [baseVersionId];
      const res = await fetch(`${getApiBase()}/v1/incentives/quarterly/calculate/preview`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ versionIds, inputs: overrideInputs }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || 'Preview calculation failed');
      setPreviewData(data);
    } catch (err) {
      setError(err.message || 'Preview calculation failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runPreview(inputs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseVersionId, targetVersionId, compareMode]);

  const updateNum = (field, val) => {
    setInputs((prev) => ({ ...prev, [field]: Number(val) || 0 }));
  };

  const applyExample = (ex) => {
    setInputs(ex.inputs);
    runPreview(ex.inputs);
  };

  const previews = previewData?.previews || [];
  const primary = previews[0];

  return (
    <div className="quarterly-panel">
      <div className="quarterly-panel-header">
        <div>
          <h2 className="quarterly-title">
            <Calculator size={20} />
            <span>Quarterly Incentive Calculator (Effective Nov 1, 2026)</span>
          </h2>
          <p className="quarterly-subtitle">
            Preview-only calculator using PRD §5 formulas. No run or database record is written.
          </p>
        </div>

        <div className="quarterly-actions">
          <button
            type="button"
            className={`btn ${compareMode ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setCompareMode((v) => !v)}
          >
            <GitCompare size={16} />
            <span>{compareMode ? 'Compare Mode: ON' : 'Compare Versions'}</span>
          </button>
        </div>
      </div>

      {/* Quick-fill PRD Golden Examples */}
      <div className="quarterly-examples-bar">
        <span className="quarterly-examples-label">
          <Sparkles size={14} /> PRD Examples:
        </span>
        {PRD_EXAMPLES.map((ex) => (
          <button
            key={ex.key}
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => applyExample(ex)}
          >
            {ex.label}
          </button>
        ))}
      </div>

      {/* Version Pickers */}
      <div className="quarterly-grid quarterly-grid-2">
        <div className="form-group">
          <label className="form-label" htmlFor="q-base-version">Base Policy Version</label>
          <select
            id="q-base-version"
            className="form-input"
            value={baseVersionId}
            onChange={(e) => setBaseVersionId(e.target.value)}
          >
            <option value="prd-default">PRD v2 Default (Nov 1, 2026 Draft)</option>
            {versions.map((v) => (
              <option key={v._id} value={v._id}>
                v{v.version} — {v.status} ({v.effectiveFrom || 'No date'})
              </option>
            ))}
          </select>
        </div>

        {compareMode && (
          <div className="form-group">
            <label className="form-label" htmlFor="q-target-version">Compare Against Version</label>
            <select
              id="q-target-version"
              className="form-input"
              value={targetVersionId}
              onChange={(e) => setTargetVersionId(e.target.value)}
            >
              <option value="prd-default">PRD v2 Default (Nov 1, 2026 Draft)</option>
              {versions.map((v) => (
                <option key={v._id} value={v._id}>
                  v{v.version} — {v.status} ({v.effectiveFrom || 'No date'})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Inputs Form */}
      <div className="quarterly-grid quarterly-grid-3">
        <div className="form-group">
          <label className="form-label" htmlFor="q-role">Role</label>
          <select
            id="q-role"
            className="form-input"
            value={inputs.role}
            onChange={(e) => setInputs((prev) => ({ ...prev, role: e.target.value }))}
          >
            <option value="TELECALLER">Telecaller</option>
            <option value="SALES_EXECUTIVE">Sales Executive</option>
            <option value="MANAGER">Sales Manager</option>
            <option value="GENERAL_MANAGER">General Manager</option>
          </select>
        </div>

        {inputs.role === 'TELECALLER' && (
          <div className="form-group">
            <label className="form-label" htmlFor="q-deals">Eligible Deals (E)</label>
            <input
              id="q-deals"
              type="number"
              className="form-input"
              value={inputs.dealsCount}
              onChange={(e) => updateNum('dealsCount', e.target.value)}
            />
          </div>
        )}

        {inputs.role === 'SALES_EXECUTIVE' && (
          <>
            <div className="form-group">
              <label className="form-label" htmlFor="q-val">Eligible Deal Value (₹)</label>
              <input
                id="q-val"
                type="number"
                className="form-input"
                value={inputs.dealValueTotal}
                onChange={(e) => updateNum('dealValueTotal', e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="q-msal">Monthly Salary (₹)</label>
              <input
                id="q-msal"
                type="number"
                className="form-input"
                value={inputs.monthlySalary}
                onChange={(e) => updateNum('monthlySalary', e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="q-ti">Telecaller Incentive Deducted (₹)</label>
              <input
                id="q-ti"
                type="number"
                className="form-input"
                value={inputs.telecallerIncentiveTotal}
                onChange={(e) => updateNum('telecallerIncentiveTotal', e.target.value)}
              />
            </div>
          </>
        )}

        {inputs.role === 'MANAGER' && (
          <>
            <div className="form-group">
              <label className="form-label" htmlFor="q-own-val">Own Deal Value (₹)</label>
              <input
                id="q-own-val"
                type="number"
                className="form-input"
                value={inputs.ownDealValueTotal}
                onChange={(e) => updateNum('ownDealValueTotal', e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="q-mgr-sal">Own Monthly Salary (₹)</label>
              <input
                id="q-mgr-sal"
                type="number"
                className="form-input"
                value={inputs.monthlySalary}
                onChange={(e) => updateNum('monthlySalary', e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="q-mgr-trev">Team Revenue (₹)</label>
              <input
                id="q-mgr-trev"
                type="number"
                className="form-input"
                value={inputs.teamRevenue}
                onChange={(e) => updateNum('teamRevenue', e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="q-mgr-dqs">Direct Report Quarterly Salaries (₹)</label>
              <input
                id="q-mgr-dqs"
                type="number"
                className="form-input"
                value={inputs.directReportQuarterlySalaries}
                onChange={(e) => updateNum('directReportQuarterlySalaries', e.target.value)}
              />
            </div>
          </>
        )}

        {inputs.role === 'GENERAL_MANAGER' && (
          <>
            <div className="form-group">
              <label className="form-label" htmlFor="q-gm-trev">Team Revenue (₹)</label>
              <input
                id="q-gm-trev"
                type="number"
                className="form-input"
                value={inputs.teamRevenue}
                onChange={(e) => updateNum('teamRevenue', e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="q-gm-eqs">Executive Quarterly Salaries (₹)</label>
              <input
                id="q-gm-eqs"
                type="number"
                className="form-input"
                value={inputs.executiveQuarterlySalaries}
                onChange={(e) => updateNum('executiveQuarterlySalaries', e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="q-gm-msal">Manager Monthly Salary (₹)</label>
              <input
                id="q-gm-msal"
                type="number"
                className="form-input"
                value={inputs.managerMonthlySalary}
                onChange={(e) => updateNum('managerMonthlySalary', e.target.value)}
              />
            </div>
          </>
        )}
      </div>

      <div className="quarterly-submit-row">
        <button type="button" className="btn btn-primary" disabled={loading} onClick={() => runPreview(inputs)}>
          {loading ? 'Calculating...' : 'Calculate Preview'}
        </button>
      </div>

      {error && <div className="quarterly-error-banner" role="alert">{error}</div>}

      {primary?.provisional && (
        <div className="quarterly-provisional-banner" role="status">
          <AlertTriangle size={16} />
          <div>
            <strong>Provisional Policy Parameters (§9 NEEDS_CONFIRMATION):</strong>{' '}
            {(primary.unconfirmedParameters || []).join(', ')}
          </div>
        </div>
      )}

      {previews.length > 0 && (
        <div className={compareMode ? 'quarterly-compare-grid' : ''}>
          {previews.map((p, idx) => (
            <div key={`${p.versionId}-${idx}`} className="card quarterly-result-card">
              <div className="quarterly-result-header">
                <div>
                  <span className="quarterly-version-badge">
                    v{p.version} · {p.status}
                  </span>
                  {p.provisional && <span className="quarterly-provisional-tag">Provisional</span>}
                </div>
                <div className="quarterly-payout-value">
                  {p.result?.value !== null && p.result?.value !== undefined
                    ? `₹${Number(p.result.value).toLocaleString('en-IN')}`
                    : 'MANUAL_REQUIRED'}
                </div>
              </div>

              <ul className="quarterly-step-list">
                {(p.result?.steps || []).map((step, sIdx) => (
                  <li key={sIdx} className="quarterly-step-item">
                    <div className="quarterly-step-label">
                      <CheckCircle2 size={14} />
                      <span>{step.label}</span>
                    </div>
                    <code className="quarterly-step-formula">{step.formula}</code>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {previewData?.comparison && (
        <div className="quarterly-diff-summary">
          <strong>Version Comparison Delta:</strong>{' '}
          <span>
            {previewData.comparison.payoutDelta >= 0 ? '+' : ''}
            ₹{Number(previewData.comparison.payoutDelta || 0).toLocaleString('en-IN')}
          </span>
        </div>
      )}
    </div>
  );
}
