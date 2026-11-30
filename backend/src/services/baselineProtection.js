const { calculateFinancials } = require('./calculationService');

// Permanently locked baseline historical invoices for ASTITTVA MARKETING
const BASELINE_HISTORICAL_INVOICES = [
  '006/11/26', '006/11/2026', 'Goutam Bhattacherya 006/11/2026',
  '007/11/26', '007/11/2026', 'Somdatta Roy 007/11/2026',
  '008/11/26', '008/11/2026', 'Aparajita Das 008/11/2026'
];

const BASELINE_DATA = [
  {
    serial: 6,
    month: 11,
    year: 2026,
    clientName: 'Goutam Bhattacherya',
    invoiceNumber: '006/11/26',
    formattedInvoiceNumber: 'Goutam Bhattacherya 006/11/2026',
    invoiceDate: '2026-11-06',
    customerName: 'NK Realtors Private Limited',
    customerGstin: '19AABCN7336G1ZC',
    customerState: '19 – West Bengal',
    placeOfSupply: '19 – West Bengal',
    billingAddress: 'DN-52, PS Srijan Tech Park, Salt Lake, Sector V, Kolkata:-700091, West Bengal',
    projectName: 'ASTHA',
    flatNumber: 'Tower 1, Unit 402',
    cvAmount: 5172400,
    brokeragePercentage: 2,
    pricePerUnit: 103448,
    hsnSac: '1164',
    quantity: 1,
    itemDescription: 'Brokerage @ 2% on Tower 1, Unit 402 at ASTHA by Goutam Bhattacherya of ₹ 51,72,400',
    teamEmployeeId: '',
    teamEmployeeName: ''
  },
  {
    serial: 7,
    month: 11,
    year: 2026,
    clientName: 'Somdatta Roy',
    invoiceNumber: '007/11/26',
    formattedInvoiceNumber: 'Somdatta Roy 007/11/2026',
    invoiceDate: '2026-11-06',
    customerName: 'NK Realtors Private Limited',
    customerGstin: '19AABCN7336G1ZC',
    customerState: '19 – West Bengal',
    placeOfSupply: '19 – West Bengal',
    billingAddress: 'DN-52, PS Srijan Tech Park, Salt Lake, Sector V, Kolkata:-700091, West Bengal',
    projectName: 'Vayu',
    flatNumber: 'Tower B, Unit B14',
    cvAmount: 5172400,
    brokeragePercentage: 2,
    pricePerUnit: 103448,
    hsnSac: '1164',
    quantity: 1,
    itemDescription: 'Brokerage @ 2% on Tower B, Unit B14 at Vayu by Somdatta Roy of ₹ 51,72,400',
    teamEmployeeId: '',
    teamEmployeeName: ''
  },
  {
    serial: 8,
    month: 11,
    year: 2026,
    clientName: 'Aparajita Das',
    invoiceNumber: '008/11/26',
    formattedInvoiceNumber: 'Aparajita Das 008/11/2026',
    invoiceDate: '2026-11-06',
    customerName: 'NK Realtors Private Limited',
    customerGstin: '19AABCN7336G1ZC',
    customerState: '19 – West Bengal',
    placeOfSupply: '19 – West Bengal',
    billingAddress: 'DN-52, PS Srijan Tech Park, Salt Lake, Sector V, Kolkata:-700091, West Bengal',
    projectName: 'Vayu',
    flatNumber: 'Tower B, Unit B12',
    cvAmount: 5172400,
    brokeragePercentage: 2,
    pricePerUnit: 103448,
    hsnSac: '1164',
    quantity: 1,
    itemDescription: 'Brokerage @ 2% on Tower - B, Unit - B12, 2th Floor, 3BHK, SBU-1164 by Aparajita Das of ₹ 51,72,400',
    teamEmployeeId: 'AST-EMP-0004',
    teamEmployeeName: 'Abdul Rahman Ansari'
  }
];

/**
 * Check if a given invoice document or number is a protected baseline historical record.
 */
function isBaselineHistorical(inv) {
  if (!inv) return false;
  if (typeof inv === 'string') {
    const trimmed = inv.trim();
    return BASELINE_HISTORICAL_INVOICES.some(b => trimmed.includes(b));
  }

  if (inv.isHistoricalMigration) return true;

  const num = (inv.invoiceNumber || '').trim();
  const displayNum = (inv.displayInvoiceNumber || '').trim();
  const serial = Number(inv.serialNumber);
  const month = Number(inv.month);
  const year = Number(inv.year);

  if (BASELINE_HISTORICAL_INVOICES.some(b => num.includes(b) || displayNum.includes(b))) {
    return true;
  }

  if (year === 2026 && month === 11 && (serial === 6 || serial === 7 || serial === 8)) {
    return true;
  }

  return false;
}

/**
 * Ensure baseline integrity in MongoDB collection:
 * - Upserts baseline invoices 006, 007, 008 if missing or trashed.
 * - Protects counter 2026-11 to have highestSerial >= 8.
 */
async function ensureBaselineIntegrity(db) {
  if (!db) return;
  try {
    const invoicesCol = db.collection('invoices');
    const countersCol = db.collection('counters');

    for (const inv of BASELINE_DATA) {
      const existing = await invoicesCol.findOne({
        $or: [
          { invoiceNumber: inv.invoiceNumber },
          { serialNumber: inv.serial, month: inv.month, year: inv.year }
        ]
      });

      if (!existing || existing.status === 'trash') {
        const financials = calculateFinancials({
          quantity: inv.quantity,
          pricePerUnit: inv.pricePerUnit,
          cgstRate: 9,
          sgstRate: 9
        });

        const doc = {
          invoiceNumber: inv.invoiceNumber,
          displayInvoiceNumber: inv.formattedInvoiceNumber,
          serialNumber: inv.serial,
          month: inv.month,
          year: inv.year,
          invoiceDate: inv.invoiceDate,
          placeOfSupply: inv.placeOfSupply,
          customerName: inv.customerName,
          customerGstin: inv.customerGstin,
          customerState: inv.customerState,
          billingAddress: inv.billingAddress,
          clientName: inv.clientName,
          projectName: inv.projectName,
          flatNumber: inv.flatNumber,
          cvAmount: inv.cvAmount,
          brokeragePercentage: inv.brokeragePercentage,
          itemDescription: inv.itemDescription,
          hsnSac: inv.hsnSac,
          quantity: inv.quantity,
          pricePerUnit: inv.pricePerUnit,
          financials,
          selectedBankAccountId: 'account_1',
          teamEmployeeId: inv.teamEmployeeId,
          teamEmployeeName: inv.teamEmployeeName,
          status: 'active',
          isLocked: true,
          isHistoricalMigration: true,
          deletedAt: null,
          updatedAt: new Date()
        };

        await invoicesCol.updateOne(
          {
            $or: [
              { invoiceNumber: inv.invoiceNumber },
              { serialNumber: inv.serial, month: inv.month, year: inv.year }
            ]
          },
          { 
            $set: doc,
            $setOnInsert: { createdAt: new Date() }
          },
          { upsert: true }
        );
      }
    }

    // Ensure counter for 2026-11 has highestSerial >= 8 and usedSerials includes [6, 7, 8]
    const counterDoc = await countersCol.findOne({ _id: '2026-11' });
    if (!counterDoc) {
      await countersCol.insertOne({
        _id: '2026-11',
        year: 2026,
        month: 11,
        highestSerial: 8,
        usedSerials: [6, 7, 8],
        createdAt: new Date(),
        updatedAt: new Date()
      });
    } else {
      const currentHighest = Number(counterDoc.highestSerial) || 0;
      const highest = Math.max(currentHighest, 8);
      const usedSet = new Set(counterDoc.usedSerials || []);
      usedSet.add(6);
      usedSet.add(7);
      usedSet.add(8);
      const usedSerials = Array.from(usedSet).sort((a, b) => a - b);

      if (currentHighest < 8 || !usedSet.has(6) || !usedSet.has(7) || !usedSet.has(8)) {
        await countersCol.updateOne(
          { _id: '2026-11' },
          {
            $set: {
              highestSerial: highest,
              usedSerials,
              updatedAt: new Date()
            }
          }
        );
      }
    }
  } catch (err) {
    console.warn('[BaselineProtection] Integrity check warning:', err.message);
  }
}

module.exports = {
  BASELINE_HISTORICAL_INVOICES,
  BASELINE_DATA,
  isBaselineHistorical,
  ensureBaselineIntegrity
};
