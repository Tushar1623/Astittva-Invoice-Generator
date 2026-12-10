/**
 * Pure incentive calculation engine matching ASTITTVA MARKETING Incentive Policy.
 * No I/O, no database calls.
 */

function calculateMarginalSlabIncentive(halfYearlyCtc, revenue, slabs = []) {
  const ctc = Math.max(0, Number(halfYearlyCtc) || 0);
  const rev = Math.max(0, Number(revenue) || 0);
  let totalIncentive = 0;
  const breakdown = [];

  const sortedSlabs = [...slabs].sort((a, b) => a.ctcMultiplierMin - b.ctcMultiplierMin);

  for (let i = 0; i < sortedSlabs.length; i += 1) {
    const slab = sortedSlabs[i];
    const slabLowerRev = slab.ctcMultiplierMin * ctc;
    const slabUpperRev = slab.ctcMultiplierMax !== null && slab.ctcMultiplierMax !== undefined
      ? slab.ctcMultiplierMax * ctc
      : Infinity;

    if (rev > slabLowerRev) {
      const revInSlab = Math.min(rev, slabUpperRev) - slabLowerRev;
      const slabIncentive = Math.round(revInSlab * (slab.ratePercent / 100));
      totalIncentive += slabIncentive;

      breakdown.push({
        label: slab.label || `Slab ${i + 1}`,
        slabLowerRev,
        slabUpperRev: slabUpperRev === Infinity ? 'Above' : slabUpperRev,
        revenueInSlab: revInSlab,
        ratePercent: slab.ratePercent,
        incentive: slabIncentive,
      });
    } else {
      breakdown.push({
        label: slab.label || `Slab ${i + 1}`,
        slabLowerRev,
        slabUpperRev: slabUpperRev === Infinity ? 'Above' : slabUpperRev,
        revenueInSlab: 0,
        ratePercent: slab.ratePercent,
        incentive: 0,
      });
    }
  }

  return { totalIncentive, breakdown };
}

function calculatePolicyIncentive(inputs, policy) {
  const {
    role,
    dealsCount = 0,
    monthlySalary = 0,
    halfYearlyCtc = 0,
    eligibleRevenue = 0,
    teamRevenue = 0,
    executiveSalaries = 0,
    managerSalary = 0,
  } = inputs || {};

  const effectiveHalfYearlyCtc = halfYearlyCtc > 0 ? Number(halfYearlyCtc) : (Number(monthlySalary) * 6);

  if (role === 'TELECALLER') {
    const deals = Math.max(0, parseInt(dealsCount, 10) || 0);
    const slabs = policy?.telecallerSlabs || [];
    const applicableSlab = slabs.find(s => deals >= s.minDeals && (s.maxDeals === null || deals <= s.maxDeals));

    let ratePerDeal = 0;
    let note = '';
    if (applicableSlab) {
      ratePerDeal = applicableSlab.ratePerDeal;
    } else if (deals > 15) {
      ratePerDeal = 8000;
      note = policy?.telecallerAbove15Text || '';
    }

    const totalIncentive = deals * ratePerDeal;
    return {
      role,
      dealsCount: deals,
      ratePerDeal,
      calculatedIncentive: totalIncentive,
      note,
      formula: `${deals} deals × ₹${ratePerDeal.toLocaleString('en-IN')} = ₹${totalIncentive.toLocaleString('en-IN')}`,
    };
  }

  if (role === 'SALES_EXECUTIVE') {
    const { totalIncentive, breakdown } = calculateMarginalSlabIncentive(
      effectiveHalfYearlyCtc,
      eligibleRevenue,
      policy?.salesExecutiveSlabs || []
    );
    return {
      role,
      halfYearlyCtc: effectiveHalfYearlyCtc,
      eligibleRevenue,
      calculatedIncentive: totalIncentive,
      breakdown,
      ctcRatio: effectiveHalfYearlyCtc > 0 ? (eligibleRevenue / effectiveHalfYearlyCtc).toFixed(2) : '0',
    };
  }

  if (role === 'MANAGER' || role === 'DEPUTY_MANAGER' || role === 'SALES_MANAGER') {
    const ownSales = calculateMarginalSlabIncentive(
      effectiveHalfYearlyCtc,
      eligibleRevenue,
      policy?.salesExecutiveSlabs || []
    );

    const deductionMultiplier = policy?.managerPolicy?.teamSalaryDeductionMultiplier || 1;
    const totalExecSalaries = Math.max(0, Number(executiveSalaries) || 0);
    const deductions = totalExecSalaries * deductionMultiplier;
    const remainingTeamRevenue = Math.max(0, (Number(teamRevenue) || 0) - deductions);
    const teamRatePct = policy?.managerPolicy?.teamIncentiveRatePercent || 5;
    const teamIncentive = Math.round(remainingTeamRevenue * (teamRatePct / 100));
    const totalIncentive = ownSales.totalIncentive + teamIncentive;

    return {
      role,
      ownSalesIncentive: ownSales.totalIncentive,
      ownSalesBreakdown: ownSales.breakdown,
      teamRevenue: Number(teamRevenue) || 0,
      executiveSalariesDeducted: deductions,
      remainingTeamRevenue,
      teamIncentiveRatePercent: teamRatePct,
      teamIncentive,
      calculatedIncentive: totalIncentive,
      formula: `Own Sales (₹${ownSales.totalIncentive.toLocaleString('en-IN')}) + Team Incentive (${teamRatePct}% × max(0, ₹${(Number(teamRevenue) || 0).toLocaleString('en-IN')} − ₹${deductions.toLocaleString('en-IN')}) = ₹${teamIncentive.toLocaleString('en-IN')})`,
    };
  }

  if (role === 'GENERAL_MANAGER') {
    const multiplier = policy?.gmPolicy?.gmSalaryDeductionMultiplier || 2;
    const totalExecSalaries = Math.max(0, Number(executiveSalaries) || 0);
    const mgrSal = Math.max(0, Number(managerSalary) || 0);
    const totalSalaries = totalExecSalaries + mgrSal;
    const deductionAmount = totalSalaries * multiplier;

    const teamRev = Number(teamRevenue) || 0;
    const remainingRevenue = Math.max(0, teamRev - deductionAmount);
    const gmRatePct = policy?.gmPolicy?.gmIncentiveRatePercent || 3;
    const gmIncentive = Math.round(remainingRevenue * (gmRatePct / 100));

    return {
      role,
      teamRevenue: teamRev,
      totalTeamSalaries: totalSalaries,
      deductionMultiplier: multiplier,
      totalDeduction: deductionAmount,
      remainingRevenue,
      gmIncentiveRatePercent: gmRatePct,
      calculatedIncentive: gmIncentive,
      formula: `${gmRatePct}% × max(0, ₹${teamRev.toLocaleString('en-IN')} − ${multiplier} × ₹${totalSalaries.toLocaleString('en-IN')}) = ₹${gmIncentive.toLocaleString('en-IN')}`,
    };
  }

  return {
    role,
    calculatedIncentive: 0,
    breakdown: [],
  };
}

module.exports = {
  calculateMarginalSlabIncentive,
  calculatePolicyIncentive,
};
