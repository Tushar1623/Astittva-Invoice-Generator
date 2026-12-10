const { getQuarterlyPolicyVersionModel } = require('./policyVersion.schema');

function createQuarterlyPolicyVersionsRepo() {
  const Model = getQuarterlyPolicyVersionModel();

  return {
    async listVersions(policyKey = 'sales-marketing') {
      return Model.find({ policyKey }).sort({ version: -1 }).lean();
    },

    async getVersionById(versionId) {
      return Model.findById(versionId).lean();
    },

    async getLatestPublished(policyKey = 'sales-marketing') {
      return Model.findOne({ policyKey, status: 'PUBLISHED' })
        .sort({ effectiveFrom: -1, version: -1 })
        .lean();
    },

    async findPublishedForDate(dateStr, policyKey = 'sales-marketing') {
      return Model.findOne({
        policyKey,
        status: 'PUBLISHED',
        effectiveFrom: { $lte: dateStr },
      })
        .sort({ effectiveFrom: -1, version: -1 })
        .lean();
    },

    async getNextVersionNumber(policyKey = 'sales-marketing') {
      const latest = await Model.findOne({ policyKey }).sort({ version: -1 }).select('version').lean();
      return (latest?.version || 0) + 1;
    },

    async insertVersion(doc) {
      const created = await Model.create(doc);
      return created.toObject();
    },

    async updateDraftVersion(versionId, patch, expectedRevision) {
      const query = { _id: versionId, status: 'DRAFT' };
      if (expectedRevision !== undefined && expectedRevision !== null) {
        query.editRevision = Number(expectedRevision);
      }
      const nextPatch = {
        ...patch,
        $inc: { editRevision: 1 },
      };
      return Model.findOneAndUpdate(query, nextPatch, { new: true }).lean();
    },

    async updateVersionStatus(versionId, updateFields) {
      return Model.findByIdAndUpdate(versionId, { $set: updateFields }, { new: true }).lean();
    },

    async archivePublishedBefore(policyKey, excludeVersionId, archivedAt = new Date()) {
      const res = await Model.updateMany(
        { policyKey, status: 'PUBLISHED', _id: { $ne: excludeVersionId } },
        { $set: { status: 'ARCHIVED', archivedAt } }
      );
      return res.modifiedCount || 0;
    },
  };
}

module.exports = {
  createQuarterlyPolicyVersionsRepo,
};
