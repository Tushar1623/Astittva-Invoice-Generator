const mongoose = require('mongoose');

const ConditionFlagSchema = new mongoose.Schema(
  {
    met: { type: Boolean, default: false },
    date: { type: String, default: '' }, // YYYY-MM-DD
    confirmedBy: { type: String, default: '' },
    percentPaid: { type: Number, default: null },
  },
  { _id: false }
);

const DealEligibilitySchema = new mongoose.Schema(
  {
    invoiceId: { type: String, required: true, unique: true, index: true },
    invoiceNumber: { type: String, default: '' },
    employeeId: { type: String, default: '', index: true },
    clientPayment: { type: ConditionFlagSchema, default: () => ({}) },
    agreementExecuted: { type: ConditionFlagSchema, default: () => ({}) },
    financeVerified: { type: ConditionFlagSchema, default: () => ({}) },
    managementApproved: { type: ConditionFlagSchema, default: () => ({}) },
    commissionReceived: { type: ConditionFlagSchema, default: () => ({}) },
    recognitionDate: { type: String, default: '', index: true },
    cycleKey: { type: String, default: '', index: true },
    preEffectiveOverride: {
      approved: { type: Boolean, default: false },
      approvedBy: { type: String, default: '' },
      reference: { type: String, default: '' },
      approvedAt: { type: Date, default: null },
    },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true, collection: 'quarterly_deal_eligibility' }
);

function getDealEligibilityModel() {
  return (
    mongoose.models.QuarterlyDealEligibility ||
    mongoose.model('QuarterlyDealEligibility', DealEligibilitySchema)
  );
}

/**
 * Compute recognitionDate = latest date across all required met conditions.
 * Returns null if any required condition is unmet or missing a valid date.
 */
function computeRecognitionDate(eligibilityDoc = {}, policyEligibility = {}) {
  if (!eligibilityDoc) return null;

  const minPayPct = Number(policyEligibility?.minClientPaymentPercent ?? 20);
  const clientPay = eligibilityDoc.clientPayment || {};
  const clientPayOk =
    Boolean(clientPay.met) &&
    (Boolean(clientPay.propertyRegistryCompleted) ||
      clientPay.percentPaid === null ||
      clientPay.percentPaid === undefined ||
      Number(clientPay.percentPaid) >= minPayPct);

  const requiredChecks = [
    { ok: clientPayOk, date: clientPay.date },
  ];

  if (policyEligibility?.requireAgreementExecuted !== false) {
    requiredChecks.push({
      ok: Boolean(eligibilityDoc.agreementExecuted?.met),
      date: eligibilityDoc.agreementExecuted?.date,
    });
  }
  if (policyEligibility?.requireFinanceVerified !== false) {
    requiredChecks.push({
      ok: Boolean(eligibilityDoc.financeVerified?.met),
      date: eligibilityDoc.financeVerified?.date,
    });
  }
  if (policyEligibility?.requireManagementApproved !== false) {
    requiredChecks.push({
      ok: Boolean(eligibilityDoc.managementApproved?.met),
      date: eligibilityDoc.managementApproved?.date,
    });
  }
  if (policyEligibility?.requireCommissionReceived) {
    requiredChecks.push({
      ok: Boolean(eligibilityDoc.commissionReceived?.met),
      date: eligibilityDoc.commissionReceived?.date,
    });
  }

  if (requiredChecks.some((c) => !c.ok || !/^\d{4}-\d{2}-\d{2}/.test(String(c.date || '')))) {
    return null;
  }

  const dates = requiredChecks.map((c) => String(c.date).slice(0, 10)).sort();
  return dates[dates.length - 1];
}

/**
 * Indian Fiscal Year Quarterly Cycles:
 * Apr-Jun -> Q1, Jul-Sep -> Q2, Oct-Dec -> Q3, Jan-Mar -> Q4
 */
function getQuarterCycleForDate(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}/.test(String(dateStr))) return null;
  const year = parseInt(dateStr.slice(0, 4), 10);
  const month = parseInt(dateStr.slice(5, 7), 10);

  if (month >= 4 && month <= 6) {
    return { fiscalYear: year, quarter: 'Q1', cycleKey: `FY${year}-Q1`, startDate: `${year}-04-01`, endDate: `${year}-06-30`, label: `Apr–Jun ${year}` };
  }
  if (month >= 7 && month <= 9) {
    return { fiscalYear: year, quarter: 'Q2', cycleKey: `FY${year}-Q2`, startDate: `${year}-07-01`, endDate: `${year}-09-30`, label: `Jul–Sep ${year}` };
  }
  if (month >= 10 && month <= 12) {
    return { fiscalYear: year, quarter: 'Q3', cycleKey: `FY${year}-Q3`, startDate: `${year}-10-01`, endDate: `${year}-12-31`, label: `Oct–Dec ${year}` };
  }
  // Jan-Mar belongs to fiscalYear = year - 1
  const fy = year - 1;
  return { fiscalYear: fy, quarter: 'Q4', cycleKey: `FY${fy}-Q4`, startDate: `${year}-01-01`, endDate: `${year}-03-31`, label: `Jan–Mar ${year}` };
}

/**
 * Evaluate whether a deal is eligible for a given policy version (and optionally target cycleKey).
 */
function evaluateDealEligibility(eligibilityDoc, policy = {}, targetCycleKey = null) {
  if (!eligibilityDoc) {
    return { eligible: false, reason: 'LEGACY_UNVERIFIED', recognitionDate: null, cycle: null };
  }

  const recognitionDate = computeRecognitionDate(eligibilityDoc, policy.eligibility);
  if (!recognitionDate) {
    return { eligible: false, reason: 'CONDITIONS_INCOMPLETE', recognitionDate: null, cycle: null };
  }

  const effectiveFrom = String(policy.effectiveFrom || '').slice(0, 10);
  if (effectiveFrom && recognitionDate < effectiveFrom && !eligibilityDoc.preEffectiveOverride?.approved) {
    return {
      eligible: false,
      reason: 'BEFORE_EFFECTIVE_DATE',
      recognitionDate,
      cycle: getQuarterCycleForDate(recognitionDate),
    };
  }

  const cycle = getQuarterCycleForDate(recognitionDate);
  if (targetCycleKey && cycle?.cycleKey !== targetCycleKey) {
    return {
      eligible: false,
      reason: 'DIFFERENT_CYCLE',
      recognitionDate,
      cycle,
    };
  }

  return {
    eligible: true,
    reason: eligibilityDoc.preEffectiveOverride?.approved ? 'PRE_EFFECTIVE_APPROVED' : 'ELIGIBLE',
    recognitionDate,
    cycle,
  };
}

module.exports = {
  DealEligibilitySchema,
  getDealEligibilityModel,
  computeRecognitionDate,
  getQuarterCycleForDate,
  evaluateDealEligibility,
};
