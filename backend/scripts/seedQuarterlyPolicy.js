#!/usr/bin/env node
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const {
  DEFAULT_QUARTERLY_POLICY_CONTENT,
  DEFAULT_PARAMETER_STATUS,
  getQuarterlyPolicyVersionModel,
} = require('../src/modules/incentives/quarterly/policyVersion.schema');

async function main() {
  const apply = process.argv.includes('--apply');
  const candidateDoc = {
    policyKey: 'sales-marketing',
    version: 2,
    status: 'DRAFT',
    effectiveFrom: '2026-11-01',
    changeNote: 'Initial Quarterly Incentive Policy (PRD 2026 literal wording; §9 parameters marked NEEDS_CONFIRMATION)',
    ...DEFAULT_QUARTERLY_POLICY_CONTENT,
    parameterStatus: { ...DEFAULT_PARAMETER_STATUS },
    editRevision: 1,
    createdBy: 'seedQuarterlyPolicy',
    updatedBy: 'seedQuarterlyPolicy',
  };

  if (!apply) {
    console.log('[DRY-RUN] Would create QuarterlyPolicyVersion in quarterly_policy_versions:');
    console.log(JSON.stringify(candidateDoc, null, 2));
    console.log('[DRY-RUN] No database changes made. Pass --apply to write.');
    return;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is required when running with --apply.');
  }
  await mongoose.connect(uri);
  const Model = getQuarterlyPolicyVersionModel();
  const existing = await Model.find({ policyKey: 'sales-marketing' }).lean();
  const backupPath = path.join(process.cwd(), `backup_quarterly_policy_${Date.now()}.json`);
  fs.writeFileSync(backupPath, JSON.stringify(existing, null, 2));
  console.log(`[APPLY] Backup written to ${backupPath} (${existing.length} existing docs)`);

  const alreadyV2 = existing.find((d) => d.version === 2);
  if (alreadyV2) {
    console.log(`[APPLY] Version 2 already exists (_id=${alreadyV2._id}). No changes written.`);
  } else {
    const created = await Model.create(candidateDoc);
    console.log(`[APPLY] Created QuarterlyPolicyVersion v2 (_id=${created._id}).`);
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
