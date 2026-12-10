const test = require('node:test');
const assert = require('node:assert/strict');
const {
  telecallerIncentive,
  executiveIncentive,
  managerIncentive,
  roundPayout,
} = require('../../src/modules/incentives/quarterly/engine');

const POLICY = {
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
    salaryDeduction: { multiplier: 3, salaryBasis: 'QUARTERLY' },
    deductTelecallerIncentive: true,
  },
  salesManager: {
    teamRatePercent: 5,
    teamSalaryDeduction: { multiplier: 1, salaryBasis: 'QUARTERLY' },
  },
  rounding: { unit: 1, mode: 'NEAREST' },
};

test('AC-5: Net profit <= 0 gives zero for Executive and Manager team', () => {
  const execNeg = executiveIncentive(
    { dealValueTotal: 100000, monthlySalary: 20000, telecallerIncentiveTotal: 15000 },
    POLICY
  );
  assert.equal(execNeg.netProfit, -95000);
  assert.equal(execNeg.value, 0);

  const mgrNeg = managerIncentive(
    {
      ownDealValueTotal: 0,
      monthlySalary: 30000,
      teamRevenue: 150000,
      directReportQuarterlySalaries: 200000,
    },
    POLICY
  );
  assert.equal(mgrNeg.teamValue, 0);
  assert.equal(mgrNeg.value, 0);
});

test('AC-6: Telecaller above 15 deals requires manual rate and returns no automatic amount', () => {
  const res = telecallerIncentive({ dealsCount: 16 }, POLICY);
  assert.equal(res.status, 'MANUAL_REQUIRED');
  assert.equal(res.value, null);

  const manualRes = telecallerIncentive({ dealsCount: 16, manualRateTotal: 135000 }, POLICY);
  assert.equal(manualRes.status, 'MANUAL_ENTERED');
  assert.equal(manualRes.value, 135000);
});

test('roundPayout rounds to nearest rupee by default', () => {
  assert.equal(roundPayout(100.4), 100);
  assert.equal(roundPayout(100.5), 101);
});
