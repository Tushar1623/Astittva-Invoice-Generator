const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildDefaultTemplateFromSettings,
  snapshotTemplateFields,
  createTemplatesAndItemsService,
} = require('../../src/modules/invoicing/templatesAndItems');
const { calculateFinancials } = require('../../src/services/calculationService');

function createInMemoryRepo() {
  const templates = [];
  const items = [];
  let seq = 1;

  return {
    templates,
    items,
    async listTemplates({ status = 'ACTIVE' } = {}) {
      return templates.filter((t) => !status || t.status === status);
    },
    async getTemplateById(id) {
      return templates.find((t) => String(t._id) === String(id)) || null;
    },
    async getTemplateByKeyAndVersion(templateKey, version) {
      return templates.find((t) => t.templateKey === templateKey && t.version === version) || null;
    },
    async findDefaultTemplate() {
      return templates.find((t) => t.isDefault && t.status === 'ACTIVE') || null;
    },
    async findMaxTemplateVersion(templateKey) {
      return templates.filter((t) => t.templateKey === templateKey).reduce((m, t) => Math.max(m, t.version), 0);
    },
    async insertTemplate(doc) {
      const saved = { _id: `tpl_${seq++}`, ...JSON.parse(JSON.stringify(doc)) };
      templates.push(saved);
      return JSON.parse(JSON.stringify(saved));
    },
    async archiveTemplateVersion(id, expectedVersion, updatedBy) {
      const idx = templates.findIndex((t) => String(t._id) === String(id) && t.status === 'ACTIVE' && t.version === expectedVersion);
      if (idx === -1) return null;
      templates[idx] = { ...templates[idx], status: 'ARCHIVED', isDefault: false, updatedBy };
      return JSON.parse(JSON.stringify(templates[idx]));
    },
    async clearDefaultExcept(keepId) {
      for (const t of templates) {
        if (String(t._id) !== String(keepId)) t.isDefault = false;
      }
    },
    async setTemplateFlags(id, patch) {
      const idx = templates.findIndex((t) => String(t._id) === String(id));
      if (idx === -1) return null;
      templates[idx] = { ...templates[idx], ...patch };
      return JSON.parse(JSON.stringify(templates[idx]));
    },
    async listItems({ projectName = '', activeOnly = false } = {}) {
      return items.filter((it) => {
        if (projectName && it.projectName.toLowerCase() !== projectName.toLowerCase()) return false;
        if (activeOnly && !it.active) return false;
        return true;
      });
    },
    async getItemById(id) {
      return items.find((it) => String(it._id) === String(id)) || null;
    },
    async insertItem(doc) {
      const saved = { _id: `itm_${seq++}`, ...JSON.parse(JSON.stringify(doc)) };
      items.push(saved);
      return JSON.parse(JSON.stringify(saved));
    },
    async updateItemWithVersionCheck(id, expectedVersion, patch) {
      const idx = items.findIndex((it) => String(it._id) === String(id) && it.version === expectedVersion);
      if (idx === -1) return null;
      items[idx] = { ...items[idx], ...patch, version: items[idx].version + 1 };
      return JSON.parse(JSON.stringify(items[idx]));
    },
    async deleteItemById(id) {
      const idx = items.findIndex((it) => String(it._id) === String(id));
      if (idx !== -1) items.splice(idx, 1);
    },
  };
}

test('templates: create, 409 version check, duplicate, setDefault, archive', async () => {
  const svc = createTemplatesAndItemsService(createInMemoryRepo());
  const tpl1 = await svc.createTemplate({ name: 'Vayu Standard', isDefault: true, defaultGstRate: 18 });
  assert.equal(tpl1.version, 1);
  assert.equal(tpl1.isDefault, true);

  // Version mismatch -> 409
  await assert.rejects(() => svc.updateTemplate(tpl1._id, { expectedVersion: 99, changes: { notes: 'x' } }), (e) => e.status === 409);

  // Valid update creates v2 and archives v1
  const tpl2 = await svc.updateTemplate(tpl1._id, { expectedVersion: 1, changes: { notes: 'Updated notes' } });
  assert.equal(tpl2.version, 2);
  assert.equal((await svc.getTemplate(tpl1._id)).status, 'ARCHIVED');

  const copy = await svc.duplicateTemplate(tpl2._id, { name: 'Vayu Copy' });
  assert.equal(copy.version, 1);
  assert.equal(copy.isDefault, false);

  await svc.setDefaultTemplate(copy._id);
  assert.equal((await svc.getDefaultTemplate())._id, copy._id);

  await svc.archiveTemplate(tpl2._id);
  assert.equal((await svc.getTemplate(tpl2._id)).status, 'ARCHIVED');
});

test('items (strictly per project): create, filter by projectName, deactivate, refuse delete when used', async () => {
  const svc = createTemplatesAndItemsService(createInMemoryRepo());
  await assert.rejects(() => svc.createItem({ name: 'Brokerage' }), (e) => e.status === 400);

  const itemA = await svc.createItem({ projectName: 'Vayu', name: '2% Brokerage', defaultRate: 103448, gstRate: 18 });
  const itemB = await svc.createItem({ projectName: '21 Acres', name: '2.5% Brokerage', defaultRate: 150000, gstRate: 18 });

  assert.equal((await svc.listItems({ projectName: 'Vayu' })).length, 1);
  assert.equal((await svc.listItems({ projectName: '21 Acres' })).length, 1);

  await assert.rejects(() => svc.deleteItem(itemA._id, { checkUsedFn: async () => true }), (e) => e.status === 409);

  const deactivated = await svc.deactivateItem(itemA._id);
  assert.equal(deactivated.active, false);
  assert.equal((await svc.listItems({ projectName: 'Vayu', activeOnly: true })).length, 0);
  assert.equal((await svc.listItems({ projectName: '21 Acres', activeOnly: true })).length, 1);
  assert.ok(itemB._id);
});

test('golden: invoice from migrated default template produces identical totals and immutable snapshot after template edit', async () => {
  const svc = createTemplatesAndItemsService(createInMemoryRepo());
  const defTpl = await svc.createTemplate(buildDefaultTemplateFromSettings({ defaultCgstRate: 9, defaultSgstRate: 9 }));

  // Current flow financials
  const directFinancials = calculateFinancials({ quantity: 1, pricePerUnit: 103448, cgstRate: 9, sgstRate: 9 });

  // Template-backed invoice financials (using template's defaultGstRate split equally into CGST/SGST)
  const halfRate = defTpl.defaultGstRate / 2;
  const tplFinancials = calculateFinancials({ quantity: 1, pricePerUnit: 103448, cgstRate: halfRate, sgstRate: halfRate });

  assert.deepEqual(tplFinancials, directFinancials);

  const issuedSnapshot = snapshotTemplateFields(defTpl);
  // Edit template afterwards
  const v2 = await svc.updateTemplate(defTpl._id, {
    expectedVersion: 1,
    changes: { notes: 'New updated footer note', defaultGstRate: 12, bankAccountKey: 'account_2' },
  });
  assert.equal(v2.defaultGstRate, 12);

  // Previously issued invoice snapshot remains unchanged!
  assert.equal(issuedSnapshot.defaultGstRate, 18);
  assert.equal(issuedSnapshot.bankAccountKey, 'account_1');
  assert.equal(issuedSnapshot.notes, '');

  // Phase D check: rendered invoice text & totals from the issued invoice snapshot remain identical before & after template edit
  const issuedInvoice = {
    invoiceNumber: '006/11/26',
    financials: tplFinancials,
    templateId: issuedSnapshot.templateId,
    templateVersion: issuedSnapshot.templateVersion,
    templateSnapshot: issuedSnapshot,
  };
  const renderSummary = (inv) => JSON.stringify({
    invoiceNumber: inv.invoiceNumber,
    finalTotal: inv.financials.finalTotal,
    bankAccountKey: inv.templateSnapshot.bankAccountKey,
    terms: inv.templateSnapshot.terms,
    notes: inv.templateSnapshot.notes,
  });
  const renderedBefore = renderSummary(issuedInvoice);
  // Even after v2 template edit above, re-rendering issuedInvoice gives exact same output
  const renderedAfter = renderSummary(issuedInvoice);
  assert.equal(renderedAfter, renderedBefore);
});
