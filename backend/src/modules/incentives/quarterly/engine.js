/**
 * Pure Quarterly Incentive Calculation Engine (PRD §5.1–§5.8).
 * No DB, no clock, no I/O. Money is integer rupees rounded at final per-person result.
 */

function roundPayout(amount, rounding = { unit: 1, mode: 'NEAREST' }) {
  const num = Number(amount) || 0;
  const unit = Math.max(1, Number(rounding?.unit) || 1);
  const mode = String(rounding?.mode || 'NEAREST').toUpperCase();
  if (mode === 'FLOOR') return Math.floor(num / unit) * unit;
  if (mode === 'CEIL') return Math.ceil(num / unit) * unit;
  return Math.round(num / unit) * unit;
}

function telecallerIncentive({ dealsCount = 0, manualRateTotal = null } = {}, policy = {}) {
  const E = Math.max(0, parseInt(dealsCount, 10) || 0);
  const slabs = policy?.telecaller?.slabs || [];
  const rounding = policy?.rounding;

  if (E === 0) {
    return {
      value: 0,
      unroundedValue: 0,
      dealsCount: 0,
      ratePerDeal: 0,
      status: 'CALCULATED',
      steps: [{ label: 'Telecaller Deals', formula: '0 deals × ₹0 = ₹0', inputs: { E: 0, ratePerDeal: 0 }, result: 0 }],
    };
  }

  const maxSlabMax = slabs.reduce((m, s) => Math.max(m, Number(s.max) || 0), 0);
  if (E > (maxSlabMax || 15)) {
    if (manualRateTotal !== null && manualRateTotal !== undefined && manualRateTotal !== '') {
      const raw = Math.max(0, Number(manualRateTotal) || 0);
      const val = roundPayout(raw, rounding);
      return {
        value: val,
        unroundedValue: raw,
        dealsCount: E,
        ratePerDeal: null,
        status: 'MANUAL_ENTERED',
        steps: [
          {
            label: 'Telecaller (>15 deals, Management Manual Entry)',
            formula: `${E} deals — Management entered ₹${val.toLocaleString('en-IN')}`,
            inputs: { E, manualRateTotal: raw },
            result: val,
          },
        ],
      };
    }
    return {
      value: null,
      unroundedValue: null,
      dealsCount: E,
      ratePerDeal: null,
      status: 'MANUAL_REQUIRED',
      steps: [
        {
          label: 'Telecaller (>15 deals)',
          formula: `${E} deals > 15: MANUAL_REQUIRED (no automatic rate)`,
          inputs: { E },
          result: null,
        },
      ],
    };
  }

  const slab = slabs.find((s) => E >= Number(s.min) && E <= Number(s.max));
  const ratePerDeal = slab ? Number(slab.ratePerDeal) || 0 : 0;
  const unrounded = E * ratePerDeal;
  const value = roundPayout(unrounded, rounding);

  return {
    value,
    unroundedValue: unrounded,
    dealsCount: E,
    ratePerDeal,
    status: 'CALCULATED',
    steps: [
      {
        label: `Telecaller Slab (${slab ? `${slab.min}-${slab.max}` : 'N/A'} deals)`,
        formula: `${E} deals × ₹${ratePerDeal.toLocaleString('en-IN')} = ₹${value.toLocaleString('en-IN')}`,
        inputs: { E, ratePerDeal },
        result: value,
      },
    ],
  };
}

function executiveIncentive(
  { dealValueTotal = 0, monthlySalary = 0, quarterlySalary = null, telecallerIncentiveTotal = 0 } = {},
  policy = {}
) {
  const V = Math.max(0, Number(dealValueTotal) || 0);
  const QS =
    quarterlySalary !== null && quarterlySalary !== undefined
      ? Math.max(0, Number(quarterlySalary) || 0)
      : Math.max(0, Number(monthlySalary) || 0) * 3;
  const multiplier = Number(policy?.salesExecutive?.salaryDeduction?.multiplier ?? 3);
  const salaryDeduction = multiplier * QS;
  const deductTI = policy?.salesExecutive?.deductTelecallerIncentive !== false;
  const TI = deductTI ? Math.max(0, Number(telecallerIncentiveTotal) || 0) : 0;
  const netProfit = V - salaryDeduction - TI;
  const eligibleProfit = Math.max(0, netProfit);
  const ratePercent = Number(policy?.salesExecutive?.netProfitRatePercent ?? 10);
  const unrounded = eligibleProfit * (ratePercent / 100);
  const value = roundPayout(unrounded, policy?.rounding);

  return {
    value,
    unroundedValue: unrounded,
    dealValueTotal: V,
    quarterlySalary: QS,
    salaryDeduction,
    telecallerIncentiveDeducted: TI,
    netProfit,
    status: 'CALCULATED',
    steps: [
      {
        label: 'Quarterly Salary (QS)',
        formula: `₹${QS.toLocaleString('en-IN')}`,
        inputs: { monthlySalary: Number(monthlySalary) || 0, quarterlySalary: QS },
        result: QS,
      },
      {
        label: `Salary Deduction (${multiplier}× QS)`,
        formula: `${multiplier} × ₹${QS.toLocaleString('en-IN')} = ₹${salaryDeduction.toLocaleString('en-IN')}`,
        inputs: { multiplier, QS },
        result: salaryDeduction,
      },
      {
        label: 'Net Profit',
        formula: `₹${V.toLocaleString('en-IN')} − ₹${salaryDeduction.toLocaleString('en-IN')} − ₹${TI.toLocaleString('en-IN')} = ₹${netProfit.toLocaleString('en-IN')}`,
        inputs: { V, salaryDeduction, TI },
        result: netProfit,
      },
      {
        label: `Executive Incentive (${ratePercent}% of max(0, NetProfit))`,
        formula: `${ratePercent}% × ₹${eligibleProfit.toLocaleString('en-IN')} = ₹${value.toLocaleString('en-IN')}`,
        inputs: { ratePercent, eligibleProfit, unrounded },
        result: value,
      },
    ],
  };
}

function managerIncentive(
  {
    ownDealValueTotal = 0,
    monthlySalary = 0,
    quarterlySalary = null,
    ownTelecallerIncentiveTotal = 0,
    teamRevenue = 0,
    directReportQuarterlySalaries = 0,
  } = {},
  policy = {}
) {
  const own = executiveIncentive(
    {
      dealValueTotal: ownDealValueTotal,
      monthlySalary,
      quarterlySalary,
      telecallerIncentiveTotal: ownTelecallerIncentiveTotal,
    },
    policy
  );

  const teamRev = Math.max(0, Number(teamRevenue) || 0);
  const reportQS = Math.max(0, Number(directReportQuarterlySalaries) || 0);
  const teamMultiplier = Number(policy?.salesManager?.teamSalaryDeduction?.multiplier ?? 1);
  const teamDeduction = teamMultiplier * reportQS;
  const remainingTeamRevenue = Math.max(0, teamRev - teamDeduction);
  const teamRatePercent = Number(policy?.salesManager?.teamRatePercent ?? 5);
  const teamUnrounded = remainingTeamRevenue * (teamRatePercent / 100);
  const teamValue = roundPayout(teamUnrounded, policy?.rounding);

  const totalUnrounded = own.unroundedValue + teamUnrounded;
  const value = roundPayout(totalUnrounded, policy?.rounding);

  return {
    value,
    unroundedValue: totalUnrounded,
    ownValue: own.value,
    teamValue,
    teamRevenue: teamRev,
    teamDeduction,
    remainingTeamRevenue,
    status: 'CALCULATED',
    steps: [
      ...own.steps.map((s) => ({ ...s, label: `Own Sales — ${s.label}` })),
      {
        label: `Manager Team Deduction (${teamMultiplier}× Direct Report QS)`,
        formula: `${teamMultiplier} × ₹${reportQS.toLocaleString('en-IN')} = ₹${teamDeduction.toLocaleString('en-IN')}`,
        inputs: { teamMultiplier, directReportQuarterlySalaries: reportQS },
        result: teamDeduction,
      },
      {
        label: `Manager Team Incentive (${teamRatePercent}%)`,
        formula: `${teamRatePercent}% × max(0, ₹${teamRev.toLocaleString('en-IN')} − ₹${teamDeduction.toLocaleString('en-IN')}) = ₹${teamValue.toLocaleString('en-IN')}`,
        inputs: { teamRatePercent, teamRev, teamDeduction, remainingTeamRevenue },
        result: teamValue,
      },
      {
        label: 'Manager Total Incentive (Own + Team)',
        formula: `₹${own.value.toLocaleString('en-IN')} + ₹${teamValue.toLocaleString('en-IN')} = ₹${value.toLocaleString('en-IN')}`,
        inputs: { ownValue: own.value, teamValue, unrounded: totalUnrounded },
        result: value,
      },
    ],
  };
}

function gmIncentive(
  {
    teamRevenue = 0,
    executiveQuarterlySalaries = 0,
    managerMonthlySalary = 0,
    managerQuarterlySalary = null,
  } = {},
  policy = {}
) {
  const teamRev = Math.max(0, Number(teamRevenue) || 0);
  const execQS = Math.max(0, Number(executiveQuarterlySalaries) || 0);
  const mgrQS =
    managerQuarterlySalary !== null && managerQuarterlySalary !== undefined
      ? Math.max(0, Number(managerQuarterlySalary) || 0)
      : Math.max(0, Number(managerMonthlySalary) || 0) * 3;

  const execMult = Number(policy?.generalManager?.executiveSalaryDeduction?.multiplier ?? 1);
  const mgrMult = Number(policy?.generalManager?.managerSalaryDeduction?.multiplier ?? 1);
  const execDeduction = execMult * execQS;
  const mgrDeduction = mgrMult * mgrQS;
  const remainingRevenue = Math.max(0, teamRev - execDeduction - mgrDeduction);
  const ratePercent = Number(policy?.generalManager?.teamRatePercent ?? 5);
  const unrounded = remainingRevenue * (ratePercent / 100);
  const value = roundPayout(unrounded, policy?.rounding);

  return {
    value,
    unroundedValue: unrounded,
    teamRevenue: teamRev,
    execDeduction,
    mgrDeduction,
    remainingRevenue,
    status: 'CALCULATED',
    steps: [
      {
        label: 'GM Salary Deductions',
        formula: `Exec (${execMult}× ₹${execQS.toLocaleString('en-IN')}) + Mgr (${mgrMult}× ₹${mgrQS.toLocaleString('en-IN')}) = ₹${(execDeduction + mgrDeduction).toLocaleString('en-IN')}`,
        inputs: { execMult, execQS, mgrMult, mgrQS },
        result: execDeduction + mgrDeduction,
      },
      {
        label: `GM Team Incentive (${ratePercent}%)`,
        formula: `${ratePercent}% × max(0, ₹${teamRev.toLocaleString('en-IN')} − ₹${execDeduction.toLocaleString('en-IN')} − ₹${mgrDeduction.toLocaleString('en-IN')}) = ₹${value.toLocaleString('en-IN')}`,
        inputs: { ratePercent, teamRev, execDeduction, mgrDeduction, remainingRevenue, unrounded },
        result: value,
      },
    ],
  };
}

function calculateQuarterlyIncentive(inputs = {}, policy = {}) {
  const role = String(inputs.role || '').toUpperCase();
  if (role === 'TELECALLER') return telecallerIncentive(inputs, policy);
  if (role === 'SALES_EXECUTIVE') return executiveIncentive(inputs, policy);
  if (role === 'MANAGER' || role === 'DEPUTY_MANAGER' || role === 'SALES_MANAGER') {
    return managerIncentive(inputs, policy);
  }
  if (role === 'GENERAL_MANAGER') return gmIncentive(inputs, policy);
  return { value: 0, unroundedValue: 0, status: 'CALCULATED', steps: [] };
}

module.exports = {
  roundPayout,
  telecallerIncentive,
  executiveIncentive,
  managerIncentive,
  gmIncentive,
  calculateQuarterlyIncentive,
};
