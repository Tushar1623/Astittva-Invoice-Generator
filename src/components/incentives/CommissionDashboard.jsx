import React, { useState, useEffect } from 'react';
import {
  Award,
  TrendingUp,
  Users,
  CheckCircle2,
  AlertCircle,
  Calendar,
  FileText,
  Search,
  RefreshCw,
  Percent,
  Star,
  Eye,
  Plus,
  X,
  ExternalLink,
  ChevronRight,
  UserCheck,
  Briefcase,
  Download
} from 'lucide-react';
import { api } from '../../services/api';

export default function CommissionDashboard({
  onNavigateToInvoice = null,
  onCreateInvoice = null,
  onShowToast = null
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);

  // Filters
  const [cycle, setCycle] = useState('all');
  const [year, setYear] = useState(2026);
  const [searchQuery, setSearchQuery] = useState('');
  const [designationFilter, setDesignationFilter] = useState('ALL');

  // Selected Employee for Detailed Drill-Down Modal
  const [selectedEmployee, setSelectedEmployee] = useState(null);

  // Quick Assign Modal state
  const [assigningInvoice, setAssigningInvoice] = useState(null);
  const [assignTargetEmpId, setAssignTargetEmpId] = useState('');
  const [isSubmittingAssign, setIsSubmittingAssign] = useState(false);

  const fetchCommissions = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getCommissions({ cycle, year });
      if (res.success) {
        setData(res);
        // If an employee modal was open, refresh their data too
        if (selectedEmployee) {
          const updated = res.employees.find(e => e.employeeId === selectedEmployee.employeeId);
          if (updated) setSelectedEmployee(updated);
        }
      } else {
        setError(res.error || 'Failed to fetch commissions');
      }
    } catch (err) {
      setError(err.message || 'Error connecting to commission engine');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCommissions();
  }, [cycle, year]);

  const handleQuickAssign = async () => {
    if (!assigningInvoice || !assignTargetEmpId) return;
    setIsSubmittingAssign(true);
    try {
      const emp = data.employees.find(e => e.employeeId === assignTargetEmpId);
      if (!emp) throw new Error('Selected employee not found');

      // Fetch the existing invoice details to avoid overwriting
      const invRes = await api.getInvoice(assigningInvoice._id);
      const invoiceData = invRes.invoice || assigningInvoice;

      await api.updateInvoice(assigningInvoice._id, {
        ...invoiceData,
        teamEmployeeId: emp.employeeId,
        teamEmployeeName: emp.name
      });

      if (onShowToast) {
        onShowToast(`Invoice ${assigningInvoice.invoiceNumber} successfully attributed to ${emp.name}!`);
      }
      setAssigningInvoice(null);
      setAssignTargetEmpId('');
      await fetchCommissions();
    } catch (err) {
      if (onShowToast) {
        onShowToast(`Error assigning invoice: ${err.message}`, 'error');
      }
    } finally {
      setIsSubmittingAssign(false);
    }
  };

  const handleExportCSV = () => {
    if (!filteredEmployees || filteredEmployees.length === 0) return;
    const headers = ['Employee ID', 'Name', 'Designation', 'Division', 'Half-Yearly CTC', 'Deals Count', 'Revenue Generated', 'CTC Multiple', 'Active Slab', 'Commission Payable'];
    const rows = filteredEmployees.map(emp => [
      `"${emp.employeeId || ''}"`,
      `"${(emp.name || '').replace(/"/g, '""')}"`,
      `"${(emp.designation || '').replace(/_/g, ' ')}"`,
      `"${(emp.divisionName || '').replace(/"/g, '""')}"`,
      emp.halfYearlyCtc || 0,
      emp.dealCount || (emp.invoices ? emp.invoices.length : 0),
      emp.totalRevenue || 0,
      (emp.ctcMultiple || 0).toFixed(2),
      `"${emp.slabBadge || ''}"`,
      emp.commission || 0
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `astittva_commission_report_${cycle.replace(/\s+/g, '_')}_${year}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (onShowToast) onShowToast('Commission report CSV exported successfully!');
  };

  const getFilterCount = (filterValue) => {
    const list = data?.employees || [];
    if (filterValue === 'ALL') return list.length;
    if (filterValue === 'SALES_MANAGER') return list.filter(e => ['MANAGER', 'DEPUTY_MANAGER', 'SALES_MANAGER'].includes(e.designation)).length;
    return list.filter(e => e.designation === filterValue).length;
  };

  // Filter employees
  const filteredEmployees = (data?.employees || []).filter(emp => {
    const matchesSearch =
      emp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      emp.employeeId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (emp.divisionName && emp.divisionName.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesDesignation =
      designationFilter === 'ALL' ||
      emp.designation === designationFilter ||
      (designationFilter === 'SALES_MANAGER' && ['MANAGER', 'DEPUTY_MANAGER', 'SALES_MANAGER'].includes(emp.designation));

    return matchesSearch && matchesDesignation;
  });

  // Calculate designation totals for visual distribution
  const roleBreakdown = {
    SALES_EXECUTIVE: (data?.employees || [])
      .filter(e => e.designation === 'SALES_EXECUTIVE')
      .reduce((sum, e) => sum + e.commission, 0),
    TELECALLER: (data?.employees || [])
      .filter(e => e.designation === 'TELECALLER')
      .reduce((sum, e) => sum + e.commission, 0),
    MANAGER: (data?.employees || [])
      .filter(e => ['MANAGER', 'DEPUTY_MANAGER', 'SALES_MANAGER'].includes(e.designation))
      .reduce((sum, e) => sum + e.commission, 0),
    GENERAL_MANAGER: (data?.employees || [])
      .filter(e => e.designation === 'GENERAL_MANAGER')
      .reduce((sum, e) => sum + e.commission, 0)
  };

  const totalCommissions = data?.summary?.totalCommissionsPayable || 0;

  return (
    <div className="commission-dashboard-container" style={{ padding: '1.25rem', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Top Banner / Header */}
      <div style={{
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        borderRadius: '16px',
        padding: '1.75rem 2rem',
        color: '#ffffff',
        boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.4)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        marginBottom: '1.5rem',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '1.25rem'
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <span style={{
              background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
              padding: '6px 12px',
              borderRadius: '8px',
              fontSize: '0.78rem',
              fontWeight: 800,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              color: '#0f172a'
            }}>
              Astittva Incentive Policy
            </span>
            <span style={{
              background: 'rgba(34, 197, 94, 0.2)',
              border: '1px solid rgba(34, 197, 94, 0.4)',
              color: '#4ade80',
              padding: '4px 10px',
              borderRadius: '999px',
              fontSize: '0.75rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#4ade80' }}></span>
              Live MongoDB Atlas Sync
            </span>
          </div>

          <h1 style={{
            fontSize: '1.85rem',
            fontWeight: 800,
            marginTop: '0.5rem',
            marginBottom: '0.25rem',
            letterSpacing: '-0.02em',
            background: 'linear-gradient(135deg, #ffffff 0%, #cbd5e1 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent'
          }}>
            Commission &amp; CTC Analytics Dashboard
          </h1>
          <p style={{ color: '#94a3b8', fontSize: '0.92rem', maxWidth: '680px', margin: 0 }}>
            Dynamic CTC Multiple tracking and commission engine. Real estate brokerage revenue from Tax Invoices is automatically linked to each team member's salary slabs.
          </p>
        </div>

        {/* Filter Controls */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          flexWrap: 'wrap',
          background: 'rgba(30, 41, 59, 0.7)',
          padding: '0.75rem 1rem',
          borderRadius: '12px',
          border: '1px solid rgba(255, 255, 255, 0.08)'
        }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.25rem' }}>
              Incentive Cycle
            </label>
            <select
              value={cycle}
              onChange={(e) => setCycle(e.target.value)}
              style={{
                background: '#0f172a',
                color: '#ffffff',
                border: '1px solid #334155',
                borderRadius: '8px',
                padding: '0.45rem 0.75rem',
                fontSize: '0.86rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              <option value="all">All Invoices (Lifetime)</option>
              <option value="Cycle 2">Cycle 2: Oct 2026 – Mar 2027 (Active)</option>
              <option value="Cycle 1">Cycle 1: Apr 2026 – Sep 2026</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.25rem' }}>
              Year
            </label>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              style={{
                background: '#0f172a',
                color: '#ffffff',
                border: '1px solid #334155',
                borderRadius: '8px',
                padding: '0.45rem 0.75rem',
                fontSize: '0.86rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              <option value={2026}>2026</option>
              <option value={2027}>2027</option>
            </select>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignSelf: 'flex-end' }}>
            <button
              onClick={fetchCommissions}
              disabled={loading}
              title="Refresh Data"
              style={{
                background: '#334155',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '0.55rem 0.85rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontWeight: 600,
                fontSize: '0.85rem'
              }}
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>

            {onCreateInvoice && (
              <button
                onClick={onCreateInvoice}
                style={{
                  background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                  color: '#0f172a',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.55rem 0.95rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontWeight: 800,
                  fontSize: '0.85rem'
                }}
              >
                <Plus size={16} />
                <span>Create Invoice</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Unassigned Invoices Warning Banner (if any) */}
      {data?.unassignedInvoices && data.unassignedInvoices.length > 0 && (
        <div style={{
          background: 'linear-gradient(135deg, #fef3c7 0%, #fef9c3 100%)',
          border: '1.5px solid #f59e0b',
          borderRadius: '12px',
          padding: '1rem 1.25rem',
          marginBottom: '1.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '9px',
              background: '#d97706',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}>
              <AlertCircle size={20} />
            </div>
            <div>
              <div style={{ fontWeight: 800, color: '#92400e', fontSize: '0.96rem' }}>
                {data.unassignedInvoices.length} Invoice{data.unassignedInvoices.length > 1 ? 's' : ''} Pending Team Attribution
              </div>
              <div style={{ fontSize: '0.84rem', color: '#b45309', marginTop: '0.15rem' }}>
                Total Taxable Brokerage: ₹{data.unassignedInvoices.reduce((s, i) => s + i.taxableAmount, 0).toLocaleString('en-IN')} is uncredited. Link them to team members to calculate full CTC multiple commissions.
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {data.unassignedInvoices.slice(0, 3).map(inv => (
              <button
                key={inv._id}
                onClick={() => {
                  setAssigningInvoice(inv);
                  setAssignTargetEmpId('');
                }}
                style={{
                  background: '#ffffff',
                  border: '1.5px solid #d97706',
                  color: '#92400e',
                  borderRadius: '7px',
                  padding: '5px 10px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <span>+ Assign {inv.invoiceNumber}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* KPI Cards Grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
        gap: '1.25rem',
        marginBottom: '1.75rem'
      }}>
        {/* KPI 1: Invoiced Brokerage Revenue */}
        <div style={{
          background: '#ffffff',
          borderRadius: '14px',
          padding: '1.35rem 1.5rem',
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
              Brokerage Revenue
            </span>
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              background: '#f0fdf4',
              color: '#16a34a',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <TrendingUp size={20} />
            </div>
          </div>
          <div style={{ marginTop: '0.75rem' }}>
            <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#0f172a', fontFamily: 'JetBrains Mono, monospace' }}>
              ₹{Number(data?.summary?.totalCompanyRevenue || 0).toLocaleString('en-IN')}
            </div>
            <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '0.25rem' }}>
              From <b>{data?.summary?.totalInvoices || 0}</b> active invoice{data?.summary?.totalInvoices !== 1 ? 's' : ''}
              {data?.summary?.totalCompanyCv > 0 && ` · Deal CV: ₹${(Number(data.summary.totalCompanyCv) / 100000).toFixed(1)}L`}
            </div>
          </div>
        </div>

        {/* KPI 2: Total Commissions Payable */}
        <div style={{
          background: '#ffffff',
          borderRadius: '14px',
          padding: '1.35rem 1.5rem',
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
              Commissions Payable
            </span>
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              background: '#fef3c7',
              color: '#d97706',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Award size={20} />
            </div>
          </div>
          <div style={{ marginTop: '0.75rem' }}>
            <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#15803d', fontFamily: 'JetBrains Mono, monospace' }}>
              ₹{totalCommissions.toLocaleString('en-IN')}
            </div>
            <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '0.25rem' }}>
              Calculated on Policy Slabs &amp; CTC Multiples
            </div>
          </div>
        </div>

        {/* KPI 3: Active Sales Force */}
        <div style={{
          background: '#ffffff',
          borderRadius: '14px',
          padding: '1.35rem 1.5rem',
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
              Team Members
            </span>
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              background: '#eff6ff',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Users size={20} />
            </div>
          </div>
          <div style={{ marginTop: '0.75rem' }}>
            <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#0f172a' }}>
              {data?.employees?.length || 0}
            </div>
            <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '0.25rem' }}>
              Across North &amp; South Divisions
            </div>
          </div>
        </div>

        {/* KPI 4: Top Performer */}
        <div style={{
          background: 'linear-gradient(135deg, #fefce8 0%, #fef3c7 100%)',
          borderRadius: '14px',
          padding: '1.35rem 1.5rem',
          border: '1.5px solid #f59e0b',
          boxShadow: '0 4px 12px rgba(245, 158, 11, 0.15)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#92400e', textTransform: 'uppercase' }}>
              ★ Top Performer
            </span>
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              background: '#d97706',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Star size={20} />
            </div>
          </div>
          <div style={{ marginTop: '0.75rem' }}>
            {data?.summary?.topPerformer ? (
              <>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#78350f' }}>
                  {data.summary.topPerformer.name}
                </div>
                <div style={{ fontSize: '0.84rem', color: '#92400e', marginTop: '0.2rem', fontWeight: 600 }}>
                  Earned: <b style={{ color: '#15803d' }}>₹{data.summary.topPerformer.commission.toLocaleString('en-IN')}</b>
                  {' '}({data.summary.topPerformer.designation?.replace('_', ' ')})
                </div>
              </>
            ) : (
              <>
                <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#92400e' }}>
                  No Attributions Yet
                </div>
                <div style={{ fontSize: '0.82rem', color: '#b45309', marginTop: '0.2rem' }}>
                  Assign invoices to see top earner
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* CHARTS SECTION */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))',
        gap: '1.5rem',
        marginBottom: '1.75rem'
      }}>
        {/* CHART 1: Sales Executive CTC Multiple & Milestone Tracker */}
        <div style={{
          background: '#ffffff',
          borderRadius: '16px',
          padding: '1.5rem',
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
            <div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                Sales Executive CTC Multiples &amp; Milestones
              </h2>
              <p style={{ fontSize: '0.82rem', color: '#64748b', margin: '0.2rem 0 0 0' }}>
                Revenue generated vs. Half-Yearly CTC (Thresholds: 3× @ 5%, 6× @ 10%, 9× @ 12%, 15× @ 15%, &gt;15× @ 18%)
              </p>
            </div>
            <span style={{
              background: '#f1f5f9',
              padding: '4px 10px',
              borderRadius: '999px',
              fontSize: '0.74rem',
              fontWeight: 700,
              color: '#475569'
            }}>
              Marginal Slabs
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
            {(data?.employees || [])
              .filter(e => e.designation === 'SALES_EXECUTIVE')
              .map(emp => {
                // Max milestone for visual bar is 15x
                const mult = emp.ctcMultiple || 0;
                const percentageOf15x = Math.min(100, Math.round((mult / 15) * 100));

                let barColor = '#94a3b8'; // under 3x
                if (mult >= 15) barColor = '#d97706'; // gold >15x
                else if (mult >= 9) barColor = '#9333ea'; // purple 9-15x
                else if (mult >= 6) barColor = '#2563eb'; // blue 6-9x
                else if (mult >= 3) barColor = '#16a34a'; // green 3-6x

                return (
                  <div key={emp.employeeId} style={{ background: '#f8fafc', padding: '0.85rem 1rem', borderRadius: '10px', border: '1px solid #f1f5f9' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.92rem' }}>{emp.name}</span>
                        <span style={{ fontSize: '0.72rem', background: '#e2e8f0', color: '#475569', padding: '2px 6px', borderRadius: '4px', fontWeight: 700 }}>
                          {emp.employeeId}
                        </span>
                        {emp.divisionName && (
                          <span style={{ fontSize: '0.72rem', color: '#64748b' }}>• {emp.divisionName}</span>
                        )}
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <span style={{
                          fontWeight: 800,
                          fontSize: '0.94rem',
                          color: mult >= 3 ? '#15803d' : '#64748b',
                          fontFamily: 'JetBrains Mono, monospace'
                        }}>
                          {mult.toFixed(2)}× CTC
                        </span>
                        <span style={{ fontSize: '0.78rem', color: '#64748b', marginLeft: '0.5rem' }}>
                          (₹{emp.totalRevenue.toLocaleString('en-IN')})
                        </span>
                      </div>
                    </div>

                    {/* Progress Bar Container with Milestone Ticks */}
                    <div style={{ position: 'relative', height: '14px', background: '#e2e8f0', borderRadius: '7px', overflow: 'hidden' }}>
                      {/* Milestone Tick Lines: 3x (20%), 6x (40%), 9x (60%) */}
                      <div style={{ position: 'absolute', left: '20%', top: 0, bottom: 0, width: '2px', background: 'rgba(255, 255, 255, 0.7)', zIndex: 2 }} title="3× CTC Milestone"></div>
                      <div style={{ position: 'absolute', left: '40%', top: 0, bottom: 0, width: '2px', background: 'rgba(255, 255, 255, 0.7)', zIndex: 2 }} title="6× CTC Milestone"></div>
                      <div style={{ position: 'absolute', left: '60%', top: 0, bottom: 0, width: '2px', background: 'rgba(255, 255, 255, 0.7)', zIndex: 2 }} title="9× CTC Milestone"></div>

                      {/* Filled Bar */}
                      <div style={{
                        width: `${Math.max(percentageOf15x, mult > 0 ? 5 : 0)}%`,
                        height: '100%',
                        background: barColor,
                        borderRadius: '7px',
                        transition: 'width 0.5s ease'
                      }}></div>
                    </div>

                    {/* Sub-label and commission */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.35rem', fontSize: '0.76rem' }}>
                      <span style={{ color: '#64748b' }}>
                        Half-Yearly CTC: ₹{emp.halfYearlyCtc.toLocaleString('en-IN')} · Active Slab: <b>{emp.slabBadge}</b>
                      </span>
                      <span style={{ fontWeight: 800, color: '#15803d' }}>
                        Commission: ₹{emp.commission.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>

        {/* CHART 2: Commission Payout Distribution by Designation */}
        <div style={{
          background: '#ffffff',
          borderRadius: '16px',
          padding: '1.5rem',
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between'
        }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                  Commission Payout Distribution
                </h2>
                <p style={{ fontSize: '0.82rem', color: '#64748b', margin: '0.2rem 0 0 0' }}>
                  Commission generated by role designation under official Astittva policy
                </p>
              </div>
              <span style={{
                background: '#fef3c7',
                color: '#92400e',
                padding: '4px 10px',
                borderRadius: '999px',
                fontSize: '0.74rem',
                fontWeight: 800
              }}>
                Total: ₹{totalCommissions.toLocaleString('en-IN')}
              </span>
            </div>

            {/* Payout Breakdown Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.85rem', marginBottom: '1.5rem' }}>
              {/* Sales Executives */}
              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px', padding: '1rem' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#166534', textTransform: 'uppercase' }}>
                  Sales Executives
                </div>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#15803d', fontFamily: 'JetBrains Mono', marginTop: '0.25rem' }}>
                  ₹{roleBreakdown.SALES_EXECUTIVE.toLocaleString('en-IN')}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#166534', marginTop: '0.2rem' }}>
                  {totalCommissions > 0 ? `${Math.round((roleBreakdown.SALES_EXECUTIVE / totalCommissions) * 100)}% of total` : 'Marginal CTC slabs'}
                </div>
              </div>

              {/* Telecallers */}
              <div style={{ background: '#fefce8', border: '1px solid #fef08a', borderRadius: '10px', padding: '1rem' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#854d0e', textTransform: 'uppercase' }}>
                  Telecallers
                </div>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#a16207', fontFamily: 'JetBrains Mono', marginTop: '0.25rem' }}>
                  ₹{roleBreakdown.TELECALLER.toLocaleString('en-IN')}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#854d0e', marginTop: '0.2rem' }}>
                  {totalCommissions > 0 ? `${Math.round((roleBreakdown.TELECALLER / totalCommissions) * 100)}% of total` : 'Deal-count slabs'}
                </div>
              </div>

              {/* Sales Managers */}
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '1rem' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#1e40af', textTransform: 'uppercase' }}>
                  Sales Managers
                </div>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#2563eb', fontFamily: 'JetBrains Mono', marginTop: '0.25rem' }}>
                  ₹{roleBreakdown.MANAGER.toLocaleString('en-IN')}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#1e40af', marginTop: '0.2rem' }}>
                  Own sales + 5% team override
                </div>
              </div>

              {/* General Managers */}
              <div style={{ background: '#faf5ff', border: '1px solid #e9d5ff', borderRadius: '10px', padding: '1rem' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#6b21a8', textTransform: 'uppercase' }}>
                  General Managers
                </div>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#7c3aed', fontFamily: 'JetBrains Mono', marginTop: '0.25rem' }}>
                  ₹{roleBreakdown.GENERAL_MANAGER.toLocaleString('en-IN')}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#6b21a8', marginTop: '0.2rem' }}>
                  3% division override after 2× salaries
                </div>
              </div>
            </div>

            {/* Official Policy Reminder Pill */}
            <div style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              padding: '0.85rem 1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem'
            }}>
              <CheckCircle2 size={18} color="#16a34a" />
              <span style={{ fontSize: '0.82rem', color: '#475569' }}>
                Payout Schedule: Processed within 30 days after half-yearly cycle completion upon Finance revenue verification (20% client payment threshold).
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION: EMPLOYEE COMMISSION ROSTER TABLE */}
      <div style={{
        background: '#ffffff',
        borderRadius: '16px',
        border: '1px solid #e2e8f0',
        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
        overflow: 'hidden'
      }}>
        {/* Table Search & Filter Toolbar */}
        <div style={{
          padding: '1.25rem 1.5rem',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          <div>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
              Employee Performance &amp; Commission Roster
            </h2>
            <p style={{ fontSize: '0.82rem', color: '#64748b', margin: '0.2rem 0 0 0' }}>
              Showing {filteredEmployees.length} of {data?.employees?.length || 0} employees
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {/* Search Box */}
            <div style={{ position: 'relative' }}>
              <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              <input
                type="text"
                placeholder="Search employee, ID, division..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  padding: '0.45rem 0.75rem 0.45rem 2rem',
                  fontSize: '0.86rem',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  width: '240px'
                }}
              />
            </div>

            {/* Designation Filter Buttons */}
            <div style={{ display: 'flex', gap: '4px', background: '#f1f5f9', padding: '3px', borderRadius: '8px' }}>
              {[
                { label: 'All', value: 'ALL' },
                { label: 'Sales Execs', value: 'SALES_EXECUTIVE' },
                { label: 'Telecallers', value: 'TELECALLER' },
                { label: 'Managers', value: 'SALES_MANAGER' },
                { label: 'GMs', value: 'GENERAL_MANAGER' }
              ].map(f => {
                const count = getFilterCount(f.value);
                const isActive = designationFilter === f.value;
                return (
                  <button
                    key={f.value}
                    onClick={() => setDesignationFilter(f.value)}
                    style={{
                      border: 'none',
                      padding: '5px 10px',
                      borderRadius: '6px',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      background: isActive ? '#0f172a' : 'transparent',
                      color: isActive ? '#ffffff' : '#64748b',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span>{f.label}</span>
                    <span style={{
                      fontSize: '0.7rem',
                      padding: '1px 5px',
                      borderRadius: '999px',
                      background: isActive ? 'rgba(255, 255, 255, 0.2)' : '#e2e8f0',
                      color: isActive ? '#ffffff' : '#475569',
                      fontWeight: 700
                    }}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* CSV Export Button */}
            <button
              onClick={handleExportCSV}
              title="Export filtered records to CSV spreadsheet"
              className="btn btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                fontSize: '0.82rem',
                padding: '0.45rem 0.85rem',
                fontWeight: 700
              }}
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Table Content */}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1.5px solid #e2e8f0', color: '#475569', fontSize: '0.76rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                <th style={{ padding: '0.85rem 1.25rem' }}>Employee</th>
                <th style={{ padding: '0.85rem 1rem' }}>Designation</th>
                <th style={{ padding: '0.85rem 1rem' }}>Half-Yearly CTC</th>
                <th style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>Deals</th>
                <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Revenue Generated</th>
                <th style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>CTC Multiple</th>
                <th style={{ padding: '0.85rem 1rem' }}>Active Slab</th>
                <th style={{ padding: '0.85rem 1.25rem', textAlign: 'right' }}>Commission</th>
                <th style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredEmployees.map((emp, idx) => (
                <tr
                  key={emp.employeeId}
                  style={{
                    borderBottom: '1px solid #f1f5f9',
                    background: idx % 2 === 0 ? '#ffffff' : '#fafafa',
                    transition: 'background 0.15s ease'
                  }}
                >
                  {/* Column 1: Employee info */}
                  <td style={{ padding: '0.85rem 1.25rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <div style={{
                        width: '34px',
                        height: '34px',
                        borderRadius: '50%',
                        background: emp.commission > 0 ? '#15803d' : '#64748b',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: '0.82rem'
                      }}>
                        {emp.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                      </div>
                      <div>
                        <div style={{ fontWeight: 800, color: '#0f172a' }}>{emp.name}</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          <span className="font-mono">{emp.employeeId}</span>
                          {emp.divisionName && ` · ${emp.divisionName}`}
                        </div>
                      </div>
                    </div>
                  </td>

                  {/* Column 2: Designation */}
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <span style={{
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      padding: '3px 8px',
                      borderRadius: '999px',
                      background:
                        emp.designation === 'GENERAL_MANAGER' ? '#faf5ff' :
                        emp.designation === 'MANAGER' ? '#eff6ff' :
                        emp.designation === 'TELECALLER' ? '#fefce8' : '#f0fdf4',
                      color:
                        emp.designation === 'GENERAL_MANAGER' ? '#7c3aed' :
                        emp.designation === 'MANAGER' ? '#2563eb' :
                        emp.designation === 'TELECALLER' ? '#854d0e' : '#15803d',
                      border: '1px solid currentColor'
                    }}>
                      {emp.designation.replace('_', ' ')}
                    </span>
                  </td>

                  {/* Column 3: CTC */}
                  <td style={{ padding: '0.85rem 1rem', fontFamily: 'JetBrains Mono, monospace' }}>
                    <div style={{ fontWeight: 700, color: '#0f172a' }}>
                      ₹{emp.halfYearlyCtc.toLocaleString('en-IN')}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      ₹{emp.monthlySalary.toLocaleString('en-IN')}/mo
                    </div>
                  </td>

                  {/* Column 4: Deals Count */}
                  <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>
                    <span style={{
                      fontWeight: 800,
                      fontSize: '0.92rem',
                      color: emp.dealsCount > 0 ? '#0f172a' : '#94a3b8'
                    }}>
                      {emp.dealsCount}
                    </span>
                  </td>

                  {/* Column 5: Revenue Generated */}
                  <td style={{ padding: '0.85rem 1rem', textAlign: 'right', fontFamily: 'JetBrains Mono, monospace' }}>
                    <div style={{ fontWeight: 800, color: emp.totalRevenue > 0 ? '#0f172a' : '#94a3b8' }}>
                      ₹{emp.totalRevenue.toLocaleString('en-IN')}
                    </div>
                    {emp.totalCvAmount > 0 && (
                      <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                        CV: ₹{(emp.totalCvAmount / 100000).toFixed(1)}L
                      </div>
                    )}
                  </td>

                  {/* Column 6: CTC Multiple */}
                  <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>
                    <span style={{
                      fontWeight: 800,
                      fontFamily: 'JetBrains Mono',
                      fontSize: '0.86rem',
                      padding: '3px 8px',
                      borderRadius: '6px',
                      background:
                        emp.ctcMultiple >= 3 ? '#dcfce7' :
                        emp.ctcMultiple > 0 ? '#f1f5f9' : '#f8fafc',
                      color:
                        emp.ctcMultiple >= 3 ? '#166534' :
                        emp.ctcMultiple > 0 ? '#475569' : '#94a3b8'
                    }}>
                      {emp.ctcMultiple > 0 ? `${emp.ctcMultiple.toFixed(2)}×` : '—'}
                    </span>
                  </td>

                  {/* Column 7: Active Slab */}
                  <td style={{ padding: '0.85rem 1rem', fontSize: '0.82rem', color: '#475569' }}>
                    {emp.slabBadge || '—'}
                  </td>

                  {/* Column 8: Commission */}
                  <td style={{ padding: '0.85rem 1.25rem', textAlign: 'right', fontFamily: 'JetBrains Mono, monospace' }}>
                    <span style={{
                      fontWeight: 800,
                      fontSize: '1.05rem',
                      color: emp.commission > 0 ? '#15803d' : '#94a3b8'
                    }}>
                      ₹{emp.commission.toLocaleString('en-IN')}
                    </span>
                  </td>

                  {/* Column 9: Action */}
                  <td style={{ padding: '0.85rem 1rem', textAlign: 'center' }}>
                    <button
                      onClick={() => setSelectedEmployee(emp)}
                      style={{
                        background: '#f1f5f9',
                        border: '1px solid #cbd5e1',
                        color: '#1e293b',
                        padding: '5px 10px',
                        borderRadius: '6px',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <Eye size={13} />
                      <span>Details</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 1: DETAILED EMPLOYEE DRILL-DOWN */}
      {selectedEmployee && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.75)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '1rem'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '16px',
            maxWidth: '820px',
            width: '100%',
            maxHeight: '90vh',
            overflowY: 'auto',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            border: '1px solid #cbd5e1'
          }}>
            {/* Modal Header */}
            <div style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              color: '#ffffff',
              padding: '1.25rem 1.5rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderTopLeftRadius: '16px',
              borderTopRightRadius: '16px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                  color: '#0f172a',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: '1.1rem'
                }}>
                  {selectedEmployee.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
                    {selectedEmployee.name}
                  </h3>
                  <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.15rem' }}>
                    {selectedEmployee.employeeId} · {selectedEmployee.designation?.replace('_', ' ')}
                    {selectedEmployee.divisionName && ` · ${selectedEmployee.divisionName}`}
                  </div>
                </div>
              </div>

              <button
                onClick={() => setSelectedEmployee(null)}
                style={{
                  background: 'rgba(255, 255, 255, 0.1)',
                  border: 'none',
                  borderRadius: '50%',
                  width: '32px',
                  height: '32px',
                  color: '#ffffff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '1.5rem' }}>
              {/* Top Stats Overview */}
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                gap: '1rem',
                marginBottom: '1.5rem'
              }}>
                <div style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Monthly Salary</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', fontFamily: 'JetBrains Mono', marginTop: '0.2rem' }}>
                    ₹{selectedEmployee.monthlySalary.toLocaleString('en-IN')}
                  </div>
                </div>
                <div style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Half-Yearly CTC</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', fontFamily: 'JetBrains Mono', marginTop: '0.2rem' }}>
                    ₹{selectedEmployee.halfYearlyCtc.toLocaleString('en-IN')}
                  </div>
                </div>
                <div style={{ background: '#f8fafc', padding: '0.85rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Revenue Credited</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', fontFamily: 'JetBrains Mono', marginTop: '0.2rem' }}>
                    ₹{selectedEmployee.totalRevenue.toLocaleString('en-IN')}
                  </div>
                </div>
                <div style={{ background: '#f0fdf4', padding: '0.85rem', borderRadius: '10px', border: '1px solid #86efac' }}>
                  <div style={{ fontSize: '0.74rem', color: '#166534', fontWeight: 700, textTransform: 'uppercase' }}>Calculated Commission</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#15803d', fontFamily: 'JetBrains Mono', marginTop: '0.2rem' }}>
                    ₹{selectedEmployee.commission.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {/* Commission Calculation Formula */}
              <div style={{
                background: '#f8fafc',
                border: '1.5px solid #cbd5e1',
                borderRadius: '10px',
                padding: '1rem',
                marginBottom: '1.5rem'
              }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                  Formula Applied (Astittva Policy)
                </div>
                <div style={{ fontFamily: 'JetBrains Mono', fontSize: '0.88rem', color: '#0f172a', fontWeight: 600 }}>
                  {selectedEmployee.formula}
                </div>
              </div>

              {/* Marginal Slab Breakdown (for Sales Executives / Own Sales) */}
              {selectedEmployee.slabBreakdown && selectedEmployee.slabBreakdown.length > 0 && (
                <div style={{ marginBottom: '1.5rem' }}>
                  <h4 style={{ fontSize: '0.96rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.65rem' }}>
                    Marginal Slab Breakdown
                  </h4>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                    <thead>
                      <tr style={{ background: '#f1f5f9', color: '#475569', textAlign: 'left' }}>
                        <th style={{ padding: '6px 10px' }}>Slab Label</th>
                        <th style={{ padding: '6px 10px' }}>Revenue in Slab</th>
                        <th style={{ padding: '6px 10px', textAlign: 'center' }}>Rate</th>
                        <th style={{ padding: '6px 10px', textAlign: 'right' }}>Incentive</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedEmployee.slabBreakdown.map((s, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0', background: s.incentive > 0 ? '#f0fdf4' : 'transparent' }}>
                          <td style={{ padding: '7px 10px', fontWeight: s.incentive > 0 ? 700 : 500 }}>{s.label}</td>
                          <td style={{ padding: '7px 10px', fontFamily: 'JetBrains Mono' }}>₹{Number(s.revenueInSlab || 0).toLocaleString('en-IN')}</td>
                          <td style={{ padding: '7px 10px', textAlign: 'center', fontWeight: 700 }}>{s.ratePercent}%</td>
                          <td style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 800, color: s.incentive > 0 ? '#15803d' : '#94a3b8', fontFamily: 'JetBrains Mono' }}>
                            ₹{Number(s.incentive || 0).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Attributed Invoices List */}
              <div>
                <h4 style={{ fontSize: '0.96rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.65rem' }}>
                  Attributed Tax Invoices ({selectedEmployee.invoices?.length || 0})
                </h4>

                {selectedEmployee.invoices && selectedEmployee.invoices.length > 0 ? (
                  <div style={{ border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                      <thead>
                        <tr style={{ background: '#f8fafc', color: '#475569', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                          <th style={{ padding: '8px 10px' }}>Invoice No</th>
                          <th style={{ padding: '8px 10px' }}>Date</th>
                          <th style={{ padding: '8px 10px' }}>Buyer / Client</th>
                          <th style={{ padding: '8px 10px' }}>Project &amp; Unit</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Brokerage Revenue</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedEmployee.invoices.map((inv) => (
                          <tr key={inv._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '8px 10px', fontWeight: 800, color: '#0f172a' }}>
                              <span className="badge badge-gold font-mono" style={{ padding: '2px 6px', fontSize: '0.78rem' }}>
                                {inv.invoiceNumber}
                              </span>
                            </td>
                            <td style={{ padding: '8px 10px', color: '#64748b' }}>
                              {inv.invoiceDate ? inv.invoiceDate.split('-').reverse().join('-') : '—'}
                            </td>
                            <td style={{ padding: '8px 10px', fontWeight: 600 }}>{inv.clientName || '—'}</td>
                            <td style={{ padding: '8px 10px', color: '#64748b' }}>
                              {inv.projectName} {inv.flatNumber ? `• ${inv.flatNumber}` : ''}
                            </td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 800, color: '#15803d', fontFamily: 'JetBrains Mono' }}>
                              ₹{Number(inv.taxableAmount || 0).toLocaleString('en-IN')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div style={{ background: '#f8fafc', padding: '1.25rem', borderRadius: '10px', textAlign: 'center', color: '#64748b' }}>
                    No invoices attributed to {selectedEmployee.name} in this cycle yet. Create an invoice or assign an existing invoice to credit revenue.
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div style={{ padding: '1rem 1.5rem', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', borderBottomLeftRadius: '16px', borderBottomRightRadius: '16px' }}>
              <button
                onClick={() => setSelectedEmployee(null)}
                style={{
                  background: '#0f172a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.5rem 1.25rem',
                  fontWeight: 700,
                  fontSize: '0.86rem',
                  cursor: 'pointer'
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: QUICK INVOICE ASSIGNMENT */}
      {assigningInvoice && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.75)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '1rem'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '16px',
            maxWidth: '520px',
            width: '100%',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            border: '1px solid #cbd5e1',
            overflow: 'hidden'
          }}>
            <div style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              color: '#ffffff',
              padding: '1.25rem 1.5rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
                  Attribute Invoice to Team Member
                </h3>
                <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                  Invoice: {assigningInvoice.invoiceNumber} · ₹{assigningInvoice.taxableAmount?.toLocaleString('en-IN')}
                </div>
              </div>
              <button
                onClick={() => setAssigningInvoice(null)}
                style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '1.5rem' }}>
              <p style={{ fontSize: '0.86rem', color: '#475569', marginTop: 0 }}>
                Select the sales executive or team member responsible for this deal to immediately credit the revenue and recalculate CTC commissions.
              </p>

              <div style={{ marginTop: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#0f172a', marginBottom: '0.4rem' }}>
                  Select Responsible Employee:
                </label>
                <select
                  value={assignTargetEmpId}
                  onChange={(e) => setAssignTargetEmpId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    borderRadius: '8px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '0.9rem',
                    fontWeight: 600
                  }}
                >
                  <option value="">-- Choose Employee --</option>
                  {(data?.employees || []).map(emp => (
                    <option key={emp.employeeId} value={emp.employeeId}>
                      {emp.name} ({emp.employeeId} · {emp.designation?.replace('_', ' ')}{emp.divisionName ? ` · ${emp.divisionName}` : ''})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ padding: '1rem 1.5rem', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                onClick={() => setAssigningInvoice(null)}
                style={{
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  padding: '0.5rem 1rem',
                  fontWeight: 600,
                  fontSize: '0.86rem',
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleQuickAssign}
                disabled={!assignTargetEmpId || isSubmittingAssign}
                style={{
                  background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.5rem 1.25rem',
                  fontWeight: 800,
                  fontSize: '0.86rem',
                  cursor: (!assignTargetEmpId || isSubmittingAssign) ? 'not-allowed' : 'pointer',
                  opacity: (!assignTargetEmpId || isSubmittingAssign) ? 0.6 : 1
                }}
              >
                {isSubmittingAssign ? 'Saving...' : 'Confirm Attribution'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
