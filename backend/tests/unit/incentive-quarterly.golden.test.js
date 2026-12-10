const test = require('node:test');
const assert = require('node:assert/strict');

// Expected to fail until Phase 2 creates src/modules/incentives/quarterly/engine.js
const {
  telecallerIncentive,
  executiveIncentive,
  managerIncentive,
  gmIncentive,
} = require('../../src/modules/incentives/quarterly/engine');

const PRD_DEFAULT_POLICY = {
  policyKey: 'sales-marketing',
  version: 2,
  effectiveFrom: '2026-11-01',
  cycle: { type: 'QUARTERLY', monthsPerCycle: 3, startMonths: [4, 7, 10, 1] },
  telecaller: {
    slabs: [
      { min: 1, max: 5, ratePerDeal: 3000 },
      { min: 6, max: 10, ratePerDeal: 5000 },
      { min: 11, max: 15, ratePerDeal: 8000 },
    ],
    above15: { mode: 'MANUAL_RATE' },
  },
  salesExecutive: {
    netProfitRatePercent: 10,
    dealValueBasis: 'TBD_FULL_VALUE',
    salaryDeduction: { multiplier: 3, salaryBasis: 'QUARTERLY' },
    deductTelecallerIncentive: true,
  },
  salesManager: {
    ownSales: 'SALES_EXECUTIVE_FORMULA',
    teamRatePercent: 5,
    teamSalaryDeduction: { multiplier: 1, salaryBasis: 'QUARTERLY' },
  },
  generalManager: {
    teamRatePercent: 5,
    executiveSalaryDeduction: { multiplier: 1, salaryBasis: 'QUARTERLY' },
    managerSalaryDeduction: { multiplier: 1, salaryBasis: 'QUARTERLY' },
    teamDefinition: 'TBD',
  },
  rounding: { unit: 1, mode: 'NEAREST' },
};

test('AC-1: Telecaller example: 5 deals at Rs 3,000 = Rs 15,000', () => {
  const res = telecallerIncentive({ dealsCount: 5 }, PRD_DEFAULT_POLICY);
  assert.equal(res.value, 15000);
  assert.equal(res.status, 'CALCULATED');
  assert.ok(Array.isArray(res.steps) && res.steps.length > 0);
});

test('AC-2: Executive example: V Rs 10,00,000, monthly Rs 20,000 (QS Rs 60,000, 3x = Rs 1,80,000), TI Rs 15,000 -> Rs 80,500', () => {
  const res = executiveIncentive(
    {
      dealValueTotal: 1000000,
      monthlySalary: 20000,
      telecallerIncentiveTotal: 15000,
    },
    PRD_DEFAULT_POLICY
  );
  assert.equal(res.value, 80500);
  assert.ok(Array.isArray(res.steps) && res.steps.length > 0);
});

test('AC-3: Manager team example: TeamRevenue Rs 10,00,000, sum quarterly salaries Rs 1,00,000 -> Rs 45,000', () => {
  const res = managerIncentive(
    {
      ownDealValueTotal: 0,
      monthlySalary: 0,
      ownTelecallerIncentiveTotal: 0,
      teamRevenue: 1000000,
      directReportQuarterlySalaries: 100000,
    },
    PRD_DEFAULT_POLICY
  );
  assert.equal(res.teamValue, 45000);
  assert.equal(res.value, 45000);
  assert.ok(Array.isArray(res.steps) && res.steps.length > 0);
});

test('AC-4: GM example: TeamRevenue Rs 10,00,000, exec QS Rs 1,00,000, manager monthly Rs 50,000 (QS Rs 1,50,000) -> Rs 37,500', () => {
  const res = gmIncentive(
    {
      teamRevenue: 1000000,
      executiveQuarterlySalaries: 100000,
      managerMonthlySalary: 50000,
    },
    PRD_DEFAULT_POLICY
  );
  assert.equal(res.value, 37500);
  assert.ok(Array.isArray(res.steps) && res.steps.length > 0);
});
