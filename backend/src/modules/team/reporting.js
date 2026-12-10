const { validateReportingRule } = require('../../team/hierarchyRules');

/**
 * Pure helper to compute reporting change validity and organizational impact.
 */
function evaluateReportingChange({
  employee,
  newManager,
  allEmployees = [],
  reportingType = 'STANDARD',
  allowCrossDivision = false,
}) {
  if (!employee) {
    return { valid: false, status: 404, message: 'Employee not found' };
  }

  // Cycle check: self-assignment or ancestor loop
  if (newManager) {
    const empId = String(employee._id);
    let currId = String(newManager._id);
    const visited = new Set([empId]);
    const byId = new Map(allEmployees.map((e) => [String(e._id), e]));

    while (currId) {
      if (visited.has(currId)) {
        return {
          valid: false,
          status: 400,
          message: 'Cannot assign self or create a circular reporting chain',
        };
      }
      visited.add(currId);
      const node = byId.get(currId);
      currId = node && node.reportingTo ? String(node.reportingTo) : null;
    }
  }

  const ruleCheck = validateReportingRule(
    employee.designation,
    newManager,
    employee.division ? String(employee.division) : null,
    Boolean(allowCrossDivision),
    reportingType
  );

  if (!ruleCheck.valid) {
    return { valid: false, status: 400, message: ruleCheck.message };
  }

  const empIdStr = String(employee._id);
  const directReports = allEmployees.filter((e) => String(e.reportingTo || '') === empIdStr && e.status === 'ACTIVE');

  let newManagerCurrentSpan = 0;
  if (newManager) {
    const mgrIdStr = String(newManager._id);
    newManagerCurrentSpan = allEmployees.filter((e) => String(e.reportingTo || '') === mgrIdStr && e.status === 'ACTIVE').length;
  }

  const alreadyReportingToNew = newManager && String(employee.reportingTo || '') === String(newManager._id);
  const newSpan = newManager ? (alreadyReportingToNew ? newManagerCurrentSpan : newManagerCurrentSpan + 1) : 0;

  return {
    valid: true,
    impact: {
      employeeId: employee.employeeId,
      employeeName: employee.name,
      previousManagerId: employee.reportingTo ? String(employee.reportingTo) : null,
      newManagerId: newManager ? String(newManager._id) : null,
      newManagerName: newManager ? newManager.name : 'Company Admin (Top Level)',
      directReportsCount: directReports.length,
      directReportsMoved: directReports.map((d) => ({
        employeeId: d.employeeId,
        name: d.name,
        designation: d.designation,
      })),
      newManagerSpan: newSpan,
    },
  };
}

module.exports = {
  evaluateReportingChange,
};
