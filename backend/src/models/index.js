const Invoice = require('./Invoice');
const Counter = require('./Counter');
const InvoiceImport = require('./InvoiceImport');
const CompanySettings = require('./CompanySettings');
const Client = require('./Client');
const AuditLog = require('./AuditLog');
const User = require('./User');
const IncentivePolicy = require('./IncentivePolicy');
const teamModels = require('../team/models');

module.exports = {
  Invoice,
  Counter,
  InvoiceImport,
  CompanySettings,
  IncentivePolicy,
  Client,
  AuditLog,
  User,
  team: teamModels,
  ...teamModels
};
