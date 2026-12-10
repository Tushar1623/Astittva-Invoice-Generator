const test = require('node:test');
const assert = require('node:assert/strict');
const { createPolicyVersionsService, getNextCycleStartDate, previewPolicyComparison } = require('../../src/modules/incentives/policyVersions');

const BASE_CONTENT = {
  telecallerSlabs: [
    { minDeals: 1, maxDeals: 5, label: '1–5 deals', ratePerDeal: 3000 },
    { minDeals: 6, maxDeals: 10, label: '6–10 deals', ratePerDeal: 5000 },
    { minDeals: 11, maxDeals: 15, label: '11–15 deals', ratePerDeal: 8000 },
  ],
  salesExecutiveSlabs: [
    { ctcMultiplierMin: 0, ctcMultiplierMax: 3, label: 'Up to 3× CTC', ratePercent: 5 },
    { ctcMultiplierMin: 3, ctcMultiplierMax: 6, label: '3×–6× CTC', ratePercent: 10 },
  ],
  managerPolicy: { teamIncentiveRatePercent: 5, teamSalaryDeductionMultiplier: 1 },
  gmPolicy: { gmIncentiveRatePercent: 3, gmSalaryDeductionMultiplier: 2 },
};

function createInMemoryRepo(initialVersions = []) {
  const versions = initialVersions.map((v) => JSON.parse(JSON.stringify(v)));
  const runs = [];
  let seq = versions.length + 1;

  return {
    versions,
    runs,
    async listVersions(policyKey = 'default') {
      return versions.filter((v) => v.policyKey === policyKey).sort((a, b) => b.version - a.version);
    },
    async getVersionById(id) {
      return versions.find((v) => String(v._id) === String(id)) || null;
    },
    async findDraft(policyKey = 'default') {
      return versions.find((v) => v.policyKey === policyKey && v.status === 'DRAFT') || null;
    },
    async findLatestPublished(policyKey = 'default') {
      return versions
        .filter((v) => v.policyKey === policyKey && v.status === 'PUBLISHED')
        .sort((a, b) => b.version - a.version)[0] || null;
    },
    async findMaxVersionNumber(policyKey = 'default') {
      return versions.filter((v) => v.policyKey === policyKey).reduce((m, v) => Math.max(m, v.version), 0);
    },
    async findPublishedForDate(dateStr, policyKey = 'default') {
      const eligible = versions
        .filter((v) => v.policyKey === policyKey && ['PUBLISHED', 'ARCHIVED'].includes(v.status) && v.effectiveFrom && v.effectiveFrom <= dateStr)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.version - a.version);
      if (eligible.length > 0) return eligible[0];
      return this.findLatestPublished(policyKey);
    },
    async insertVersion(doc) {
      const saved = { _id: `pv_${seq++}`, ...JSON.parse(JSON.stringify(doc)) };
      versions.push(saved);
      return JSON.parse(JSON.stringify(saved));
    },
    async updateDraftWithVersionCheck(id, expectedVersion, patch) {
      const idx = versions.findIndex((v) => String(v._id) === String(id) && v.status === 'DRAFT' && v.version === expectedVersion);
      if (idx === -1) return null;
      versions[idx] = { ...versions[idx], ...JSON.parse(JSON.stringify(patch)), version: versions[idx].version + 1 };
      return JSON.parse(JSON.stringify(versions[idx]));
    },
    async archivePublishedExcept(policyKey, keepId) {
      for (const v of versions) {
        if (v.policyKey === policyKey && v.status === 'PUBLISHED' && String(v._id) !== String(keepId)) {
          v.status = 'ARCHIVED';
          v.archivedAt = new Date();
        }
      }
    },
    async updateVersionStatus(id, patch) {
      const idx = versions.findIndex((v) => String(v._id) === String(id));
      if (idx === -1) return null;
      versions[idx] = { ...versions[idx], ...patch };
      return JSON.parse(JSON.stringify(versions[idx]));
    },
    async insertRun(runDoc) {
      const saved = JSON.parse(JSON.stringify(runDoc));
      runs.push(saved);
      return JSON.parse(JSON.stringify(saved));
    },
    async getRunById(runId) {
      return runs.find((r) => r.runId === runId) || null;
    },
    async listRuns(cycleKey = null) {
      return cycleKey ? runs.filter((r) => r.cycleKey === cycleKey) : [...runs];
    },
  };
}

test('policyVersions lifecycle: draft -> 409 version check -> publish archives previous -> past run immutable', async () => {
  const repo = createInMemoryRepo([
    {
      _id: 'pv_1',
      policyKey: 'default',
      version: 1,
      status: 'PUBLISHED',
      effectiveFrom: '2026-10-01',
      content: BASE_CONTENT,
      changeNote: 'Initial v1',
    },
  ]);
  const svc = createPolicyVersionsService(repo, BASE_CONTENT);

  // 1. Run cycle on v1 before any edits
  const runBefore = await svc.runCycle({
    cycle: 'Cycle 2',
    year: 2026,
    employees: [{ employeeId: 'AST-EMP-0004', name: 'Abdul Rahman Ansari', designation: 'SALES_EXECUTIVE', monthlySalary: 25000 }],
    invoices: [{ _id: 'inv1', invoiceNumber: '008/11/26', invoiceDate: '2026-11-10', teamEmployeeId: 'AST-EMP-0004', financials: { taxableAmount: 103448 } }],
  });
  assert.equal(runBefore.policyVersionId, 'pv_1');
  assert.equal(runBefore.employees[0].commission, 5172);

  // 2. Create draft from latest published
  const draft = await svc.createDraft({ createdBy: 'admin@astittva.com' });
  assert.equal(draft.status, 'DRAFT');
  assert.equal(draft.version, 2);

  // Only one draft allowed at a time
  await assert.rejects(() => svc.createDraft(), (err) => err.status === 409);

  // 3. Published version cannot be edited
  await assert.rejects(() => svc.updateDraft('pv_1', { expectedVersion: 1, content: BASE_CONTENT }), (err) => err.status === 409);

  // 4. Draft update requires matching version (409 on mismatch)
  await assert.rejects(() => svc.updateDraft(draft._id, { expectedVersion: 999, content: BASE_CONTENT }), (err) => err.status === 409);

  const editedContent = JSON.parse(JSON.stringify(BASE_CONTENT));
  editedContent.salesExecutiveSlabs[0].ratePercent = 12; // Raise 0-3x slab from 5% to 12%
  const updatedDraft = await svc.updateDraft(draft._id, { expectedVersion: 2, content: editedContent });
  assert.equal(updatedDraft.version, 3);

  // 5. Publish requires changeNote
  await assert.rejects(() => svc.publishVersion(draft._id, { effectiveFrom: '2027-04-01' }), (err) => err.status === 400);

  const published = await svc.publishVersion(draft._id, {
    effectiveFrom: '2027-04-01',
    changeNote: 'Increase entry slab to 12% for FY27 Cycle 1',
    publishedBy: 'admin@astittva.com',
  });
  assert.equal(published.status, 'PUBLISHED');
  assert.equal(published.effectiveFrom, '2027-04-01');

  // Previous published version is now ARCHIVED with original content intact
  const v1After = await svc.getVersion('pv_1');
  assert.equal(v1After.status, 'ARCHIVED');
  assert.equal(v1After.content.salesExecutiveSlabs[0].ratePercent, 5);

  // 6. getPolicyForDate returns v1 for 2026-11-10 and v2 for 2027-04-15
  assert.equal((await svc.getPolicyForDate('2026-11-10'))._id, 'pv_1');
  assert.equal((await svc.getPolicyForDate('2027-04-15'))._id, published._id);

  // 7. Past run remains unchanged!
  const storedRun = await svc.getRun(runBefore.runId);
  assert.equal(storedRun.policyVersionId, 'pv_1');
  assert.equal(storedRun.employees[0].commission, 5172);
});

test('getNextCycleStartDate returns Apr 1 or Oct 1', () => {
  assert.equal(getNextCycleStartDate('2026-02-15'), '2026-04-01');
  assert.equal(getNextCycleStartDate('2026-06-15'), '2026-10-01');
  assert.equal(getNextCycleStartDate('2026-12-10'), '2027-04-01');
});

test('previewPolicyComparison matches two separate single-version previews and computes slab + field diffs', () => {
  const v1 = { _id: 'pv_1', version: 1, status: 'ARCHIVED', effectiveFrom: '2026-10-01', changeNote: 'v1', content: BASE_CONTENT };
  const modified = JSON.parse(JSON.stringify(BASE_CONTENT));
  modified.salesExecutiveSlabs[0].ratePercent = 8;
  const v2 = { _id: 'pv_2', version: 2, status: 'PUBLISHED', effectiveFrom: '2027-04-01', changeNote: 'Raise slab 1 to 8%', content: modified };

  const inputs = { role: 'SALES_EXECUTIVE', halfYearlyCtc: 200000, eligibleRevenue: 900000 };
  const single1 = previewPolicyComparison([v1], inputs).previews[0];
  const single2 = previewPolicyComparison([v2], inputs).previews[0];
  const compare = previewPolicyComparison([v1, v2], inputs);

  assert.equal(compare.previews[0].result.calculatedIncentive, single1.result.calculatedIncentive);
  assert.equal(compare.previews[1].result.calculatedIncentive, single2.result.calculatedIncentive);
  assert.equal(compare.comparison.payoutDelta, single2.result.calculatedIncentive - single1.result.calculatedIncentive);
  assert.equal(compare.comparison.slabDiffs[0].delta, 18000); // 600k * (8%-5%) = 18,000
  assert.ok(compare.comparison.fieldDiffs.some((d) => d.path === 'salesExecutiveSlabs[0].ratePercent' && d.from === 5 && d.to === 8));
});
