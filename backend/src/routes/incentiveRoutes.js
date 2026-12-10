const express = require('express');
const IncentivePolicy = require('../models/IncentivePolicy');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { createPolicyVersionsService, previewPolicyComparison } = require('../modules/incentives/policyVersions');
const { calculatePolicyIncentive } = require('../modules/incentives/domain/calculate');

const router = express.Router();
const policyVersionsService = createPolicyVersionsService();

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

// 5. GET /api/incentives/commissions - Comprehensive Aggregation across Invoices & Team Employees
router.get('/commissions', async (req, res, next) => {
  try {
    const { cycle = 'all', year = 2026 } = req.query;
    const targetYear = parseInt(year, 10) || 2026;

    // 1. Fetch current policy
    let policy = await IncentivePolicy.findById('default_incentive_policy');
    if (!policy) {
      policy = new IncentivePolicy({ _id: 'default_incentive_policy' });
    }

    // 2. Fetch all active employees and divisions from Team Management DB
    const { Employee, Division } = require('../team/models');
    const [employees, divisions] = await Promise.all([
      Employee.find({ status: { $in: ['ACTIVE', 'ON_LEAVE'] } })
        .select('employeeId name designation division branch monthlySalary annualCTC reportingTo')
        .sort({ employeeId: 1 })
        .lean(),
      Division.find({}).select('divisionName').lean()
    ]);

    const divMap = new Map(divisions.map(d => [String(d._id), d.divisionName]));

    // 3. Query invoices from Invoices DB
    const { getInvoicesCollection } = require('../config/db');
    const invoicesCol = getInvoicesCollection();
    const invoiceQuery = { status: { $ne: 'trash' } };

    // Date filtering based on cycle
    // Policy definitions:
    // Cycle 1: 1st April to 30th September of targetYear
    // Cycle 2: 1st October of targetYear to 31st March of targetYear + 1
    if (cycle === 'Cycle 1') {
      const start = `${targetYear}-04-01`;
      const end = `${targetYear}-09-30`;
      invoiceQuery.invoiceDate = { $gte: start, $lte: end };
    } else if (cycle === 'Cycle 2') {
      const start = `${targetYear}-10-01`;
      const end = `${targetYear + 1}-03-31`;
      invoiceQuery.invoiceDate = { $gte: start, $lte: end };
    }

    const allInvoices = await invoicesCol.find(invoiceQuery).sort({ invoiceDate: -1 }).toArray();

    // 4. Map invoices to employees
    const employeeInvoicesMap = new Map();
    const unassignedInvoices = [];

    for (const emp of employees) {
      employeeInvoicesMap.set(emp.employeeId, []);
    }

    for (const inv of allInvoices) {
      let matchedEmp = null;
      if (inv.teamEmployeeId) {
        matchedEmp = employees.find(e => e.employeeId === inv.teamEmployeeId || String(e._id) === inv.teamEmployeeId);
      }
      if (!matchedEmp && inv.teamEmployeeName) {
        matchedEmp = employees.find(e => e.name && e.name.toLowerCase().trim() === inv.teamEmployeeName.toLowerCase().trim());
      }

      if (matchedEmp) {
        if (!employeeInvoicesMap.has(matchedEmp.employeeId)) {
          employeeInvoicesMap.set(matchedEmp.employeeId, []);
        }
        employeeInvoicesMap.get(matchedEmp.employeeId).push(inv);
      } else {
        unassignedInvoices.push({
          _id: String(inv._id),
          invoiceNumber: inv.invoiceNumber,
          displayInvoiceNumber: inv.displayInvoiceNumber || inv.invoiceNumber,
          invoiceDate: inv.invoiceDate,
          clientName: inv.clientName || '',
          projectName: inv.projectName || '',
          taxableAmount: inv.financials?.taxableAmount || (inv.pricePerUnit * (inv.quantity || 1)) || 0,
          cvAmount: Number(inv.cvAmount) || 0
        });
      }
    }

    // 5. Pre-calculate sales executives and managers data for override calculations
    const empCalcMap = new Map();

    for (const emp of employees) {
      const empInvs = employeeInvoicesMap.get(emp.employeeId) || [];
      const dealsCount = empInvs.length;
      const totalRevenue = empInvs.reduce((sum, inv) => {
        return sum + (Number(inv.financials?.taxableAmount) || (Number(inv.pricePerUnit) * (Number(inv.quantity) || 1)) || 0);
      }, 0);
      const totalCvAmount = empInvs.reduce((sum, inv) => sum + (Number(inv.cvAmount) || 0), 0);

      const monthlySalary = Number(emp.monthlySalary) || 0;
      const annualCTC = Number(emp.annualCTC) || (monthlySalary * 12);
      const halfYearlyCtc = monthlySalary * 6;

      empCalcMap.set(String(emp._id), {
        emp,
        invoices: empInvs,
        dealsCount,
        totalRevenue,
        totalCvAmount,
        monthlySalary,
        annualCTC,
        halfYearlyCtc
      });
    }

    // 6. Calculate commission per employee
    const employeeResults = [];

    for (const emp of employees) {
      const data = empCalcMap.get(String(emp._id));
      const { dealsCount, totalRevenue, totalCvAmount, monthlySalary, annualCTC, halfYearlyCtc, invoices } = data;

      let commission = 0;
      let ctcMultiple = halfYearlyCtc > 0 ? Number((totalRevenue / halfYearlyCtc).toFixed(2)) : 0;
      let slabBadge = '';
      let slabBreakdown = [];
      let formula = '';
      let teamMetrics = null;

      if (emp.designation === 'TELECALLER') {
        let applicableSlab = policy.telecallerSlabs.find(s => dealsCount >= s.minDeals && (s.maxDeals === null || dealsCount <= s.maxDeals));
        let ratePerDeal = 0;
        if (applicableSlab) {
          ratePerDeal = applicableSlab.ratePerDeal;
          slabBadge = applicableSlab.label;
        } else if (dealsCount > 15) {
          ratePerDeal = 8000;
          slabBadge = '>15 deals';
        } else {
          slabBadge = '0 deals';
        }
        commission = dealsCount * ratePerDeal;
        formula = `${dealsCount} deals × ₹${ratePerDeal.toLocaleString('en-IN')} = ₹${commission.toLocaleString('en-IN')}`;
      } else if (emp.designation === 'SALES_EXECUTIVE') {
        const { totalIncentive, breakdown } = calculateMarginalSlabIncentive(
          halfYearlyCtc,
          totalRevenue,
          policy.salesExecutiveSlabs
        );
        commission = totalIncentive;
        slabBreakdown = breakdown;

        // Current slab badge
        if (ctcMultiple <= 3) slabBadge = 'Up to 3× CTC (5%)';
        else if (ctcMultiple <= 6) slabBadge = '3×–6× CTC (10%)';
        else if (ctcMultiple <= 9) slabBadge = '6×–9× CTC (12%)';
        else if (ctcMultiple <= 15) slabBadge = '9×–15× CTC (15%)';
        else slabBadge = 'Above 15× CTC (18%)';

        formula = `Marginal CTC Slabs on ₹${totalRevenue.toLocaleString('en-IN')} (${ctcMultiple}× of ₹${halfYearlyCtc.toLocaleString('en-IN')}) = ₹${commission.toLocaleString('en-IN')}`;
      } else if (['MANAGER', 'DEPUTY_MANAGER', 'SALES_MANAGER'].includes(emp.designation)) {
        // 1. Own sales
        const ownSales = calculateMarginalSlabIncentive(
          halfYearlyCtc,
          totalRevenue,
          policy.salesExecutiveSlabs
        );

        // 2. Subordinates reporting to this manager (or in same division if reportingTo not explicitly set)
        const reportingExecs = employees.filter(e => {
          if (e._id.equals ? e._id.equals(emp._id) : String(e._id) === String(emp._id)) return false;
          if (e.reportingTo && (e.reportingTo.equals ? e.reportingTo.equals(emp._id) : String(e.reportingTo) === String(emp._id))) return true;
          if (e.designation === 'SALES_EXECUTIVE' && emp.division && (e.division?.equals ? e.division.equals(emp.division) : String(e.division) === String(emp.division))) return true;
          return false;
        });

        const teamRevenue = reportingExecs.reduce((sum, e) => {
          const eData = empCalcMap.get(String(e._id));
          return sum + (eData ? eData.totalRevenue : 0);
        }, 0);

        const totalExecHalfYearlySalaries = reportingExecs.reduce((sum, e) => {
          return sum + (Number(e.monthlySalary) || 0) * 6;
        }, 0);

        const multiplier = policy.managerPolicy?.teamSalaryDeductionMultiplier || 1;
        const deductions = totalExecHalfYearlySalaries * multiplier;
        const netTeamRevenue = Math.max(0, teamRevenue - deductions);
        const teamRate = (policy.managerPolicy?.teamIncentiveRatePercent || 5) / 100;
        const teamIncentive = Math.round(netTeamRevenue * teamRate);

        commission = ownSales.totalIncentive + teamIncentive;
        slabBreakdown = ownSales.breakdown;
        slabBadge = `Own Sales + 5% Team Override`;

        teamMetrics = {
          reportingMembersCount: reportingExecs.length,
          teamRevenue,
          executiveSalariesDeducted: deductions,
          netTeamRevenue,
          teamIncentiveRatePercent: policy.managerPolicy?.teamIncentiveRatePercent || 5,
          teamIncentive,
          ownSalesIncentive: ownSales.totalIncentive
        };

        formula = `Own (₹${ownSales.totalIncentive.toLocaleString('en-IN')}) + Team (5% × max(0, ₹${teamRevenue.toLocaleString('en-IN')} − ₹${deductions.toLocaleString('en-IN')}) = ₹${teamIncentive.toLocaleString('en-IN')})`;
      } else if (emp.designation === 'GENERAL_MANAGER') {
        // Find division team (or all sales team under oversight)
        const divisionTeam = employees.filter(e => {
          if (e.designation === 'GENERAL_MANAGER') return false;
          if (emp.division && (e.division?.equals ? e.division.equals(emp.division) : String(e.division) === String(emp.division))) return true;
          return true; // if GM oversees all
        });

        const divisionRevenue = divisionTeam.reduce((sum, e) => {
          const eData = empCalcMap.get(String(e._id));
          return sum + (eData ? eData.totalRevenue : 0);
        }, 0);

        const totalTeamSalaries = divisionTeam.reduce((sum, e) => {
          return sum + (Number(e.monthlySalary) || 0) * 6;
        }, 0);

        const multiplier = policy.gmPolicy?.gmSalaryDeductionMultiplier || 2;
        const deductions = totalTeamSalaries * multiplier;
        const netRevenue = Math.max(0, divisionRevenue - deductions);
        const gmRate = (policy.gmPolicy?.gmIncentiveRatePercent || 3) / 100;
        const gmIncentive = Math.round(netRevenue * gmRate);

        commission = gmIncentive;
        slabBadge = `3% Division Override (2× Salary Deduction)`;

        teamMetrics = {
          divisionTeamCount: divisionTeam.length,
          divisionRevenue,
          totalTeamSalaries,
          deductionMultiplier: multiplier,
          totalDeductions: deductions,
          netRevenue,
          gmIncentiveRatePercent: policy.gmPolicy?.gmIncentiveRatePercent || 3
        };

        formula = `3% × max(0, ₹${divisionRevenue.toLocaleString('en-IN')} − 2×₹${totalTeamSalaries.toLocaleString('en-IN')}) = ₹${gmIncentive.toLocaleString('en-IN')}`;
      }

      employeeResults.push({
        _id: String(emp._id),
        employeeId: emp.employeeId,
        name: emp.name,
        designation: emp.designation,
        divisionName: emp.division ? divMap.get(String(emp.division)) || '' : '',
        monthlySalary,
        annualCTC,
        halfYearlyCtc,
        dealsCount,
        totalRevenue,
        totalCvAmount,
        ctcMultiple,
        slabBadge,
        commission,
        slabBreakdown,
        formula,
        teamMetrics,
        invoices: invoices.map(i => ({
          _id: String(i._id),
          invoiceNumber: i.invoiceNumber,
          displayInvoiceNumber: i.displayInvoiceNumber || i.invoiceNumber,
          invoiceDate: i.invoiceDate,
          clientName: i.clientName || '',
          projectName: i.projectName || '',
          flatNumber: i.flatNumber || '',
          taxableAmount: i.financials?.taxableAmount || (i.pricePerUnit * (i.quantity || 1)) || 0,
          cvAmount: Number(i.cvAmount) || 0
        }))
      });
    }

    // 7. Overall Summary
    const totalCompanyRevenue = allInvoices.reduce((sum, inv) => {
      return sum + (Number(inv.financials?.taxableAmount) || (Number(inv.pricePerUnit) * (Number(inv.quantity) || 1)) || 0);
    }, 0);
    const totalCompanyCv = allInvoices.reduce((sum, inv) => sum + (Number(inv.cvAmount) || 0), 0);
    const totalCommissionsPayable = employeeResults.reduce((sum, e) => sum + e.commission, 0);

    const sortedByCommission = [...employeeResults].sort((a, b) => b.commission - a.commission);
    const topPerformer = sortedByCommission.length > 0 && sortedByCommission[0].commission > 0 ? {
      name: sortedByCommission[0].name,
      employeeId: sortedByCommission[0].employeeId,
      designation: sortedByCommission[0].designation,
      commission: sortedByCommission[0].commission,
      totalRevenue: sortedByCommission[0].totalRevenue
    } : null;

    res.json({
      success: true,
      cycle,
      year: targetYear,
      summary: {
        totalInvoices: allInvoices.length,
        totalCompanyRevenue,
        totalCompanyCv,
        totalCommissionsPayable,
        topPerformer
      },
      employees: employeeResults,
      unassignedInvoices
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================================================
// PHASE A: VERSIONED INCENTIVE POLICY & COMMISSION RUNS (/api/v1/incentives)
// ==========================================================================

router.get('/policy-versions', requireAuth, async (req, res, next) => {
  try {
    const policyKey = req.query.policyKey || 'default';
    const versions = await policyVersionsService.listVersions(policyKey);
    res.json({ success: true, versions });
  } catch (err) {
    next(err);
  }
});

router.get('/policy-versions/:id', requireAuth, async (req, res, next) => {
  try {
    const version = await policyVersionsService.getVersion(req.params.id);
    res.json({ success: true, version });
  } catch (err) {
    next(err);
  }
});

router.post('/policy-versions/draft', requireAdmin, async (req, res, next) => {
  try {
    const draft = await policyVersionsService.createDraft({
      policyKey: req.body?.policyKey || 'default',
      createdBy: req.user?.email || 'admin',
    });
    res.status(201).json({ success: true, version: draft });
  } catch (err) {
    next(err);
  }
});

router.patch('/policy-versions/:id', requireAdmin, async (req, res, next) => {
  try {
    const updated = await policyVersionsService.updateDraft(req.params.id, {
      expectedVersion: req.body?.version,
      content: req.body?.content,
      changeNote: req.body?.changeNote,
      updatedBy: req.user?.email || 'admin',
    });
    res.json({ success: true, version: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/policy-versions/:id/publish', requireAdmin, async (req, res, next) => {
  try {
    const published = await policyVersionsService.publishVersion(req.params.id, {
      effectiveFrom: req.body?.effectiveFrom,
      changeNote: req.body?.changeNote,
      publishedBy: req.user?.email || 'admin',
    });
    res.json({ success: true, version: published });
  } catch (err) {
    next(err);
  }
});

router.post('/policy-versions/:id/archive', requireAdmin, async (req, res, next) => {
  try {
    const archived = await policyVersionsService.archiveVersion(req.params.id, {
      archivedBy: req.user?.email || 'admin',
    });
    res.json({ success: true, version: archived });
  } catch (err) {
    next(err);
  }
});

router.post('/runs', requireAdmin, async (req, res, next) => {
  try {
    const { cycle = 'Cycle 2', year = 2026 } = req.body || {};
    const targetYear = parseInt(year, 10) || 2026;
    const { Employee } = require('../team/models');
    const { getInvoicesCollection } = require('../config/db');

    const employees = await Employee.find({ status: { $in: ['ACTIVE', 'ON_LEAVE'] } })
      .select('employeeId name designation division branch monthlySalary annualCTC reportingTo')
      .lean();

    const invoiceQuery = { status: { $ne: 'trash' } };
    if (cycle === 'Cycle 1') {
      invoiceQuery.invoiceDate = { $gte: `${targetYear}-04-01`, $lte: `${targetYear}-09-30` };
    } else if (cycle === 'Cycle 2') {
      invoiceQuery.invoiceDate = { $gte: `${targetYear}-10-01`, $lte: `${targetYear + 1}-03-31` };
    }
    const invoices = await getInvoicesCollection().find(invoiceQuery).toArray();

    const run = await policyVersionsService.runCycle({
      cycle,
      year: targetYear,
      employees,
      invoices,
      createdBy: req.user?.email || 'admin',
    });
    res.status(201).json({ success: true, run });
  } catch (err) {
    next(err);
  }
});

router.get('/runs', requireAuth, async (req, res, next) => {
  try {
    const runs = await policyVersionsService.listRuns(req.query.cycleKey || null);
    res.json({ success: true, runs });
  } catch (err) {
    next(err);
  }
});

router.get('/runs/:runId', requireAuth, async (req, res, next) => {
  try {
    const run = await policyVersionsService.getRun(req.params.runId);
    res.json({ success: true, run });
  } catch (err) {
    next(err);
  }
});

router.post('/calculate/preview', requireAuth, async (req, res, next) => {
  try {
    const { versionIds = [], inputs = {} } = req.body || {};
    if (!Array.isArray(versionIds) || versionIds.length === 0) {
      return res.status(400).json({ success: false, error: 'versionIds array is required.' });
    }
    const versions = [];
    for (const id of versionIds) {
      if (id === 'current') {
        let p = await IncentivePolicy.findById('default_incentive_policy').lean();
        if (!p) p = new IncentivePolicy({ _id: 'default_incentive_policy' }).toObject();
        versions.push({ _id: 'current', version: 0, status: 'PUBLISHED', effectiveFrom: '', changeNote: 'Active policy', content: p });
      } else {
        versions.push(await policyVersionsService.getVersion(id));
      }
    }
    const preview = previewPolicyComparison(versions, inputs);
    res.json({ success: true, ...preview });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
