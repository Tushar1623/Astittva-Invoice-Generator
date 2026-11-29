import React, { useEffect, useState } from 'react';
import { api, DESIGNATION_LABELS } from '../api';

export default function DivisionsPage({ token, userRole, onOpenEmployee }) {
  const [divisions, setDivisions] = useState([]);
  const [branches, setBranches] = useState([]);
  const [gms, setGms] = useState([]);
  const [branchFilter, setBranchFilter] = useState('');
  const [modal, setModal] = useState(null); // 'create' | 'edit' | 'view'
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState({ divisionName: '', divisionCode: '', branchId: '', generalManagerId: '', description: '' });
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const isAdmin = userRole === 'ADMIN';

  useEffect(() => {
    loadAll();
  }, [branchFilter]);

  async function loadAll() {
    setError('');
    try {
      const qs = branchFilter ? `?branchId=${branchFilter}` : '';
      const [divs, brs, gmList] = await Promise.all([
        api(`/divisions${qs}`, { token }),
        api('/branches', { token }),
        api('/employees?designation=GENERAL_MANAGER&status=ACTIVE&limit=100', { token }),
      ]);
      setDivisions(divs);
      setBranches(brs);
      setGms(gmList);
      if (brs[0] && !form.branchId) setForm((f) => ({ ...f, branchId: brs[0]._id }));
    } catch (err) {
      setError(err.message);
    }
  }

  function openCreate() {
    setForm({ divisionName: '', divisionCode: '', branchId: branches[0]?._id || '', generalManagerId: '', description: '' });
    setModal('create');
  }

  function openEdit(div) {
    setSelected(div);
    setForm({
      divisionName: div.divisionName,
      divisionCode: div.divisionCode,
      branchId: div.branch?._id || div.branch,
      generalManagerId: div.generalManager?._id || '',
      description: div.description || '',
    });
    setModal('edit');
  }

  async function openView(div) {
    setError('');
    try {
      const data = await api(`/divisions/${div._id}`, { token });
      setDetail(data);
      setModal('view');
    } catch (err) {
      setError(err.message);
    }
  }

  async function submitForm(e) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      if (modal === 'create') {
        await api('/divisions', { method: 'POST', token, body: JSON.stringify(form) });
        setMsg('Division created.');
      } else {
        await api(`/divisions/${selected._id}`, { method: 'PUT', token, body: JSON.stringify(form) });
        setMsg('Division updated.');
      }
      setModal(null);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleStatus(div) {
    setError('');
    setMsg('');
    try {
      const next = div.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await api(`/divisions/${div._id}/status`, { method: 'PATCH', token, body: JSON.stringify({ status: next }) });
      setMsg(`Division ${next === 'ACTIVE' ? 'activated' : 'deactivated'}.`);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Division Management</h1>
          <p className="muted">Dynamically configure divisions under General Managers (e.g. North, South, or additional divisions)</p>
        </div>
        <div className="actions-row">
          <select style={{ width: 'auto', marginTop: 0 }} value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
            <option value="">All Branches</option>
            {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
          </select>
          {isAdmin && <button onClick={openCreate}>+ Add Division</button>}
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {msg && <p className="success">{msg}</p>}

      <section className="panel wide">
        {!divisions.length ? (
          <p className="muted">No divisions created yet. Click &ldquo;+ Add Division&rdquo; to create North, South, or custom divisions.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Division ID</th>
                  <th>Division Name</th>
                  <th>Code</th>
                  <th>Branch</th>
                  <th>General Manager</th>
                  <th>Active / Inactive / Vacant</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {divisions.map((div) => (
                  <tr key={div._id}>
                    <td><strong>{div.divisionId}</strong></td>
                    <td>{div.divisionName}</td>
                    <td><span className="badge info">{div.divisionCode}</span></td>
                    <td>{div.branch?.name || '—'}</td>
                    <td>{div.generalManager ? `${div.generalManager.name} (${div.generalManager.employeeId})` : 'Unassigned'}</td>
                    <td>
                      {div.stats?.activeEmployees ?? 0} / {div.stats?.inactiveEmployees ?? 0} / <strong>{div.stats?.vacantPositions ?? 0}</strong>
                    </td>
                    <td><span className={`badge ${div.status}`}>{div.status}</span></td>
                    <td>
                      <div className="actions-row">
                        <button className="sm" onClick={() => openView(div)}>View Team</button>
                        {isAdmin && <button className="secondary sm" onClick={() => openEdit(div)}>Edit / Assign GM</button>}
                        {isAdmin && (
                          <button className={div.status === 'ACTIVE' ? 'danger sm' : 'secondary sm'} onClick={() => toggleStatus(div)}>
                            {div.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {(modal === 'create' || modal === 'edit') && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h2>{modal === 'create' ? 'Create Division' : `Edit ${selected.divisionId}`}</h2>
            <form onSubmit={submitForm}>
              <label>Division Name *<input placeholder="e.g. North Division" value={form.divisionName} onChange={(e) => setForm({ ...form, divisionName: e.target.value })} required /></label>
              <label>Division Code *<input placeholder="e.g. NORTH" value={form.divisionCode} onChange={(e) => setForm({ ...form, divisionCode: e.target.value.toUpperCase() })} required /></label>
              <label>Branch *
                <select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value, generalManagerId: '' })} required>
                  {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
                </select>
              </label>
              <label>Assigned General Manager
                <select value={form.generalManagerId} onChange={(e) => setForm({ ...form, generalManagerId: e.target.value })}>
                  <option value="">Unassigned</option>
                  {gms.filter((g) => !form.branchId || String(g.branch?._id || g.branch) === String(form.branchId)).map((g) => (
                    <option key={g._id} value={g._id}>{g.name} ({g.employeeId})</option>
                  ))}
                </select>
              </label>
              <label>Description<textarea rows="2" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
              <div className="actions-row" style={{ marginTop: 14 }}>
                <button type="submit">{modal === 'create' ? 'Create Division' : 'Save Changes'}</button>
                <button type="button" className="secondary" onClick={() => setModal(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'view' && detail && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-box" style={{ width: 'min(100%, 720px)' }} onClick={(e) => e.stopPropagation()}>
            <h2>{detail.division.divisionName} ({detail.division.divisionId})</h2>
            <p className="muted">
              Branch: {detail.division.branch?.name} · GM: {detail.division.generalManager?.name || 'Unassigned'}
            </p>
            <h3 style={{ marginTop: 16 }}>Employees in Division ({detail.employees.length})</h3>
            {!detail.employees.length ? (
              <p className="muted">No employees assigned to this division yet.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>ID</th><th>Name</th><th>Designation</th><th>Reports To</th><th>Status</th></tr></thead>
                  <tbody>
                    {detail.employees.map((emp) => (
                      <tr key={emp._id} className="clickable" onClick={() => { setModal(null); onOpenEmployee(emp._id); }}>
                        <td>{emp.employeeId}</td>
                        <td>{emp.name}</td>
                        <td>{DESIGNATION_LABELS[emp.designation] || emp.designation}</td>
                        <td>{emp.reportingTo?.name || '—'}</td>
                        <td><span className={`badge ${emp.status}`}>{emp.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <button className="secondary" style={{ marginTop: 14 }} onClick={() => setModal(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
