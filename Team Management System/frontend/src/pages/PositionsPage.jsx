import React, { useEffect, useState } from 'react';
import { api, DESIGNATIONS, DESIGNATION_LABELS } from '../api';

export default function PositionsPage({ token, userRole }) {
  const [positions, setPositions] = useState([]);
  const [branches, setBranches] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [branchFilter, setBranchFilter] = useState('');
  const [modal, setModal] = useState(null); // 'create' | 'edit' | 'assign' | 'history'
  const [selected, setSelected] = useState(null);
  const [posHistory, setPosHistory] = useState([]);
  const [form, setForm] = useState({ positionName: '', designation: 'SALES_EXECUTIVE', branchId: '', divisionId: '', reportsToPositionId: '', approvedHeadcount: 1 });
  const [assignEmpId, setAssignEmpId] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const canManage = ['ADMIN', 'GENERAL_MANAGER', 'MANAGER'].includes(userRole);

  useEffect(() => {
    loadAll();
  }, [branchFilter]);

  async function loadAll() {
    setError('');
    try {
      const qs = branchFilter ? `?branchId=${branchFilter}` : '';
      const [p, b, div, e] = await Promise.all([
        api(`/positions${qs}`, { token }),
        api('/branches', { token }),
        api('/divisions?status=ACTIVE', { token }),
        api('/employees?status=ACTIVE&limit=200', { token }),
      ]);
      setPositions(p);
      setBranches(b);
      setDivisions(div);
      setEmployees(e);
      if (b[0] && !form.branchId) setForm((f) => ({ ...f, branchId: b[0]._id }));
    } catch (err) {
      setError(err.message);
    }
  }

  // Headcount summary by designation
  const summary = DESIGNATIONS.map((d) => {
    const matching = positions.filter((p) => p.designation === d.value && p.status !== 'INACTIVE');
    return {
      designation: d.label,
      approved: matching.reduce((s, p) => s + (p.approvedHeadcount || 1), 0),
      filled: matching.reduce((s, p) => s + (p.filledCount || 0), 0),
      vacant: matching.reduce((s, p) => s + (p.vacantCount || 0), 0),
    };
  });

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    try {
      await api('/positions', { method: 'POST', token, body: JSON.stringify(form) });
      setMsg('Position created.');
      setModal(null);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  function openEdit(pos) {
    setSelected(pos);
    setForm({
      positionName: pos.positionName,
      designation: pos.designation,
      branchId: pos.branch?._id || pos.branch,
      divisionId: pos.division?._id || '',
      reportsToPositionId: pos.reportsToPosition?._id || pos.reportsToPosition || '',
      approvedHeadcount: pos.approvedHeadcount || 1,
    });
    setModal('edit');
  }

  async function handleEdit(e) {
    e.preventDefault();
    setError('');
    try {
      await api(`/positions/${selected._id}`, {
        method: 'PUT',
        token,
        body: JSON.stringify({
          positionName: form.positionName,
          reportsToPositionId: form.reportsToPositionId || null,
          approvedHeadcount: Number(form.approvedHeadcount),
        }),
      });
      setMsg('Position updated.');
      setModal(null);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAssign(e) {
    e.preventDefault();
    setError('');
    try {
      await api(`/positions/${selected._id}/assign`, {
        method: 'POST',
        token,
        body: JSON.stringify({ employeeId: assignEmpId }),
      });
      setMsg('Employee assigned to position.');
      setModal(null);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function updateStatus(pos, status) {
    setError('');
    try {
      await api(`/positions/${pos._id}/status`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ status }),
      });
      setMsg(`Position marked ${status}.`);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function viewHistory(pos) {
    setSelected(pos);
    const h = await api(`/positions/${pos._id}/history`, { token });
    setPosHistory(h);
    setModal('history');
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Position Management</h1>
          <p className="muted">Manage approved, filled, and vacant seats independently of employees</p>
        </div>
        <div className="actions-row">
          <select style={{ width: 'auto', marginTop: 0 }} value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
            <option value="">All Branches</option>
            {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
          </select>
          {canManage && <button onClick={() => setModal('create')}>+ Add Position</button>}
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {msg && <p className="success">{msg}</p>}

      <section className="panel wide" style={{ marginBottom: 16 }}>
        <h2>Headcount Summary by Designation</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Position / Designation</th><th>Approved</th><th>Filled</th><th>Vacant</th></tr>
            </thead>
            <tbody>
              {summary.map((row) => (
                <tr key={row.designation}>
                  <td>{row.designation}</td>
                  <td>{row.approved}</td>
                  <td>{row.filled}</td>
                  <td><strong>{row.vacant}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel wide">
        <h2>All Positions</h2>
        {!positions.length ? (
          <p className="muted">No positions created yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Position ID</th>
                  <th>Position Name</th>
                  <th>Designation</th>
                  <th>Branch / Division</th>
                  <th>Approved / Filled / Vacant</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((pos) => (
                  <tr key={pos._id}>
                    <td><strong>{pos.positionId}</strong></td>
                    <td>{pos.positionName}</td>
                    <td>{DESIGNATION_LABELS[pos.designation] || pos.designation}</td>
                    <td>{pos.branch?.name || '—'}{pos.division ? ` · ${pos.division.divisionName}` : ''}</td>
                    <td>{pos.approvedHeadcount} / {pos.filledCount} / {pos.vacantCount}</td>
                    <td><span className={`badge ${pos.status}`}>{pos.status}</span></td>
                    <td>
                      <div className="actions-row">
                        {canManage && <button className="secondary sm" onClick={() => openEdit(pos)}>Edit / Headcount</button>}
                        {canManage && pos.status !== 'INACTIVE' && pos.vacantCount > 0 && (
                          <button className="sm" onClick={() => { setSelected(pos); setAssignEmpId(''); setModal('assign'); }}>Assign</button>
                        )}
                        {canManage && pos.status === 'FILLED' && (
                          <button className="secondary sm" onClick={() => updateStatus(pos, 'VACANT')}>Mark Vacant</button>
                        )}
                        {canManage && pos.status !== 'INACTIVE' && pos.filledCount === 0 && (
                          <button className="danger sm" onClick={() => updateStatus(pos, 'INACTIVE')}>Deactivate</button>
                        )}
                        <button className="secondary sm" onClick={() => viewHistory(pos)}>History</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modal === 'create' && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h2>Add New Position</h2>
            <form onSubmit={handleCreate}>
              <label>Position Name<input value={form.positionName} onChange={(e) => setForm({ ...form, positionName: e.target.value })} placeholder="e.g. Sales Executive - Kolkata" required /></label>
              <label>Designation
                <select value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })}>
                  {DESIGNATIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                </select>
              </label>
              <label>Branch
                <select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value, divisionId: '' })} required>
                  {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
                </select>
              </label>
              <label>Division
                <select value={form.divisionId} onChange={(e) => setForm({ ...form, divisionId: e.target.value })}>
                  <option value="">Branch-wide / Unassigned</option>
                  {divisions.filter((d) => !form.branchId || String(d.branch?._id || d.branch) === String(form.branchId)).map((d) => (
                    <option key={d._id} value={d._id}>{d.divisionName}</option>
                  ))}
                </select>
              </label>
              <label>Reports To Position (Optional)
                <select value={form.reportsToPositionId} onChange={(e) => setForm({ ...form, reportsToPositionId: e.target.value })}>
                  <option value="">None / Top Level</option>
                  {positions.filter((p) => !form.branchId || String(p.branch?._id || p.branch) === String(form.branchId)).map((p) => (
                    <option key={p._id} value={p._id}>{p.positionId} · {p.positionName}</option>
                  ))}
                </select>
              </label>
              <label>Approved Headcount<input type="number" min="1" value={form.approvedHeadcount} onChange={(e) => setForm({ ...form, approvedHeadcount: e.target.value })} required /></label>
              <div className="actions-row" style={{ marginTop: 14 }}>
                <button type="submit">Create Position</button>
                <button type="button" className="secondary" onClick={() => setModal(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'edit' && selected && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h2>Edit Position — {selected.positionId}</h2>
            <form onSubmit={handleEdit}>
              <label>Position Name<input value={form.positionName} onChange={(e) => setForm({ ...form, positionName: e.target.value })} required /></label>
              <label>Reports To Position
                <select value={form.reportsToPositionId} onChange={(e) => setForm({ ...form, reportsToPositionId: e.target.value })}>
                  <option value="">None / Top Level</option>
                  {positions.filter((p) => p._id !== selected._id).map((p) => (
                    <option key={p._id} value={p._id}>{p.positionId} · {p.positionName}</option>
                  ))}
                </select>
              </label>
              <label>Approved Headcount<input type="number" min="1" value={form.approvedHeadcount} onChange={(e) => setForm({ ...form, approvedHeadcount: e.target.value })} required /></label>
              <div className="actions-row" style={{ marginTop: 14 }}>
                <button type="submit">Save Changes</button>
                <button type="button" className="secondary" onClick={() => setModal(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'assign' && selected && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h2>Assign Employee to {selected.positionId}</h2>
            <form onSubmit={handleAssign}>
              <label>Select Employee
                <select value={assignEmpId} onChange={(e) => setAssignEmpId(e.target.value)} required>
                  <option value="">Choose Employee</option>
                  {employees.map((e) => <option key={e._id} value={e._id}>{e.name} ({e.employeeId})</option>)}
                </select>
              </label>
              <div className="actions-row" style={{ marginTop: 14 }}>
                <button type="submit">Assign</button>
                <button type="button" className="secondary" onClick={() => setModal(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'history' && selected && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h2>Position History — {selected.positionId}</h2>
            {!posHistory.length ? <p className="muted">No history records.</p> : posHistory.map((h) => (
              <div key={h._id} style={{ padding: '8px 0', borderBottom: '1px solid #223044', fontSize: 13 }}>
                <strong>{h.action}</strong> · <span className="muted">{new Date(h.createdAt).toLocaleString()}</span>
                <div>{h.remarks}</div>
              </div>
            ))}
            <button className="secondary" style={{ marginTop: 14 }} onClick={() => setModal(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
