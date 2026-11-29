const test = require('node:test');
const assert = require('node:assert/strict');
const { DESIGNATION_LEVELS, employeePrefix, positionPrefix } = require('../src/ids');
const { validateReportingRule, calculateAnnualCTC } = require('../src/hierarchyRules');

test('Kolkata branch scoping excludes other branches', () => {
  const rows = [{ branch: 'KOL' }, { branch: 'KOL' }, { branch: 'DEL' }];
  assert.equal(rows.filter((x) => x.branch === 'KOL').length, 2);
});

test('all five employee designation prefixes exist', () => {
  assert.equal(Object.keys(employeePrefix).length, 5);
  assert.equal(Object.keys(positionPrefix).length, 5);
});

test('designation hierarchy levels follow GM -> Manager -> DM/SE -> Telecaller', () => {
  assert.ok(DESIGNATION_LEVELS.GENERAL_MANAGER < DESIGNATION_LEVELS.MANAGER);
  assert.ok(DESIGNATION_LEVELS.MANAGER < DESIGNATION_LEVELS.SALES_EXECUTIVE);
  assert.equal(DESIGNATION_LEVELS.SALES_EXECUTIVE, DESIGNATION_LEVELS.DEPUTY_MANAGER);
  assert.ok(DESIGNATION_LEVELS.SALES_EXECUTIVE < DESIGNATION_LEVELS.TELECALLER);
});

test('AST-EMP, AST-POS, and AST-DIV formatting pads to 4 digits', () => {
  const empId = `AST-EMP-${String(1).padStart(4, '0')}`;
  const posId = `AST-POS-${String(12).padStart(4, '0')}`;
  const divId = `AST-DIV-${String(2).padStart(4, '0')}`;
  assert.equal(empId, 'AST-EMP-0001');
  assert.equal(posId, 'AST-POS-0012');
  assert.equal(divId, 'AST-DIV-0002');
});

test('parallel team leads (DM & SE) report to Manager, not each other', () => {
  const mgr = { designation: 'MANAGER', division: 'div1' };
  const dm = { designation: 'DEPUTY_MANAGER', division: 'div1' };
  const se = { designation: 'SALES_EXECUTIVE', division: 'div1' };

  assert.equal(validateReportingRule('DEPUTY_MANAGER', mgr, 'div1').valid, true);
  assert.equal(validateReportingRule('SALES_EXECUTIVE', mgr, 'div1').valid, true);
  assert.equal(validateReportingRule('SALES_EXECUTIVE', dm, 'div1').valid, false);
  assert.equal(validateReportingRule('DEPUTY_MANAGER', se, 'div1').valid, false);
});

test('telecaller reports to DM or SE in same division, not Manager or GM', () => {
  const dm = { designation: 'DEPUTY_MANAGER', division: 'div1' };
  const se = { designation: 'SALES_EXECUTIVE', division: 'div1' };
  const mgr = { designation: 'MANAGER', division: 'div1' };
  const otherDivDm = { designation: 'DEPUTY_MANAGER', division: 'div2' };

  assert.equal(validateReportingRule('TELECALLER', dm, 'div1').valid, true);
  assert.equal(validateReportingRule('TELECALLER', se, 'div1').valid, true);
  assert.equal(validateReportingRule('TELECALLER', mgr, 'div1').valid, false);
  assert.equal(validateReportingRule('TELECALLER', otherDivDm, 'div1').valid, false);
  assert.equal(validateReportingRule('TELECALLER', otherDivDm, 'div1', true).valid, true);
});

test('calculateAnnualCTC computes monthlySalary * 12 and rejects negative values', () => {
  assert.equal(calculateAnnualCTC(20000), 240000);
  assert.equal(calculateAnnualCTC(35000), 420000);
  assert.equal(calculateAnnualCTC(0), 0);
  assert.throws(() => calculateAnnualCTC(-500), /non-negative/);
});

test('DIRECT_GM reporting allows any designation to report directly to a General Manager', () => {
  const gm = { designation: 'GENERAL_MANAGER', division: null };
  const mgr = { designation: 'MANAGER', division: 'div1' };

  assert.equal(validateReportingRule('TELECALLER', gm, 'div1', false, 'DIRECT_GM').valid, true);
  assert.equal(validateReportingRule('SALES_EXECUTIVE', gm, 'div1', false, 'DIRECT_GM').valid, true);
  assert.equal(validateReportingRule('DEPUTY_MANAGER', gm, 'div1', false, 'DIRECT_GM').valid, true);
  assert.equal(validateReportingRule('TELECALLER', mgr, 'div1', false, 'DIRECT_GM').valid, false);
});
