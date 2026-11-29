import React, { useEffect, useState } from 'react';
import { api } from '../api';

export default function HistoryPage({ token, userRole, onOpenEmployee }) {
  const [history, setHistory] = useState([]);
  const [branches, setBranches] = useState([]);
  const [branchForm, setBranchForm] = useState({ name: '', code: '', address: '' });
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    load();
  }, [token]);

  async function load() {
    try {
      const [h, b] = await Promise.all([api('/history', { token }), api('/branches', { token })]);
      setHistory(h);
      setBranches(b);
    } catch (e) {
      setError(e.message);
    }
  }

  async function createBranch(e) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await api('/branches', { method: 'POST', token, body: JSON.stringify(branchForm) });
      setBranchForm({ name: '', code: '', address: '' });
      setMsg('Branch created.');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Employee History &amp; Branches</h1>
          <p className="muted">Audit trail of promotions, transfers, exits, and branch management</p>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {msg && <p className="success">{msg}</p>}

      {userRole === 'ADMIN' && (
        <section className="panel wide" style={{ marginBottom: 16 }}>
          <h2>Branches ({branches.length})</h2>
          <form onSubmit={createBranch} className="grid-3" style={{ marginBottom: 14 }}>
            <input placeholder="Branch Name (e.g. Delhi)" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} required />
            <input placeholder="Code (e.g. DEL)" value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value.toUpperCase() })} required />
            <div className="actions-row">
              <input placeholder="Address (optional)" value={branchForm.address} onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })} style={{ flex: 1 }} />
              <button type="submit">+ Add Branch</button>
            </div>
          </form>
          <div className="actions-row">
            {branches.map((b) => (
              <span key={b._id} className="badge info">{b.name} ({b.code})</span>
            ))}
          </div>
        </section>
      )}

      <section className="panel wide">
        <h2>Recent Employee Lifecycle Events</h2>
        {!history.length ? (
          <p className="muted">No lifecycle history recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Employee</th>
                  <th>Action</th>
                  <th>Reason</th>
                  <th>Branch</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h._id}>
                    <td>{new Date(h.effectiveAt || h.createdAt).toLocaleString()}</td>
                    <td>
                      {h.employee ? (
                        <a href="#e" onClick={(e) => { e.preventDefault(); onOpenEmployee(h.employee._id); }}>
                          {h.employee.name} ({h.employee.employeeId})
                        </a>
                      ) : '—'}
                    </td>
                    <td><span className="badge info">{h.action}</span></td>
                    <td>{h.reason || '—'}</td>
                    <td>{h.branch?.name || '—'}</td>
                    <td>{h.changedBy?.email || 'System'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
