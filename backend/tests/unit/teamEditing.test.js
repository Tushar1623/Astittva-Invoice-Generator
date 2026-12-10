const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluateReportingChange } = require('../../src/modules/team/reporting');

const SAMPLE_EMPLOYEES = [
  { _id: 'gm1', employeeId: 'AST-EMP-0001', name: 'GM One', designation: 'GENERAL_MANAGER', division: 'div1', reportingTo: null, status: 'ACTIVE' },
  { _id: 'mgr1', employeeId: 'AST-EMP-0002', name: 'Mgr One', designation: 'MANAGER', division: 'div1', reportingTo: 'gm1', status: 'ACTIVE' },
  { _id: 'mgr2', employeeId: 'AST-EMP-0003', name: 'Mgr Two', designation: 'MANAGER', division: 'div1', reportingTo: 'gm1', status: 'ACTIVE' },
  { _id: 'se1', employeeId: 'AST-EMP-0004', name: 'Exec One', designation: 'SALES_EXECUTIVE', division: 'div1', reportingTo: 'mgr1', status: 'ACTIVE' },
  { _id: 'tc1', employeeId: 'AST-EMP-0005', name: 'Tele One', designation: 'TELECALLER', division: 'div1', reportingTo: 'se1', status: 'ACTIVE' },
];

test('evaluateReportingChange rejects circular reporting chain', () => {
  // mgr1 -> se1 (se1 already reports to mgr1!)
  const res = evaluateReportingChange({
    employee: SAMPLE_EMPLOYEES[1], // mgr1
    newManager: SAMPLE_EMPLOYEES[3], // se1
    allEmployees: SAMPLE_EMPLOYEES,
    reportingType: 'STANDARD',
  });
  assert.equal(res.valid, false);
  assert.match(res.message, /circular/i);
});

test('evaluateReportingChange computes directReportsMoved and newManagerSpan', () => {
  // Move se1 (who has 1 direct report tc1) from mgr1 to mgr2 (who currently has 0 direct reports)
  const res = evaluateReportingChange({
    employee: SAMPLE_EMPLOYEES[3], // se1
    newManager: SAMPLE_EMPLOYEES[2], // mgr2
    allEmployees: SAMPLE_EMPLOYEES,
    reportingType: 'STANDARD',
  });
  assert.equal(res.valid, true);
  assert.equal(res.impact.directReportsCount, 1);
  assert.equal(res.impact.directReportsMoved[0].employeeId, 'AST-EMP-0005');
  assert.equal(res.impact.newManagerSpan, 1);
});

test('evaluateReportingChange rejects invalid cross-division without flag', () => {
  const otherMgr = { _id: 'mgr9', employeeId: 'AST-EMP-0009', name: 'Mgr Other', designation: 'MANAGER', division: 'div2', reportingTo: 'gm1', status: 'ACTIVE' };
  const res = evaluateReportingChange({
    employee: SAMPLE_EMPLOYEES[3], // div1
    newManager: otherMgr,
    allEmployees: [...SAMPLE_EMPLOYEES, otherMgr],
    reportingType: 'STANDARD',
    allowCrossDivision: false,
  });
  assert.equal(res.valid, false);
  assert.match(res.message, /same division/i);
});
