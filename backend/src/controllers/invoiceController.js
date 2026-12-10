const { getInvoicesCollection, getClientsCollection, getClient, ObjectId } = require('../config/db');
const { 
  formatInvoiceNumber, 
  parseInvoiceNumber, 
  allocateNextInvoiceNumber, 
  peekNextNumber, 
  isInvoiceNumberUsed,
  registerImportedSerial,
  syncCounterOnDelete
} = require('../services/counterService');
const { calculateFinancials } = require('../services/calculationService');
const { logAuditAction } = require('../services/auditService');
const { isBaselineHistorical } = require('../services/baselineProtection');
const { 
  getBankAccountById, 
  getDefaultBankAccount, 
  validateBankAccount,
  CONFIGURED_BANK_ACCOUNTS 
} = require('../config/bankAccounts');
const {
  createTemplatesAndItemsService,
  snapshotTemplateFields,
} = require('../modules/invoicing/templatesAndItems');

const templatesService = createTemplatesAndItemsService();

/**
 * Resolve and validate selected bank account for invoice snapshot.
 */
function resolveBankAccount(data, defaultFallback = true) {
  const requestedId = data.selectedBankAccountId || data.bankAccountId;
  if (requestedId) {
    const matched = getBankAccountById(requestedId);
    if (!matched) {
      return { 
        error: `Invalid bank account selected: "${requestedId}". Supported accounts: account_1 (AU Small Finance Bank), account_2 (ICICI Bank Limited).` 
      };
    }
    return {
      snapshot: {
        accountId: matched.id,
        bankName: matched.bankName,
        accountNumber: matched.accountNumber,
        ifsc: matched.ifsc,
        ifscCode: matched.ifsc,
        accountHolder: matched.accountHolder,
        accountHolderName: matched.accountHolder,
        branch: matched.branch || ''
      }
    };
  }

  if (data.bankDetails && typeof data.bankDetails === 'object') {
    const val = validateBankAccount(data.bankDetails);
    if (!val.valid) {
      return { error: val.error };
    }
    return { snapshot: val.normalized };
  }

  if (defaultFallback) {
    const def = getDefaultBankAccount();
    return {
      snapshot: {
        accountId: def.id,
        bankName: def.bankName,
        accountNumber: def.accountNumber,
        ifsc: def.ifsc,
        ifscCode: def.ifsc,
        accountHolder: def.accountHolder,
        accountHolderName: def.accountHolder,
        branch: def.branch || ''
      }
    };
  }

  return { snapshot: null };
}

/**
 * Ensures legacy/historical invoices without explicit bankDetails fallback to Bank Account 1.
 */
function ensureInvoiceBankDetails(inv) {
  if (!inv) return inv;
  if (!inv.bankDetails || !inv.bankDetails.bankName) {
    const def = getDefaultBankAccount();
    return {
      ...inv,
      selectedBankAccountId: inv.selectedBankAccountId || 'account_1',
      bankDetails: {
        accountId: 'account_1',
        bankName: def.bankName,
        accountNumber: def.accountNumber,
        ifsc: def.ifsc,
        ifscCode: def.ifsc,
        accountHolder: def.accountHolder,
        accountHolderName: def.accountHolder,
        branch: def.branch || ''
      }
    };
  }
  return inv;
}

/**
 * Safely build an invoice lookup query matching ObjectId, string id, invoiceNumber, or displayInvoiceNumber.
 */
function buildInvoiceLookupQuery(idParam) {
  const clean = (idParam || '').trim();
  const orConditions = [];

  if (ObjectId.isValid(clean) && String(new ObjectId(clean)) === clean) {
    orConditions.push({ _id: new ObjectId(clean) });
  }
  orConditions.push({ _id: clean });
  orConditions.push({ id: clean });
  orConditions.push({ invoiceNumber: clean });
  orConditions.push({ displayInvoiceNumber: clean });

  try {
    const decoded = decodeURIComponent(clean);
    if (decoded && decoded !== clean) {
      orConditions.push({ invoiceNumber: decoded });
      orConditions.push({ displayInvoiceNumber: decoded });
    }
  } catch {}

  return { $or: orConditions };
}

/**
 * List invoices with filtering, searching, and pagination.
 */
async function getInvoices(req, res) {
  try {
    const { 
      status = 'active', 
      search = '', 
      month, 
      year, 
      clientName 
    } = req.query;

    const invoices = getInvoicesCollection();
    const query = {};

    if (status === 'trash') {
      query.status = 'trash';
    } else {
      query.status = { $ne: 'trash' };
    }

    if (month) {
      query.month = parseInt(month, 10);
    }

    if (year) {
      query.year = parseInt(year, 10);
    }

    if (clientName) {
      query.clientName = { $regex: clientName.trim(), $options: 'i' };
    }

    if (search && search.trim() !== '') {
      const q = search.trim();
      query.$or = [
        { invoiceNumber: { $regex: q, $options: 'i' } },
        { clientName: { $regex: q, $options: 'i' } },
        { customerName: { $regex: q, $options: 'i' } },
        { projectName: { $regex: q, $options: 'i' } },
        { customerGstin: { $regex: q, $options: 'i' } }
      ];
    }

    const list = await invoices
      .find(query)
      .sort({ year: -1, month: -1, serialNumber: -1, createdAt: -1 })
      .toArray();

    const formattedList = list.map(ensureInvoiceBankDetails);

    res.json({
      success: true,
      count: formattedList.length,
      invoices: formattedList
    });
  } catch (err) {
    console.error('[InvoiceController] getInvoices error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * Get a single invoice by ID or invoiceNumber.
 */
async function getInvoiceById(req, res) {
  try {
    const { id } = req.params;
    const invoices = getInvoicesCollection();
    const query = buildInvoiceLookupQuery(id);

    const invoice = await invoices.findOne(query);
    if (!invoice) {
      return res.status(404).json({ success: false, error: 'Invoice not found.' });
    }

    res.json({ success: true, invoice: ensureInvoiceBankDetails(invoice) });
  } catch (err) {
    console.error('[InvoiceController] getInvoiceById error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * Peek next invoice number for a given client and date without consuming the sequence.
 */
async function getNextNumber(req, res) {
  try {
    const { clientName = '', customerName = '', date } = req.query;
    const invDate = date ? new Date(date) : new Date();
    const year = invDate.getFullYear();
    const month = invDate.getMonth() + 1;

    const nameToUse = (clientName || '').trim() || 
      (customerName && customerName.trim() !== 'NK Realtors Private Limited' ? customerName.trim() : '') || 
      (customerName || '').trim();

    const peek = await peekNextNumber(nameToUse, year, month);
    res.json({ success: true, ...peek });
  } catch (err) {
    console.error('[InvoiceController] getNextNumber error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * Create and issue a new invoice.
 * Atomically allocates invoice number upon issuance if not explicitly given.
 */
async function createInvoice(req, res) {
  try {
    const data = req.body;
    const invDate = data.invoiceDate ? new Date(data.invoiceDate) : new Date();
    const year = invDate.getFullYear();
    const month = invDate.getMonth() + 1;

    let invoiceNumber = data.invoiceNumber;
    let serialNumber = data.serialNumber;

    const nameToUse = (data.clientName || '').trim() || 
      (data.customerName && data.customerName.trim() !== 'NK Realtors Private Limited' ? data.customerName.trim() : '') || 
      (data.customerName || '').trim();

    // Determine if user entered a manual custom invoice number
    if (invoiceNumber && !data.allocateNewNumber) {
      // Validate uniqueness
      const isUsed = await isInvoiceNumberUsed(invoiceNumber);
      if (isUsed) {
        return res.status(400).json({ 
          success: false, 
          error: `Invoice number "${invoiceNumber}" is already in use by another invoice.` 
        });
      }
      // If manual number provided, ensure counter reflects it monotonically
      const parsed = parseInvoiceNumber(invoiceNumber);
      if (parsed) {
        serialNumber = parsed.serial;
        if (!data.clientName && parsed.clientName) {
          data.clientName = parsed.clientName;
        }
        await registerImportedSerial(parsed.serial, parsed.month, parsed.year);
      }
    } else {
      // Allocate atomic sequential number upon issuance
      const allocated = await allocateNextInvoiceNumber(nameToUse, year, month);
      invoiceNumber = allocated.invoiceNumber;
      serialNumber = allocated.serialNumber;
    }

    // Calculate financials accurately
    const financials = calculateFinancials({
      quantity: data.quantity || 1,
      pricePerUnit: data.pricePerUnit || 0,
      cgstRate: data.cgstRate !== undefined ? data.cgstRate : 9,
      sgstRate: data.sgstRate !== undefined ? data.sgstRate : 9,
      igstRate: data.igstRate || 0
    });

    // Resolve and validate bank account selection (defaults to Bank Account 1)
    const bankResolution = resolveBankAccount(data, true);
    if (bankResolution.error) {
      return res.status(400).json({ success: false, error: bankResolution.error });
    }
    const bankSnapshot = bankResolution.snapshot;

    // Resolve optional templateId and freeze snapshot on invoice
    let templateId = data.templateId ? String(data.templateId) : null;
    let templateVersion = data.templateVersion ? Number(data.templateVersion) : null;
    let templateSnapshot = data.templateSnapshot || null;
    if (templateId && !templateSnapshot) {
      try {
        const tpl = await templatesService.getTemplate(templateId, templateVersion);
        templateSnapshot = snapshotTemplateFields(tpl);
        templateVersion = tpl.version;
      } catch (tplErr) {
        return res.status(tplErr.status || 400).json({ success: false, error: tplErr.message });
      }
    }

    const newInvoice = {
      invoiceNumber,
      serialNumber: serialNumber || 1,
      month,
      year,
      invoiceDate: data.invoiceDate || new Date().toISOString().slice(0, 10),
      placeOfSupply: data.placeOfSupply || '19 – West Bengal',
      customerName: data.customerName || 'NK Realtors Private Limited',
      customerGstin: (data.customerGstin || '').toUpperCase(),
      customerState: data.customerState || '19 – West Bengal',
      billingAddress: data.billingAddress || '',
      clientName: data.clientName || '',
      projectName: data.projectName || '',
      flatNumber: data.flatNumber || '',
      cvAmount: Number(data.cvAmount) || 0,
      brokeragePercentage: Number(data.brokeragePercentage) || 0,
      itemDescription: data.itemDescription || '',
      hsnSac: data.hsnSac || '1164',
      quantity: financials.quantity,
      pricePerUnit: financials.pricePerUnit,
      financials,
      bankDetails: bankSnapshot,
      selectedBankAccountId: bankSnapshot.accountId,
      companySnapshot: data.companySnapshot || null,
      teamEmployeeId: (data.teamEmployeeId || '').trim(),
      teamEmployeeName: (data.teamEmployeeName || '').trim(),
      ...(templateId ? { templateId, templateVersion, templateSnapshot } : {}),
      status: 'active',
      isImported: Boolean(data.isImported),
      importFileId: data.importFileId || null,
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const invoices = getInvoicesCollection();
    const result = await invoices.insertOne(newInvoice);
    newInvoice._id = result.insertedId;

    // Cache client name in clients collection
    if (newInvoice.clientName) {
      const clients = getClientsCollection();
      await clients.updateOne(
        { name: newInvoice.clientName.trim() },
        { $set: { name: newInvoice.clientName.trim(), lastSeenAt: new Date() } },
        { upsert: true }
      );
    }

    await logAuditAction({
      action: 'INVOICE_CREATE',
      entityId: result.insertedId,
      userId: req.user?.email || 'admin',
      userName: req.user?.name || 'Admin',
      details: { invoiceNumber, finalTotal: financials.finalTotal }
    });

    res.status(201).json({
      success: true,
      message: `Invoice ${invoiceNumber} issued successfully.`,
      invoice: newInvoice
    });
  } catch (err) {
    console.error('[InvoiceController] createInvoice error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * Update an existing invoice.
 */
async function updateInvoice(req, res) {
  try {
    const { id } = req.params;
    const data = req.body;
    const invoices = getInvoicesCollection();
    const query = buildInvoiceLookupQuery(id);

    const existing = await invoices.findOne(query);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Invoice not found.' });
    }

    // Historical baseline invoice protection: do not allow altering serial, month, year
    if (isBaselineHistorical(existing)) {
      if (data.serialNumber && Number(data.serialNumber) !== Number(existing.serialNumber)) {
        return res.status(403).json({ success: false, error: 'Cannot modify serial number of baseline historical invoice.' });
      }
      if (data.month && Number(data.month) !== Number(existing.month)) {
        return res.status(403).json({ success: false, error: 'Cannot modify month of baseline historical invoice.' });
      }
      if (data.year && Number(data.year) !== Number(existing.year)) {
        return res.status(403).json({ success: false, error: 'Cannot modify year of baseline historical invoice.' });
      }
    }

    // Check for invoice number uniqueness if modified
    if (data.invoiceNumber && data.invoiceNumber !== existing.invoiceNumber) {
      const isUsed = await isInvoiceNumberUsed(data.invoiceNumber, existing._id);
      if (isUsed) {
        return res.status(400).json({ 
          success: false, 
          error: `Invoice number "${data.invoiceNumber}" is already in use by another invoice.` 
        });
      }
    }

    let effectivePricePerUnit = data.pricePerUnit !== undefined ? data.pricePerUnit : existing.pricePerUnit;
    if (data.cvAmount !== undefined && data.brokeragePercentage !== undefined) {
      const cv = Number(data.cvAmount);
      const bp = Number(data.brokeragePercentage);
      if (cv > 0 && bp > 0 && (data.pricePerUnit === undefined || data.pricePerUnit === existing.pricePerUnit)) {
        effectivePricePerUnit = Math.round((cv * (bp / 100)) * 100) / 100;
      }
    }

    const financials = calculateFinancials({
      quantity: data.quantity !== undefined ? data.quantity : existing.quantity,
      pricePerUnit: effectivePricePerUnit,
      cgstRate: data.cgstRate !== undefined ? data.cgstRate : existing.financials?.cgstRate,
      sgstRate: data.sgstRate !== undefined ? data.sgstRate : existing.financials?.sgstRate,
      igstRate: data.igstRate !== undefined ? data.igstRate : (existing.financials?.igstRate || 0)
    });

    // Validate and update bank details only if explicitly provided in update payload
    let bankSnapshot = null;
    if (data.selectedBankAccountId !== undefined || data.bankAccountId !== undefined || data.bankDetails !== undefined) {
      const bankResolution = resolveBankAccount(data, false);
      if (bankResolution.error) {
        return res.status(400).json({ success: false, error: bankResolution.error });
      }
      bankSnapshot = bankResolution.snapshot;
    }

    const effClientName = data.clientName !== undefined ? data.clientName : existing.clientName;
    const effInvoiceNumber = data.invoiceNumber || existing.invoiceNumber;
    let effDisplayNumber = data.displayInvoiceNumber;
    if (effClientName && effInvoiceNumber) {
      if (!effDisplayNumber || (data.clientName && !effDisplayNumber.includes(effClientName))) {
        if (!effInvoiceNumber.includes(effClientName)) {
          effDisplayNumber = `${effClientName} ${effInvoiceNumber}`;
        } else {
          effDisplayNumber = effInvoiceNumber;
        }
      }
    }

    const updateFields = {
      ...(data.invoiceNumber && { invoiceNumber: data.invoiceNumber }),
      displayInvoiceNumber: effDisplayNumber,
      ...(data.invoiceDate && { invoiceDate: data.invoiceDate }),
      ...(data.placeOfSupply && { placeOfSupply: data.placeOfSupply }),
      ...(data.customerName && { customerName: data.customerName }),
      ...(data.customerGstin !== undefined && { customerGstin: data.customerGstin.toUpperCase() }),
      ...(data.customerState && { customerState: data.customerState }),
      ...(data.billingAddress !== undefined && { billingAddress: data.billingAddress }),
      ...(data.clientName !== undefined && { clientName: data.clientName }),
      ...(data.projectName !== undefined && { projectName: data.projectName }),
      ...(data.flatNumber !== undefined && { flatNumber: data.flatNumber }),
      ...(data.cvAmount !== undefined && { cvAmount: Number(data.cvAmount) }),
      ...(data.brokeragePercentage !== undefined && { brokeragePercentage: Number(data.brokeragePercentage) }),
      ...(data.itemDescription !== undefined && { itemDescription: data.itemDescription }),
      ...(data.hsnSac && { hsnSac: data.hsnSac }),
      ...(data.companySnapshot && { companySnapshot: data.companySnapshot }),
      ...(data.teamEmployeeId !== undefined && { teamEmployeeId: (data.teamEmployeeId || '').trim() }),
      ...(data.teamEmployeeName !== undefined && { teamEmployeeName: (data.teamEmployeeName || '').trim() }),
      ...(bankSnapshot && {
        bankDetails: bankSnapshot,
        selectedBankAccountId: bankSnapshot.accountId
      }),
      quantity: financials.quantity,
      pricePerUnit: financials.pricePerUnit,
      financials,
      updatedAt: new Date()
    };

    await invoices.updateOne({ _id: existing._id }, { $set: updateFields });

    await logAuditAction({
      action: 'INVOICE_UPDATE',
      entityId: existing._id,
      userId: req.user?.email || 'admin',
      userName: req.user?.name || 'Admin',
      details: { invoiceNumber: updateFields.invoiceNumber || existing.invoiceNumber }
    });

    const updated = await invoices.findOne({ _id: existing._id });
    res.json({ success: true, message: 'Invoice updated successfully.', invoice: updated });
  } catch (err) {
    console.error('[InvoiceController] updateInvoice error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * Move invoice to Trash.
 */
async function trashInvoice(req, res) {
  try {
    const { id } = req.params;
    const invoices = getInvoicesCollection();
    const query = buildInvoiceLookupQuery(id);

    const existing = await invoices.findOne(query);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Invoice not found.' });
    }

    await invoices.updateOne(
      { _id: existing._id },
      { $set: { status: 'trash', deletedAt: new Date() } }
    );

    // Synchronize sequential atomic counter so deleting an unneeded invoice frees up the serial
    await syncCounterOnDelete(existing.serialNumber, existing.month, existing.year);

    await logAuditAction({
      action: 'INVOICE_TRASH',
      entityId: existing._id,
      userId: req.user?.email || 'admin',
      userName: req.user?.name || 'Admin',
      details: { invoiceNumber: existing.invoiceNumber }
    });

    res.json({ 
      success: true, 
      message: `Invoice ${existing.invoiceNumber} moved to Trash.` 
    });
  } catch (err) {
    console.error('[InvoiceController] trashInvoice error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * Restore an invoice from Trash to active status.
 */
async function restoreInvoice(req, res) {
  try {
    const { id } = req.params;
    const invoices = getInvoicesCollection();
    const query = buildInvoiceLookupQuery(id);

    const existing = await invoices.findOne(query);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Invoice not found.' });
    }

    await invoices.updateOne(
      { _id: existing._id },
      { $set: { status: 'active', deletedAt: null } }
    );

    // Re-register restored serial in active counter
    await registerImportedSerial(existing.serialNumber, existing.month, existing.year);

    await logAuditAction({
      action: 'INVOICE_RESTORE',
      entityId: existing._id,
      userId: req.user?.email || 'admin',
      userName: req.user?.name || 'Admin',
      details: { invoiceNumber: existing.invoiceNumber }
    });

    res.json({ 
      success: true, 
      message: `Invoice ${existing.invoiceNumber} restored to active records.` 
    });
  } catch (err) {
    console.error('[InvoiceController] restoreInvoice error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * Permanently delete an invoice.
 * Requirement:
 * "Maintain at least two retained invoice records. Enforce the restriction on the backend using transactional protection."
 * "Permanently delete with administrator permission."
 */
async function permanentDeleteInvoice(req, res) {
  try {
    const { id } = req.params;
    const invoices = getInvoicesCollection();
    const query = buildInvoiceLookupQuery(id);

    const existing = await invoices.findOne(query);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Invoice not found.' });
    }

    // Count all active / total retained invoices
    const activeCount = await invoices.countDocuments({ status: { $ne: 'trash' } });
    const allCount = await invoices.countDocuments();

    // Enforcement: If removing this record brings total below 2, block deletion!
    if (allCount <= 2 || (existing.status !== 'trash' && activeCount <= 2)) {
      return res.status(403).json({
        success: false,
        error: `Deletion protection active: The system requires a minimum of 2 retained invoice records in the database. Current record count: ${allCount}. Permanent deletion blocked.`
      });
    }

    await invoices.deleteOne({ _id: existing._id });

    // Synchronize counter on permanent deletion
    await syncCounterOnDelete(existing.serialNumber, existing.month, existing.year);

    await logAuditAction({
      action: 'INVOICE_PERMANENT_DELETE',
      entityId: existing._id,
      userId: req.user?.email || 'admin',
      userName: req.user?.name || 'Admin',
      details: { invoiceNumber: existing.invoiceNumber }
    });

    res.json({ 
      success: true, 
      message: `Invoice ${existing.invoiceNumber} has been permanently deleted.` 
    });
  } catch (err) {
    console.error('[InvoiceController] permanentDeleteInvoice error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

module.exports = {
  getInvoices,
  getInvoiceById,
  getNextNumber,
  createInvoice,
  updateInvoice,
  trashInvoice,
  restoreInvoice,
  permanentDeleteInvoice
};
