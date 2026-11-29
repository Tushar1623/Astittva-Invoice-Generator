const ALLOWED_MANAGER_DESIGNATIONS = {
  GENERAL_MANAGER: [], // Reports to Company Admin (null)
  MANAGER: ['GENERAL_MANAGER'],
  DEPUTY_MANAGER: ['MANAGER'],
  SALES_EXECUTIVE: ['MANAGER'],
  TELECALLER: ['DEPUTY_MANAGER', 'SALES_EXECUTIVE'],
};

/**
 * Validate designation-based, division-based, and flexible reporting rules.
 * @param {string} employeeDesignation
 * @param {object|null} manager - { _id, designation, division }
 * @param {string|null} employeeDivisionId
 * @param {boolean} allowCrossDivision
 * @param {string} reportingType - 'STANDARD' | 'DIRECT_GM'
 * @returns {{ valid: boolean, message?: string }}
 */
function validateReportingRule(
  employeeDesignation,
  manager,
  employeeDivisionId = null,
  allowCrossDivision = false,
  reportingType = 'STANDARD'
) {
  if (!ALLOWED_MANAGER_DESIGNATIONS[employeeDesignation]) {
    return { valid: false, message: 'Invalid designation' };
  }

  if (reportingType === 'DIRECT_GM') {
    if (!manager || manager.designation !== 'GENERAL_MANAGER') {
      return {
        valid: false,
        message: 'Direct GM reporting requires a General Manager as the reporting manager',
      };
    }
    return { valid: true };
  }

  const allowed = ALLOWED_MANAGER_DESIGNATIONS[employeeDesignation];

  if (employeeDesignation === 'GENERAL_MANAGER') {
    if (manager) {
      return { valid: false, message: 'General Manager reports directly to Company Admin' };
    }
    return { valid: true };
  }

  if (!manager) {
    return { valid: true };
  }

  if (!allowed.includes(manager.designation)) {
    const expected = allowed.map((d) => d.replace(/_/g, ' ')).join(' or ');
    return {
      valid: false,
      message: `${employeeDesignation.replace(/_/g, ' ')} must report to ${expected} (cannot report to ${manager.designation.replace(/_/g, ' ')})`,
    };
  }

  if (
    !allowCrossDivision &&
    employeeDivisionId &&
    manager.designation !== 'GENERAL_MANAGER' &&
    manager.division &&
    String(manager.division) !== String(employeeDivisionId)
  ) {
    return {
      valid: false,
      message: 'Reporting manager must belong to the same division unless cross-division reporting is enabled',
    };
  }

  return { valid: true };
}

function calculateAnnualCTC(monthlySalary) {
  const num = Number(monthlySalary);
  if (!Number.isFinite(num) || num < 0) {
    throw Object.assign(new Error('Monthly salary must be a non-negative number'), { status: 400 });
  }
  return Math.round(num * 12);
}

module.exports = { ALLOWED_MANAGER_DESIGNATIONS, validateReportingRule, calculateAnnualCTC };
