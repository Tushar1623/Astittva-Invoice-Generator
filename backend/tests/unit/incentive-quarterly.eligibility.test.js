const test = require('node:test');
const assert = require('node:assert/strict');
const {
  computeRecognitionDate,
  getQuarterCycleForDate,
  evaluateDealEligibility,
} = require('../../src/modules/incentives/quarterly/eligibility');

const POLICY = {
  effectiveFrom: '2026-11-01',
  eligibility: {
    minClientPaymentPercent: 20,
    requireAgreementExecuted: true,
    requireFinanceVerified: true,
    requireManagementApproved: true,
    requireCommissionReceived: true,
  },
};

test('Phase 3: recognitionDate is the date the LAST condition was met and maps to Indian FY quarter', () => {
  const elig = {
    clientPayment: { met: true, date: '2026-11-05', percentPaid: 25 },
    agreementExecuted: { met: true, date: '2026-11-12' },
    financeVerified: { met: true, date: '2026-12-02' },
    managementApproved: { met: true, date: '2026-11-28' },
    commissionReceived: { met: true, date: '2026-11-20' },
  };

  const rec = computeRecognitionDate(elig, POLICY.eligibility);
  assert.equal(rec, '2026-12-02');
  const cycle = getQuarterCycleForDate(rec);
  assert.equal(cycle.cycleKey, 'FY2026-Q3');

  const janCycle = getQuarterCycleForDate('2027-01-15');
  assert.equal(janCycle.cycleKey, 'FY2026-Q4');
});

test('AC-8: Deal before policy effectiveFrom is excluded unless approved with approver and reference', () => {
  const preEffective = {
    clientPayment: { met: true, date: '2026-10-10', percentPaid: 25 },
    agreementExecuted: { met: true, date: '2026-10-15' },
    financeVerified: { met: true, date: '2026-10-20' },
    managementApproved: { met: true, date: '2026-10-22' },
    commissionReceived: { met: true, date: '2026-10-25' },
    preEffectiveOverride: { approved: false },
  };

  const excluded = evaluateDealEligibility(preEffective, POLICY);
  assert.equal(excluded.eligible, false);
  assert.equal(excluded.reason, 'BEFORE_EFFECTIVE_DATE');

  const approved = evaluateDealEligibility(
    {
      ...preEffective,
      preEffectiveOverride: { approved: true, approvedBy: 'owner', reference: 'MEMO-2026-10' },
    },
    POLICY
  );
  assert.equal(approved.eligible, true);
  assert.equal(approved.reason, 'PRE_EFFECTIVE_APPROVED');
});

test('Phase 3: Legacy unverified invoice (null eligibility) is ineligible', () => {
  const res = evaluateDealEligibility(null, POLICY);
  assert.equal(res.eligible, false);
  assert.equal(res.reason, 'LEGACY_UNVERIFIED');
});
