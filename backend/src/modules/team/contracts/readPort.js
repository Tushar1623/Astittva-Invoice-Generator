const { Employee, ReportingHistory } = require('../../../team/models');

function toIsoDate(val) {
  if (!val) return '';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) return val.slice(0, 10);
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

/**
 * Pure resolver: determine an employee's reporting line on a specific YYYY-MM-DD date
 * from their current record and chronological ReportingHistory entries.
 */
function resolveReportingLineOn({ employee, historyEntries = [], dateStr }) {
  const targetDate = toIsoDate(dateStr) || new Date().toISOString().slice(0, 10);
  if (!employee) return null;

  const sorted = [...historyEntries]
    .map((h) => ({
      ...h,
      _eff: toIsoDate(h.effectiveFrom || h.effectiveAt || h.createdAt),
    }))
    .filter((h) => Boolean(h._eff))
    .sort((a, b) => a._eff.localeCompare(b._eff));

  if (sorted.length === 0) {
    return {
      employeeId: employee.employeeId,
      effectiveDate: targetDate,
      reportingTo: employee.reportingTo ? String(employee.reportingTo) : null,
      reportingType: employee.reportingType || 'STANDARD',
    };
  }

  // Latest entry effective on or before targetDate
  const onOrBefore = sorted.filter((h) => h._eff <= targetDate);
  if (onOrBefore.length > 0) {
    const latest = onOrBefore[onOrBefore.length - 1];
    const after = latest.after || {};
    return {
      employeeId: employee.employeeId,
      effectiveDate: targetDate,
      reportingTo: after.reportingTo !== undefined ? (after.reportingTo ? String(after.reportingTo) : null) : (employee.reportingTo ? String(employee.reportingTo) : null),
      reportingType: after.reportingType || employee.reportingType || 'STANDARD',
    };
  }

  // Target date is before the earliest recorded change -> use earliest entry's `before` snapshot ("since: before system")
  const earliestAfter = sorted[0];
  const before = earliestAfter.before || {};
  return {
    employeeId: employee.employeeId,
    effectiveDate: targetDate,
    reportingTo: before.reportingTo !== undefined ? (before.reportingTo ? String(before.reportingTo) : null) : (employee.reportingTo ? String(employee.reportingTo) : null),
    reportingType: before.reportingType || employee.reportingType || 'STANDARD',
  };
}

async function getReportingLineOn(employeeId, dateStr, preloaded = null) {
  if (preloaded && preloaded.employee) {
    return resolveReportingLineOn({
      employee: preloaded.employee,
      historyEntries: preloaded.historyEntries || [],
      dateStr,
    });
  }

  const emp = await Employee.findOne({ employeeId }).select('_id employeeId reportingTo reportingType').lean();
  if (!emp) return null;
  const historyEntries = await ReportingHistory.find({ employee: emp._id })
    .sort({ effectiveAt: 1, createdAt: 1 })
    .lean();

  return resolveReportingLineOn({ employee: emp, historyEntries, dateStr });
}

module.exports = {
  resolveReportingLineOn,
  getReportingLineOn,
};
