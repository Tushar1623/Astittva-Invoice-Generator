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
    async insertRun(doc) {
      const copy = JSON.parse(JSON.stringify(doc));
      runs.push(copy);
      return JSON.parse(JSON.stringify(copy));
    },
    async getRunById(runId) {
      const found = runs.find((r) => r.runId === runId);
      return found ? JSON.parse(JSON.stringify(found)) : null;
    },
    async listRuns(cycleKey = null) {
      return runs.filter((r) => !cycleKey || r.cycleKey === cycleKey);
    },
    async updateRun(runId, fields) {
      const idx = runs.findIndex((r) => r.runId === runId);
      if (idx === -1) return null;
      runs[idx] = { ...runs[idx], ...JSON.parse(JSON.stringify(fields)) };
      return JSON.parse(JSON.stringify(runs[idx]));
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

function makeEligibleDeal(invoiceId, employeeId, dealValue, recognitionDate = '2026-11-15') {
  return {
    invoiceId,
    invoiceNumber: `INV-${invoiceId}`,
    employeeId,
    dealValue,
    eligibility: {
      clientPayment: { met: true, date: recognitionDate, percentPaid: 25 },
      agreementExecuted: { met: true, date: recognitionDate },
      financeVerified: { met: true, date: recognitionDate },
      managementApproved: { met: true, date: recognitionDate },
      commissionReceived: { met: true, date: recognitionDate },
    },
  };
}

test('AC-9 & AC-10: Run lifecycle DRAFT -> REVIEWED -> APPROVED -> PAID -> CLOSED; closed run is immutable and immune to reporting/policy edits', async () => {
  const runsRepo = createMemoryRunsRepo();
  const service = createQuarterlyRunsService({ runsRepo, policyRepo: {} });

  const mgr1 = { _id: 'm1', employeeId: 'MGR-1', name: 'Mgr 1', designation: 'MANAGER', monthlySalary: 50000 };
  const exec1 = { _id: 'e1', employeeId: 'EXEC-1', name: 'Exec 1', designation: 'SALES_EXECUTIVE', monthlySalary: 20000, reportingTo: 'm1' };

  const run = await service.createRun({
    cycleKey: 'FY2026-Q3',
    cycleStartDate: '2026-10-01',
    cycleEndDate: '2026-12-31',
    policyVersion: SAMPLE_POLICY,
    employees: [mgr1, exec1],
    deals: [makeEligibleDeal('1', 'EXEC-1', 1000000, '2026-11-15')],
    reportingHistoryByEmpId: { 'EXEC-1': [] },
  });

  assert.equal(run.status, 'DRAFT');
  assert.equal(run.provisional, true);
  assert.equal(run.policyVersionId, 'qpv-2');
  const mgrResBefore = run.results.find((r) => r.employeeId === 'MGR-1');
  assert.equal(mgrResBefore.payableAmount, 47000); // 5% * (10,00,000 - 60,000)

  await service.transitionRun({ runId: run.runId, targetStatus: 'REVIEWED', actor: 'fin1', actorRole: 'FINANCE' });
  await service.transitionRun({ runId: run.runId, targetStatus: 'APPROVED', actor: 'admin1', actorRole: 'ADMIN' });
  await service.transitionRun({ runId: run.runId, targetStatus: 'PAID', actor: 'admin1', actorRole: 'ADMIN' });
  const closed = await service.transitionRun({ runId: run.runId, targetStatus: 'CLOSED', actor: 'admin1', actorRole: 'ADMIN' });
  assert.equal(closed.status, 'CLOSED');

  // Closed run cannot be edited or marked stale
  await assert.rejects(
    () => service.markStale(run.runId, 'Invoice updated'),
    (err) => err.status === 409
  );
  await assert.rejects(
    () => service.transitionRun({ runId: run.runId, targetStatus: 'DRAFT', actor: 'admin1', actorRole: 'ADMIN' }),
    (err) => err.status === 409
  );

  // Saved closed run still holds original policyVersionId and manager payout
  const fetched = await service.getRun(run.runId);
  assert.equal(fetched.results.find((r) => r.employeeId === 'MGR-1').payableAmount, 47000);
});

test('Phase 4: Stale run cannot be approved; correction creates new run referencing old run', async () => {
  const runsRepo = createMemoryRunsRepo();
  const service = createQuarterlyRunsService({ runsRepo, policyRepo: {} });

  const exec1 = { _id: 'e1', employeeId: 'EXEC-1', name: 'Exec 1', designation: 'SALES_EXECUTIVE', monthlySalary: 20000 };
  const run1 = await service.createRun({
    cycleKey: 'FY2026-Q3',
    cycleStartDate: '2026-10-01',
    policyVersion: SAMPLE_POLICY,
    employees: [exec1],
    deals: [makeEligibleDeal('1', 'EXEC-1', 1000000)],
    reportingHistoryByEmpId: { 'EXEC-1': [] },
  });

  await service.transitionRun({ runId: run1.runId, targetStatus: 'REVIEWED', actor: 'fin1', actorRole: 'FINANCE' });
  await service.markStale(run1.runId, 'Invoice 1 modified');

  await assert.rejects(
    () => service.transitionRun({ runId: run1.runId, targetStatus: 'APPROVED', actor: 'admin1', actorRole: 'ADMIN' }),
    (err) => err.status === 409 && /STALE/i.test(err.message)
  );

  const correction = await service.createRun({
    cycleKey: 'FY2026-Q3',
    cycleStartDate: '2026-10-01',
    policyVersion: SAMPLE_POLICY,
    employees: [exec1],
    deals: [makeEligibleDeal('1', 'EXEC-1', 1200000)],
    reportingHistoryByEmpId: { 'EXEC-1': [] },
    correctsRunId: run1.runId,
  });
  assert.equal(correction.correctsRunId, run1.runId);
  assert.equal(correction.status, 'DRAFT');
});
