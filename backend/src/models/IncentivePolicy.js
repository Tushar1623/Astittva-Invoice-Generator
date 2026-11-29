const mongoose = require('mongoose');

const TelecallerSlabSchema = new mongoose.Schema({
  minDeals: { type: Number, required: true },
  maxDeals: { type: Number, default: null },
  label: { type: String, default: '' },
  ratePerDeal: { type: Number, required: true }
}, { _id: false });

const SalesExecutiveSlabSchema = new mongoose.Schema({
  ctcMultiplierMin: { type: Number, required: true },
  ctcMultiplierMax: { type: Number, default: null },
  label: { type: String, default: '' },
  ratePercent: { type: Number, required: true }
}, { _id: false });

const CycleSchema = new mongoose.Schema({
  name: { type: String, required: true },
  period: { type: String, required: true },
  duration: { type: String, default: '6 months' }
}, { _id: false });

const IncentivePolicySchema = new mongoose.Schema({
  _id: { type: String, default: 'default_incentive_policy' },
  companyName: { type: String, default: 'ASTITTVA MARKETING PVT. LTD.' },
  title: { type: String, default: 'Sales & Marketing Incentive Policy' },
  effectiveDate: { type: String, default: '1st November, 2026' },
  incentiveCycle: { type: String, default: 'Half-yearly' },
  policyAuthority: { type: String, default: 'Management, Astittva Marketing Pvt. Ltd.' },
  
  cycles: {
    type: [CycleSchema],
    default: () => [
      { name: 'Cycle 1', period: '1st April – 30th September', duration: '6 months' },
      { name: 'Cycle 2', period: '1st October – 31st March', duration: '6 months' }
    ]
  },

  eligibilityConditions: {
    minClientPaymentPercent: { type: Number, default: 20 },
    probationRulesText: {
      type: String,
      default: 'Incentives earned on eligible deals from the employee’s date of joining, including during the probation period, shall be calculated in accordance with this policy, but shall not be paid during the probation period. Upon successful completion of probation and confirmation as a permanent employee, the entire incentive accrued for the probation period, calculated from the date of joining, shall be paid together in a single lump-sum payment, subject to the terms of this policy.'
    },
    revenueRecognitionRules: {
      type: [String],
      default: () => [
        'The agreement between the client and the developer has been duly executed.',
        'The client has paid at least 20% of the applicable payment amount to the developer, or the property registry has been completed, whichever occurs first.',
        'Astittva Marketing Pvt. Ltd. has received the corresponding commission or incentive payment from the developer.',
        'The deal and revenue have been verified by Finance and approved by Management.'
      ]
    }
  },

  telecallerSlabs: {
    type: [TelecallerSlabSchema],
    default: () => [
      { minDeals: 1, maxDeals: 5, label: '1–5 deals', ratePerDeal: 3000 },
      { minDeals: 6, maxDeals: 10, label: '6–10 deals', ratePerDeal: 5000 },
      { minDeals: 11, maxDeals: 15, label: '11–15 deals', ratePerDeal: 8000 }
    ]
  },
  telecallerAbove15Text: {
    type: String,
    default: 'For more than 15 eligible deals, the applicable incentive rate shall be determined by Management in writing.'
  },

  salesExecutiveSlabs: {
    type: [SalesExecutiveSlabSchema],
    default: () => [
      { ctcMultiplierMin: 0, ctcMultiplierMax: 3, label: 'Up to 3× half-yearly CTC', ratePercent: 5 },
      { ctcMultiplierMin: 3, ctcMultiplierMax: 6, label: 'Above 3× to 6× CTC', ratePercent: 10 },
      { ctcMultiplierMin: 6, ctcMultiplierMax: 9, label: 'Above 6× to 9× CTC', ratePercent: 12 },
      { ctcMultiplierMin: 9, ctcMultiplierMax: 15, label: 'Above 9× to 15× CTC', ratePercent: 15 },
      { ctcMultiplierMin: 15, ctcMultiplierMax: null, label: 'Above 15× CTC', ratePercent: 18 }
    ]
  },

  managerPolicy: {
    ownSalesStructure: {
      type: String,
      default: 'Same marginal slab structure as Sales Executives, based on the Manager’s own half-yearly CTC.'
    },
    teamIncentiveRatePercent: { type: Number, default: 5 },
    teamSalaryDeductionMultiplier: { type: Number, default: 1 },
    teamIncentiveFormulaDescription: {
      type: String,
      default: 'Manager’s Team Incentive = 5% × max (0, Team Revenue − Total Executive Half-Yearly Salaries)'
    }
  },

  gmPolicy: {
    gmIncentiveRatePercent: { type: Number, default: 3 },
    gmSalaryDeductionMultiplier: { type: Number, default: 2 },
    gmIncentiveFormulaDescription: {
      type: String,
      default: 'GM Incentive = 3% × max (0, Team Revenue − 2 × Total Half-Yearly Salaries of Executives and Manager)'
    }
  },

  generalTerms: {
    type: [String],
    default: () => [
      'Revenue verification: All eligible revenue shall be verified by Finance before incentive calculations are finalised.',
      'Management approval: Incentive calculations and payments are subject to final approval by Management.',
      'Payment schedule: Approved incentives shall be processed after the completion of each half-yearly cycle, within the timeline communicated by Management.',
      'Employee status: Employees must be actively employed on the incentive payout date, unless Management approves an exception in writing.',
      'Deal attribution: Revenue shall be credited to the employee or team officially recorded as responsible for the deal in the company’s CRM or other approved records.',
      'Cancellations and reversals: Deals cancelled, refunded, reversed, or found to be ineligible before payout shall be excluded from incentive calculations. Any subsequent adjustment or recovery shall be subject to applicable law and Management approval.',
      'No duplicate claims: The same revenue shall not be counted more than once for the same employee under the same incentive category.',
      'Disputes: Any dispute regarding deal attribution, revenue eligibility, or incentive calculation shall be referred to Management, whose decision shall be final, subject to applicable law.',
      'Confidentiality: Employees shall maintain the confidentiality of incentive calculations, company revenue, client information, and internal financial records.',
      'Leaving without valid reason: If an employee leaves the company without a valid reason, no incentive shall be payable. This applies equally to permanent employees and employees on probation.'
    ]
  },

  managementRights: {
    type: [String],
    default: () => [
      'Right to amend: Management reserves the right to modify, revise, suspend, replace, or withdraw this policy, including incentive rates, slabs, eligibility criteria, and calculation methods, at any time, subject to applicable law.',
      'Written communication: Any policy amendment shall be communicated through an official company notice, circular, or other written communication.',
      'Exceptional cases: Management may review and decide exceptional cases not specifically covered by this policy.',
      'No automatic entitlement: Incentives are variable compensation and are not part of fixed salary or guaranteed remuneration.',
      'Policy interpretation: Management shall be responsible for interpreting and administering this policy, subject to applicable law.',
      'Applicable law: All provisions of this policy shall be interpreted in accordance with applicable Indian laws and regulations.'
    ]
  },

  signatory: {
    title: { type: String, default: 'For Astittva Marketing Pvt. Ltd.' },
    authorisedSignatory: { type: String, default: 'Management' },
    name: { type: String, default: 'ASTITTVA Management' },
    designation: { type: String, default: 'Director / Management Authority' },
    date: { type: String, default: '1st November, 2026' }
  }
}, {
  timestamps: true,
  collection: 'incentivePolicies'
});

module.exports = mongoose.model('IncentivePolicy', IncentivePolicySchema);
