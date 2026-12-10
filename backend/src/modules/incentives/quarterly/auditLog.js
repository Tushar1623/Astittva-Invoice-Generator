const mongoose = require('mongoose');

const QuarterlyAuditLogSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: ['POLICY', 'ELIGIBILITY', 'MANUAL_TELECALLER', 'RUN', 'RECALCULATION', 'PAYOUT'],
      required: true,
      index: true,
    },
    action: { type: String, required: true, index: true },
    entityId: { type: String, default: '', index: true },
    actor: { type: String, default: '' },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, collection: 'quarterly_incentive_audit_logs' }
);

function getQuarterlyAuditLogModel() {
  return (
    mongoose.models.QuarterlyAuditLog ||
    mongoose.model('QuarterlyAuditLog', QuarterlyAuditLogSchema)
  );
}

async function recordAuditLog({ category, action, entityId = '', actor = 'system', details = {} }) {
  const Model = getQuarterlyAuditLogModel();
  const created = await Model.create({ category, action, entityId, actor, details });
  return created.toObject();
}

async function listAuditLogs({ category = null, entityId = null, limit = 100 } = {}) {
  const Model = getQuarterlyAuditLogModel();
  const query = {};
  if (category) query.category = category;
  if (entityId) query.entityId = entityId;
  return Model.find(query).sort({ createdAt: -1 }).limit(limit).lean();
}

module.exports = {
  QuarterlyAuditLogSchema,
  getQuarterlyAuditLogModel,
  recordAuditLog,
  listAuditLogs,
};
