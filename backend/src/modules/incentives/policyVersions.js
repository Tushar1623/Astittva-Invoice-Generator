const mongoose = require('mongoose');
const { calculatePolicyIncentive } = require('./domain/calculate');
const teamModule = require('../team');

const PolicyVersionSchema = new mongoose.Schema({
  policyKey: { type: String, default: 'default', index: true },
  version: { type: Number, required: true },
  status: { type: String, enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'], default: 'DRAFT', index: true },
  effectiveFrom: { type: String, default: '' }, // YYYY-MM-DD (IST)
  content: { type: mongoose.Schema.Types.Mixed, required: true },
  changeNote: { type: String, default: '' },
  createdBy: { type: String, default: '' },
  updatedBy: { type: String, default: '' },
  publishedBy: { type: String, default: '' },
  publishedAt: { type: Date, default: null },
  archivedAt: { type: Date, default: null },
}, { timestamps: true });

PolicyVersionSchema.index({ policyKey: 1, version: 1 }, { unique: true });

const CommissionRunSchema = new mongoose.Schema({
  runId: { type: String, required: true, unique: true, index: true },
  cycleKey: { type: String, required: true, index: true },
  cycle: { type: String, required: true },
  year: { type: Number, required: true },
  policyVersionId: { type: String, required: true },
  policyVersionNumber: { type: Number, required: true },
  status: { type: String, enum: ['OPEN', 'CLOSED', 'STALE'], default: 'OPEN', index: true },
  summary: { type: mongoose.Schema.Types.Mixed, default: {} },
  employees: { type: [mongoose.Schema.Types.Mixed], default: [] },
  unassignedInvoices: { type: [mongoose.Schema.Types.Mixed], default: [] },
  createdBy: { type: String, default: '' },
  closedBy: { type: String, default: '' },
  closedAt: { type: Date, default: null },
}, { timestamps: true });

function getPolicyVersionModel() {
  return mongoose.models.IncentivePolicyVersion ||
    mongoose.model('IncentivePolicyVersion', PolicyVersionSchema, 'incentive_policy_versions');
}

function getCommissionRunModel() {
  return mongoose.models.CommissionRun ||
    mongoose.model('CommissionRun', CommissionRunSchema, 'commission_runs');
}

function makeHttpError(status, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  Object.assign(err, extra);
  return err;
}

/**
 * Compute default next cycle start date (Cycle 1: Apr 1, Cycle 2: Oct 1) from a YYYY-MM-DD or Date.
 */
function getNextCycleStartDate(refDate = new Date()) {
  const d = refDate instanceof Date ? refDate : new Date(refDate);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1; // 1..12
  if (month < 4) return `${year}-04-01`;
  if (month < 10) return `${year}-10-01`;
  return `${year + 1}-04-01`;
}

function createMongooseRepo() {
  const PolicyVersion = getPolicyVersionModel();
  const CommissionRun = getCommissionRunModel();

  return {
    async listVersions(policyKey = 'default') {
      return PolicyVersion.find({ policyKey }).sort({ version: -1 }).lean();
    },
    async getVersionById(id) {
      return PolicyVersion.findById(id).lean();
    },
    async findDraft(policyKey = 'default') {
      return PolicyVersion.findOne({ policyKey, status: 'DRAFT' }).lean();
    },
    async findLatestPublished(policyKey = 'default') {
      return PolicyVersion.findOne({ policyKey, status: 'PUBLISHED' }).sort({ version: -1 }).lean();
    },
    async findMaxVersionNumber(policyKey = 'default') {
      const top = await PolicyVersion.findOne({ policyKey }).sort({ version: -1 }).select('version').lean();
      return top ? top.version : 0;
    },
    async findPublishedForDate(dateStr, policyKey = 'default') {
      const match = await PolicyVersion.findOne({
        policyKey,
        status: { $in: ['PUBLISHED', 'ARCHIVED'] },
        effectiveFrom: { $ne: '', $lte: dateStr },
      }).sort({ effectiveFrom: -1, version: -1 }).lean();
      if (match) return match;
      return PolicyVersion.findOne({ policyKey, status: 'PUBLISHED' }).sort({ version: -1 }).lean();
    },
    async insertVersion(doc) {
      const created = await PolicyVersion.create(doc);
      return created.toObject();
    },
    async updateDraftWithVersionCheck(id, expectedVersion, patch) {
      return PolicyVersion.findOneAndUpdate(
        { _id: id, status: 'DRAFT', version: expectedVersion },
        { $set: patch, $inc: { version: 1 } },
        { new: true }
      ).lean();
    },
    async archivePublishedExcept(policyKey, keepId) {
      await PolicyVersion.updateMany(
        { policyKey, status: 'PUBLISHED', _id: { $ne: keepId } },
        { $set: { status: 'ARCHIVED', archivedAt: new Date() } }
      );
    },
    async updateVersionStatus(id, patch) {
      return PolicyVersion.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
    },
    async insertRun(runDoc) {
      const created = await CommissionRun.create(runDoc);
      return created.toObject();
    },
    async getRunById(runId) {
      return CommissionRun.findOne({ runId }).lean();
    },
    async listRuns(cycleKey = null) {
      const q = cycleKey ? { cycleKey } : {};
      return CommissionRun.find(q).sort({ createdAt: -1 }).lean();
    },
  };
}

function createPolicyVersionsService(repo = createMongooseRepo(), fallbackContent = {}) {
  return {
    async listVersions(policyKey = 'default') {
      return repo.listVersions(policyKey);
    },

    async getVersion(versionId) {
      const doc = await repo.getVersionById(versionId);
      if (!doc) throw makeHttpError(404, 'Policy version not found.');
      return doc;
    },

    async getPolicyForDate(dateStr, policyKey = 'default') {
      const target = dateStr || new Date().toISOString().slice(0, 10);
      const found = await repo.findPublishedForDate(target, policyKey);
      if (found) return found;
      return {
        _id: 'fallback_default',
        policyKey,
        version: 0,
        status: 'PUBLISHED',
        effectiveFrom: '2026-01-01',
        content: fallbackContent,
      };
    },

    async createDraft({ policyKey = 'default', createdBy = 'admin' } = {}) {
      const existingDraft = await repo.findDraft(policyKey);
      if (existingDraft) {
        throw makeHttpError(409, 'A draft already exists for this policy.', { current: existingDraft });
      }

      const latestPublished = await repo.findLatestPublished(policyKey);
      const maxVer = await repo.findMaxVersionNumber(policyKey);
      const sourceContent = latestPublished ? latestPublished.content : fallbackContent;

      return repo.insertVersion({
        policyKey,
        version: maxVer + 1,
        status: 'DRAFT',
        effectiveFrom: '',
        content: JSON.parse(JSON.stringify(sourceContent || {})),
        changeNote: '',
        createdBy,
        updatedBy: createdBy,
      });
    },

    async updateDraft(versionId, { expectedVersion, content, changeNote, updatedBy = 'admin' }) {
      const current = await repo.getVersionById(versionId);
      if (!current) throw makeHttpError(404, 'Policy version not found.');
      if (current.status !== 'DRAFT') {
        throw makeHttpError(409, `Cannot edit ${current.status} policy version. Published versions are immutable; create a new draft instead.`, { current });
      }
      if (typeof expectedVersion !== 'number') {
        throw makeHttpError(400, 'expectedVersion (number) is required for optimistic concurrency check.');
      }

      const patch = {
        updatedBy,
        ...(content !== undefined ? { content } : {}),
        ...(changeNote !== undefined ? { changeNote } : {}),
      };

      const updated = await repo.updateDraftWithVersionCheck(versionId, expectedVersion, patch);
      if (!updated) {
        const latest = await repo.getVersionById(versionId);
        throw makeHttpError(409, 'Version conflict: this draft was modified by someone else.', { current: latest });
      }
      return updated;
    },

    async publishVersion(versionId, { effectiveFrom, changeNote, publishedBy = 'admin' } = {}) {
      const current = await repo.getVersionById(versionId);
      if (!current) throw makeHttpError(404, 'Policy version not found.');
      if (current.status !== 'DRAFT') {
        throw makeHttpError(409, `Only DRAFT versions can be published (current status: ${current.status}).`, { current });
      }
      if (!changeNote || !String(changeNote).trim()) {
        throw makeHttpError(400, 'changeNote is required when publishing a policy version.');
      }

      // Per owner decision #2: published policy applies to next cycle by default
      const effectiveDate = (effectiveFrom && String(effectiveFrom).trim()) || getNextCycleStartDate();

      await repo.archivePublishedExcept(current.policyKey, current._id);
      return repo.updateVersionStatus(versionId, {
        status: 'PUBLISHED',
        effectiveFrom: effectiveDate,
        changeNote: String(changeNote).trim(),
        publishedBy,
        publishedAt: new Date(),
      });
    },

    async archiveVersion(versionId, { archivedBy = 'admin' } = {}) {
      const current = await repo.getVersionById(versionId);
      if (!current) throw makeHttpError(404, 'Policy version not found.');
      if (current.status === 'ARCHIVED') {
        throw makeHttpError(409, 'Policy version is already archived.', { current });
      }
      return repo.updateVersionStatus(versionId, {
        status: 'ARCHIVED',
        updatedBy: archivedBy,
        archivedAt: new Date(),
      });
    },

    async runCycle({
      cycle = 'Cycle 2',
      year = 2026,
      cycleStartDate = null,
      employees = [],
      invoices = [],
      createdBy = 'admin',
      policyKey = 'default',
      reportingHistoryByEmpId = null,
    }) {
      const start = cycleStartDate || (cycle === 'Cycle 1' ? `${year}-04-01` : `${year}-10-01`);
      const cycleKey = `${year}-${cycle}`;
      const policyVersion = await this.getPolicyForDate(start, policyKey);
      const policyContent = policyVersion.content || fallbackContent;

      const empInvoiceMap = new Map();
      const teamRevenueByMgrId = new Map();
      const execSalariesByMgrId = new Map();
      const mgrSalariesByGmId = new Map();
      const seenReportForMgr = new Set();
      const unassignedInvoices = [];

      const findEmployeeByRef = (ref) => {
        if (!ref) return null;
        const s = String(ref);
        return employees.find((e) => e.employeeId === s || String(e._id) === s) || null;
      };

      const resolveReporting = async (emp, dateStr) => {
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

      for (const emp of employees) {
        empInvoiceMap.set(emp.employeeId, []);
        teamRevenueByMgrId.set(emp.employeeId, 0);
        execSalariesByMgrId.set(emp.employeeId, 0);
        mgrSalariesByGmId.set(emp.employeeId, 0);
      }

      for (const inv of invoices) {
        const matched = inv.teamEmployeeId ? findEmployeeByRef(inv.teamEmployeeId) : null;
        if (matched) {
          empInvoiceMap.get(matched.employeeId).push(inv);
          const invAmount = Number(inv.financials?.taxableAmount) || (Number(inv.pricePerUnit) * (Number(inv.quantity) || 1)) || 0;
          const reporting = await resolveReporting(matched, inv.invoiceDate || start);
          const mgr = reporting?.reportingTo ? findEmployeeByRef(reporting.reportingTo) : null;
          if (mgr) {
            teamRevenueByMgrId.set(mgr.employeeId, (teamRevenueByMgrId.get(mgr.employeeId) || 0) + invAmount);
            const pairKey = `${mgr.employeeId}::${matched.employeeId}`;
            if (!seenReportForMgr.has(pairKey)) {
              seenReportForMgr.add(pairKey);
              const reportHalfYearlyCtc = (Number(matched.monthlySalary) || 0) * 6;
              if (['MANAGER', 'DEPUTY_MANAGER', 'SALES_MANAGER'].includes(matched.designation)) {
                mgrSalariesByGmId.set(mgr.employeeId, (mgrSalariesByGmId.get(mgr.employeeId) || 0) + reportHalfYearlyCtc);
              } else {
                execSalariesByMgrId.set(mgr.employeeId, (execSalariesByMgrId.get(mgr.employeeId) || 0) + reportHalfYearlyCtc);
              }
            }
          }
        } else {
          unassignedInvoices.push({
            _id: String(inv._id || ''),
            invoiceNumber: inv.invoiceNumber,
            invoiceDate: inv.invoiceDate,
          });
        }
      }

      const employeeResults = employees.map((emp) => {
        const empInvs = empInvoiceMap.get(emp.employeeId) || [];
        const totalRevenue = empInvs.reduce((s, inv) => {
          return s + (Number(inv.financials?.taxableAmount) || (Number(inv.pricePerUnit) * (Number(inv.quantity) || 1)) || 0);
        }, 0);
        const monthlySalary = Number(emp.monthlySalary) || 0;
        const halfYearlyCtc = monthlySalary * 6;

        const calc = calculatePolicyIncentive({
          role: emp.designation,
          dealsCount: empInvs.length,
          monthlySalary,
          halfYearlyCtc,
          eligibleRevenue: totalRevenue,
          teamRevenue: teamRevenueByMgrId.get(emp.employeeId) || 0,
          executiveSalaries: execSalariesByMgrId.get(emp.employeeId) || 0,
          managerSalary: mgrSalariesByGmId.get(emp.employeeId) || 0,
        }, policyContent);

        return {
          employeeId: emp.employeeId,
          name: emp.name,
          designation: emp.designation,
          dealsCount: empInvs.length,
          totalRevenue,
          halfYearlyCtc,
          commission: calc.calculatedIncentive || 0,
        };
      });

      const totalCommissionsPayable = employeeResults.reduce((s, e) => s + e.commission, 0);
      const totalCompanyRevenue = employeeResults.reduce((s, e) => s + e.totalRevenue, 0);

      const runId = `run_${cycleKey}_${Date.now()}`;
      return repo.insertRun({
        runId,
        cycleKey,
        cycle,
        year,
        policyVersionId: String(policyVersion._id),
        policyVersionNumber: policyVersion.version || 0,
        status: 'OPEN',
        summary: {
          totalInvoices: invoices.length,
          totalCompanyRevenue,
          totalCommissionsPayable,
        },
        employees: employeeResults,
        unassignedInvoices,
        createdBy,
      });
    },

    async listRuns(cycleKey = null) {
      return repo.listRuns(cycleKey);
    },

    async getRun(runId) {
      const run = await repo.getRunById(runId);
      if (!run) throw makeHttpError(404, 'Commission run not found.');
      return run;
    },
  };
}

function diffPolicyContent(contentA = {}, contentB = {}) {
  const diffs = [];
  const walk = (a, b, prefix = '') => {
    if (a === b) return;
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      if (Array.isArray(a) || Array.isArray(b)) {
        const len = Math.max(Array.isArray(a) ? a.length : 0, Array.isArray(b) ? b.length : 0);
        for (let i = 0; i < len; i += 1) {
          walk(a?.[i], b?.[i], `${prefix}[${i}]`);
        }
        return;
      }
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const k of keys) {
        walk(a[k], b[k], prefix ? `${prefix}.${k}` : k);
      }
      return;
    }
    diffs.push({ path: prefix, from: a ?? null, to: b ?? null });
  };
  walk(contentA, contentB);
  return diffs;
}

function previewPolicyComparison(versions = [], inputs = {}) {
  const previews = versions.map((v) => {
    const calc = calculatePolicyIncentive(inputs, v.content || {});
    return {
      versionId: String(v._id || v.id || ''),
      version: v.version,
      status: v.status,
      effectiveFrom: v.effectiveFrom || '',
      changeNote: v.changeNote || '',
      result: calc,
    };
  });

  let comparison = null;
  if (previews.length >= 2) {
    const base = previews[0];
    const target = previews[1];
    const baseSlabs = base.result.breakdown || base.result.ownSalesBreakdown || [];
    const targetSlabs = target.result.breakdown || target.result.ownSalesBreakdown || [];
    const maxLen = Math.max(baseSlabs.length, targetSlabs.length);
    const slabDiffs = [];
    for (let i = 0; i < maxLen; i += 1) {
      const sA = baseSlabs[i] || { label: `Slab ${i + 1}`, ratePercent: 0, incentive: 0 };
      const sB = targetSlabs[i] || { label: `Slab ${i + 1}`, ratePercent: 0, incentive: 0 };
      slabDiffs.push({
        label: sB.label || sA.label,
        baseIncentive: sA.incentive || 0,
        targetIncentive: sB.incentive || 0,
        delta: (sB.incentive || 0) - (sA.incentive || 0),
        baseRatePercent: sA.ratePercent ?? null,
        targetRatePercent: sB.ratePercent ?? null,
      });
    }

    comparison = {
      baseVersionId: base.versionId,
      targetVersionId: target.versionId,
      payoutDelta: (target.result.calculatedIncentive || 0) - (base.result.calculatedIncentive || 0),
      slabDiffs,
      fieldDiffs: diffPolicyContent(versions[0].content || {}, versions[1].content || {}),
    };
  }

  return { previews, comparison };
}

module.exports = {
  getPolicyVersionModel,
  getCommissionRunModel,
  getNextCycleStartDate,
  createMongooseRepo,
  createPolicyVersionsService,
  diffPolicyContent,
  previewPolicyComparison,
};
