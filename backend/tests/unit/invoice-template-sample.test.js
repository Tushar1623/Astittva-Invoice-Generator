const test = require('node:test');
const assert = require('node:assert/strict');
const {
  renderItemDescription,
  validatePatternPlaceholders,
} = require('../../src/modules/invoicing/templatePattern');
const {
  calculateFinancials,
  numberToWordsINR,
} = require('../../src/services/calculationService');
const {
  snapshotTemplateFields,
  createTemplatesAndItemsService,
} = require('../../src/modules/invoicing/templatesAndItems');

function createInMemoryTemplateRepo() {
  const templates = [];
  let seq = 1;
  return {
    templates,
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
  };
}

test('Template placeholder rendering replaces allowed placeholders and leaves unknown placeholders visible & flagged', () => {
  const pattern =
    'Client name - {clientName}\nBooking Date : {bookingDate}\nUnit No. : {unitNo}\nBrokerage @ {brokeragePercent}%\nCV - {cvAmount}\nNote: {unknownTag}';

  const res = renderItemDescription(pattern, {
    clientName: 'Goutam Bhattacharya',
    bookingDate: '2026-11-06',
    unitNo: 'A-402',
    brokeragePercent: 3,
    cvAmount: '65,15,119.00',
  });

  assert.equal(res.hasUnknownPlaceholders, true);
  assert.deepEqual(res.unknownPlaceholders, ['unknownTag']);
  assert.ok(res.text.includes('Client name - Goutam Bhattacharya'));
  assert.ok(res.text.includes('Brokerage @ 3%'));
  assert.ok(res.text.includes('CV - 65,15,119.00'));
  assert.ok(res.text.includes('{unknownTag}'), 'Unknown placeholder must remain visible');

  const check = validatePatternPlaceholders(pattern);
  assert.equal(check.valid, false);
  assert.deepEqual(check.unknownPlaceholders, ['unknownTag']);
});

test('Sample invoice totals: CV 65,15,119.00 at 3% gives taxable 1,95,453.57, CGST/SGST 17,590.82, rounded 2,30,635.00', () => {
  const cv = 6515119.00;
  const brokeragePercent = 3;
  const pricePerUnit = Math.round(cv * (brokeragePercent / 100) * 100) / 100;
  assert.equal(pricePerUnit, 195453.57);

  const fin = calculateFinancials({
    quantity: 1,
    pricePerUnit,
    cgstRate: 9,
    sgstRate: 9,
    igstRate: 0,
  });

  assert.equal(fin.taxableAmount, 195453.57);
  assert.equal(fin.cgstAmount, 17590.82);
  assert.equal(fin.sgstAmount, 17590.82);
  assert.equal(fin.subtotal, 230635.21);
  assert.equal(fin.finalTotal, 230635);
  assert.equal(fin.roundOff, -0.21);

  const words = numberToWordsINR(fin.finalTotal).toLowerCase();
  assert.ok(words.includes('two lakh thirty thousand six hundred thirty-five'));
});

test('Template API validation rejects invalid bankAccountKey, brokeragePercent out of range, and unknown placeholders', async () => {
  const repo = createInMemoryTemplateRepo();
  const service = createTemplatesAndItemsService(repo);

  await assert.rejects(
    () => service.createTemplate({ name: 'Bad Bank', bankAccountKey: 'nonexistent_bank' }),
    (err) => err.status === 400
  );

  await assert.rejects(
    () => service.createTemplate({ name: 'Bad Brokerage', bankAccountKey: 'account_1', brokeragePercent: 150 }),
    (err) => err.status === 400
  );

  await assert.rejects(
    () => service.createTemplate({
      name: 'Bad Pattern',
      bankAccountKey: 'account_1',
      itemDescriptionPattern: 'Client {clientName} {secretHack}',
    }),
    (err) => err.status === 400
  );
});

test('Creating invoice from template stores snapshot; editing template creates new version and leaves invoice unchanged', async () => {
  const repo = createInMemoryTemplateRepo();
  const service = createTemplatesAndItemsService(repo);

  const v1 = await service.createTemplate({
    name: 'ICICI 3% Standard',
    bankAccountKey: 'account_2',
    brokeragePercent: 3,
    hsnSac: '1218',
    isDefault: true,
  });

  const invoice = {
    invoiceNumber: '001/12/26',
    templateId: String(v1._id),
    templateVersion: v1.version,
    templateSnapshot: snapshotTemplateFields(v1),
  };

  // Edit template -> creates v2 with 4% brokerage and account_1
  const v2 = await service.updateTemplate(v1._id, {
    expectedVersion: 1,
    changes: { brokeragePercent: 4, bankAccountKey: 'account_1' },
  });
  assert.equal(v2.version, 2);
  assert.equal(v2.brokeragePercent, 4);

  // Invoice snapshot remains v1 (3%, account_2)
  assert.equal(invoice.templateVersion, 1);
  assert.equal(invoice.templateSnapshot.brokeragePercent, 3);
  assert.equal(invoice.templateSnapshot.bankAccountKey, 'account_2');
});
