const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_QUARTERLY_POLICY_CONTENT,
  DEFAULT_PARAMETER_STATUS,
} = require('../../src/modules/incentives/quarterly/policyVersion.schema');
const { createQuarterlyPolicyVersionsService } = require('../../src/modules/incentives/quarterly/policyVersions.service');

function createMemoryQuarterlyRepo() {
  const docs = [];
  let seq = 1;
  return {
    async listVersions(policyKey = 'sales-marketing') {
      return docs.filter((d) => d.policyKey === policyKey).sort((a, b) => b.version - a.version);
    },
    async getVersionById(id) {
      return docs.find((d) => d._id === id) || null;
    },
    async getLatestPublished(policyKey = 'sales-marketing') {
      return docs
        .filter((d) => d.policyKey === policyKey && d.status === 'PUBLISHED')
        .sort((a, b) => b.version - a.version)[0] || null;
    },
    async findPublishedForDate(dateStr, policyKey = 'sales-marketing') {
      return docs
        .filter((d) => d.policyKey === policyKey && d.status === 'PUBLISHED' && d.effectiveFrom <= dateStr)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.version - a.version)[0] || null;
    },
    async getNextVersionNumber(policyKey = 'sales-marketing') {
      const list = docs.filter((d) => d.policyKey === policyKey);
      return list.length ? Math.max(...list.map((d) => d.version)) + 1 : 1;
    },
    async insertVersion(doc) {
      const created = { _id: `qpv-${seq++}`, ...JSON.parse(JSON.stringify(doc)) };
      docs.push(created);
      return JSON.parse(JSON.stringify(created));
    },
    async updateDraftVersion(versionId, patch, expectedRevision) {
      const idx = docs.findIndex((d) => d._id === versionId && d.status === 'DRAFT');
      if (idx === -1) return null;
      if (expectedRevision !== undefined && expectedRevision !== null && docs[idx].editRevision !== Number(expectedRevision)) {
        return null;
      }
      docs[idx] = { ...docs[idx], ...JSON.parse(JSON.stringify(patch)), editRevision: docs[idx].editRevision + 1 };
      return JSON.parse(JSON.stringify(docs[idx]));
    },
    async updateVersionStatus(versionId, updateFields) {
      const idx = docs.findIndex((d) => d._id === versionId);
      if (idx === -1) return null;
      docs[idx] = { ...docs[idx], ...JSON.parse(JSON.stringify(updateFields)) };
      return JSON.parse(JSON.stringify(docs[idx]));
    },
    async archivePublishedBefore(policyKey, excludeVersionId, archivedAt) {
      let count = 0;
      for (const d of docs) {
        if (d.policyKey === policyKey && d.status === 'PUBLISHED' && d._id !== excludeVersionId) {
          d.status = 'ARCHIVED';
          d.archivedAt = archivedAt;
          count += 1;
        }
      }
      return count;
    },
  };
}

test('AC-11: Version with NEEDS_CONFIRMATION parameters cannot be published without owner acceptance reason', async () => {
  const repo = createMemoryQuarterlyRepo();
  const service = createQuarterlyPolicyVersionsService(repo);

  const draft = await service.createDraft({ createdBy: 'admin' });
  assert.equal(draft.status, 'DRAFT');
  assert.equal(draft.parameterStatus['salesExecutive.salaryDeduction'], 'NEEDS_CONFIRMATION');

  await assert.rejects(
    () => service.publishVersion({
      versionId: draft._id,
      effectiveFrom: '2026-12-15',
      changeNote: 'Try publish without acceptance',
      publishedBy: 'admin',
      todayDate: '2026-12-10',
    }),
    (err) => err.status === 400 && /NEEDS_CONFIRMATION/.test(err.message)
  );

  const published = await service.publishVersion({
    versionId: draft._id,
    effectiveFrom: '2026-12-15',
    changeNote: 'Approved with provisional defaults',
    publishedBy: 'owner',
    acceptProvisionalReason: 'Owner approved literal PRD wording for Q4',
    todayDate: '2026-12-10',
  });
  assert.equal(published.status, 'PUBLISHED');
  assert.equal(published.provisionalAcceptedBy, 'owner');
});

test('FR-1: Optimistic lock (409), past effectiveFrom rejection, immutability, archive, and field diff', async () => {
  const repo = createMemoryQuarterlyRepo();
  const service = createQuarterlyPolicyVersionsService(repo);

  const v1 = await service.createDraft({ createdBy: 'admin' });
  const updatedV1 = await service.updateDraft({
    versionId: v1._id,
    expectedRevision: 1,
    patch: {
      parameterStatus: { ...DEFAULT_PARAMETER_STATUS, 'salesExecutive.salaryDeduction': 'CONFIRMED' },
      salesExecutive: { ...DEFAULT_QUARTERLY_POLICY_CONTENT.salesExecutive, netProfitRatePercent: 12 },
    },
    updatedBy: 'admin',
  });
  assert.equal(updatedV1.editRevision, 2);

  // Stale revision must return 409
  await assert.rejects(
    () => service.updateDraft({ versionId: v1._id, expectedRevision: 1, patch: { changeNote: 'stale' } }),
    (err) => err.status === 409
  );

  // Past effectiveFrom must fail
  await assert.rejects(
    () => service.publishVersion({
      versionId: v1._id,
      effectiveFrom: '2026-12-01',
      changeNote: 'Past date',
      acceptProvisionalReason: 'ok',
      todayDate: '2026-12-10',
    }),
    (err) => err.status === 400 && /past/i.test(err.message)
  );

  const pubV1 = await service.publishVersion({
    versionId: v1._id,
    effectiveFrom: '2026-12-10',
    changeNote: 'Publish v1',
    acceptProvisionalReason: 'Owner signed off',
    todayDate: '2026-12-10',
  });
  assert.equal(pubV1.status, 'PUBLISHED');

  // Cannot edit published version
  await assert.rejects(
    () => service.updateDraft({ versionId: v1._id, patch: { changeNote: 'mutate' } }),
    (err) => err.status === 409
  );

  // New draft copies from latest published, and diff detects changes
  const v2 = await service.createDraft({ createdBy: 'admin' });
  await service.updateDraft({
    versionId: v2._id,
    expectedRevision: 1,
    patch: {
      salesExecutive: { ...DEFAULT_QUARTERLY_POLICY_CONTENT.salesExecutive, netProfitRatePercent: 15 },
    },
  });

  const diff = await service.diffVersions(v1._id, v2._id);
  assert.ok(diff.diffs.some((d) => d.path === 'salesExecutive.netProfitRatePercent' && d.from === 12 && d.to === 15));

  // Publishing v2 archives v1 while keeping v1 content
  await service.publishVersion({
    versionId: v2._id,
    effectiveFrom: '2027-01-01',
    changeNote: 'Publish v2',
    acceptProvisionalReason: 'Owner signed off',
    todayDate: '2026-12-10',
  });
  const archivedV1 = await service.getVersion(v1._id);
  assert.equal(archivedV1.status, 'ARCHIVED');
  assert.equal(archivedV1.salesExecutive.netProfitRatePercent, 12);
});
