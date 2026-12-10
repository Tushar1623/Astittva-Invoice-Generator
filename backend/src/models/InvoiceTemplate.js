const mongoose = require('mongoose');

const DEFAULT_DESCRIPTION_PATTERN =
  'Client name - {clientName}\nBooking Date : {bookingDate}\nUnit No. : {unitNo}\nBrokerage @ {brokeragePercent}%\nCV - {cvAmount}';

const DEFAULT_COMPANY_HEADER = {
  name: 'ASTITTVA MARKETING Pvt Ltd',
  tagline: 'Real Estate Marketing & Brokerage Consultants',
  address: 'Kolkata, West Bengal',
  gst: '19ABFCA7189M1ZV',
  state: '19 - West Bengal',
  rera: 'WBRERA/A/NOR/2026/001132',
  phone: '',
  email: '',
};

const LineItemDefaultSchema = new mongoose.Schema(
  {
    itemId: { type: String, required: true },
    name: { type: String, default: '' },
    projectName: { type: String, default: '' },
    hsnSac: { type: String, default: '1218' },
    unit: { type: String, default: 'Unit' },
    rate: { type: Number, default: 0 },
    gstRate: { type: Number, default: 18 },
    quantity: { type: Number, default: 1, min: 1 },
  },
  { _id: false }
);

const InvoiceTemplateSchema = new mongoose.Schema(
  {
    templateKey: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    isDefault: { type: Boolean, default: false, index: true },
    version: { type: Number, required: true, default: 1 },
    status: { type: String, enum: ['ACTIVE', 'ARCHIVED'], default: 'ACTIVE', index: true },
    company: {
      name: { type: String, default: DEFAULT_COMPANY_HEADER.name },
      tagline: { type: String, default: DEFAULT_COMPANY_HEADER.tagline },
      address: { type: String, default: DEFAULT_COMPANY_HEADER.address },
      gst: { type: String, default: DEFAULT_COMPANY_HEADER.gst },
      state: { type: String, default: DEFAULT_COMPANY_HEADER.state },
      rera: { type: String, default: DEFAULT_COMPANY_HEADER.rera },
      phone: { type: String, default: DEFAULT_COMPANY_HEADER.phone },
      email: { type: String, default: DEFAULT_COMPANY_HEADER.email },
    },
    bankAccountKey: { type: String, default: 'account_1' },
    placeOfSupply: { type: String, default: 'West Bengal' },
    hsnSac: { type: String, default: '1218' },
    quantity: { type: Number, default: 1, min: 1 },
    brokeragePercent: { type: Number, default: 3, min: 0, max: 100 },
    gstRates: {
      cgst: { type: Number, default: 9, min: 0, max: 100 },
      sgst: { type: Number, default: 9, min: 0, max: 100 },
    },
    roundOff: { type: String, default: 'NEAREST_RUPEE' },
    itemDescriptionPattern: { type: String, default: DEFAULT_DESCRIPTION_PATTERN },
    terms: {
      type: [String],
      default: () => [
        'Payment due within 15 days of invoice date.',
        'All disputes subject to Kolkata jurisdiction.',
      ],
    },
    notes: { type: String, default: '' },
    signatoryLabel: { type: String, default: 'Authorised Signatory' },
    defaultGstRate: { type: Number, default: 18, min: 0, max: 100 },
    lineItemDefaults: { type: [LineItemDefaultSchema], default: [] },
    columns: {
      hsnSac: { type: Boolean, default: true },
      unit: { type: Boolean, default: false },
      discount: { type: Boolean, default: false },
    },
    createdBy: { type: String, default: '' },
    updatedBy: { type: String, default: '' },
  },
  { timestamps: true, collection: 'invoice_templates' }
);

InvoiceTemplateSchema.index({ templateKey: 1, version: 1 }, { unique: true });

function getInvoiceTemplateModel() {
  return (
    mongoose.models.InvoiceTemplate ||
    mongoose.model('InvoiceTemplate', InvoiceTemplateSchema, 'invoice_templates')
  );
}

module.exports = {
  DEFAULT_DESCRIPTION_PATTERN,
  DEFAULT_COMPANY_HEADER,
  InvoiceTemplateSchema,
  getInvoiceTemplateModel,
};
