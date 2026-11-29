import React, { useEffect, useState } from 'react';
import { apiRaw, api, DESIGNATIONS, DESIGNATION_LABELS, formatINR } from '../api';

export default function DirectoryPage({ token, canViewSalary, onNavigate, onOpenEmployee }) {
  const [employees, setEmployees] = useState([]);
  const [branches, setBranches] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [filters, setFilters] = useState({
    search: '',
    branchId: '',
    divisionId: '',
    designation: '',
    departmentId: '',
    status: '',
    joinedFrom: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
    page: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api('/branches', { token }), api('/divisions', { token }), api('/departments', { token })])
      .then(([b, div, d]) => { setBranches(b); setDivisions(div); setDepartments(d); })
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    loadEmployees();
  }, [filters.branchId, filters.divisionId, filters.designation, filters.departmentId, filters.status, filters.joinedFrom, filters.sortBy, filters.sortOrder, filters.page]);

  async function loadEmployees(e) {
    if (e) e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => { if (v) qs.set(k, v); });
      qs.set('limit', '15');
      const res = await apiRaw(`/employees?${qs.toString()}`, { token });
      setEmployees(res.data || []);
      setPagination(res.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Employee Directory</h1>
          <p className="muted">{pagination.total} employee(s) found</p>
        </div>
        <button onClick={() => onNavigate('add-employee')}>+ Add Employee</button>
      </div>

      <section className="panel wide" style={{ marginBottom: 16 }}>
        <form onSubmit={(e) => { setFilters((f) => ({ ...f, page: 1 })); loadEmployees(e); }}>
          <div className="grid-3">
            <label>
              Search (Name, ID, Email, Mobile, Designation)
              <input
                placeholder="e.g. AST-EMP-0001 or name..."
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              />
            </label>
            <label>
              Branch
              <select value={filters.branchId} onChange={(e) => setFilters({ ...filters, branchId: e.target.value, page: 1 })}>
                <option value="">All Branches</option>
                {branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
              </select>
            </label>
            <label>
              Division
              <select value={filters.divisionId} onChange={(e) => setFilters({ ...filters, divisionId: e.target.value, page: 1 })}>
                <option value="">All Divisions</option>
                {divisions.map((d) => <option key={d._id} value={d._id}>{d.divisionName}</option>)}
              </select>
            </label>
            <label>
              Designation
              <select value={filters.designation} onChange={(e) => setFilters({ ...filters, designation: e.target.value, page: 1 })}>
                <option value="">All Designations</option>
                {DESIGNATIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
            </label>
            <label>
              Department
              <select value={filters.departmentId} onChange={(e) => setFilters({ ...filters, departmentId: e.target.value, page: 1 })}>
                <option value="">All Departments</option>
                {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
              </select>
            </label>
            <label>
              Employment Status
              <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}>
                <option value="">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="ON_LEAVE">On Leave</option>
                <option value="RESIGNED">Resigned</option>
                <option value="TERMINATED">Terminated</option>
              </select>
            </label>
            <label>
              Joined From
              <input type="date" value={filters.joinedFrom} onChange={(e) => setFilters({ ...filters, joinedFrom: e.target.value, page: 1 })} />
            </label>
          </div>
          <div className="actions-row" style={{ marginTop: 10 }}>
            <button type="submit">Apply Search</button>
            <button
              type="button"
              className="secondary"
              onClick={() => setFilters({ search: '', branchId: '', designation: '', departmentId: '', status: '', joinedFrom: '', sortBy: 'createdAt', sortOrder: 'desc', page: 1 })}
            >
              Reset
            </button>
            <select
              style={{ width: 'auto', marginTop: 0 }}
              value={`${filters.sortBy}:${filters.sortOrder}`}
              onChange={(e) => {
                const [sortBy, sortOrder] = e.target.value.split(':');
                setFilters({ ...filters, sortBy, sortOrder });
              }}
            >
              <option value="createdAt:desc">Newest First</option>
              <option value="name:asc">Name (A-Z)</option>
              <option value="employeeId:asc">Employee ID (Asc)</option>
              <option value="dateOfJoining:desc">Joining Date (Latest)</option>
            </select>
          </div>
        </form>
      </section>

      {error && <p className="error">{error}</p>}

      <section className="panel wide">
        {loading ? (
          <p className="muted">Loading directory...</p>
        ) : !employees.length ? (
          <p className="muted">No employees match the current filters.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Employee ID</th>
                  <th>Employee Name</th>
                  <th>Designation</th>
                  <th>Branch / Division</th>
                  <th>Reporting Manager</th>
                  {canViewSalary && <th>Annual CTC</th>}
                  <th>Joining Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((emp) => (
                  <tr key={emp._id}>
                    <td><strong>{emp.employeeId}</strong></td>
                    <td>{emp.name}<div className="muted">{emp.email}</div></td>
                    <td>{DESIGNATION_LABELS[emp.designation] || emp.designation}</td>
                    <td>{emp.branch?.name || '—'}{emp.division ? ` · ${emp.division.divisionName}` : ''}</td>
                    <td>
                      {emp.reportingTo?.name || '—'}
                      {emp.reportingType === 'DIRECT_GM' && <div className="badge info" style={{ marginTop: 2 }}>Direct GM</div>}
                    </td>
                    {canViewSalary && <td>{formatINR(emp.annualCTC)}</td>}
                    <td>{emp.dateOfJoining ? new Date(emp.dateOfJoining).toLocaleDateString() : '—'}</td>
                    <td><span className={`badge ${emp.status}`}>{emp.status}</span></td>
                    <td>
                      <div className="actions-row">
                        <button className="sm" onClick={() => onOpenEmployee(emp._id)}>View / Edit</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination.pages > 1 && (
          <div className="actions-row" style={{ marginTop: 14, justifyContent: 'space-between' }}>
            <span className="muted">Page {pagination.page} of {pagination.pages}</span>
            <div className="actions-row">
              <button className="secondary sm" disabled={pagination.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>Previous</button>
              <button className="secondary sm" disabled={pagination.page >= pagination.pages} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}>Next</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
