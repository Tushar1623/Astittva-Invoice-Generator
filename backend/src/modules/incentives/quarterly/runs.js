const mongoose = require('mongoose');
const teamModule = require('../../team');
const {
  telecallerIncentive,
  executiveIncentive,
  managerIncentive,
  gmIncentive,
} = require('./engine');
const { evaluateDealEligibility } = require('./eligibility');
const { getUnconfirmedParameters } = require('./policyVersions.service');

function makeHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const QuarterlyRunSchema = new mongoose.Schema(
  {
    runId: { type: String, required: true, unique: true, index: true },
    cycleKey: { type: String, required: true, index: true },
    cycleStartDate: { type: String, default: '' },
    cycleEndDate: { type: String, default: '' },
    policyVersionId: { type: String, required: true },
    policyVersionNumber: { type: Number, default: 0 },
    provisional: { type: Boolean, default: false },
    unconfirmedParameters: { type: [String], default: [] },
    status: {
      type: String,
      enum: ['DRAFT', 'REVIEWED', 'APPROVED', 'PAID', 'CLOSED'],
      default: 'DRAFT',
      index: true,
    },
    stale: {
      isStale: { type: Boolean, default: false },
      reason: { type: String, default: '' },
      markedAt: { type: Date, default: null },
    },
    correctsRunId: { type: String, default: '' },
    inputSnapshot: { type: mongoose.Schema.Types.Mixed, default: {} },
    results: { type: [mongoose.Schema.Types.Mixed], default: [] },
    summary: { type: mongoose.Schema.Types.Mixed, default: {} },
    reviewedBy: { type: String, default: '' },
    reviewedAt: { type: Date, default: null },
    approvedBy: { type: String, default: '' },
    approvedAt: { type: Date, default: null },
    paidBy: { type: String, default: '' },
    paidAt: { type: Date, default: null },
    closedBy: { type: String, default: '' },
    closedAt: { type: Date, default: null },
    createdBy: { type: String, default: '' },
  },
  { timestamps: true, collection: 'quarterly_commission_runs' }
);

function getQuarterlyRunModel() {
  return (
    mongoose.models.QuarterlyCommissionRun ||
    mongoose.model('QuarterlyCommissionRun', QuarterlyRunSchema)
  );
}

function createQuarterlyRunsRepo() {
  const Model = getQuarterlyRunModel();
  return {
    async insertRun(doc) {
      const created = await Model.create(doc);
      return created.toObject();
    },
    async getRunById(runId) {
      return Model.findOne({ runId }).lean();
    },
    async listRuns(cycleKey = null) {
      const q = cycleKey ? { cycleKey } : {};
      return Model.find(q).sort({ createdAt: -1 }).lean();
    },
    async updateRun(runId, updateFields) {
      return Model.findOneAndUpdate({ runId }, { $set: updateFields }, { new: true }).lean();
    },
  };
}

const VALID_TRANSITIONS = {
  DRAFT: 'REVIEWED',
  REVIEWED: 'APPROVED',
  APPROVED: 'PAID',
  PAID: 'CLOSED',
};

function createQuarterlyRunsService({ runsRepo, policyRepo }) {
  return {
    async listRuns(cycleKey = null) {
      return runsRepo.listRuns(cycleKey);
    },

    async getRun(runId) {
      const run = await runsRepo.getRunById(runId);
      if (!run) throw makeHttpError(404, 'Quarterly commission run not found.');
      return run;
    },

    async createRun({
      cycleKey,
      cycleStartDate = '',
      cycleEndDate = '',
      policyVersionId = null,
      policyVersion = null,
      employees = [],
      deals = [],
      reportingHistoryByEmpId = null,
      accruedHistoryByEmpId = {},
      manualTelecallerEntries = {},
      correctsRunId = '',
      createdBy = 'admin',
    }) {
      const pv = policyVersion || (policyVersionId
        ? await policyRepo.getVersionById(policyVersionId)
        : await policyRepo.findPublishedForDate(cycleStartDate || new Date().toISOString().slice(0, 10)));

      if (!pv) {
        throw makeHttpError(404, 'No matching quarterly policy version found.');
      }

      const unconfirmedParameters = getUnconfirmedParameters(pv);
      const provisional = unconfirmedParameters.length > 0;

      const findEmployeeByRef = (ref) => {
        if (!ref) return null;
        const s = String(ref);
        return employees.find((e) => e.employeeId === s || String(e._id) === s) || null;
      };

      const resolveReportingOn = async (emp, dateStr) => {
        const hasPreloaded = reportingHistoryByEmpId !== null && reportingHistoryByEmpId !== undefined;
        if (hasPreloaded) {
          const hist = reportingHistoryByEmpId instanceof Map
            ? (reportingHistoryByEmpId.get(emp.employeeId) || [])
            : (reportingHistoryByEmpId[emp.employeeId] || []);
          return teamModule.readPort.getReportingLineOn(emp.employeeId, dateStr, {
            employee: emp,
            historyEntries: hist,
          });
        }
        if (mongoose.connection?.readyState === 1) {
          return teamModule.readPort.getReportingLineOn(emp.employeeId, dateStr);
        }
        return teamModule.readPort.getReportingLineOn(emp.employeeId, dateStr, {
          employee: emp,
          historyEntries: [],
        });
      };

      // 1. Filter eligible deals for this cycle and policy version
      const eligibleDeals = [];
      const ineligibleDeals = [];
      for (const d of deals) {
        const evalRes = evaluateDealEligibility(d.eligibility || null, pv, cycleKey);
        if (evalRes.eligible) {
          eligibleDeals.push({ ...d, _recognitionDate: evalRes.recognitionDate });
        } else {
          ineligibleDeals.push({ invoiceId: String(d.invoiceId || d._id || ''), reason: evalRes.reason });
        }
      }

      // 2. Attribute deals to employees + resolve effective-dated reporting lines
      const ownDealsByEmpId = new Map();
      const telecallerDealsByEmpId = new Map();
      const teamRevByMgrId = new Map();
      const directExecQsByMgrId = new Map();
      const allExecQsByGmId = new Map();
      const mgrQsByGmId = new Map();
      const seenMgrExec = new Set();
      const seenGmExec = new Set();
      const seenGmMgr = new Set();
      const reportingOnDealDate = {};

      for (const emp of employees) {
        ownDealsByEmpId.set(emp.employeeId, []);
        telecallerDealsByEmpId.set(emp.employeeId, []);
        teamRevByMgrId.set(emp.employeeId, 0);
        directExecQsByMgrId.set(emp.employeeId, 0);
        allExecQsByGmId.set(emp.employeeId, 0);
        mgrQsByGmId.set(emp.employeeId, 0);
      }

      // Track telecaller incentive per deal if linked
      for (const d of eligibleDeals) {
        if (d.telecallerEmployeeId && telecallerDealsByEmpId.has(d.telecallerEmployeeId)) {
          telecallerDealsByEmpId.get(d.telecallerEmployeeId).push(d);
        }
        const owner = findEmployeeByRef(d.employeeId || d.teamEmployeeId);
        if (!owner) continue;
        ownDealsByEmpId.get(owner.employeeId).push(d);

        const dealDate = d._recognitionDate || d.invoiceDate || cycleStartDate;
        const rep = await resolveReportingOn(owner, dealDate);
        reportingOnDealDate[`${owner.employeeId}@${dealDate}`] = rep?.reportingTo || null;

        const mgr = rep?.reportingTo ? findEmployeeByRef(rep.reportingTo) : null;
        const dealValue = Number(d.dealValue ?? d.taxableAmount ?? 0) || 0;
        if (mgr) {
          teamRevByMgrId.set(mgr.employeeId, (teamRevByMgrId.get(mgr.employeeId) || 0) + dealValue);
          const ownerQs = (Number(owner.monthlySalary) || 0) * 3;
          const mgrKey = `${mgr.employeeId}::${owner.employeeId}`;
          if (!seenMgrExec.has(mgrKey)) {
            seenMgrExec.add(mgrKey);
            directExecQsByMgrId.set(mgr.employeeId, (directExecQsByMgrId.get(mgr.employeeId) || 0) + ownerQs);
          }

          // Walk up to GM on the same dealDate
          const mgrRep = await resolveReportingOn(mgr, dealDate);
          const gm = mgrRep?.reportingTo ? findEmployeeByRef(mgrRep.reportingTo) : null;
          if (gm && String(gm.designation).toUpperCase() === 'GENERAL_MANAGER') {
            teamRevByMgrId.set(gm.employeeId, (teamRevByMgrId.get(gm.employeeId) || 0) + dealValue);
            const gmExecKey = `${gm.employeeId}::${owner.employeeId}`;
            if (!seenGmExec.has(gmExecKey)) {
              seenGmExec.add(gmExecKey);
              allExecQsByGmId.set(gm.employeeId, (allExecQsByGmId.get(gm.employeeId) || 0) + ownerQs);
            }
            const gmMgrKey = `${gm.employeeId}::${mgr.employeeId}`;
            if (!seenGmMgr.has(gmMgrKey)) {
              seenGmMgr.add(gmMgrKey);
              const mgrQs = (Number(mgr.monthlySalary) || 0) * 3;
              mgrQsByGmId.set(gm.employeeId, (mgrQsByGmId.get(gm.employeeId) || 0) + mgrQs);
            }
          }
        }
      }

      // 3. Calculate per-person results
      const results = employees.map((emp) => {
        const role = String(emp.designation || '').toUpperCase();
        const monthlySalary = Number(emp.monthlySalary) || 0;
        const quarterlySalary = monthlySalary * 3;
        const ownDeals = ownDealsByEmpId.get(emp.employeeId) || [];
        const tcDeals = telecallerDealsByEmpId.get(emp.employeeId) || [];
        const dealValueTotal = ownDeals.reduce((s, d) => s + (Number(d.dealValue ?? d.taxableAmount ?? 0) || 0), 0);
        const ownTelecallerIncentiveTotal = ownDeals.reduce((s, d) => s + (Number(d.telecallerIncentiveAmount ?? 0) || 0), 0);

        let calc;
        if (role === 'TELECALLER') {
          const count = tcDeals.length > 0 ? tcDeals.length : ownDeals.length;
          calc = telecallerIncentive(
            {
              dealsCount: count,
              manualRateTotal: manualTelecallerEntries[emp.employeeId] ?? null,
            },
            pv
          );
        } else if (role === 'SALES_EXECUTIVE') {
          calc = executiveIncentive(
            { dealValueTotal, quarterlySalary, telecallerIncentiveTotal: ownTelecallerIncentiveTotal },
            pv
          );
        } else if (role === 'MANAGER' || role === 'DEPUTY_MANAGER' || role === 'SALES_MANAGER') {
          calc = managerIncentive(
            {
              ownDealValueTotal: dealValueTotal,
              quarterlySalary,
              ownTelecallerIncentiveTotal,
              teamRevenue: teamRevByMgrId.get(emp.employeeId) || 0,
              directReportQuarterlySalaries: directExecQsByMgrId.get(emp.employeeId) || 0,
            },
            pv
          );
        } else if (role === 'GENERAL_MANAGER') {
          calc = gmIncentive(
            {
              teamRevenue: teamRevByMgrId.get(emp.employeeId) || 0,
              executiveQuarterlySalaries: allExecQsByGmId.get(emp.employeeId) || 0,
              managerQuarterlySalary: mgrQsByGmId.get(emp.employeeId) || 0,
            },
            pv
          );
        } else {
          calc = { value: 0, unroundedValue: 0, status: 'CALCULATED', steps: [] };
        }

        // Phase 5 hooks: probation & leaving status
        const employmentStatus = String(emp.employmentStatus || emp.status || 'ACTIVE').toUpperCase();
        const isProbation = Boolean(emp.onProbation) || employmentStatus === 'PROBATION';
        const justConfirmed = Boolean(emp.confirmedInCycle);
        const leftWithoutValidReason = Boolean(emp.leftWithoutValidReason);
        const priorAccrued = Array.isArray(accruedHistoryByEmpId[emp.employeeId])
          ? accruedHistoryByEmpId[emp.employeeId]
          : [];

        const calculatedAmount = calc.value ?? 0;
        let payoutStatus = 'PAYABLE';
        let payableAmount = calc.value;
        let accruedAmount = 0;
        const steps = [...(calc.steps || [])];

        if (leftWithoutValidReason) {
          payoutStatus = 'FORFEITED_LEAVING';
          payableAmount = 0;
          steps.push({
            label: 'Leaving Without Valid Reason (PRD §5.7)',
            formula: `Calculated ₹${calculatedAmount.toLocaleString('en-IN')} forfeited -> Payout ₹0`,
            inputs: { calculatedAmount },
            result: 0,
          });
        } else if (isProbation && !justConfirmed) {
          payoutStatus = 'ACCRUED';
          payableAmount = 0;
          accruedAmount = calculatedAmount;
          steps.push({
            label: 'Probation Accrual (PRD §5.6)',
            formula: `Accrued ₹${accruedAmount.toLocaleString('en-IN')} (held until confirmation)`,
            inputs: { accruedAmount },
            result: 0,
          });
        } else if (justConfirmed && priorAccrued.length > 0) {
          const priorSum = priorAccrued.reduce((s, item) => s + (Number(item.amount) || 0), 0);
          payoutStatus = 'CONFIRMED_LUMP_SUM';
          payableAmount = calculatedAmount + priorSum;
          for (const item of priorAccrued) {
            steps.push({
              label: `Prior Probation Accrual (${item.cycleKey})`,
              formula: `Released ₹${(Number(item.amount) || 0).toLocaleString('en-IN')}`,
              inputs: { cycleKey: item.cycleKey, amount: item.amount },
              result: item.amount,
            });
          }
          steps.push({
            label: 'Confirmation Lump-Sum Payout',
            formula: `Current ₹${calculatedAmount.toLocaleString('en-IN')} + Prior Accrued ₹${priorSum.toLocaleString('en-IN')} = ₹${payableAmount.toLocaleString('en-IN')}`,
            inputs: { calculatedAmount, priorSum },
            result: payableAmount,
          });
        }

        return {
          employeeId: emp.employeeId,
          name: emp.name,
          designation: emp.designation,
          dealsCount: role === 'TELECALLER' && tcDeals.length > 0 ? tcDeals.length : ownDeals.length,
          dealIds: ownDeals.map((d) => String(d.invoiceId || d._id || '')),
          eligibleRevenue: dealValueTotal,
          quarterlySalary,
          calcStatus: calc.status,
          payoutStatus,
          calculatedValue: calc.value,
          unroundedValue: calc.unroundedValue,
          payableAmount,
          accruedAmount,
          steps,
        };
      });

      const summary = {
        totalEligibleDeals: eligibleDeals.length,
        totalIneligibleDeals: ineligibleDeals.length,
        totalCalculated: results.reduce((s, r) => s + (r.calculatedValue || 0), 0),
        totalPayable: results.reduce((s, r) => s + (r.payableAmount || 0), 0),
        totalAccrued: results.reduce((s, r) => s + (r.accruedAmount || 0), 0),
      };

      const runId = `qrun_${cycleKey}_${Date.now()}`;
      return runsRepo.insertRun({
        runId,
        cycleKey,
        cycleStartDate,
        cycleEndDate,
        policyVersionId: String(pv._id),
        policyVersionNumber: pv.version || 0,
        provisional,
        unconfirmedParameters,
        status: 'DRAFT',
        stale: { isStale: false, reason: '', markedAt: null },
        correctsRunId: correctsRunId || '',
        inputSnapshot: {
          deals: eligibleDeals.map((d) => ({
            invoiceId: String(d.invoiceId || d._id || ''),
            invoiceNumber: d.invoiceNumber || '',
            employeeId: d.employeeId || d.teamEmployeeId || '',
            dealValue: Number(d.dealValue ?? d.taxableAmount ?? 0) || 0,
            recognitionDate: d._recognitionDate || '',
          })),
          employees: employees.map((e) => ({
            employeeId: e.employeeId,
            name: e.name,
            designation: e.designation,
            monthlySalary: Number(e.monthlySalary) || 0,
            reportingTo: e.reportingTo ? String(e.reportingTo) : null,
          })),
          reportingOnDealDate,
        },
        results,
        summary,
        createdBy,
      });
    },

    async markStale(runId, reason = 'Input invoice or employee changed') {
      const run = await runsRepo.getRunById(runId);
      if (!run) throw makeHttpError(404, 'Quarterly commission run not found.');
      if (run.status === 'CLOSED') {
        throw makeHttpError(409, 'Closed runs are immutable and cannot be marked stale.');
      }
      return runsRepo.updateRun(runId, {
        stale: { isStale: true, reason, markedAt: new Date() },
      });
    },

    async transitionRun({ runId, targetStatus, actor = 'admin', actorRole = 'ADMIN' }) {
      const run = await runsRepo.getRunById(runId);
      if (!run) throw makeHttpError(404, 'Quarterly commission run not found.');
      if (run.status === 'CLOSED') {
        throw makeHttpError(409, 'Closed runs cannot be edited.');
      }
      const expectedNext = VALID_TRANSITIONS[run.status];
      if (expectedNext !== targetStatus) {
        throw makeHttpError(409, `Invalid run transition from ${run.status} to ${targetStatus}.`);
      }
      if (targetStatus === 'APPROVED' && run.stale?.isStale) {
        throw makeHttpError(409, `Cannot approve STALE run (${run.stale.reason}). Recalculate a new draft first.`);
      }

      const roleUpper = String(actorRole || '').toUpperCase();
      if (targetStatus === 'REVIEWED' && roleUpper !== 'FINANCE' && roleUpper !== 'ADMIN') {
        throw makeHttpError(403, 'Finance or ADMIN role required to mark run REVIEWED.');
      }
      if (['APPROVED', 'PAID', 'CLOSED'].includes(targetStatus) && roleUpper !== 'ADMIN') {
        throw makeHttpError(403, 'ADMIN role required for this transition.');
      }

      const now = new Date();
      const patch = { status: targetStatus };
      if (targetStatus === 'REVIEWED') {
        patch.reviewedBy = actor;
        patch.reviewedAt = now;
      } else if (targetStatus === 'APPROVED') {
        patch.approvedBy = actor;
        patch.approvedAt = now;
      } else if (targetStatus === 'PAID') {
        patch.paidBy = actor;
        patch.paidAt = now;
      } else if (targetStatus === 'CLOSED') {
        patch.closedBy = actor;
        patch.closedAt = now;
      }

      return runsRepo.updateRun(runId, patch);
    },
  };
}

module.exports = {
  QuarterlyRunSchema,
  getQuarterlyRunModel,
  createQuarterlyRunsRepo,
  createQuarterlyRunsService,
};
