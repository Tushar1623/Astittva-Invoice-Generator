import React, { useEffect, useState } from 'react';
import { GitCompare, Calculator, ArrowRightLeft, FileDiff } from 'lucide-react';
import { api } from '../../services/api';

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

export default function PolicyVersionCalculator({ employees = [] }) {
  const [versions, setVersions] = useState([]);
  const [baseVersionId, setBaseVersionId] = useState('current');
  const [compareMode, setCompareMode] = useState(false);
  const [targetVersionId, setTargetVersionId] = useState('current');
  const [viewMode, setViewMode] = useState('breakdown'); // 'breakdown' | 'diff'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [inputs, setInputs] = useState({
    role: 'SALES_EXECUTIVE',
    dealsCount: 8,
    monthlySalary: 25000,
    halfYearlyCtc: 150000,
    eligibleRevenue: 1200000,
    teamRevenue: 2000000,
    executiveSalaries: 600000,
    managerSalary: 300000,
  });

  const [previewData, setPreviewData] = useState(null);

  useEffect(() => {
    fetch(`${getApiBase()}/v1/incentives/policy-versions`, { headers: getAuthHeaders() })
      .then((r) => r.json())
      .then((json) => {
        if (json?.success && Array.isArray(json.versions) && json.versions.length > 0) {
          setVersions(json.versions);
          setBaseVersionId(String(json.versions[0]._id));
          if (json.versions.length > 1) {
            setTargetVersionId(String(json.versions[1]._id));
          } else {
            setTargetVersionId(String(json.versions[0]._id));
          }
        }
      })
      .catch(() => {});
  }, []);

  const runPreview = async () => {
    setLoading(true);
    setError('');
    try {
      const versionIds = compareMode ? [baseVersionId, targetVersionId] : [baseVersionId];
      const res = await fetch(`${getApiBase()}/v1/incentives/calculate/preview`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ versionIds, inputs }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || json.message || 'Preview calculation failed');
      }
      setPreviewData(json);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runPreview();
  }, [baseVersionId, targetVersionId, compareMode, inputs]);

  const handlePickEmployee = (empId) => {
    const emp = employees.find((e) => e.employeeId === empId);
    if (!emp) return;
    let role = 'SALES_EXECUTIVE';
    if (emp.designation === 'TELECALLER') role = 'TELECALLER';
    else if (emp.designation === 'GENERAL_MANAGER') role = 'GENERAL_MANAGER';
    else if (emp.designation === 'MANAGER' || emp.designation === 'DEPUTY_MANAGER') role = 'MANAGER';

    const monthly = Number(emp.monthlySalary || 0);
    setInputs((prev) => ({
      ...prev,
      role,
      monthlySalary: monthly,
      halfYearlyCtc: monthly * 6,
    }));
  };

  const versionOptions = [
    ...(versions.map((v) => ({
      id: String(v._id),
      label: `v${v.version} · ${v.status}${v.effectiveFrom ? ` (${v.effectiveFrom})` : ''}`,
    }))),
    { id: 'current', label: 'Active Default Policy (Live)' },
  ];

  const basePreview = previewData?.previews?.[0];
  const targetPreview = previewData?.previews?.[1];
  const comparison = previewData?.comparison;

  return (
    <div className="card policy-calc-panel">
      <div className="policy-calc-header">
        <div>
          <h2 className="policy-calc-title">
            <GitCompare size={20} color="var(--gold-600)" />
            <span>Versioned Policy Calculator &amp; Diff</span>
          </h2>
          <p className="policy-calc-sub">
            Preview payouts against any draft, published, or archived policy version without saving a run.
          </p>
        </div>

        <div className="policy-calc-toggles">
          <button
            type="button"
            className={`btn ${compareMode ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setCompareMode((m) => !m)}
          >
            <ArrowRightLeft size={15} />
            <span>{compareMode ? 'Compare Mode: ON' : 'Compare Two Versions'}</span>
          </button>

          {compareMode && (
            <button
              type="button"
              className={`btn ${viewMode === 'diff' ? 'btn-dark' : 'btn-secondary'}`}
              onClick={() => setViewMode((v) => (v === 'diff' ? 'breakdown' : 'diff'))}
            >
              <FileDiff size={15} />
              <span>{viewMode === 'diff' ? 'Show Slab Breakdown' : 'Show Field Diff'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Version Pickers & Inputs */}
      <div className="form-grid" style={{ marginBottom: '1.25rem' }}>
        <div className="form-group">
          <label className="form-label">Base Policy Version</label>
          <select
            className="form-select"
            value={baseVersionId}
            onChange={(e) => setBaseVersionId(e.target.value)}
          >
            {versionOptions.map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </select>
        </div>

        {compareMode && (
          <div className="form-group">
            <label className="form-label">Compare Against Version</label>
            <select
              className="form-select"
              value={targetVersionId}
              onChange={(e) => setTargetVersionId(e.target.value)}
            >
              {versionOptions.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
          </div>
        )}

        <div className="form-group">
          <label className="form-label">Prefill from Employee</label>
          <select className="form-select" defaultValue="" onChange={(e) => handlePickEmployee(e.target.value)}>
            <option value="">-- Custom Inputs --</option>
            {employees.map((emp) => (
              <option key={emp._id || emp.employeeId} value={emp.employeeId}>
                {emp.name} ({emp.designation})
              </option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">Role</label>
          <select
            className="form-select"
            value={inputs.role}
            onChange={(e) => setInputs((p) => ({ ...p, role: e.target.value }))}
          >
            <option value="SALES_EXECUTIVE">Sales Executive</option>
            <option value="TELECALLER">Telecaller</option>
            <option value="MANAGER">Manager</option>
            <option value="GENERAL_MANAGER">General Manager</option>
          </select>
        </div>

        {inputs.role === 'TELECALLER' ? (
          <div className="form-group">
            <label className="form-label">Eligible Deals</label>
            <input
              type="number"
              className="form-input font-mono"
              value={inputs.dealsCount}
              onChange={(e) => setInputs((p) => ({ ...p, dealsCount: Number(e.target.value) }))}
            />
          </div>
        ) : (
          <>
            <div className="form-group">
              <label className="form-label">Half-Yearly CTC (₹)</label>
              <input
                type="number"
                className="form-input font-mono"
                value={inputs.halfYearlyCtc}
                onChange={(e) => setInputs((p) => ({ ...p, halfYearlyCtc: Number(e.target.value) }))}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Eligible Revenue (₹)</label>
              <input
                type="number"
                className="form-input font-mono"
                value={inputs.eligibleRevenue}
                onChange={(e) => setInputs((p) => ({ ...p, eligibleRevenue: Number(e.target.value) }))}
              />
            </div>
          </>
        )}

        {(inputs.role === 'MANAGER' || inputs.role === 'GENERAL_MANAGER') && (
          <>
            <div className="form-group">
              <label className="form-label">Team Revenue (₹)</label>
              <input
                type="number"
                className="form-input font-mono"
                value={inputs.teamRevenue}
                onChange={(e) => setInputs((p) => ({ ...p, teamRevenue: Number(e.target.value) }))}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Executive Salaries (₹)</label>
              <input
                type="number"
                className="form-input font-mono"
                value={inputs.executiveSalaries}
                onChange={(e) => setInputs((p) => ({ ...p, executiveSalaries: Number(e.target.value) }))}
              />
            </div>
          </>
        )}
      </div>

      {error && (
        <div className="field-error-text" role="alert" style={{ marginBottom: '1rem' }}>{error}</div>
      )}

      {loading && !previewData && (
        <div className="skeleton-line lg" />
      )}

      {/* Results */}
      {basePreview && (
        <div className="policy-calc-results">
          <div className="kpi-grid" style={{ marginBottom: '1.25rem' }}>
            <div className="kpi-card">
              <span className="kpi-label">Base Payout (v{basePreview.version})</span>
              <strong className="kpi-value font-mono">
                ₹ {(basePreview.result.calculatedIncentive || 0).toLocaleString('en-IN')}
              </strong>
              <span className="kpi-subtext">{basePreview.changeNote || 'Active policy'}</span>
            </div>

            {compareMode && targetPreview && (
              <>
                <div className="kpi-card">
                  <span className="kpi-label">Target Payout (v{targetPreview.version})</span>
                  <strong className="kpi-value font-mono">
                    ₹ {(targetPreview.result.calculatedIncentive || 0).toLocaleString('en-IN')}
                  </strong>
                  <span className="kpi-subtext">{targetPreview.changeNote || 'Target policy'}</span>
                </div>

                <div className="kpi-card">
                  <span className="kpi-label">Difference (Target − Base)</span>
                  <strong className="kpi-value font-mono" style={{ color: (comparison?.payoutDelta || 0) >= 0 ? '#15803d' : 'var(--danger)' }}>
                    {(comparison?.payoutDelta || 0) >= 0 ? '+' : ''}₹ {(comparison?.payoutDelta || 0).toLocaleString('en-IN')}
                  </strong>
                  <span className="kpi-subtext">Preview only — no run saved</span>
                </div>
              </>
            )}
          </div>

          {compareMode && viewMode === 'diff' && comparison ? (
            <div className="table-responsive">
              <table className="modern-table">
                <thead>
                  <tr>
                    <th>Policy Field Path</th>
                    <th>Base (v{basePreview.version})</th>
                    <th>Target (v{targetPreview?.version})</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.fieldDiffs.length === 0 ? (
                    <tr><td colSpan={3} style={{ textAlign: 'center' }}>No policy field differences between selected versions.</td></tr>
                  ) : (
                    comparison.fieldDiffs.map((d, idx) => (
                      <tr key={idx}>
                        <td className="font-mono">{d.path}</td>
                        <td className="font-mono">{JSON.stringify(d.from)}</td>
                        <td className="font-mono">{JSON.stringify(d.to)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="modern-table">
                <thead>
                  <tr>
                    <th>Slab</th>
                    <th>Rate</th>
                    <th style={{ textAlign: 'right' }}>Base Payout</th>
                    {compareMode && <th style={{ textAlign: 'right' }}>Target Payout</th>}
                    {compareMode && <th style={{ textAlign: 'right' }}>Delta</th>}
                  </tr>
                </thead>
                <tbody>
                  {(compareMode && comparison?.slabDiffs?.length > 0
                    ? comparison.slabDiffs
                    : (basePreview.result.breakdown || basePreview.result.ownSalesBreakdown || []).map((s) => ({
                        label: s.label,
                        baseRatePercent: s.ratePercent,
                        baseIncentive: s.incentive,
                      }))
                  ).map((row, idx) => (
                    <tr key={idx}>
                      <td>{row.label}</td>
                      <td className="font-mono">
                        {row.baseRatePercent !== null ? `${row.baseRatePercent}%` : '—'}
                        {compareMode && row.targetRatePercent !== row.baseRatePercent ? ` → ${row.targetRatePercent}%` : ''}
                      </td>
                      <td className="font-mono" style={{ textAlign: 'right' }}>₹ {(row.baseIncentive || 0).toLocaleString('en-IN')}</td>
                      {compareMode && (
                        <td className="font-mono" style={{ textAlign: 'right' }}>₹ {(row.targetIncentive || 0).toLocaleString('en-IN')}</td>
                      )}
                      {compareMode && (
                        <td className="font-mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                          {(row.delta || 0) >= 0 ? '+' : ''}₹ {(row.delta || 0).toLocaleString('en-IN')}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
