import React, { useEffect, useState } from 'react';
import { api, DESIGNATIONS, DESIGNATION_LABELS, formatINR } from './api';
import ConfirmDialog from '../../components/ConfirmDialog';

export default function EmployeeProfilePage({ token, employeeId, userRole, canViewSalary, onBack, onOpenEmployee }) {
  const [emp, setEmp] = useState(null);
  const [history, setHistory] = useState([]);
  const [salaryHistory, setSalaryHistory] = useState([]);
  const [branches, setBranches] = useState([]);
  const [positions, setPositions] = useState([]);
  const [managers, setManagers] = useState([]);
  const [modal, setModal] = useState(null); // 'edit' | 'promote' | 'transfer' | 'manager' | 'status' | 'exit' | 'salary'
  const [editTab, setEditTab] = useState(null); // null | 'details' | 'position' | 'reporting' | 'compensation'
  const [tabForm, setTabForm] = useState({});
  const [reportingConfirm, setReportingConfirm] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const canManage = ['ADMIN', 'GENERAL_MANAGER', 'MANAGER'].includes(userRole);
  const isAdmin = userRole === 'ADMIN';

  useEffect(() => {
    loadProfile();
  }, [employeeId]);

  async function loadProfile() {
    setError('');
    try {
      const reqs = [
        api(`/employees/${employeeId}`, { token }),
        api(`/employees/${employeeId}/history`, { token }),
        api('/branches', { token }),
        api('/positions', { token }),
        api('/employees?limit=200', { token }),
      ];
      if (canViewSalary) {
        reqs.push(api(`/employees/${employeeId}/salary-history`, { token }).catch(() => []));
      }
      const [e, h, b, p, m, sh] = await Promise.all(reqs);
      setEmp(e);
      setHistory(h);
      setBranches(b);
      setPositions(p);
      setManagers(m.filter((x) => x._id !== employeeId && x.status === 'ACTIVE'));
      if (sh) setSalaryHistory(sh);
    } catch (err) {
      setError(err.message);
    }
  }

  function openModal(type) {
    setError('');
    setMsg('');
    if (type === 'edit') {
      setForm({ name: emp.name, email: emp.email, mobile: emp.mobile, address: emp.address || '', employmentType: emp.employmentType });
    } else if (type === 'promote') {
      setForm({ newDesignation: emp.designation, newPositionId: '', newReportingTo: emp.reportingTo?._id || '', effectiveDate: new Date().toISOString().slice(0, 10), reason: '' });
    } else if (type === 'transfer') {
      setForm({ newBranchId: emp.branch?._id || '', newPositionId: '', newReportingTo: '', effectiveDate: new Date().toISOString().slice(0, 10), reason: '' });
    } else if (type === 'manager') {
      setForm({
        reportingType: emp.reportingType || 'STANDARD',
        newManagerId: emp.reportingTo?._id || '',
        effectiveDate: new Date().toISOString().slice(0, 10),
        reason: '',
      });
    } else if (type === 'salary') {
      setForm({
        monthlySalary: emp.monthlySalary ?? 0,
        salaryEffectiveDate: new Date().toISOString().slice(0, 10),
        salaryStatus: emp.salaryStatus || 'ACTIVE',
        reason: '',
      });
    } else if (type === 'status') {
      setForm({ status: emp.status, reason: '' });
    } else if (type === 'exit') {
      setForm({ exitStatus: 'RESIGNED', exitDate: new Date().toISOString().slice(0, 10), reason: '' });
    }
    setModal(type);
  }

  async function submitModal(e) {
    e.preventDefault();
    setError('');
    try {
      if (modal === 'edit') {
        await api(`/employees/${employeeId}`, { method: 'PUT', token, body: JSON.stringify(form) });
      } else if (modal === 'promote') {
        await api(`/employees/${employeeId}/promote`, { method: 'POST', token, body: JSON.stringify(form) });
      } else if (modal === 'transfer') {
        await api(`/employees/${employeeId}/transfer`, { method: 'POST', token, body: JSON.stringify(form) });
      } else if (modal === 'manager') {
        await api(`/employees/${employeeId}/change-manager`, { method: 'POST', token, body: JSON.stringify(form) });
      } else if (modal === 'salary') {
        await api(`/employees/${employeeId}/salary`, { method: 'PUT', token, body: JSON.stringify(form) });
      } else if (modal === 'status') {
        await api(`/employees/${employeeId}/status`, { method: 'PATCH', token, body: JSON.stringify(form) });
      } else if (modal === 'exit') {
        await api(`/employees/${employeeId}/exit`, { method: 'POST', token, body: JSON.stringify(form) });
      }
      setMsg('Changes saved successfully.');
      setModal(null);
      await loadProfile();
    } catch (err) {
      setError(err.message);
    }
  }

  function openTabbedEditor(initialTab = 'details') {
    setError('');
    setMsg('');
    setTabForm({
      name: emp.name || '',
      email: emp.email || '',
      mobile: emp.mobile || '',
      address: emp.address || '',
      employmentType: emp.employmentType || 'FULL_TIME',
      newDesignation: emp.designation || '',
      newPositionId: emp.position?._id || '',
      reportingType: emp.reportingType || 'STANDARD',
      newManagerId: emp.reportingTo?._id || '',
      effectiveDate: new Date().toISOString().slice(0, 10),
      reason: '',
      monthlySalary: emp.monthlySalary ?? 0,
      salaryEffectiveDate: new Date().toISOString().slice(0, 10),
      salaryStatus: emp.salaryStatus || 'ACTIVE',
    });
    setEditTab(initialTab);
  }

  async function submitTabbedSave(e) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      if (editTab === 'details') {
        await api(`/employees/${employeeId}`, {
          method: 'PUT',
          token,
          body: JSON.stringify({
            name: tabForm.name,
            email: tabForm.email,
            mobile: tabForm.mobile,
            address: tabForm.address,
            employmentType: tabForm.employmentType,
          }),
        });
        setMsg('Employee details updated.');
        setEditTab(null);
        await loadProfile();
      } else if (editTab === 'position') {
        await api(`/employees/${employeeId}/promote`, {
          method: 'POST',
          token,
          body: JSON.stringify({
            newDesignation: tabForm.newDesignation,
            newPositionId: tabForm.newPositionId || undefined,
            newReportingTo: tabForm.newManagerId || undefined,
            effectiveDate: tabForm.effectiveDate,
            reason: tabForm.reason || 'Position updated via Employee Editor',
          }),
        });
        setMsg('Position updated with effective date and history logged.');
        setEditTab(null);
        await loadProfile();
      } else if (editTab === 'reporting') {
        const impact = await api(`/employees/${employeeId}/change-manager/preview`, {
          method: 'POST',
          token,
          body: JSON.stringify({
            newManagerId: tabForm.newManagerId || null,
            reportingType: tabForm.reportingType,
          }),
        });
        setReportingConfirm({
          impact,
          payload: {
            newManagerId: tabForm.newManagerId || null,
            reportingType: tabForm.reportingType,
            effectiveDate: tabForm.effectiveDate,
            reason: tabForm.reason || 'Reporting line updated via Employee Editor',
          },
        });
      } else if (editTab === 'compensation' && isAdmin) {
        await api(`/employees/${employeeId}/salary`, {
          method: 'PUT',
          token,
          body: JSON.stringify({
            monthlySalary: Number(tabForm.monthlySalary),
            salaryEffectiveDate: tabForm.salaryEffectiveDate,
            salaryStatus: tabForm.salaryStatus,
            reason: tabForm.reason || 'Compensation updated',
          }),
        });
        setMsg('Compensation updated.');
        setEditTab(null);
        await loadProfile();
      }
    } catch (err) {
      setError(err.message);
    }
  }

  async function confirmReportingChange() {
    if (!reportingConfirm) return;
    const { payload } = reportingConfirm;
    setReportingConfirm(null);
    try {
      await api(`/employees/${employeeId}/change-manager`, {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      });
      setMsg('Reporting line updated and history logged.');
      setEditTab(null);
      await loadProfile();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!emp && error) return <p className="error">{error}</p>;
  if (!emp) return <p className="muted">Loading employee profile...</p>;

  return (
    <div>
      <div className="page-head">
        <div>
          <button className="secondary sm" onClick={onBack} style={{ marginBottom: 8 }}>← Back to Directory</button>
          <h1>{emp.name} <span className="badge info">{emp.employeeId}</span></h1>
          <p className="muted">{DESIGNATION_LABELS[emp.designation] || emp.designation} · {emp.branch?.name}</p>
        </div>
        {canManage && (
          <div className="actions-row">
            <button className="sm" onClick={() => openTabbedEditor('details')}>Edit Employee (Tabbed)</button>
            <button className="secondary sm" onClick={() => openModal('edit')}>Quick Edit</button>
            {isAdmin && <button className="sm" onClick={() => openModal('salary')}>Edit Salary</button>}
            <button className="sm" onClick={() => openModal('promote')}>Promote / Change Role</button>
            {isAdmin && <button className="secondary sm" onClick={() => openModal('transfer')}>Transfer Branch</button>}
            <button className="secondary sm" onClick={() => openModal('manager')}>Change Reporting</button>
            <button className="secondary sm" onClick={() => openModal('status')}>Change Status</button>
            <button className="danger sm" onClick={() => openModal('exit')}>Process Exit / Replace</button>
          </div>
        )}
      </div>

      {error && <p className="error">{error}</p>}
      {msg && <p className="success">{msg}</p>}

      {editTab && (
        <section className="panel wide" style={{ marginBottom: 16 }}>
          <div className="actions-row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <div className="actions-row">
              <button type="button" className={editTab === 'details' ? 'sm' : 'secondary sm'} onClick={() => setEditTab('details')}>Details</button>
              <button type="button" className={editTab === 'position' ? 'sm' : 'secondary sm'} onClick={() => setEditTab('position')}>Position</button>
              <button type="button" className={editTab === 'reporting' ? 'sm' : 'secondary sm'} onClick={() => setEditTab('reporting')}>Reporting</button>
              {isAdmin && (
                <button type="button" className={editTab === 'compensation' ? 'sm' : 'secondary sm'} onClick={() => setEditTab('compensation')}>Compensation</button>
              )}
            </div>
            <button type="button" className="secondary sm" onClick={() => setEditTab(null)}>Close Editor</button>
          </div>

          <form onSubmit={submitTabbedSave} className="grid-2">
            {editTab === 'details' && (
              <>
                <label>Employee ID (Read-Only)<input value={emp.employeeId} readOnly disabled /></label>
                <label>Full Name<input value={tabForm.name} onChange={(e) => setTabForm({ ...tabForm, name: e.target.value })} required /></label>
                <label>Email<input type="email" value={tabForm.email} onChange={(e) => setTabForm({ ...tabForm, email: e.target.value })} required /></label>
                <label>Mobile<input value={tabForm.mobile} onChange={(e) => setTabForm({ ...tabForm, mobile: e.target.value })} required /></label>
                <label>Employment Type
                  <select value={tabForm.employmentType} onChange={(e) => setTabForm({ ...tabForm, employmentType: e.target.value })}>
                    <option value="FULL_TIME">FULL_TIME</option>
                    <option value="PART_TIME">PART_TIME</option>
                    <option value="CONTRACT">CONTRACT</option>
                  </select>
                </label>
                <label>Address<input value={tabForm.address} onChange={(e) => setTabForm({ ...tabForm, address: e.target.value })} /></label>
              </>
            )}

            {editTab === 'position' && (
              <>
                <label>Employee ID (Read-Only)<input value={emp.employeeId} readOnly disabled /></label>
                <label>Designation
                  <select value={tabForm.newDesignation} onChange={(e) => setTabForm({ ...tabForm, newDesignation: e.target.value })}>
                    {DESIGNATIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                  </select>
                </label>
                <label>Position
                  <select value={tabForm.newPositionId} onChange={(e) => setTabForm({ ...tabForm, newPositionId: e.target.value })}>
                    <option value="">-- Keep / Auto --</option>
                    {positions.map((p) => <option key={p._id} value={p._id}>{p.positionId} · {p.positionName}</option>)}
                  </select>
                </label>
                <label>Effective From<input type="date" value={tabForm.effectiveDate} onChange={(e) => setTabForm({ ...tabForm, effectiveDate: e.target.value })} required /></label>
                <label>Reason<input value={tabForm.reason} onChange={(e) => setTabForm({ ...tabForm, reason: e.target.value })} placeholder="Promotion / role change reason" /></label>
              </>
            )}

            {editTab === 'reporting' && (
              <>
                <label>Employee ID (Read-Only)<input value={emp.employeeId} readOnly disabled /></label>
                <label>Reporting Type
                  <select value={tabForm.reportingType} onChange={(e) => setTabForm({ ...tabForm, reportingType: e.target.value })}>
                    <option value="STANDARD">STANDARD</option>
                    <option value="DIRECT_GM">DIRECT_GM</option>
                  </select>
                </label>
                <label>Reporting Manager
                  <select value={tabForm.newManagerId} onChange={(e) => setTabForm({ ...tabForm, newManagerId: e.target.value })}>
                    <option value="">-- None / Top Level --</option>
                    {managers.map((m) => (
                      <option key={m._id} value={m._id}>{m.name} ({m.employeeId} · {DESIGNATION_LABELS[m.designation] || m.designation})</option>
                    ))}
                  </select>
                </label>
                <label>Effective From<input type="date" value={tabForm.effectiveDate} onChange={(e) => setTabForm({ ...tabForm, effectiveDate: e.target.value })} required /></label>
                <label>Reason<input value={tabForm.reason} onChange={(e) => setTabForm({ ...tabForm, reason: e.target.value })} placeholder="Reason for reporting change" /></label>
              </>
            )}

            {editTab === 'compensation' && isAdmin && (
              <>
                <label>Employee ID (Read-Only)<input value={emp.employeeId} readOnly disabled /></label>
                <label>Monthly Salary (₹)<input type="number" min="0" value={tabForm.monthlySalary} onChange={(e) => setTabForm({ ...tabForm, monthlySalary: e.target.value })} required /></label>
                <label>Annual CTC Preview (₹)<input value={formatINR(Number(tabForm.monthlySalary || 0) * 12)} readOnly disabled /></label>
                <label>Effective Date<input type="date" value={tabForm.salaryEffectiveDate} onChange={(e) => setTabForm({ ...tabForm, salaryEffectiveDate: e.target.value })} required /></label>
                <label>Reason<input value={tabForm.reason} onChange={(e) => setTabForm({ ...tabForm, reason: e.target.value })} placeholder="Salary revision reason" /></label>
              </>
            )}

            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
              <button type="button" className="secondary" onClick={() => setEditTab(null)}>Cancel</button>
              <button type="submit">{editTab === 'reporting' ? 'Check Impact & Save Reporting' : 'Save Changes'}</button>
            </div>
          </form>
        </section>
      )}

      <ConfirmDialog
        isOpen={Boolean(reportingConfirm)}
        title="Confirm Reporting Line Change"
        message={reportingConfirm ? `New Manager: ${reportingConfirm.impact.newManagerName}\nDirect reports moving with ${reportingConfirm.impact.employeeName}: ${reportingConfirm.impact.directReportsCount}\nNew manager's direct span after change: ${reportingConfirm.impact.newManagerSpan}\n\nProceed and log reporting history?` : ''}
        confirmText="Confirm Reporting Change"
        variant="warning"
        onConfirm={confirmReportingChange}
        onCancel={() => setReportingConfirm(null)}
      />

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <section className="panel wide">
          <h2>Personal Details</h2>
          <p><strong>Employee ID:</strong> {emp.employeeId}</p>
          <p><strong>Name:</strong> {emp.name}</p>
          <p><strong>Email:</strong> {emp.email}</p>
          <p><strong>Mobile:</strong> {emp.mobile}</p>
          <p><strong>Address:</strong> {emp.address || '—'}</p>
          <p><strong>Emergency Contact:</strong> {emp.emergencyContact || '—'}</p>
        </section>

        <section className="panel wide">
          <h2>Employment Details</h2>
          <p><strong>Branch:</strong> {emp.branch?.name || '—'}</p>
          <p><strong>General Manager:</strong> {emp.generalManager ? `${emp.generalManager.name} (${emp.generalManager.employeeId})` : '—'}</p>
          <p><strong>Division:</strong> {emp.division ? `${emp.division.divisionName} (${emp.division.divisionId})` : '—'}</p>
          <p><strong>Department:</strong> {emp.department?.name || '—'}</p>
          <p><strong>Designation:</strong> {DESIGNATION_LABELS[emp.designation] || emp.designation}</p>
          <p><strong>Position ID:</strong> {emp.position ? `${emp.position.positionId} (${emp.position.positionName})` : 'Unassigned'}</p>
          <p><strong>Date of Joining:</strong> {emp.dateOfJoining ? new Date(emp.dateOfJoining).toLocaleDateString() : '—'}</p>
          <p><strong>Reporting Type:</strong> <span className="badge info">{emp.reportingType === 'DIRECT_GM' ? 'Direct Reporting to GM' : 'Standard Reporting'}</span></p>
          <p><strong>Reporting Manager:</strong>{' '}
            {emp.reportingTo ? (
              <a href="#mgr" onClick={(e) => { e.preventDefault(); onOpenEmployee(emp.reportingTo._id); }}>
                {emp.reportingTo.name} ({emp.reportingTo.employeeId})
              </a>
            ) : 'None'}
          </p>
          <p><strong>Status:</strong> <span className={`badge ${emp.status}`}>{emp.status}</span></p>
        </section>
      </div>

      {canViewSalary && (
        <section className="panel wide" style={{ marginBottom: 16 }}>
          <div className="actions-row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Salary &amp; Compensation</h2>
            {isAdmin && <button className="sm" onClick={() => openModal('salary')}>Edit Salary</button>}
          </div>
          <div className="stats-grid">
            <article className="stat-card"><span>Monthly Salary</span><strong>{formatINR(emp.monthlySalary)}</strong></article>
            <article className="stat-card"><span>Annual CTC (× 12)</span><strong>{formatINR(emp.annualCTC)}</strong></article>
            <article className="stat-card"><span>Effective Date</span><strong>{emp.salaryEffectiveDate ? new Date(emp.salaryEffectiveDate).toLocaleDateString() : '—'}</strong></article>
            <article className="stat-card"><span>Salary Status</span><strong><span className={`badge ${emp.salaryStatus || 'ACTIVE'}`}>{emp.salaryStatus || 'ACTIVE'}</span></strong></article>
          </div>

          <h3>Salary History</h3>
          {!salaryHistory.length ? (
            <p className="muted">No salary changes recorded yet.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Effective Date</th><th>Prev Monthly</th><th>New Monthly</th><th>Prev CTC</th><th>New CTC</th><th>Reason</th><th>Updated By</th></tr>
                </thead>
                <tbody>
                  {salaryHistory.map((s) => (
                    <tr key={s._id}>
                      <td>{new Date(s.effectiveDate || s.createdAt).toLocaleDateString()}</td>
                      <td>{formatINR(s.previousMonthlySalary)}</td>
                      <td><strong>{formatINR(s.newMonthlySalary)}</strong></td>
                      <td>{formatINR(s.previousAnnualCTC)}</td>
                      <td><strong>{formatINR(s.newAnnualCTC)}</strong></td>
                      <td>{s.reason || '—'}</td>
                      <td>{s.updatedBy?.email || 'System'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="panel wide">
        <h2>Employment Timeline &amp; History</h2>
        {!history.length ? (
          <p className="muted">No history records yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Action</th>
                  <th>Details / Reason</th>
                  <th>Branch</th>
                  <th>Authorized By</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h._id}>
                    <td>{new Date(h.effectiveAt || h.createdAt).toLocaleDateString()}</td>
                    <td><span className="badge info">{h.action}</span></td>
                    <td>
                      {h.reason || '—'}
                      {h.before?.designation && h.after?.designation && h.before.designation !== h.after.designation && (
                        <div className="muted">{h.before.designation} → {h.after.designation}</div>
                      )}
                    </td>
                    <td>{h.branch?.name || '—'}</td>
                    <td>{h.changedBy?.email || 'System'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h2>
              {modal === 'edit' && 'Edit Employee'}
              {modal === 'promote' && 'Promote / Change Designation'}
              {modal === 'transfer' && 'Transfer Branch'}
              {modal === 'manager' && 'Change Reporting Type & Manager'}
              {modal === 'salary' && 'Edit Salary & Compensation'}
              {modal === 'status' && 'Change Employment Status'}
              {modal === 'exit' && 'Process Employee Exit / Release Position'}
            </h2>
            <form onSubmit={submitModal}>
              {modal === 'edit' && (
                <>
                  <label>Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
                  <label>Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></label>
                  <label>Mobile<input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} required /></label>
                  <label>Address<input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
                </>
              )}
              {modal === 'promote' && (
                <>
                  <label>New Designation
                    <select value={form.newDesignation} onChange={(e) => setForm({ ...form, newDesignation: e.target.value })}>
                      {DESIGNATIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                    </select>
                  </label>
                  <label>Assign Vacant Position (Optional)
                    <select value={form.newPositionId} onChange={(e) => setForm({ ...form, newPositionId: e.target.value })}>
                      <option value="">Keep Current</option>
                      {positions.filter((p) => p.vacantCount > 0 && p.status !== 'INACTIVE').map((p) => (
                        <option key={p._id} value={p._id}>{p.positionId} · {p.positionName}</option>
                      ))}
                    </select>
                  </label>
                  <label>Effective Date<input type="date" value={form.effectiveDate} onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })} /></label>
                  <label>Reason<input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Promotion reason" /></label>
                </>
              )}
              {modal === 'transfer' && (
                <>
                  <label>Target Branch
                    <select value={form.newBranchId} onChange={(e) => setForm({ ...form, newBranchId: e.target.value })} required>
                      {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
                    </select>
                  </label>
                  <label>Effective Date<input type="date" value={form.effectiveDate} onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })} /></label>
                  <label>Reason<input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required /></label>
                </>
              )}
              {modal === 'manager' && (
                <>
                  <label>Reporting Type
                    <select
                      value={form.reportingType}
                      onChange={(e) => {
                        const rt = e.target.value;
                        setForm({
                          ...form,
                          reportingType: rt,
                          newManagerId: rt === 'DIRECT_GM' ? (emp.generalManager?._id || '') : '',
                        });
                      }}
                    >
                      <option value="STANDARD">Standard Reporting (Hierarchy)</option>
                      <option value="DIRECT_GM">Direct Reporting to GM</option>
                    </select>
                  </label>
                  <label>New Reporting Manager
                    <select
                      value={form.newManagerId}
                      onChange={(e) => setForm({ ...form, newManagerId: e.target.value })}
                    >
                      <option value="">None (Top Level)</option>
                      {(form.reportingType === 'DIRECT_GM'
                        ? managers.filter((m) => m.designation === 'GENERAL_MANAGER')
                        : managers
                      ).map((m) => (
                        <option key={m._id} value={m._id}>{m.name} ({DESIGNATION_LABELS[m.designation] || m.designation})</option>
                      ))}
                    </select>
                  </label>
                  <label>Reason<input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></label>
                </>
              )}
              {modal === 'salary' && (
                <>
                  <label>Monthly Salary (₹) *
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={form.monthlySalary}
                      onChange={(e) => setForm({ ...form, monthlySalary: e.target.value })}
                      required
                    />
                  </label>
                  <label>Annual CTC (Auto: Monthly × 12)
                    <input value={formatINR((Number(form.monthlySalary) || 0) * 12)} readOnly disabled />
                  </label>
                  <label>Effective Date
                    <input type="date" value={form.salaryEffectiveDate} onChange={(e) => setForm({ ...form, salaryEffectiveDate: e.target.value })} />
                  </label>
                  <label>Salary Status
                    <select value={form.salaryStatus} onChange={(e) => setForm({ ...form, salaryStatus: e.target.value })}>
                      <option value="ACTIVE">Active</option>
                      <option value="INACTIVE">Inactive</option>
                    </select>
                  </label>
                  <label>Reason for Change
                    <input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="e.g. Annual increment" required />
                  </label>
                </>
              )}
              {modal === 'status' && (
                <>
                  <label>Status
                    <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                      <option value="ACTIVE">Active</option>
                      <option value="INACTIVE">Inactive</option>
                      <option value="ON_LEAVE">On Leave</option>
                    </select>
                  </label>
                  <label>Reason<input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></label>
                </>
              )}
              {modal === 'exit' && (
                <>
                  <p className="muted">This marks {emp.name} as exited, preserves their history, and marks their position vacant for replacement.</p>
                  <label>Exit Status
                    <select value={form.exitStatus} onChange={(e) => setForm({ ...form, exitStatus: e.target.value })}>
                      <option value="RESIGNED">Resigned</option>
                      <option value="INACTIVE">Inactive</option>
                      <option value="TERMINATED">Terminated</option>
                    </select>
                  </label>
                  <label>Exit Date<input type="date" value={form.exitDate} onChange={(e) => setForm({ ...form, exitDate: e.target.value })} /></label>
                  <label>Reason<input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required /></label>
                </>
              )}
              <div className="actions-row" style={{ marginTop: 16 }}>
                <button type="submit" className={modal === 'exit' ? 'danger' : ''}>Confirm &amp; Save</button>
                <button type="button" className="secondary" onClick={() => setModal(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
