const express = require('express');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const Invoice = require('../models/Invoice');
const { createQuarterlyPolicyVersionsService, getUnconfirmedParameters } = require('../modules/incentives/quarterly/policyVersions.service');
const { DEFAULT_QUARTERLY_POLICY_CONTENT, DEFAULT_PARAMETER_STATUS } = require('../modules/incentives/quarterly/policyVersion.schema');
const { calculateQuarterlyIncentive } = require('../modules/incentives/quarterly/engine');
const { getDealEligibilityModel, computeRecognitionDate, getQuarterCycleForDate } = require('../modules/incentives/quarterly/eligibility');
const { recordAuditLog, listAuditLogs } = require('../modules/incentives/quarterly/auditLog');
const { createQuarterlyRunsRepo, createQuarterlyRunsService } = require('../modules/incentives/quarterly/runs');
const { createQuarterlyPolicyVersionsRepo } = require('../modules/incentives/quarterly/policyVersions.repo');

const router = express.Router();
const policyService = createQuarterlyPolicyVersionsService();
const runsService = createQuarterlyRunsService({
  runsRepo: createQuarterlyRunsRepo(),
  policyRepo: createQuarterlyPolicyVersionsRepo(),
});

function requireFinanceOrAdmin(req, res, next) {
  const role = String(req.user?.role || '').toUpperCase();
  if (role === 'ADMIN' || role === 'FINANCE') return next();
  return res.status(403).json({ success: false, error: 'Finance or ADMIN role required.' });
}

// --- Policy Versions (FR-1) ---
router.get('/policy-versions', requireAuth, async (req, res, next) => {
  try {
    const policyKey = req.query.policyKey || 'sales-marketing';
    const versions = await policyService.listVersions(policyKey);
    res.json({ success: true, versions });
  } catch (err) {
    next(err);
  }
});

router.post('/policy-versions/draft', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const created = await policyService.createDraft({
      policyKey: req.body?.policyKey || 'sales-marketing',
      changeNote: req.body?.changeNote || '',
      createdBy: req.user?.username || 'admin',
    });
    await recordAuditLog({
      category: 'POLICY',
      action: 'CREATE_DRAFT',
      entityId: String(created._id),
      actor: req.user?.username || 'admin',
      details: { version: created.version },
    });
    res.status(201).json({ success: true, version: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/policy-versions/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const updated = await policyService.updateDraft({
      versionId: req.params.id,
      patch: req.body?.patch || req.body || {},
      expectedRevision: req.body?.expectedRevision,
      updatedBy: req.user?.username || 'admin',
    });
    await recordAuditLog({
      category: 'POLICY',
      action: 'UPDATE_DRAFT',
      entityId: String(updated._id),
      actor: req.user?.username || 'admin',
      details: { editRevision: updated.editRevision },
    });
    res.json({ success: true, version: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/policy-versions/:id/publish', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const published = await policyService.publishVersion({
      versionId: req.params.id,
      effectiveFrom: req.body?.effectiveFrom,
      changeNote: req.body?.changeNote,
      publishedBy: req.user?.username || 'admin',
      acceptProvisionalReason: req.body?.acceptProvisionalReason || '',
    });
    await recordAuditLog({
      category: 'POLICY',
      action: 'PUBLISH_VERSION',
      entityId: String(published._id),
      actor: req.user?.username || 'admin',
      details: { version: published.version, effectiveFrom: published.effectiveFrom },
    });
    res.json({ success: true, version: published });
  } catch (err) {
    next(err);
  }
});

router.post('/policy-versions/:id/archive', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const archived = await policyService.archiveVersion({
      versionId: req.params.id,
      archivedBy: req.user?.username || 'admin',
    });
    await recordAuditLog({
      category: 'POLICY',
      action: 'ARCHIVE_VERSION',
      entityId: String(archived._id),
      actor: req.user?.username || 'admin',
    });
    res.json({ success: true, version: archived });
  } catch (err) {
    next(err);
  }
});

router.get('/policy-versions/diff', requireAuth, async (req, res, next) => {
  try {
    const { a, b } = req.query;
    const diff = await policyService.diffVersions(a, b);
    res.json({ success: true, ...diff });
  } catch (err) {
    next(err);
  }
});

// --- Calculator Preview & Compare (FR-2, never writes a run) ---
router.post('/calculate/preview', requireAuth, async (req, res, next) => {
  try {
    const { versionIds = [], inputs = {} } = req.body || {};
    const versions = [];

    if (Array.isArray(versionIds) && versionIds.length > 0) {
      for (const vid of versionIds) {
        if (vid === 'prd-default') {
          versions.push({
            _id: 'prd-default',
            version: 2,
            status: 'DRAFT',
            effectiveFrom: '2026-11-01',
            ...DEFAULT_QUARTERLY_POLICY_CONTENT,
            parameterStatus: DEFAULT_PARAMETER_STATUS,
          });
        } else {
          versions.push(await policyService.getVersion(vid));
        }
      }
    } else {
      versions.push({
        _id: 'prd-default',
        version: 2,
        status: 'DRAFT',
        effectiveFrom: '2026-11-01',
        ...DEFAULT_QUARTERLY_POLICY_CONTENT,
        parameterStatus: DEFAULT_PARAMETER_STATUS,
      });
    }

    const previews = versions.map((v) => {
      const result = calculateQuarterlyIncentive(inputs, v);
      const unconfirmedParameters = getUnconfirmedParameters(v);
      return {
        versionId: String(v._id),
        version: v.version,
        status: v.status,
        effectiveFrom: v.effectiveFrom,
        provisional: unconfirmedParameters.length > 0,
        unconfirmedParameters,
        result,
      };
    });

    let comparison = null;
    if (previews.length >= 2) {
      const base = previews[0];
      const target = previews[1];
      comparison = {
        baseVersionId: base.versionId,
        targetVersionId: target.versionId,
        payoutDelta: (target.result.value ?? 0) - (base.result.value ?? 0),
      };
    }

    res.json({ success: true, previews, comparison });
  } catch (err) {
    next(err);
  }
});

// --- Deal Eligibility & Finance Verification (FR-4) ---
router.get('/eligibility', requireAuth, async (req, res, next) => {
  try {
    const { cycleKey, employeeId } = req.query;
    const invoiceQuery = { isTrashed: { $ne: true } };
    if (employeeId) invoiceQuery.teamEmployeeId = employeeId;

    const invoices = await Invoice.find(invoiceQuery).sort({ invoiceDate: -1 }).lean();
    const Eligibility = getDealEligibilityModel();
    const eligDocs = await Eligibility.find({
      invoiceId: { $in: invoices.map((i) => String(i._id)) },
    }).lean();
    const eligMap = new Map(eligDocs.map((d) => [d.invoiceId, d]));

    let rows = invoices.map((inv) => {
      const elig = eligMap.get(String(inv._id)) || null;
      return {
        invoiceId: String(inv._id),
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate,
        clientName: inv.client?.name || '',
        employeeId: inv.teamEmployeeId || '',
        employeeName: inv.teamEmployeeName || '',
        taxableAmount: inv.financials?.taxableAmount || 0,
        eligibility: elig,
        isLegacyUnverified: !elig,
      };
    });

    if (cycleKey) {
      rows = rows.filter((r) => r.eligibility?.cycleKey === cycleKey);
    }

    res.json({ success: true, deals: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/eligibility/bulk-verify', requireAuth, requireFinanceOrAdmin, async (req, res, next) => {
  try {
    const { items = [], policyEligibility = {} } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'items array is required.' });
    }

    const Eligibility = getDealEligibilityModel();
    const actor = req.user?.username || 'finance';
    const updated = [];

    for (const item of items) {
      if (!item.invoiceId) continue;
      const existing = (await Eligibility.findOne({ invoiceId: String(item.invoiceId) }).lean()) || {};
      const merged = {
        invoiceId: String(item.invoiceId),
        invoiceNumber: item.invoiceNumber ?? existing.invoiceNumber ?? '',
        employeeId: item.employeeId ?? existing.employeeId ?? '',
        clientPayment: item.clientPayment ?? existing.clientPayment ?? {},
        agreementExecuted: item.agreementExecuted ?? existing.agreementExecuted ?? {},
        financeVerified: item.financeVerified ?? existing.financeVerified ?? {},
        managementApproved: item.managementApproved ?? existing.managementApproved ?? {},
        commissionReceived: item.commissionReceived ?? existing.commissionReceived ?? {},
        preEffectiveOverride: item.preEffectiveOverride ?? existing.preEffectiveOverride ?? { approved: false },
        updatedBy: actor,
      };

      const recDate = computeRecognitionDate(merged, policyEligibility);
      const cycle = recDate ? getQuarterCycleForDate(recDate) : null;
      merged.recognitionDate = recDate || '';
      merged.cycleKey = cycle?.cycleKey || '';

      const saved = await Eligibility.findOneAndUpdate(
        { invoiceId: merged.invoiceId },
        { $set: merged },
        { upsert: true, new: true }
      ).lean();

      await recordAuditLog({
        category: 'ELIGIBILITY',
        action: 'VERIFY_DEAL',
        entityId: merged.invoiceId,
        actor,
        details: { recognitionDate: merged.recognitionDate, cycleKey: merged.cycleKey },
      });

      updated.push(saved);
    }

    res.json({ success: true, updatedCount: updated.length, deals: updated });
  } catch (err) {
    next(err);
  }
});

// --- Quarterly Runs (FR-3, FR-6, FR-7, FR-8) ---
router.get('/runs', requireAuth, async (req, res, next) => {
  try {
    const runs = await runsService.listRuns(req.query.cycleKey || null);
    res.json({ success: true, runs });
  } catch (err) {
    next(err);
  }
});

router.get('/runs/:runId', requireAuth, async (req, res, next) => {
  try {
    const run = await runsService.getRun(req.params.runId);
    const role = String(req.user?.role || '').toUpperCase();
    const empId = req.user?.employeeId || '';
    if (role !== 'ADMIN' && role !== 'FINANCE' && role !== 'GM' && role !== 'GENERAL_MANAGER' && role !== 'MANAGER') {
      run.results = (run.results || []).filter((r) => r.employeeId === empId);
    }
    res.json({ success: true, run });
  } catch (err) {
    next(err);
  }
});

router.post('/runs', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const run = await runsService.createRun({
      ...(req.body || {}),
      createdBy: req.user?.username || 'admin',
    });
    await recordAuditLog({
      category: req.body?.correctsRunId ? 'RECALCULATION' : 'RUN',
      action: req.body?.correctsRunId ? 'RECALCULATE_RUN' : 'CREATE_RUN',
      entityId: run.runId,
      actor: req.user?.username || 'admin',
      details: { cycleKey: run.cycleKey, policyVersionId: run.policyVersionId, correctsRunId: run.correctsRunId },
    });
    res.status(201).json({ success: true, run });
  } catch (err) {
    next(err);
  }
});

router.post('/runs/:runId/transition', requireAuth, async (req, res, next) => {
  try {
    const { targetStatus } = req.body || {};
    const run = await runsService.transitionRun({
      runId: req.params.runId,
      targetStatus,
      actor: req.user?.username || 'user',
      actorRole: req.user?.role || 'STAFF',
    });
    await recordAuditLog({
      category: targetStatus === 'PAID' ? 'PAYOUT' : 'RUN',
      action: `TRANSITION_${targetStatus}`,
      entityId: run.runId,
      actor: req.user?.username || 'user',
      details: { status: run.status },
    });
    res.json({ success: true, run });
  } catch (err) {
    next(err);
  }
});

router.post('/runs/:runId/mark-stale', requireAuth, requireFinanceOrAdmin, async (req, res, next) => {
  try {
    const run = await runsService.markStale(req.params.runId, req.body?.reason || 'Input changed');
    await recordAuditLog({
      category: 'RUN',
      action: 'MARK_STALE',
      entityId: run.runId,
      actor: req.user?.username || 'user',
      details: { reason: run.stale?.reason },
    });
    res.json({ success: true, run });
  } catch (err) {
    next(err);
  }
});

router.get('/runs/:runId/export.csv', requireAuth, async (req, res, next) => {
  try {
    const run = await runsService.getRun(req.params.runId);
    const header = ['Employee ID', 'Name', 'Designation', 'Deals', 'Eligible Revenue', 'Quarterly Salary', 'Status', 'Calculated', 'Payable', 'Accrued'];
    const lines = [header.join(',')];
    for (const r of run.results || []) {
      lines.push([
        r.employeeId,
        `"${String(r.name || '').replace(/"/g, '""')}"`,
        r.designation,
        r.dealsCount ?? 0,
        r.eligibleRevenue ?? 0,
        r.quarterlySalary ?? 0,
        r.payoutStatus || r.calcStatus,
        r.calculatedValue ?? '',
        r.payableAmount ?? '',
        r.accruedAmount ?? 0,
      ].join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${run.runId}.csv"`);
    res.send(lines.join('\n'));
  } catch (err) {
    next(err);
  }
});

// --- Audit Log ---
router.get('/audit-logs', requireAuth, async (req, res, next) => {
  try {
    const logs = await listAuditLogs({
      category: req.query.category || null,
      entityId: req.query.entityId || null,
      limit: Math.min(500, parseInt(req.query.limit, 10) || 100),
    });
    res.json({ success: true, logs });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
