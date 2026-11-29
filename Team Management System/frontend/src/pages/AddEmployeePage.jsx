import React, { useEffect, useState } from 'react';
import { api, DESIGNATIONS, DESIGNATION_LABELS, formatINR } from '../api';

const EMPTY_FORM = {
  name: '',
  email: '',
  mobile: '',
  dateOfJoining: new Date().toISOString().slice(0, 10),
  gender: '',
  photo: '',
  address: '',
  branchId: '',
  generalManagerId: '',
  divisionId: '',
  departmentId: '',
  designation: 'SALES_EXECUTIVE',
  positionId: '',
  autoCreatePosition: true,
  employmentType: 'FULL_TIME',
  status: 'ACTIVE',
  reportingType: 'STANDARD',
  reportingTo: '',
  allowCrossDivision: false,
  monthlySalary: '',
  salaryEffectiveDate: new Date().toISOString().slice(0, 10),
  salaryStatus: 'ACTIVE',
  emergencyContact: '',
  previousExperience: '',
  notes: '',
  documentName: '',
};

export default function AddEmployeePage({ token, userRole, onNavigate, onCreated }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [branches, setBranches] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [positions, setPositions] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    Promise.all([
      api('/branches', { token }),
      api('/divisions?status=ACTIVE', { token }),
      api('/departments', { token }),
      api('/positions', { token }),
      api('/employees?limit=200', { token }),
    ])
      .then(([b, div, d, p, e]) => {
        setBranches(b);
        setDivisions(div);
        setDepartments(d);
        setPositions(p);
        setEmployees(e);
        if (b[0] && !form.branchId) setForm((f) => ({ ...f, branchId: b[0]._id }));
      })
      .catch((err) => setError(err.message));
  }, [token]);

  // Dynamic cascading filters:
  // 1. Branch -> GMs in branch
  const branchGms = employees.filter(
    (e) => e.designation === 'GENERAL_MANAGER' && e.status === 'ACTIVE' && (!form.branchId || String(e.branch?._id || e.branch) === String(form.branchId))
  );

  // 2. GM -> Divisions managed by GM (or all branch divisions if no GM selected)
  const gmDivisions = divisions.filter((d) => {
    const sameBranch = !form.branchId || String(d.branch?._id || d.branch) === String(form.branchId);
    const sameGm = !form.generalManagerId || String(d.generalManager?._id || d.generalManager) === String(form.generalManagerId);
    return sameBranch && sameGm;
  });

  // 3. Division + Designation -> Available Positions
  const filteredPositions = positions.filter((p) => {
    if (p.status === 'INACTIVE' || p.vacantCount <= 0) return false;
    if (form.branchId && String(p.branch?._id || p.branch) !== String(form.branchId)) return false;
    if (form.divisionId && p.division && String(p.division?._id || p.division) !== String(form.divisionId)) return false;
    if (form.designation && p.designation !== form.designation) return false;
    return true;
  });

  // 4. Designation + Division -> Eligible Reporting Managers
  const ALLOWED_MGR = {
    GENERAL_MANAGER: [],
    MANAGER: ['GENERAL_MANAGER'],
    DEPUTY_MANAGER: ['MANAGER'],
    SALES_EXECUTIVE: ['MANAGER'],
    TELECALLER: ['DEPUTY_MANAGER', 'SALES_EXECUTIVE'],
  };
  const eligibleDesignations = ALLOWED_MGR[form.designation] || [];

  const filteredManagers = employees.filter((m) => {
    if (m.status !== 'ACTIVE') return false;
    if (!eligibleDesignations.includes(m.designation)) return false;
    if (form.branchId && String(m.branch?._id || m.branch) !== String(form.branchId)) return false;
    if (m.designation === 'GENERAL_MANAGER') {
      return !form.generalManagerId || String(m._id) === String(form.generalManagerId);
    }
    if (!form.allowCrossDivision && form.divisionId) {
      return String(m.division?._id || m.division) === String(form.divisionId);
    }
    return true;
  });

  async function save(addAnother) {
    setError('');
    setSuccess('');
    if (!form.name.trim() || !form.email.trim() || !form.mobile.trim() || !form.branchId || !form.designation) {
      return setError('Please fill in all required fields: Name, Email, Mobile, Branch, and Designation.');
    }
    setBusy(true);
    try {
      const created = await api('/employees', {
        method: 'POST',
        token,
        body: JSON.stringify({
          ...form,
          generalManagerId: form.generalManagerId || undefined,
          divisionId: form.divisionId || undefined,
          positionId: form.positionId || undefined,
          departmentId: form.departmentId || undefined,
          reportingTo: form.reportingTo || undefined,
        }),
      });
      setSuccess(`Employee created: ${created.name} (${created.employeeId})`);
      if (addAnother) {
        setForm({ ...EMPTY_FORM, branchId: form.branchId, generalManagerId: form.generalManagerId, divisionId: form.divisionId });
      } else {
        onCreated(created._id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Add New Employee</h1>
          <p className="muted">Employee ID (AST-EMP-XXXX) is generated automatically on save</p>
        </div>
        <button className="secondary" onClick={() => onNavigate('directory')}>Cancel</button>
      </div>

      {error && <p className="error">{error}</p>}
      {success && <p className="success">{success}</p>}

      <form onSubmit={(e) => { e.preventDefault(); save(false); }} className="panel wide">
        <h3>1. Employee Information</h3>
        <div className="grid-3">
          <label>Employee Name *<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
          <label>Email Address *<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></label>
          <label>Mobile Number *<input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} required /></label>
          <label>Date of Joining *<input type="date" value={form.dateOfJoining} onChange={(e) => setForm({ ...form, dateOfJoining: e.target.value })} required /></label>
          <label>Gender
            <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="">Select</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </select>
          </label>
          <label>Photo URL<input placeholder="https://..." value={form.photo} onChange={(e) => setForm({ ...form, photo: e.target.value })} /></label>
        </div>
        <label>Address<input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>

        <h3 style={{ marginTop: 22 }}>2. Employment &amp; Division Assignment</h3>
        <div className="grid-3">
          <label>Branch *
            <select
              value={form.branchId}
              onChange={(e) => setForm({ ...form, branchId: e.target.value, generalManagerId: '', divisionId: '', positionId: '', reportingTo: '' })}
              required
            >
              <option value="">Select Branch</option>
              {branches.map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
            </select>
          </label>
          <label>General Manager
            <select
              value={form.generalManagerId}
              onChange={(e) => setForm({ ...form, generalManagerId: e.target.value, divisionId: '', positionId: '', reportingTo: '' })}
            >
              <option value="">Select General Manager</option>
              {branchGms.map((g) => <option key={g._id} value={g._id}>{g.name} ({g.employeeId})</option>)}
            </select>
          </label>
          <label>Division
            <select
              value={form.divisionId}
              onChange={(e) => setForm({ ...form, divisionId: e.target.value, positionId: '', reportingTo: '' })}
            >
              <option value="">Select Division</option>
              {gmDivisions.map((d) => <option key={d._id} value={d._id}>{d.divisionName} ({d.divisionCode})</option>)}
            </select>
          </label>
          <label>Designation *
            <select value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value, positionId: '', reportingTo: '' })} required>
              {DESIGNATIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
          </label>
          <label>Position ID (Filtered by Division &amp; Designation)
            <select value={form.positionId} onChange={(e) => setForm({ ...form, positionId: e.target.value })}>
              <option value="">Auto-generate Position ID</option>
              {filteredPositions.map((p) => (
                <option key={p._id} value={p._id}>{p.positionId} · {p.positionName} ({p.vacantCount} vacant)</option>
              ))}
            </select>
          </label>
          <label>Reporting Type *
            <select
              value={form.reportingType}
              onChange={(e) => {
                const rt = e.target.value;
                setForm({
                  ...form,
                  reportingType: rt,
                  reportingTo: rt === 'DIRECT_GM' ? form.generalManagerId : '',
                });
              }}
            >
              <option value="STANDARD">Standard Reporting (Hierarchy)</option>
              <option value="DIRECT_GM">Direct Reporting to GM</option>
            </select>
          </label>
          <label>Reporting Manager
            <select
              value={form.reportingType === 'DIRECT_GM' ? form.generalManagerId : form.reportingTo}
              onChange={(e) => setForm({ ...form, reportingTo: e.target.value })}
              disabled={form.designation === 'GENERAL_MANAGER' || form.reportingType === 'DIRECT_GM'}
            >
              <option value="">
                {form.designation === 'GENERAL_MANAGER'
                  ? 'Reports to Company Admin'
                  : form.reportingType === 'DIRECT_GM'
                    ? 'Auto-assigned to Selected GM'
                    : 'Select Reporting Manager'}
              </option>
              {form.reportingType === 'DIRECT_GM'
                ? branchGms.map((g) => <option key={g._id} value={g._id}>{g.name} (General Manager)</option>)
                : filteredManagers.map((m) => (
                    <option key={m._id} value={m._id}>{m.name} ({DESIGNATION_LABELS[m.designation] || m.designation})</option>
                  ))}
            </select>
          </label>
          <label>Department
            <select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
              <option value="">Select Department</option>
              {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
            </select>
          </label>
          <label>Employment Type
            <select value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value })}>
              <option value="FULL_TIME">Full-time</option>
              <option value="PART_TIME">Part-time</option>
              <option value="CONTRACT">Contract</option>
            </select>
          </label>
          <label>Employment Status
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
              <option value="ON_LEAVE">On Leave</option>
            </select>
          </label>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <input
            type="checkbox"
            style={{ width: 'auto', margin: 0 }}
            checked={form.allowCrossDivision}
            onChange={(e) => setForm({ ...form, allowCrossDivision: e.target.checked })}
          />
          <span>Allow cross-division reporting manager</span>
        </label>

        {userRole === 'ADMIN' && (
          <>
            <h3 style={{ marginTop: 22 }}>3. Salary &amp; Compensation (INR)</h3>
            <div className="grid-3">
              <label>Monthly Salary (₹)
                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="e.g. 20000"
                  value={form.monthlySalary}
                  onChange={(e) => setForm({ ...form, monthlySalary: e.target.value })}
                />
              </label>
              <label>Annual CTC (Auto: Monthly × 12)
                <input
                  value={formatINR((Number(form.monthlySalary) || 0) * 12)}
                  readOnly
                  disabled
                />
              </label>
              <label>Salary Effective Date
                <input
                  type="date"
                  value={form.salaryEffectiveDate}
                  onChange={(e) => setForm({ ...form, salaryEffectiveDate: e.target.value })}
                />
              </label>
              <label>Salary Status
                <select value={form.salaryStatus} onChange={(e) => setForm({ ...form, salaryStatus: e.target.value })}>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </label>
            </div>
          </>
        )}

        <h3 style={{ marginTop: 22 }}>{userRole === 'ADMIN' ? '4.' : '3.'} Additional Information (Optional)</h3>
        <div className="grid-3">
          <label>Emergency Contact<input value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} /></label>
          <label>Previous Experience<input value={form.previousExperience} onChange={(e) => setForm({ ...form, previousExperience: e.target.value })} /></label>
          <label>Document / Resume Reference<input placeholder="Filename or URL" value={form.documentName} onChange={(e) => setForm({ ...form, documentName: e.target.value })} /></label>
        </div>
        <label>Notes<textarea rows="2" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>

        <div className="actions-row" style={{ marginTop: 18 }}>
          <button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save Employee'}</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => save(true)}>Save &amp; Add Another</button>
          <button type="button" className="secondary" onClick={() => setForm(EMPTY_FORM)}>Reset Form</button>
          <button type="button" className="secondary" onClick={() => onNavigate('directory')}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
