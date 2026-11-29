import React, { useEffect, useState } from 'react';
import { api, DESIGNATION_LABELS, formatINR } from '../api';

export default function DashboardPage({ token, onNavigate, onOpenEmployee }) {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/dashboard/stats', { token })
      .then(setStats)
      .catch((e) => setError(e.message));
  }, [token]);

  if (error) return <p className="error">{error}</p>;
  if (!stats) return <p className="muted">Loading Employee Management overview...</p>;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Employee Management Dashboard</h1>
          <p className="muted">Overview of employees, branches, designations, and vacant positions</p>
        </div>
        <div className="actions-row">
          <button onClick={() => onNavigate('add-employee')}>+ Add Employee</button>
          <button className="secondary" onClick={() => onNavigate('directory')}>Employee Directory</button>
        </div>
      </div>

      <section className="stats-grid">
        <article className="stat-card"><span>Total Employees</span><strong>{stats.totalEmployees}</strong></article>
        <article className="stat-card"><span>Active Employees</span><strong>{stats.activeEmployees}</strong></article>
        <article className="stat-card"><span>Inactive / Exited</span><strong>{stats.inactiveEmployees}</strong></article>
        <article className="stat-card"><span>Total Branches</span><strong>{stats.totalBranches}</strong></article>
        <article className="stat-card"><span>Total Designations</span><strong>{stats.totalDesignations}</strong></article>
        <article className="stat-card"><span>Vacant Positions</span><strong>{stats.vacantSeats}</strong></article>
      </section>

      <div className="grid-2">
        <section className="panel wide">
          <h2>Recently Added Employees</h2>
          {!stats.recentEmployees?.length ? (
            <p className="muted">No employees added yet. Click &ldquo;+ Add Employee&rdquo; to onboard your first employee.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Name</th>
                    <th>Designation</th>
                    <th>Branch</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentEmployees.map((emp) => (
                    <tr key={emp._id} className="clickable" onClick={() => onOpenEmployee(emp._id)}>
                      <td>{emp.employeeId}</td>
                      <td>{emp.name}</td>
                      <td>{DESIGNATION_LABELS[emp.designation] || emp.designation}</td>
                      <td>{emp.branch?.name || '—'}</td>
                      <td><span className={`badge ${emp.status}`}>{emp.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel wide">
          <h2>Quick Navigation</h2>
          <div style={{ display: 'grid', gap: 10 }}>
            <button className="secondary" style={{ justifyContent: 'space-between' }} onClick={() => onNavigate('directory')}>
              <span>Employee Directory</span><span>→</span>
            </button>
            <button className="secondary" style={{ justifyContent: 'space-between' }} onClick={() => onNavigate('add-employee')}>
              <span>Add New Employee</span><span>→</span>
            </button>
            <button className="secondary" style={{ justifyContent: 'space-between' }} onClick={() => onNavigate('positions')}>
              <span>Position Management</span><span>→</span>
            </button>
            <button className="secondary" style={{ justifyContent: 'space-between' }} onClick={() => onNavigate('hierarchy')}>
              <span>Organizational Hierarchy</span><span>→</span>
            </button>
            <button className="secondary" style={{ justifyContent: 'space-between' }} onClick={() => onNavigate('history')}>
              <span>Employee History &amp; Branches</span><span>→</span>
            </button>
          </div>
        </section>
      </div>

      {stats.salaryStats && (
        <section className="panel wide" style={{ marginTop: 16 }}>
          <h2>Salary &amp; CTC Overview (Active Employees)</h2>
          <div className="stats-grid" style={{ marginTop: 12 }}>
            <article className="stat-card"><span>Total Monthly Salary Expense</span><strong>{formatINR(stats.salaryStats.totalMonthlySalary)}</strong></article>
            <article className="stat-card"><span>Total Annual CTC</span><strong>{formatINR(stats.salaryStats.totalAnnualCTC)}</strong></article>
            {stats.salaryStats.byBranch?.map((b) => (
              <article className="stat-card" key={`br-${b.name}`}><span>Branch CTC · {b.name}</span><strong>{formatINR(b.annualCTC)}</strong></article>
            ))}
            {stats.salaryStats.byDivision?.map((d) => (
              <article className="stat-card" key={`div-${d.name}`}><span>Division CTC · {d.name}</span><strong>{formatINR(d.annualCTC)}</strong></article>
            ))}
          </div>

          {stats.salaryStats.employeeSalaries?.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Employee</th><th>Designation</th><th>Branch / Division</th><th>Monthly Salary</th><th>Annual CTC</th></tr></thead>
                <tbody>
                  {stats.salaryStats.employeeSalaries.map((e) => (
                    <tr key={e._id} className="clickable" onClick={() => onOpenEmployee(e._id)}>
                      <td>{e.name} <span className="muted">({e.employeeId})</span></td>
                      <td>{DESIGNATION_LABELS[e.designation] || e.designation}</td>
                      <td>{e.branch?.name || '—'}{e.division ? ` · ${e.division.divisionName}` : ''}</td>
                      <td>{formatINR(e.monthlySalary)}</td>
                      <td><strong>{formatINR(e.annualCTC)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
