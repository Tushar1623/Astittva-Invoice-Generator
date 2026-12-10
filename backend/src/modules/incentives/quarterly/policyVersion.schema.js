const mongoose = require('mongoose');

const DEFAULT_QUARTERLY_POLICY_CONTENT = {
  cycle: { type: 'QUARTERLY', monthsPerCycle: 3, startMonths: [4, 7, 10, 1] },
  eligibility: {
    minClientPaymentPercent: 20,
    requireAgreementExecuted: true,
    requireFinanceVerified: true,
    requireManagementApproved: true,
    requireCommissionReceived: true,
    recognitionDate: 'date_all_conditions_met',
  },
  telecaller: {
    slabs: [
      { min: 1, max: 5, ratePerDeal: 3000 },
      { min: 6, max: 10, ratePerDeal: 5000 },
      { min: 11, max: 15, ratePerDeal: 8000 },
    ],
    above15: { mode: 'MANUAL_RATE' },
  },
  salesExecutive: {
    netProfitRatePercent: 10,
    dealValueBasis: 'TBD_FULL_VALUE',
    salaryDeduction: { multiplier: 3, salaryBasis: 'QUARTERLY' },
    deductTelecallerIncentive: true,
  },
  salesManager: {
    ownSales: 'SALES_EXECUTIVE_FORMULA',
    teamRatePercent: 5,
    teamSalaryDeduction: { multiplier: 1, salaryBasis: 'QUARTERLY' },
  },
  generalManager: {
    teamRatePercent: 5,
    executiveSalaryDeduction: { multiplier: 1, salaryBasis: 'QUARTERLY' },
    managerSalaryDeduction: { multiplier: 1, salaryBasis: 'QUARTERLY' },
    teamDefinition: 'ALL_UNDER_GM',
  },
  rounding: { unit: 1, mode: 'NEAREST' },
  october2026DealsRule: 'EXCLUDED_FROM_V2',
  leavingWithValidReason: 'CALCULATE_WITH_REASON',
};

const DEFAULT_PARAMETER_STATUS = {
  'salesExecutive.salaryDeduction': 'NEEDS_CONFIRMATION', // Q1
  'salesManager.teamSalaryDeduction': 'NEEDS_CONFIRMATION', // Q2
  october2026DealsRule: 'NEEDS_CONFIRMATION', // Q3
  'salesExecutive.dealValueBasis': 'NEEDS_CONFIRMATION', // Q4
  'telecaller.above15': 'NEEDS_CONFIRMATION', // Q5
  'generalManager.teamDefinition': 'NEEDS_CONFIRMATION', // Q6
  rounding: 'NEEDS_CONFIRMATION', // Q7
  leavingWithValidReason: 'NEEDS_CONFIRMATION', // Q8
  documentApproval: 'NEEDS_CONFIRMATION', // Q9
};

const QuarterlyPolicyVersionSchema = new mongoose.Schema(
  {
    policyKey: { type: String, default: 'sales-marketing', index: true },
    version: { type: Number, required: true },
    status: {
      type: String,
      enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'],
      default: 'DRAFT',
      index: true,
    },
    effectiveFrom: { type: String, default: '2026-11-01' }, // YYYY-MM-DD
    changeNote: { type: String, default: '' },
    cycle: { type: mongoose.Schema.Types.Mixed, default: () => ({ ...DEFAULT_QUARTERLY_POLICY_CONTENT.cycle }) },
    eligibility: { type: mongoose.Schema.Types.Mixed, default: () => ({ ...DEFAULT_QUARTERLY_POLICY_CONTENT.eligibility }) },
    telecaller: { type: mongoose.Schema.Types.Mixed, default: () => ({ ...DEFAULT_QUARTERLY_POLICY_CONTENT.telecaller }) },
    salesExecutive: { type: mongoose.Schema.Types.Mixed, default: () => ({ ...DEFAULT_QUARTERLY_POLICY_CONTENT.salesExecutive }) },
    salesManager: { type: mongoose.Schema.Types.Mixed, default: () => ({ ...DEFAULT_QUARTERLY_POLICY_CONTENT.salesManager }) },
    generalManager: { type: mongoose.Schema.Types.Mixed, default: () => ({ ...DEFAULT_QUARTERLY_POLICY_CONTENT.generalManager }) },
    rounding: { type: mongoose.Schema.Types.Mixed, default: () => ({ ...DEFAULT_QUARTERLY_POLICY_CONTENT.rounding }) },
    october2026DealsRule: { type: String, default: DEFAULT_QUARTERLY_POLICY_CONTENT.october2026DealsRule },
    leavingWithValidReason: { type: String, default: DEFAULT_QUARTERLY_POLICY_CONTENT.leavingWithValidReason },
    parameterStatus: { type: mongoose.Schema.Types.Mixed, default: () => ({ ...DEFAULT_PARAMETER_STATUS }) },
    provisionalAcceptanceReason: { type: String, default: '' },
    provisionalAcceptedBy: { type: String, default: '' },
    provisionalAcceptedAt: { type: Date, default: null },
    editRevision: { type: Number, default: 1 },
    createdBy: { type: String, default: '' },
    updatedBy: { type: String, default: '' },
    publishedBy: { type: String, default: '' },
    publishedAt: { type: Date, default: null },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'quarterly_policy_versions' }
);

QuarterlyPolicyVersionSchema.index({ policyKey: 1, version: 1 }, { unique: true });

function getQuarterlyPolicyVersionModel() {
  return (
    mongoose.models.QuarterlyPolicyVersion ||
    mongoose.model('QuarterlyPolicyVersion', QuarterlyPolicyVersionSchema)
  );
}

module.exports = {
  DEFAULT_QUARTERLY_POLICY_CONTENT,
  DEFAULT_PARAMETER_STATUS,
  QuarterlyPolicyVersionSchema,
  getQuarterlyPolicyVersionModel,
};
