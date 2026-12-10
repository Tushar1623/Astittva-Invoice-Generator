import React, { useEffect, useState } from 'react';
import { Download, Printer, ShieldAlert, History, FileSpreadsheet } from 'lucide-react';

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

export default function QuarterlyRunsPanel() {
  const [runs, setRuns] = useState([]);
  const [selectedRun, setSelectedRun] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [subTab, setSubTab] = useState('runs'); // 'runs' | 'audit'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [runsRes, auditRes] = await Promise.all([
        fetch(`${getApiBase()}/v1/incentives/quarterly/runs`, { headers: getAuthHeaders() }),
        fetch(`${getApiBase()}/v1/incentives/quarterly/audit-logs?limit=50`, { headers: getAuthHeaders() }),
      ]);
      const runsData = await safeJson(runsRes);
      const auditData = await safeJson(auditRes);
      if (runsRes.ok && Array.isArray(runsData.runs)) {
        setRuns(runsData.runs);
        if (!selectedRun && runsData.runs.length > 0) {
          setSelectedRun(runsData.runs[0]);
        }
      }
      if (auditRes.ok && Array.isArray(auditData.logs)) {
        setAuditLogs(auditData.logs);
      }
    } catch (err) {
      setError(err.message || 'Failed to load quarterly runs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTransition = async (runId, targetStatus) => {
    setError('');
    try {
      const res = await fetch(`${getApiBase()}/v1/incentives/quarterly/runs/${runId}/transition`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ targetStatus }),
      });
      const data = await safeJson(res);
      if (!res.ok) throw new Error(data.error || 'Transition failed');
      setSelectedRun(data.run);
      await loadData();
    } catch (err) {
      setError(err.message || 'Transition failed');
    }
  };

  const handleExportCsv = (runId) => {
    window.open(`${getApiBase()}/v1/incentives/quarterly/runs/${runId}/export.csv`, '_blank', 'noopener');
  };

  const nextStatusMap = {
    DRAFT: 'REVIEWED',
    REVIEWED: 'APPROVED',
    APPROVED: 'PAID',
    PAID: 'CLOSED',
  };

  return (
    <div className="quarterly-panel">
      <div className="quarterly-panel-header">
        <div>
          <h2 className="quarterly-title">
            <FileSpreadsheet size={20} />
            <span>Quarterly Runs, Breakdown &amp; Audit Log</span>
          </h2>
          <p className="quarterly-subtitle">
            Review per-person formula breakdowns, export CSV/PDF, and inspect immutable audit logs.
          </p>
        </div>

        <div className="quarterly-actions">
          <button
            type="button"
            className={`btn ${subTab === 'runs' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setSubTab('runs')}
          >
            Runs &amp; Breakdown
          </button>
          <button
            type="button"
            className={`btn ${subTab === 'audit' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setSubTab('audit')}
          >
            <History size={16} />
            <span>Audit Log ({auditLogs.length})</span>
          </button>
        </div>
      </div>

      {error && <div className="quarterly-error-banner" role="alert">{error}</div>}
      {loading && <div className="empty-state-box" role="status">Loading quarterly data...</div>}

      {subTab === 'runs' && !loading && (
        <div className="quarterly-runs-layout">
          <div className="card quarterly-runs-list">
            <h3 className="quarterly-section-title">Saved Quarterly Runs</h3>
            {runs.length === 0 ? (
              <p className="quarterly-subtitle">No quarterly runs created yet.</p>
            ) : (
              <ul className="quarterly-step-list">
                {runs.map((r) => (
                  <li key={r.runId}>
                    <button
                      type="button"
                      className={`quarterly-run-item-btn ${selectedRun?.runId === r.runId ? 'active' : ''}`}
                      onClick={() => setSelectedRun(r)}
                    >
                      <div className="quarterly-run-item-top">
                        <strong>{r.cycleKey}</strong>
                        <span className="quarterly-version-badge">{r.status}</span>
                      </div>
                      <div className="quarterly-run-item-meta">
                        <span>v{r.policyVersionNumber}</span>
                        {r.stale?.isStale && <span className="quarterly-provisional-tag">STALE</span>}
                        {r.provisional && <span className="quarterly-provisional-tag">Provisional</span>}
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {selectedRun && (
            <div className="card quarterly-run-detail">
              <div className="quarterly-panel-header">
                <div>
                  <h3 className="quarterly-section-title">
                    {selectedRun.cycleKey} — {selectedRun.runId}
                  </h3>
                  <p className="quarterly-subtitle">
                    Status: <strong>{selectedRun.status}</strong> · Policy v{selectedRun.policyVersionNumber}
                  </p>
                </div>
                <div className="quarterly-actions">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => handleExportCsv(selectedRun.runId)}
                  >
                    <Download size={14} />
                    <span>Export CSV</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => window.print()}
                  >
                    <Printer size={14} />
                    <span>Print / PDF</span>
                  </button>
                  {nextStatusMap[selectedRun.status] && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleTransition(selectedRun.runId, nextStatusMap[selectedRun.status])}
                    >
                      Move to {nextStatusMap[selectedRun.status]}
                    </button>
                  )}
                </div>
              </div>

              {selectedRun.stale?.isStale && (
                <div className="quarterly-provisional-banner" role="alert">
                  <ShieldAlert size={16} />
                  <span>Run is STALE ({selectedRun.stale.reason}). Recalculate before approval.</span>
                </div>
              )}

              <div className="table-responsive">
                <table className="history-table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Role</th>
                      <th>Deals</th>
                      <th>Revenue</th>
                      <th>Status</th>
                      <th>Payable</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedRun.results || []).map((row) => (
                      <tr key={row.employeeId}>
                        <td>{row.name} ({row.employeeId})</td>
                        <td>{row.designation}</td>
                        <td>{row.dealsCount}</td>
                        <td>₹{Number(row.eligibleRevenue || 0).toLocaleString('en-IN')}</td>
                        <td>{row.payoutStatus || row.calcStatus}</td>
                        <td>
                          {row.payableAmount !== null && row.payableAmount !== undefined
                            ? `₹${Number(row.payableAmount).toLocaleString('en-IN')}`
                            : 'MANUAL_REQUIRED'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'audit' && !loading && (
        <div className="card">
          <h3 className="quarterly-section-title">Quarterly Incentive Audit Log</h3>
          <div className="table-responsive">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Category</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Actor</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log._id}>
                    <td>{log.createdAt ? new Date(log.createdAt).toLocaleString() : '-'}</td>
                    <td>{log.category}</td>
                    <td>{log.action}</td>
                    <td>{log.entityId || '-'}</td>
                    <td>{log.actor || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
