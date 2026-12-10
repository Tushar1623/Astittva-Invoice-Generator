const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_QUARTERLY_POLICY_CONTENT,
  DEFAULT_PARAMETER_STATUS,
} = require('../../src/modules/incentives/quarterly/policyVersion.schema');
const { createQuarterlyRunsService } = require('../../src/modules/incentives/quarterly/runs');

function createMemoryRunsRepo() {
  const runs = [];
  return {
    async insertRun(doc) { const copy = JSON.parse(JSON.stringify(doc)); runs.push(copy); return copy; },
    async getRunById(runId) { return runs.find((r) => r.runId === runId) || null; },
    async listRuns() { return runs; },
    async updateRun(runId, fields) {
      const idx = runs.findIndex((r) => r.runId === runId);
      if (idx === -1) return null;
      runs[idx] = { ...runs[idx], ...fields };
      return runs[idx];
    },
  };
}

const SAMPLE_POLICY = {
  _id: 'qpv-2',
  version: 2,
  status: 'PUBLISHED',
  effectiveFrom: '2026-11-01',
  ...DEFAULT_QUARTERLY_POLICY_CONTENT,
  parameterStatus: DEFAULT_PARAMETER_STATUS,
};

function makeDeal(id, empId, value, recDate = '2026-11-15') {
  return {
    invoiceId: id,
    invoiceNumber: `INV-${id}`,
    employeeId: empId,
    dealValue: value,
    eligibility: {
      clientPayment: { met: true, date: recDate, percentPaid: 25 },
      agreementExecuted: { met: true, date: recDate },
      financeVerified: { met: true, date: recDate },
      managementApproved: { met: true, date: recDate },
      commissionReceived: { met: true, date: recDate },
    },
  };
}

test('AC-7: Probation stores ACCRUED (payable 0); confirmation pays single lump sum with line per cycle', async () => {
  const service = createQuarterlyRunsService({ runsRepo: createMemoryRunsRepo(), policyRepo: {} });

  // Cycle 1: on probation
  const empProb = { employeeId: 'EMP-P1', name: 'Probation Exec', designation: 'SALES_EXECUTIVE', monthlySalary: 20000, onProbation: true };
  const q3Run = await service.createRun({
    cycleKey: 'FY2026-Q3',
    cycleStartDate: '2026-10-01',
    policyVersion: SAMPLE_POLICY,
    employees: [empProb],
    deals: [makeDeal('1', 'EMP-P1', 1000000, '2026-11-15')],
    reportingHistoryByEmpId: { 'EMP-P1': [] },
  });

  const q3Res = q3Run.results[0];
  assert.equal(q3Res.payoutStatus, 'ACCRUED');
  assert.equal(q3Res.payableAmount, 0);
  assert.equal(q3Res.accruedAmount, 82000); // 10% * (10,00,000 - 1,80,000)

  // Cycle 2: confirmed in FY2026-Q4
  const empConfirmed = { ...empProb, onProbation: false, confirmedInCycle: true };
  const q4Run = await service.createRun({
    cycleKey: 'FY2026-Q4',
    cycleStartDate: '2027-01-01',
    policyVersion: SAMPLE_POLICY,
    employees: [empConfirmed],
    deals: [makeDeal('2', 'EMP-P1', 1000000, '2027-01-20')],
    reportingHistoryByEmpId: { 'EMP-P1': [] },
    accruedHistoryByEmpId: {
      'EMP-P1': [{ cycleKey: 'FY2026-Q3', amount: q3Res.accruedAmount }],
    },
  });

  const q4Res = q4Run.results[0];
  assert.equal(q4Res.payoutStatus, 'CONFIRMED_LUMP_SUM');
  assert.equal(q4Res.payableAmount, 164000); // 82,000 + 82,000
  assert.ok(q4Res.steps.some((s) => /FY2026-Q3/.test(s.label)));
});

test('PRD 5.7: Leaving without valid reason sets payout to 0 with status FORFEITED_LEAVING and keeps calculation visible', async () => {
  const service = createQuarterlyRunsService({ runsRepo: createMemoryRunsRepo(), policyRepo: {} });
  const empLeaving = {
    employeeId: 'EMP-L1',
    name: 'Leaving Exec',
    designation: 'SALES_EXECUTIVE',
    monthlySalary: 20000,
    leftWithoutValidReason: true,
  };
  const run = await service.createRun({
    cycleKey: 'FY2026-Q3',
    cycleStartDate: '2026-10-01',
    policyVersion: SAMPLE_POLICY,
    employees: [empLeaving],
    deals: [makeDeal('1', 'EMP-L1', 1000000, '2026-11-15')],
    reportingHistoryByEmpId: { 'EMP-L1': [] },
  });

  const res = run.results[0];
  assert.equal(res.payoutStatus, 'FORFEITED_LEAVING');
  assert.equal(res.calculatedValue, 82000);
  assert.equal(res.payableAmount, 0);
});
