const express = require('express');
const IncentivePolicy = require('../models/IncentivePolicy');

const router = express.Router();

// Helper: Calculate marginal slab incentive for Sales Executive or Manager own sales
function calculateMarginalSlabIncentive(halfYearlyCtc, revenue, slabs) {
  const ctc = Math.max(0, Number(halfYearlyCtc) || 0);
  const rev = Math.max(0, Number(revenue) || 0);
  let remainingRev = rev;
  let totalIncentive = 0;
  const breakdown = [];

  // Sort slabs by ctcMultiplierMin
  const sortedSlabs = [...slabs].sort((a, b) => a.ctcMultiplierMin - b.ctcMultiplierMin);

  for (let i = 0; i < sortedSlabs.length; i++) {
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
        incentive: slabIncentive
      });
    } else {
      breakdown.push({
        label: slab.label || `Slab ${i + 1}`,
        slabLowerRev,
        slabUpperRev: slabUpperRev === Infinity ? 'Above' : slabUpperRev,
        revenueInSlab: 0,
        ratePercent: slab.ratePercent,
        incentive: 0
      });
    }
  }

  return { totalIncentive, breakdown };
}

// 1. GET /api/incentives/policy
router.get('/policy', async (req, res, next) => {
  try {
    let policy = await IncentivePolicy.findById('default_incentive_policy');
    if (!policy) {
      policy = new IncentivePolicy({ _id: 'default_incentive_policy' });
      await policy.save();
    }
    res.json({ success: true, policy });
  } catch (err) {
    next(err);
  }
});

// 2. PUT /api/incentives/policy - Updates any number, slab, text or condition
router.put('/policy', async (req, res, next) => {
  try {
    const updateData = req.body;
    delete updateData._id; // protect primary key

    const policy = await IncentivePolicy.findByIdAndUpdate(
      'default_incentive_policy',
      { $set: updateData },
      { new: true, upsert: true, runValidators: true }
    );

    res.json({
      success: true,
      message: 'Incentive policy updated and saved to MongoDB Atlas successfully!',
      policy
    });
  } catch (err) {
    next(err);
  }
});

// 3. POST /api/incentives/policy/reset - Reset to official ASTITTVA defaults
router.post('/policy/reset', async (req, res, next) => {
  try {
    await IncentivePolicy.findByIdAndDelete('default_incentive_policy');
    const freshPolicy = new IncentivePolicy({ _id: 'default_incentive_policy' });
    await freshPolicy.save();

    res.json({
      success: true,
      message: 'Incentive policy reset to official ASTITTVA defaults.',
      policy: freshPolicy
    });
  } catch (err) {
    next(err);
  }
});

// 4. POST /api/incentives/calculate - Reactive computation engine
router.post('/calculate', async (req, res, next) => {
  try {
    const {
      role, // 'TELECALLER' | 'SALES_EXECUTIVE' | 'MANAGER' | 'GENERAL_MANAGER'
      dealsCount = 0,
      monthlySalary = 0,
      halfYearlyCtc = 0,
      eligibleRevenue = 0,
      teamRevenue = 0,
      executiveSalaries = 0,
      managerSalary = 0,
      customPolicy = null
    } = req.body;

    // Use policy from database or custom override
    const policy = customPolicy || await IncentivePolicy.findById('default_incentive_policy') || new IncentivePolicy();

    let result = {
      role,
      calculatedIncentive: 0,
      breakdown: []
    };

    const effectiveHalfYearlyCtc = halfYearlyCtc > 0 ? halfYearlyCtc : (monthlySalary * 6);

    if (role === 'TELECALLER') {
      const deals = Math.max(0, parseInt(dealsCount, 10) || 0);
      let applicableSlab = policy.telecallerSlabs.find(s => deals >= s.minDeals && (s.maxDeals === null || deals <= s.maxDeals));
      
      let ratePerDeal = 0;
      let note = '';
      if (applicableSlab) {
        ratePerDeal = applicableSlab.ratePerDeal;
      } else if (deals > 15) {
        ratePerDeal = 8000; // default base or subject to management
        note = policy.telecallerAbove15Text;
      }

      const totalIncentive = deals * ratePerDeal;
      result = {
        role,
        dealsCount: deals,
        ratePerDeal,
        calculatedIncentive: totalIncentive,
        note,
        formula: `${deals} deals × ₹${ratePerDeal.toLocaleString('en-IN')} = ₹${totalIncentive.toLocaleString('en-IN')}`
      };
    } else if (role === 'SALES_EXECUTIVE') {
      const { totalIncentive, breakdown } = calculateMarginalSlabIncentive(
        effectiveHalfYearlyCtc,
        eligibleRevenue,
        policy.salesExecutiveSlabs
      );
      result = {
        role,
        halfYearlyCtc: effectiveHalfYearlyCtc,
        eligibleRevenue,
        calculatedIncentive: totalIncentive,
        breakdown,
        ctcRatio: effectiveHalfYearlyCtc > 0 ? (eligibleRevenue / effectiveHalfYearlyCtc).toFixed(2) : '0'
      };
    } else if (role === 'MANAGER' || role === 'DEPUTY_MANAGER' || role === 'SALES_MANAGER') {
      // 1. Own Sales Incentive
      const ownSales = calculateMarginalSlabIncentive(
        effectiveHalfYearlyCtc,
        eligibleRevenue,
        policy.salesExecutiveSlabs
      );

      // 2. Team Incentive: Rate% * max(0, Team Revenue - Deductions)
      const deductionMultiplier = policy.managerPolicy?.teamSalaryDeductionMultiplier || 1;
      const totalExecSalaries = Math.max(0, Number(executiveSalaries) || 0);
      const deductions = totalExecSalaries * deductionMultiplier;
      const remainingTeamRevenue = Math.max(0, (Number(teamRevenue) || 0) - deductions);
      const teamIncentiveRate = (policy.managerPolicy?.teamIncentiveRatePercent || 5) / 100;
      const teamIncentive = Math.round(remainingTeamRevenue * teamIncentiveRate);

      const totalIncentive = ownSales.totalIncentive + teamIncentive;

      result = {
        role,
        ownSalesIncentive: ownSales.totalIncentive,
        ownSalesBreakdown: ownSales.breakdown,
        teamRevenue: Number(teamRevenue) || 0,
        executiveSalariesDeducted: deductions,
        remainingTeamRevenue,
        teamIncentiveRatePercent: policy.managerPolicy?.teamIncentiveRatePercent || 5,
        teamIncentive,
        calculatedIncentive: totalIncentive,
        formula: `Own Sales (₹${ownSales.totalIncentive.toLocaleString('en-IN')}) + Team Incentive (5% × max(0, ₹${(Number(teamRevenue) || 0).toLocaleString('en-IN')} − ₹${deductions.toLocaleString('en-IN')}) = ₹${teamIncentive.toLocaleString('en-IN')})`
      };
    } else if (role === 'GENERAL_MANAGER') {
      // GM Incentive = Rate% * max(0, Team Revenue - Multiplier * (Exec Salaries + Manager Salary))
      const multiplier = policy.gmPolicy?.gmSalaryDeductionMultiplier || 2;
      const totalExecSalaries = Math.max(0, Number(executiveSalaries) || 0);
      const mgrSal = Math.max(0, Number(managerSalary) || 0);
      const totalSalaries = totalExecSalaries + mgrSal;
      const deductionAmount = totalSalaries * multiplier;

      const teamRev = Number(teamRevenue) || 0;
      const remainingRevenue = Math.max(0, teamRev - deductionAmount);
      const gmRate = (policy.gmPolicy?.gmIncentiveRatePercent || 3) / 100;
      const gmIncentive = Math.round(remainingRevenue * gmRate);

      result = {
        role,
        teamRevenue: teamRev,
        totalTeamSalaries: totalSalaries,
        deductionMultiplier: multiplier,
        totalDeduction: deductionAmount,
        remainingRevenue,
        gmIncentiveRatePercent: policy.gmPolicy?.gmIncentiveRatePercent || 3,
        calculatedIncentive: gmIncentive,
        formula: `${policy.gmPolicy?.gmIncentiveRatePercent || 3}% × max(0, ₹${teamRev.toLocaleString('en-IN')} − ${multiplier} × ₹${totalSalaries.toLocaleString('en-IN')}) = ₹${gmIncentive.toLocaleString('en-IN')}`
      };
    }

    res.json({ success: true, result });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
