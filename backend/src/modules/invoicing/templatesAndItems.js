const mongoose = require('mongoose');
const { getDefaultBankAccount, getBankAccountById } = require('../../config/bankAccounts');
const {
  DEFAULT_DESCRIPTION_PATTERN,
  DEFAULT_COMPANY_HEADER,
  getInvoiceTemplateModel,
} = require('../../models/InvoiceTemplate');
const { validatePatternPlaceholders } = require('./templatePattern');

const InvoiceItemSchema = new mongoose.Schema({
  projectName: { type: String, required: true, trim: true, index: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '', trim: true },
  hsnSac: { type: String, default: '1164', trim: true },
  unit: { type: String, default: 'Unit', trim: true },
  defaultRate: { type: Number, default: 0, min: 0 },
  gstRate: { type: Number, default: 18, min: 0, max: 100 },
  active: { type: Boolean, default: true, index: true },
  version: { type: Number, default: 1 },
  createdBy: { type: String, default: '' },
  updatedBy: { type: String, default: '' },
}, { timestamps: true });

InvoiceItemSchema.index({ projectName: 1, name: 1 });

const LineItemDefaultSchema = new mongoose.Schema({
  itemId: { type: String, required: true },
  name: { type: String, default: '' },
  projectName: { type: String, default: '' },
  hsnSac: { type: String, default: '1164' },
  unit: { type: String, default: 'Unit' },
  rate: { type: Number, default: 0 },
  gstRate: { type: Number, default: 18 },
  quantity: { type: Number, default: 1, min: 1 },
}, { _id: false });

function validateTemplatePayload(payload = {}) {
  if (payload.bankAccountKey !== undefined) {
    const bank = getBankAccountById(payload.bankAccountKey);
    if (!bank) {
      throw makeHttpError(400, `Invalid bankAccountKey "${payload.bankAccountKey}". Must match a configured bank account.`);
    }
  }
  if (payload.brokeragePercent !== undefined) {
    const bp = Number(payload.brokeragePercent);
    if (Number.isNaN(bp) || bp < 0 || bp > 100) {
      throw makeHttpError(400, 'brokeragePercent must be between 0 and 100.');
    }
  }
  if (payload.itemDescriptionPattern !== undefined) {
    const check = validatePatternPlaceholders(payload.itemDescriptionPattern);
    if (!check.valid) {
      throw makeHttpError(
        400,
        `Unknown placeholders in itemDescriptionPattern: ${check.unknownPlaceholders.map((p) => `{${p}}`).join(', ')}`
      );
    }
  }
}

function getInvoiceItemModel() {
  return mongoose.models.InvoiceItem ||
    mongoose.model('InvoiceItem', InvoiceItemSchema, 'invoice_items');
}

function makeHttpError(status, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  Object.assign(err, extra);
  return err;
}

function buildDefaultTemplateFromSettings(companySettings = {}) {
  const defBank = getDefaultBankAccount();
  const cgst = Number(companySettings.defaultCgstRate ?? 9);
  const sgst = Number(companySettings.defaultSgstRate ?? 9);
  return {
    templateKey: 'tpl_default',
    name: 'ASTITTVA Standard Tax Invoice',
    description: 'Default brokerage tax invoice template migrated from company settings',
    isDefault: true,
    version: 1,
    status: 'ACTIVE',
    company: {
      name: companySettings.companyName || DEFAULT_COMPANY_HEADER.name,
      tagline: companySettings.tagline || DEFAULT_COMPANY_HEADER.tagline,
      address: companySettings.address || DEFAULT_COMPANY_HEADER.address,
      gst: companySettings.gstin || DEFAULT_COMPANY_HEADER.gst,
      state: companySettings.state || DEFAULT_COMPANY_HEADER.state,
      rera: companySettings.rera || DEFAULT_COMPANY_HEADER.rera,
      phone: companySettings.phone || '',
      email: companySettings.email || '',
    },
    bankAccountKey: defBank.id || 'account_1',
    placeOfSupply: companySettings.placeOfSupply || 'West Bengal',
    hsnSac: companySettings.hsnSac || '1218',
    quantity: Number(companySettings.quantity || 1),
    brokeragePercent: Number(companySettings.brokeragePercent ?? 3),
    gstRates: { cgst, sgst },
    roundOff: 'NEAREST_RUPEE',
    itemDescriptionPattern: companySettings.itemDescriptionPattern || DEFAULT_DESCRIPTION_PATTERN,
    terms: Array.isArray(companySettings.terms) && companySettings.terms.length > 0
      ? companySettings.terms
      : [
          'Payment due within 15 days of invoice date.',
          'All disputes subject to Kolkata jurisdiction.',
        ],
    notes: companySettings.notes || '',
    signatoryLabel: companySettings.signatoryLabel || 'Authorised Signatory',
    defaultGstRate: cgst + sgst,
    lineItemDefaults: [],
    columns: { hsnSac: true, unit: false, discount: false },
  };
}

function snapshotTemplateFields(template) {
  if (!template) return null;
  const cgst = Number(template.gstRates?.cgst ?? (Number(template.defaultGstRate ?? 18) / 2));
  const sgst = Number(template.gstRates?.sgst ?? (Number(template.defaultGstRate ?? 18) / 2));
  return {
    templateId: String(template._id || template.id || ''),
    templateKey: template.templateKey || '',
    templateVersion: Number(template.version || 1),
    name: template.name || '',
    company: {
      name: template.company?.name || DEFAULT_COMPANY_HEADER.name,
      tagline: template.company?.tagline || DEFAULT_COMPANY_HEADER.tagline,
      address: template.company?.address || DEFAULT_COMPANY_HEADER.address,
      gst: template.company?.gst || DEFAULT_COMPANY_HEADER.gst,
      state: template.company?.state || DEFAULT_COMPANY_HEADER.state,
      rera: template.company?.rera || DEFAULT_COMPANY_HEADER.rera,
      phone: template.company?.phone || '',
      email: template.company?.email || '',
    },
    bankAccountKey: template.bankAccountKey || 'account_1',
    placeOfSupply: template.placeOfSupply || 'West Bengal',
    hsnSac: template.hsnSac || '1218',
    quantity: Number(template.quantity || 1),
    brokeragePercent: Number(template.brokeragePercent ?? 3),
    gstRates: { cgst, sgst },
    roundOff: template.roundOff || 'NEAREST_RUPEE',
    itemDescriptionPattern: template.itemDescriptionPattern || DEFAULT_DESCRIPTION_PATTERN,
    terms: Array.isArray(template.terms) ? [...template.terms] : [],
    notes: template.notes || '',
    signatoryLabel: template.signatoryLabel || 'Authorised Signatory',
    defaultGstRate: Number(template.defaultGstRate ?? (cgst + sgst)),
    columns: {
      hsnSac: template.columns?.hsnSac !== false,
      unit: Boolean(template.columns?.unit),
      discount: Boolean(template.columns?.discount),
    },
    lineItemDefaults: Array.isArray(template.lineItemDefaults)
      ? template.lineItemDefaults.map((l) => ({ ...l }))
      : [],
  };
}

function createMongooseRepo() {
  const InvoiceItem = getInvoiceItemModel();
  const InvoiceTemplate = getInvoiceTemplateModel();

  return {
    // Templates
    async listTemplates({ status = 'ACTIVE' } = {}) {
      const q = status ? { status } : {};
      return InvoiceTemplate.find(q).sort({ isDefault: -1, updatedAt: -1 }).lean();
    },
    async getTemplateById(id) {
      return InvoiceTemplate.findById(id).lean();
    },
    async getTemplateByKeyAndVersion(templateKey, version) {
      return InvoiceTemplate.findOne({ templateKey, version }).lean();
    },
    async findDefaultTemplate() {
      return InvoiceTemplate.findOne({ isDefault: true, status: 'ACTIVE' }).sort({ version: -1 }).lean();
    },
    async findMaxTemplateVersion(templateKey) {
      const top = await InvoiceTemplate.findOne({ templateKey }).sort({ version: -1 }).select('version').lean();
      return top ? top.version : 0;
    },
    async insertTemplate(doc) {
      const created = await InvoiceTemplate.create(doc);
      return created.toObject();
    },
    async archiveTemplateVersion(id, expectedVersion, updatedBy) {
      return InvoiceTemplate.findOneAndUpdate(
        { _id: id, status: 'ACTIVE', version: expectedVersion },
        { $set: { status: 'ARCHIVED', isDefault: false, updatedBy } },
        { new: true }
      ).lean();
    },
    async clearDefaultExcept(keepId) {
      await InvoiceTemplate.updateMany(
        { isDefault: true, _id: { $ne: keepId } },
        { $set: { isDefault: false } }
      );
    },
    async setTemplateFlags(id, patch) {
      return InvoiceTemplate.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
    },

    // Items (per project)
    async listItems({ projectName = '', activeOnly = false } = {}) {
      const q = {};
      if (projectName) q.projectName = new RegExp(`^${projectName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
      if (activeOnly) q.active = true;
      return InvoiceItem.find(q).sort({ projectName: 1, name: 1 }).lean();
    },
    async getItemById(id) {
      return InvoiceItem.findById(id).lean();
    },
    async insertItem(doc) {
      const created = await InvoiceItem.create(doc);
      return created.toObject();
    },
    async updateItemWithVersionCheck(id, expectedVersion, patch) {
      return InvoiceItem.findOneAndUpdate(
        { _id: id, version: expectedVersion },
        { $set: patch, $inc: { version: 1 } },
        { new: true }
      ).lean();
    },
    async deleteItemById(id) {
      await InvoiceItem.findByIdAndDelete(id);
    },
  };
}

function createTemplatesAndItemsService(repo = createMongooseRepo()) {
  return {
    // ---- TEMPLATES ----
    async listTemplates(opts = {}) {
      return repo.listTemplates(opts);
    },

    async getTemplate(id, version = null) {
      const doc = await repo.getTemplateById(id);
      if (!doc) throw makeHttpError(404, 'Invoice template not found.');
      if (version !== null && version !== undefined && Number(version) !== doc.version) {
        const specific = await repo.getTemplateByKeyAndVersion(doc.templateKey, Number(version));
        if (!specific) throw makeHttpError(404, `Template version ${version} not found.`);
        return specific;
      }
      return doc;
    },

    async getDefaultTemplate() {
      return repo.findDefaultTemplate();
    },

    async createTemplate(payload, createdBy = 'admin') {
      if (!payload?.name || !String(payload.name).trim()) {
        throw makeHttpError(400, 'Template name is required.');
      }
      validateTemplatePayload(payload);
      const templateKey = payload.templateKey || `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const isDefault = Boolean(payload.isDefault);
      const cgst = Number(payload.gstRates?.cgst ?? (payload.defaultGstRate !== undefined ? Number(payload.defaultGstRate) / 2 : 9));
      const sgst = Number(payload.gstRates?.sgst ?? (payload.defaultGstRate !== undefined ? Number(payload.defaultGstRate) / 2 : 9));
      const created = await repo.insertTemplate({
        templateKey,
        name: String(payload.name).trim(),
        description: payload.description || '',
        isDefault,
        version: 1,
        status: 'ACTIVE',
        company: { ...DEFAULT_COMPANY_HEADER, ...(payload.company || {}) },
        bankAccountKey: payload.bankAccountKey || 'account_1',
        placeOfSupply: payload.placeOfSupply || 'West Bengal',
        hsnSac: payload.hsnSac || '1218',
        quantity: payload.quantity !== undefined ? Number(payload.quantity) : 1,
        brokeragePercent: payload.brokeragePercent !== undefined ? Number(payload.brokeragePercent) : 3,
        gstRates: { cgst, sgst },
        roundOff: payload.roundOff || 'NEAREST_RUPEE',
        itemDescriptionPattern: payload.itemDescriptionPattern || DEFAULT_DESCRIPTION_PATTERN,
        terms: Array.isArray(payload.terms) ? payload.terms : [],
        notes: payload.notes || '',
        signatoryLabel: payload.signatoryLabel || 'Authorised Signatory',
        defaultGstRate: payload.defaultGstRate !== undefined ? Number(payload.defaultGstRate) : (cgst + sgst),
        lineItemDefaults: Array.isArray(payload.lineItemDefaults) ? payload.lineItemDefaults : [],
        columns: {
          hsnSac: payload.columns?.hsnSac !== false,
          unit: Boolean(payload.columns?.unit),
          discount: Boolean(payload.columns?.discount),
        },
        createdBy,
        updatedBy: createdBy,
      });
      if (isDefault) {
        await repo.clearDefaultExcept(created._id);
      }
      return created;
    },

    /**
     * Versioning update: checks expectedVersion (409 on mismatch), archives old version,
     * and inserts a new ACTIVE version (version + 1) so previously issued invoices stay reproducible.
     */
    async updateTemplate(id, { expectedVersion, changes = {}, updatedBy = 'admin' }) {
      const current = await repo.getTemplateById(id);
      if (!current) throw makeHttpError(404, 'Invoice template not found.');
      if (current.status !== 'ACTIVE') {
        throw makeHttpError(409, 'Archived templates are immutable; duplicate or edit the active version.', { current });
      }
      if (typeof expectedVersion !== 'number') {
        throw makeHttpError(400, 'version (number) is required for concurrency check.');
      }
      validateTemplatePayload(changes);

      const archivedOld = await repo.archiveTemplateVersion(id, expectedVersion, updatedBy);
      if (!archivedOld) {
        const latest = await repo.getTemplateById(id);
        throw makeHttpError(409, 'Version conflict: template was modified by someone else.', { current: latest });
      }

      const maxVer = await repo.findMaxTemplateVersion(current.templateKey);
      const nextIsDefault = changes.isDefault !== undefined ? Boolean(changes.isDefault) : Boolean(current.isDefault);
      const nextGstRates = changes.gstRates !== undefined ? changes.gstRates : (current.gstRates || { cgst: 9, sgst: 9 });

      const nextDoc = await repo.insertTemplate({
        templateKey: current.templateKey,
        name: changes.name !== undefined ? String(changes.name).trim() : current.name,
        description: changes.description !== undefined ? changes.description : current.description,
        isDefault: nextIsDefault,
        version: maxVer + 1,
        status: 'ACTIVE',
        company: changes.company !== undefined ? { ...(current.company || DEFAULT_COMPANY_HEADER), ...changes.company } : (current.company || DEFAULT_COMPANY_HEADER),
        bankAccountKey: changes.bankAccountKey !== undefined ? changes.bankAccountKey : current.bankAccountKey,
        placeOfSupply: changes.placeOfSupply !== undefined ? changes.placeOfSupply : (current.placeOfSupply || 'West Bengal'),
        hsnSac: changes.hsnSac !== undefined ? changes.hsnSac : (current.hsnSac || '1218'),
        quantity: changes.quantity !== undefined ? Number(changes.quantity) : (current.quantity || 1),
        brokeragePercent: changes.brokeragePercent !== undefined ? Number(changes.brokeragePercent) : (current.brokeragePercent ?? 3),
        gstRates: nextGstRates,
        roundOff: changes.roundOff !== undefined ? changes.roundOff : (current.roundOff || 'NEAREST_RUPEE'),
        itemDescriptionPattern: changes.itemDescriptionPattern !== undefined ? changes.itemDescriptionPattern : (current.itemDescriptionPattern || DEFAULT_DESCRIPTION_PATTERN),
        terms: changes.terms !== undefined ? changes.terms : current.terms,
        notes: changes.notes !== undefined ? changes.notes : current.notes,
        signatoryLabel: changes.signatoryLabel !== undefined ? changes.signatoryLabel : (current.signatoryLabel || 'Authorised Signatory'),
        defaultGstRate: changes.defaultGstRate !== undefined ? Number(changes.defaultGstRate) : (Number(nextGstRates.cgst || 0) + Number(nextGstRates.sgst || 0)),
        lineItemDefaults: changes.lineItemDefaults !== undefined ? changes.lineItemDefaults : current.lineItemDefaults,
        columns: changes.columns !== undefined ? changes.columns : current.columns,
        createdBy: current.createdBy || updatedBy,
        updatedBy,
      });

      if (nextIsDefault) {
        await repo.clearDefaultExcept(nextDoc._id);
      }
      return nextDoc;
    },

    async duplicateTemplate(id, { name, createdBy = 'admin' } = {}) {
      const source = await repo.getTemplateById(id);
      if (!source) throw makeHttpError(404, 'Invoice template not found.');
      return this.createTemplate({
        name: name || `${source.name} (Copy)`,
        description: source.description,
        isDefault: false,
        company: source.company,
        bankAccountKey: source.bankAccountKey,
        placeOfSupply: source.placeOfSupply,
        hsnSac: source.hsnSac,
        quantity: source.quantity,
        brokeragePercent: source.brokeragePercent,
        gstRates: source.gstRates,
        roundOff: source.roundOff,
        itemDescriptionPattern: source.itemDescriptionPattern,
        terms: source.terms,
        notes: source.notes,
        signatoryLabel: source.signatoryLabel,
        defaultGstRate: source.defaultGstRate,
        lineItemDefaults: source.lineItemDefaults,
        columns: source.columns,
      }, createdBy);
    },

    async setDefaultTemplate(id, { updatedBy = 'admin' } = {}) {
      const target = await repo.getTemplateById(id);
      if (!target) throw makeHttpError(404, 'Invoice template not found.');
      if (target.status !== 'ACTIVE') {
        throw makeHttpError(409, 'Only ACTIVE templates can be set as default.');
      }
      await repo.clearDefaultExcept(id);
      return repo.setTemplateFlags(id, { isDefault: true, updatedBy });
    },

    async archiveTemplate(id, { updatedBy = 'admin' } = {}) {
      const target = await repo.getTemplateById(id);
      if (!target) throw makeHttpError(404, 'Invoice template not found.');
      if (target.status === 'ARCHIVED') {
        throw makeHttpError(409, 'Template is already archived.');
      }
      return repo.setTemplateFlags(id, { status: 'ARCHIVED', isDefault: false, updatedBy });
    },

    // ---- ITEMS (STRICTLY PER PROJECT) ----
    async listItems(opts = {}) {
      return repo.listItems(opts);
    },

    async getItem(id) {
      const doc = await repo.getItemById(id);
      if (!doc) throw makeHttpError(404, 'Invoice item not found.');
      return doc;
    },

    async createItem(payload, createdBy = 'admin') {
      if (!payload?.projectName || !String(payload.projectName).trim()) {
        throw makeHttpError(400, 'projectName is required (materials are priced strictly per project).');
      }
      if (!payload?.name || !String(payload.name).trim()) {
        throw makeHttpError(400, 'Item name is required.');
      }
      return repo.insertItem({
        projectName: String(payload.projectName).trim(),
        name: String(payload.name).trim(),
        description: payload.description || '',
        hsnSac: payload.hsnSac || '1164',
        unit: payload.unit || 'Unit',
        defaultRate: Number(payload.defaultRate || 0),
        gstRate: payload.gstRate !== undefined ? Number(payload.gstRate) : 18,
        active: payload.active !== false,
        version: 1,
        createdBy,
        updatedBy: createdBy,
      });
    },

    async updateItem(id, { expectedVersion, changes = {}, updatedBy = 'admin' }) {
      const current = await repo.getItemById(id);
      if (!current) throw makeHttpError(404, 'Invoice item not found.');
      if (typeof expectedVersion !== 'number') {
        throw makeHttpError(400, 'version (number) is required for concurrency check.');
      }
      const patch = {
        updatedBy,
        ...(changes.projectName !== undefined ? { projectName: String(changes.projectName).trim() } : {}),
        ...(changes.name !== undefined ? { name: String(changes.name).trim() } : {}),
        ...(changes.description !== undefined ? { description: changes.description } : {}),
        ...(changes.hsnSac !== undefined ? { hsnSac: changes.hsnSac } : {}),
        ...(changes.unit !== undefined ? { unit: changes.unit } : {}),
        ...(changes.defaultRate !== undefined ? { defaultRate: Number(changes.defaultRate) } : {}),
        ...(changes.gstRate !== undefined ? { gstRate: Number(changes.gstRate) } : {}),
        ...(changes.active !== undefined ? { active: Boolean(changes.active) } : {}),
      };
      const updated = await repo.updateItemWithVersionCheck(id, expectedVersion, patch);
      if (!updated) {
        const latest = await repo.getItemById(id);
        throw makeHttpError(409, 'Version conflict: item was modified by someone else.', { current: latest });
      }
      return updated;
    },

    async deactivateItem(id, { updatedBy = 'admin' } = {}) {
      const current = await repo.getItemById(id);
      if (!current) throw makeHttpError(404, 'Invoice item not found.');
      return repo.updateItemWithVersionCheck(id, current.version, { active: false, updatedBy });
    },

    async deleteItem(id, { checkUsedFn = null } = {}) {
      const current = await repo.getItemById(id);
      if (!current) throw makeHttpError(404, 'Invoice item not found.');
      if (checkUsedFn && await checkUsedFn(id)) {
        throw makeHttpError(409, 'Cannot delete an item that is used by an existing invoice. Deactivate it instead.');
      }
      await repo.deleteItemById(id);
      return { deleted: true, _id: id };
    },
  };
}

module.exports = {
  getInvoiceItemModel,
  getInvoiceTemplateModel,
  buildDefaultTemplateFromSettings,
  snapshotTemplateFields,
  createMongooseRepo,
  createTemplatesAndItemsService,
};
