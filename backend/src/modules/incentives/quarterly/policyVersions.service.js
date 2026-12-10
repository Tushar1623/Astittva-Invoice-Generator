const {
  DEFAULT_QUARTERLY_POLICY_CONTENT,
  DEFAULT_PARAMETER_STATUS,
} = require('./policyVersion.schema');
const { createQuarterlyPolicyVersionsRepo } = require('./policyVersions.repo');

function makeHttpError(status, message, details = null) {
  const err = new Error(message);
  err.status = status;
  if (details) err.details = details;
  return err;
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function getUnconfirmedParameters(versionDoc) {
  const statusMap = versionDoc?.parameterStatus || {};
  return Object.entries(statusMap)
    .filter(([, val]) => val === 'NEEDS_CONFIRMATION')
    .map(([key]) => key);
}

function diffObjects(a = {}, b = {}, prefix = '', diffs = []) {
  if (a === b) return diffs;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    if (Array.isArray(a) || Array.isArray(b)) {
      const len = Math.max(Array.isArray(a) ? a.length : 0, Array.isArray(b) ? b.length : 0);
      for (let i = 0; i < len; i += 1) {
        diffObjects(a?.[i], b?.[i], `${prefix}[${i}]`, diffs);
      }
      return diffs;
    }
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      diffObjects(a[k], b[k], prefix ? `${prefix}.${k}` : k, diffs);
    }
    return diffs;
  }
  diffs.push({ path: prefix, from: a, to: b });
  return diffs;
}

const COMPARABLE_KEYS = [
  'effectiveFrom',
  'cycle',
  'eligibility',
  'telecaller',
  'salesExecutive',
  'salesManager',
  'generalManager',
  'rounding',
  'october2026DealsRule',
  'leavingWithValidReason',
  'parameterStatus',
];

function pickComparable(doc = {}) {
  const out = {};
  for (const key of COMPARABLE_KEYS) {
    out[key] = doc[key];
  }
  return out;
}

function createQuarterlyPolicyVersionsService(repo = createQuarterlyPolicyVersionsRepo()) {
  return {
    async listVersions(policyKey = 'sales-marketing') {
      return repo.listVersions(policyKey);
    },

    async getVersion(versionId) {
      const doc = await repo.getVersionById(versionId);
      if (!doc) throw makeHttpError(404, 'Quarterly policy version not found.');
      return doc;
    },

    async createDraft({ policyKey = 'sales-marketing', changeNote = '', createdBy = 'admin' }) {
      const latestPublished = await repo.getLatestPublished(policyKey);
      const nextVersion = await repo.getNextVersionNumber(policyKey);
      const base = latestPublished || {
        ...deepClone(DEFAULT_QUARTERLY_POLICY_CONTENT),
        parameterStatus: deepClone(DEFAULT_PARAMETER_STATUS),
        effectiveFrom: '2026-11-01',
      };

      return repo.insertVersion({
        policyKey,
        version: nextVersion,
        status: 'DRAFT',
        effectiveFrom: base.effectiveFrom || '2026-11-01',
        changeNote: changeNote || `Draft v${nextVersion}`,
        cycle: deepClone(base.cycle || DEFAULT_QUARTERLY_POLICY_CONTENT.cycle),
        eligibility: deepClone(base.eligibility || DEFAULT_QUARTERLY_POLICY_CONTENT.eligibility),
        telecaller: deepClone(base.telecaller || DEFAULT_QUARTERLY_POLICY_CONTENT.telecaller),
        salesExecutive: deepClone(base.salesExecutive || DEFAULT_QUARTERLY_POLICY_CONTENT.salesExecutive),
        salesManager: deepClone(base.salesManager || DEFAULT_QUARTERLY_POLICY_CONTENT.salesManager),
        generalManager: deepClone(base.generalManager || DEFAULT_QUARTERLY_POLICY_CONTENT.generalManager),
        rounding: deepClone(base.rounding || DEFAULT_QUARTERLY_POLICY_CONTENT.rounding),
        october2026DealsRule: base.october2026DealsRule || DEFAULT_QUARTERLY_POLICY_CONTENT.october2026DealsRule,
        leavingWithValidReason: base.leavingWithValidReason || DEFAULT_QUARTERLY_POLICY_CONTENT.leavingWithValidReason,
        parameterStatus: deepClone(base.parameterStatus || DEFAULT_PARAMETER_STATUS),
        editRevision: 1,
        createdBy,
        updatedBy: createdBy,
      });
    },

    async updateDraft({ versionId, patch = {}, expectedRevision, updatedBy = 'admin' }) {
      const existing = await repo.getVersionById(versionId);
      if (!existing) throw makeHttpError(404, 'Quarterly policy version not found.');
      if (existing.status !== 'DRAFT') {
        throw makeHttpError(409, `Cannot edit a ${existing.status} policy version. Create a new draft instead.`);
      }
      if (
        expectedRevision !== undefined &&
        expectedRevision !== null &&
        Number(existing.editRevision) !== Number(expectedRevision)
      ) {
        throw makeHttpError(409, 'Version conflict: this draft was modified by another user.');
      }

      const allowedPatch = {};
      for (const k of [...COMPARABLE_KEYS, 'changeNote']) {
        if (patch[k] !== undefined) allowedPatch[k] = patch[k];
      }
      allowedPatch.updatedBy = updatedBy;

      const updated = await repo.updateDraftVersion(versionId, allowedPatch, expectedRevision);
      if (!updated) {
        throw makeHttpError(409, 'Version conflict: draft could not be updated.');
      }
      return updated;
    },

    async publishVersion({
      versionId,
      effectiveFrom,
      changeNote,
      publishedBy = 'admin',
      acceptProvisionalReason = '',
      todayDate = new Date().toISOString().slice(0, 10),
    }) {
      const existing = await repo.getVersionById(versionId);
      if (!existing) throw makeHttpError(404, 'Quarterly policy version not found.');
      if (existing.status !== 'DRAFT') {
        throw makeHttpError(409, `Only DRAFT versions can be published (current status: ${existing.status}).`);
      }

      const note = (changeNote !== undefined ? changeNote : existing.changeNote || '').trim();
      if (!note) {
        throw makeHttpError(400, 'changeNote is required to publish a policy version.');
      }

      const eff = (effectiveFrom || existing.effectiveFrom || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(eff)) {
        throw makeHttpError(400, 'Valid effectiveFrom (YYYY-MM-DD) is required.');
      }
      if (eff < todayDate) {
        throw makeHttpError(400, `effectiveFrom (${eff}) cannot be in the past (today is ${todayDate}).`);
      }

      const unconfirmed = getUnconfirmedParameters(existing);
      const reason = String(acceptProvisionalReason || '').trim();
      if (unconfirmed.length > 0 && !reason) {
        throw makeHttpError(
          400,
          `Cannot publish version with NEEDS_CONFIRMATION parameters (${unconfirmed.join(', ')}) without owner acceptance reason.`,
          { unconfirmedParameters: unconfirmed }
        );
      }

      const now = new Date();
      await repo.archivePublishedBefore(existing.policyKey, versionId, now);
      return repo.updateVersionStatus(versionId, {
        status: 'PUBLISHED',
        effectiveFrom: eff,
        changeNote: note,
        publishedBy,
        publishedAt: now,
        updatedBy: publishedBy,
        ...(unconfirmed.length > 0
          ? {
              provisionalAcceptanceReason: reason,
              provisionalAcceptedBy: publishedBy,
              provisionalAcceptedAt: now,
            }
          : {}),
      });
    },

    async archiveVersion({ versionId, archivedBy = 'admin' }) {
      const existing = await repo.getVersionById(versionId);
      if (!existing) throw makeHttpError(404, 'Quarterly policy version not found.');
      if (existing.status === 'ARCHIVED') return existing;
      return repo.updateVersionStatus(versionId, {
        status: 'ARCHIVED',
        archivedAt: new Date(),
        updatedBy: archivedBy,
      });
    },

    async diffVersions(versionIdA, versionIdB) {
      const [a, b] = await Promise.all([
        repo.getVersionById(versionIdA),
        repo.getVersionById(versionIdB),
      ]);
      if (!a || !b) throw makeHttpError(404, 'One or both policy versions were not found.');
      return {
        versionA: { _id: a._id, version: a.version, status: a.status, effectiveFrom: a.effectiveFrom },
        versionB: { _id: b._id, version: b.version, status: b.status, effectiveFrom: b.effectiveFrom },
        diffs: diffObjects(pickComparable(a), pickComparable(b)),
      };
    },
  };
}

module.exports = {
  createQuarterlyPolicyVersionsService,
  getUnconfirmedParameters,
  diffObjects,
};
