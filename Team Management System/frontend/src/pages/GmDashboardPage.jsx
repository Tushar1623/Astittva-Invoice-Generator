import React, { useEffect, useState } from 'react';
import { api, DESIGNATION_LABELS } from '../api';

export default function GmDashboardPage({ token, onOpenEmployee }) {
  const [data, setData] = useState(null);
  const [selectedGmId, setSelectedGmId] = useState('');
  const [activeDivId, setActiveDivId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const qs = selectedGmId ? `?generalManagerId=${selectedGmId}` : '';
    api(`/divisions/gm/dashboard${qs}`, { token })
      .then((res) => {
        setData(res);
        if (res.divisions?.length && !res.divisions.some((d) => d._id === activeDivId)) {
          setActiveDivId(res.divisions[0]._id);
        }
      })
      .catch((err) => setError(err.message));
  }, [selectedGmId, token]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading GM Dashboard...</p>;

  const activeDivision = data.divisions.find((d) => d._id === activeDivId) || data.divisions[0];

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>General Manager Dashboard</h1>
          <p className="muted">
            {data.selectedGm
              ? `${data.selectedGm.name} (${data.selectedGm.employeeId}) · ${data.selectedGm.branch?.name || ''}`
              : 'No General Manager found yet — add a General Manager employee to view GM division metrics'}
          </p>
        </div>
        {data.gms?.length > 0 && (
          <select
            style={{ width: 'auto', marginTop: 0 }}
            value={data.selectedGm?._id || ''}
            onChange={(e) => { setSelectedGmId(e.target.value); setActiveDivId(''); }}
          >
            {data.gms.map((gm) => (
              <option key={gm._id} value={gm._id}>{gm.name} ({gm.branch?.name || ''})</option>
            ))}
          </select>
        )}
      </div>

      <section className="stats-grid">
        <article className="stat-card"><span>Total Employees Under GM</span><strong>{data.summary.totalEmployees}</strong></article>
        <article className="stat-card"><span>Active Employees</span><strong>{data.summary.activeEmployees}</strong></article>
        <article className="stat-card"><span>Inactive Employees</span><strong>{data.summary.inactiveEmployees}</strong></article>
        <article className="stat-card"><span>Vacant Positions</span><strong>{data.summary.vacantPositions}</strong></article>
        {data.divisions.map((div) => (
          <article className="stat-card" key={div._id}>
            <span>{div.divisionName}</span>
            <strong>{div.totalEmployees}</strong>
          </article>
        ))}
      </section>

      <section className="panel wide">
        <div className="actions-row" style={{ marginBottom: 16 }}>
          <h2 style={{ margin: 0 }}>Division Teams</h2>
          {data.divisions.map((div) => (
            <button
              key={div._id}
              className={activeDivision?._id === div._id ? 'sm' : 'secondary sm'}
              onClick={() => setActiveDivId(div._id)}
            >
              {div.divisionName} ({div.totalEmployees})
            </button>
          ))}
        </div>

        {!activeDivision ? (
          <p className="muted">No divisions assigned to this General Manager yet. Assign divisions in Division Management.</p>
        ) : !activeDivision.employees?.length ? (
          <p className="muted">No employees in {activeDivision.divisionName} yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Employee ID</th><th>Name</th><th>Designation</th><th>Reporting Manager</th><th>Status</th></tr>
              </thead>
              <tbody>
                {activeDivision.employees.map((emp) => (
                  <tr key={emp._id} className="clickable" onClick={() => onOpenEmployee(emp._id)}>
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
      </section>
    </div>
  );
}
