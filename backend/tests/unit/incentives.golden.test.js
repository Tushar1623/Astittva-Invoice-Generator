const test = require('node:test');
const assert = require('node:assert/strict');
const { calculatePolicyIncentive } = require('../../src/modules/incentives/domain/calculate');

const GOLDEN_DEFAULT_POLICY = {
  telecallerSlabs: [
    { minDeals: 1, maxDeals: 5, label: '1–5 deals', ratePerDeal: 3000 },
    { minDeals: 6, maxDeals: 10, label: '6–10 deals', ratePerDeal: 5000 },
    { minDeals: 11, maxDeals: 15, label: '11–15 deals', ratePerDeal: 8000 },
  ],
  telecallerAbove15Text: 'For more than 15 eligible deals, the applicable incentive rate shall be determined by Management in writing.',
  salesExecutiveSlabs: [
    { ctcMultiplierMin: 0, ctcMultiplierMax: 3, label: 'Up to 3× half-yearly CTC', ratePercent: 5 },
    { ctcMultiplierMin: 3, ctcMultiplierMax: 6, label: 'Above 3× to 6× CTC', ratePercent: 10 },
    { ctcMultiplierMin: 6, ctcMultiplierMax: 9, label: 'Above 6× to 9× CTC', ratePercent: 12 },
    { ctcMultiplierMin: 9, ctcMultiplierMax: 15, label: 'Above 9× to 15× CTC', ratePercent: 15 },
    { ctcMultiplierMin: 15, ctcMultiplierMax: null, label: 'Above 15× CTC', ratePercent: 18 },
  ],
  managerPolicy: {
    teamIncentiveRatePercent: 5,
    teamSalaryDeductionMultiplier: 1,
  },
  gmPolicy: {
    gmIncentiveRatePercent: 3,
    gmSalaryDeductionMultiplier: 2,
  },
};

test('golden: TELECALLER slab payouts match current formula', () => {
  assert.equal(calculatePolicyIncentive({ role: 'TELECALLER', dealsCount: 4 }, GOLDEN_DEFAULT_POLICY).calculatedIncentive, 12000);
  assert.equal(calculatePolicyIncentive({ role: 'TELECALLER', dealsCount: 8 }, GOLDEN_DEFAULT_POLICY).calculatedIncentive, 40000);
  assert.equal(calculatePolicyIncentive({ role: 'TELECALLER', dealsCount: 12 }, GOLDEN_DEFAULT_POLICY).calculatedIncentive, 96000);
  assert.equal(calculatePolicyIncentive({ role: 'TELECALLER', dealsCount: 16 }, GOLDEN_DEFAULT_POLICY).calculatedIncentive, 128000);
});

test('golden: SALES_EXECUTIVE marginal slab payouts match current formula', () => {
  const ansari = calculatePolicyIncentive({
    role: 'SALES_EXECUTIVE',
    monthlySalary: 25000,
    eligibleRevenue: 103448,
  }, GOLDEN_DEFAULT_POLICY);
  assert.equal(ansari.halfYearlyCtc, 150000);
  assert.equal(ansari.calculatedIncentive, 5172);
  assert.equal(ansari.ctcRatio, '0.69');

  const multiSlab = calculatePolicyIncentive({
    role: 'SALES_EXECUTIVE',
    halfYearlyCtc: 200000,
    eligibleRevenue: 3500000, // spans all 5 slabs: 600k@5%=30k, 600k@10%=60k, 600k@12%=72k, 1200k@15%=180k, 500k@18%=90k => 432,000
  }, GOLDEN_DEFAULT_POLICY);
  assert.equal(multiSlab.calculatedIncentive, 432000);
  assert.deepEqual(
    multiSlab.breakdown.map((b) => b.incentive),
    [30000, 60000, 72000, 180000, 90000]
  );
});

test('golden: MANAGER own sales + 5% team override matches current formula', () => {
  const res = calculatePolicyIncentive({
    role: 'MANAGER',
    halfYearlyCtc: 300000,
    eligibleRevenue: 900000, // 900k <= 3x300k => 5% = 45,000
    teamRevenue: 2000000,
    executiveSalaries: 600000, // 5% * (2,000,000 - 600,000) = 70,000
  }, GOLDEN_DEFAULT_POLICY);
  assert.equal(res.ownSalesIncentive, 45000);
  assert.equal(res.teamIncentive, 70000);
  assert.equal(res.calculatedIncentive, 115000);
});

test('golden: GENERAL_MANAGER 3% override with 2x salary deduction matches current formula', () => {
  const res = calculatePolicyIncentive({
    role: 'GENERAL_MANAGER',
    teamRevenue: 5000000,
    executiveSalaries: 600000,
    managerSalary: 300000, // 2 * (600k + 300k) = 1,800,000; 3% * 3,200,000 = 96,000
  }, GOLDEN_DEFAULT_POLICY);
  assert.equal(res.totalDeduction, 1800000);
  assert.equal(res.remainingRevenue, 3200000);
  assert.equal(res.calculatedIncentive, 96000);
});
