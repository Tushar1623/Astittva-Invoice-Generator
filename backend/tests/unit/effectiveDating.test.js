const test = require('node:test');
const assert = require('node:assert/strict');
const teamModule = require('../../src/modules/team');
const { createPolicyVersionsService } = require('../../src/modules/incentives/policyVersions');

const DEFAULT_CONTENT = {
  telecallerSlabs: [],
  salesExecutiveSlabs: [
    { label: '0 - 2.5x CTC', ctcMultiplierMin: 0, ctcMultiplierMax: 2.5, ratePercent: 0 },
    { label: '2.5x - 3x CTC', ctcMultiplierMin: 2.5, ctcMultiplierMax: 3, ratePercent: 3 },
    { label: '3x+ CTC', ctcMultiplierMin: 3, ctcMultiplierMax: null, ratePercent: 5 },
  ],
  managerPolicy: {
    teamSalaryDeductionMultiplier: 1,
    teamIncentiveRatePercent: 5,
  },
  gmPolicy: {
    gmSalaryDeductionMultiplier: 2,
    gmIncentiveRatePercent: 3,
  },
};

function createMemoryPolicyRepo() {
  const versions = [
    {
      _id: 'pv-1',
      policyKey: 'default',
      version: 1,
      status: 'PUBLISHED',
      effectiveFrom: '2026-01-01',
      content: DEFAULT_CONTENT,
    },
  ];
  const runs = [];
  return {
    async listVersions() { return versions; },
    async getVersionById(id) { return versions.find((v) => v._id === id) || null; },
    async getLatestPublished() { return versions[0]; },
    async findPublishedForDate() { return versions[0]; },
    async getNextVersionNumber() { return versions.length + 1; },
    async insertVersion(doc) { const item = { _id: `pv-${versions.length + 1}`, ...doc }; versions.push(item); return item; },
    async updateDraftVersion() { return null; },
    async updateVersionStatus() { return null; },
    async archivePublishedBefore() { return 0; },
    async insertRun(doc) { runs.push(doc); return doc; },
    async listRuns() { return runs; },
    async getRunById(runId) { return runs.find((r) => r.runId === runId) || null; },
  };
}

test('Phase F: readPort.getReportingLineOn resolves reporting line before, on, and after effectiveFrom', async () => {
  const emp = {
    _id: 'emp-exec-1',
    employeeId: 'EMP-10',
    reportingTo: 'emp-mgr-2',
    reportingType: 'STANDARD',
  };
  const historyEntries = [
    {
      action: 'MANAGER_CHANGE',
      effectiveFrom: '2026-12-01',
      before: { reportingTo: 'emp-mgr-1', reportingType: 'STANDARD' },
      after: { reportingTo: 'emp-mgr-2', reportingType: 'STANDARD' },
    },
  ];

  const beforeChange = await teamModule.readPort.getReportingLineOn('EMP-10', '2026-11-10', {
    employee: emp,
    historyEntries,
  });
  assert.equal(beforeChange.reportingTo, 'emp-mgr-1');

  const onChangeDate = await teamModule.readPort.getReportingLineOn('EMP-10', '2026-12-01', {
    employee: emp,
    historyEntries,
  });
  assert.equal(onChangeDate.reportingTo, 'emp-mgr-2');

  const afterChange = await teamModule.readPort.getReportingLineOn('EMP-10', '2026-12-15', {
    employee: emp,
    historyEntries,
  });
  assert.equal(afterChange.reportingTo, 'emp-mgr-2');
});

test('Phase F Golden: past manager payout is unchanged after executive manager change effective later', async () => {
  const repo = createMemoryPolicyRepo();
  const service = createPolicyVersionsService(repo, DEFAULT_CONTENT);

  const mgr1Before = { _id: 'm1', employeeId: 'MGR-1', name: 'Manager One', designation: 'MANAGER', monthlySalary: 50000 };
  const mgr2 = { _id: 'm2', employeeId: 'MGR-2', name: 'Manager Two', designation: 'MANAGER', monthlySalary: 50000 };

  // Snapshot 1: before manager change, exec reports to mgr1
  const execBefore = { _id: 'e1', employeeId: 'EXEC-1', name: 'Exec One', designation: 'SALES_EXECUTIVE', monthlySalary: 20000, reportingTo: 'm1' };
  const invoicesNov = [
    { _id: 'inv1', invoiceNumber: '001/11/26', invoiceDate: '2026-11-10', teamEmployeeId: 'EXEC-1', financials: { taxableAmount: 600000 } },
  ];

  const runBeforeChange = await service.runCycle({
    cycle: 'Cycle 2',
    year: 2026,
    cycleStartDate: '2026-10-01',
    employees: [mgr1Before, mgr2, execBefore],
    invoices: invoicesNov,
    reportingHistoryByEmpId: { 'EXEC-1': [] },
  });

  const mgr1PayoutBefore = runBeforeChange.employees.find((e) => e.employeeId === 'MGR-1').commission;
  const mgr2PayoutBefore = runBeforeChange.employees.find((e) => e.employeeId === 'MGR-2').commission;
  // Team revenue = 600,000; exec half-yearly CTC = 120,000; remaining = 480,000; 5% = 24,000
  assert.equal(mgr1PayoutBefore, 24000);
  assert.equal(mgr2PayoutBefore, 0);

  // Snapshot 2: exec reportingTo changed to mgr2 effective 2026-12-01
  const execAfter = { ...execBefore, reportingTo: 'm2' };
  const reportingHistoryByEmpId = {
    'EXEC-1': [
      {
        action: 'MANAGER_CHANGE',
        effectiveFrom: '2026-12-01',
        before: { reportingTo: 'm1', reportingType: 'STANDARD' },
        after: { reportingTo: 'm2', reportingType: 'STANDARD' },
      },
    ],
  };

  const runAfterChange = await service.runCycle({
    cycle: 'Cycle 2',
    year: 2026,
    cycleStartDate: '2026-10-01',
    employees: [mgr1Before, mgr2, execAfter],
    invoices: invoicesNov,
    reportingHistoryByEmpId,
  });

  const mgr1PayoutAfter = runAfterChange.employees.find((e) => e.employeeId === 'MGR-1').commission;
  const mgr2PayoutAfter = runAfterChange.employees.find((e) => e.employeeId === 'MGR-2').commission;
  assert.equal(mgr1PayoutAfter, mgr1PayoutBefore);
  assert.equal(mgr2PayoutAfter, 0);
});
