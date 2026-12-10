/**
 * Migration Script: Copy default_incentive_policy -> incentive_policy_versions (version 1, PUBLISHED)
 * Safe by default: runs in DRY-RUN mode unless --apply is explicitly passed.
 */
const fs = require('node:fs');
const path = require('node:path');
require('../src/config/env');
const { connectToDatabase } = require('../src/config/db');
const IncentivePolicy = require('../src/models/IncentivePolicy');
const { getPolicyVersionModel } = require('../src/modules/incentives/policyVersions');

function parseHumanDateToIso(str) {
  if (!str) return '2026-11-01';
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(str).trim())) return String(str).trim();
  const months = {
    january: '01', february: '02', march: '03', april: '04', may: '05', june: '06',
    july: '07', august: '08', september: '09', october: '10', november: '11', december: '12',
  };
  const m = String(str).match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+),?\s+(\d{4})/i);
  if (m) {
    const mon = months[m[2].toLowerCase()];
    if (mon) return `${m[3]}-${mon}-${String(parseInt(m[1], 10)).padStart(2, '0')}`;
  }
  return '2026-11-01';
}

async function main() {
  const apply = process.argv.includes('--apply');
  console.log(`[migratePolicyVersions] Mode: ${apply ? 'APPLY (writes to MongoDB)' : 'DRY-RUN (read-only)'}`);

  await connectToDatabase();
  const source = await IncentivePolicy.findById('default_incentive_policy').lean();
  if (!source) {
    console.log('[migratePolicyVersions] No default_incentive_policy document found. Nothing to migrate.');
    process.exit(0);
  }

  const { _id, __v, createdAt, updatedAt, ...content } = source;
  const candidate = {
    policyKey: 'default',
    version: 1,
    status: 'PUBLISHED',
    effectiveFrom: parseHumanDateToIso(source.effectiveDate),
    content,
    changeNote: 'Initial migration from default_incentive_policy',
    createdBy: 'migration',
    updatedBy: 'migration',
    publishedBy: 'migration',
    publishedAt: new Date(),
  };

  console.log('\n--- SOURCE DOCUMENT (incentive_policies / default_incentive_policy) ---');
  console.log(JSON.stringify(source, null, 2));
  console.log('\n--- TARGET VERSION TO CREATE (incentive_policy_versions) ---');
  console.log(JSON.stringify(candidate, null, 2));

  if (!apply) {
    console.log('\n[DRY-RUN COMPLETE] No writes performed. Re-run with --apply to write.');
    process.exit(0);
  }

  const scratchDir = path.join(__dirname, '../tools/.ocr-eval-scratch');
  fs.mkdirSync(scratchDir, { recursive: true });
  const backupPath = path.join(scratchDir, `backup_default_incentive_policy_${Date.now()}.json`);
  fs.writeFileSync(backupPath, JSON.stringify(source, null, 2), 'utf8');
  console.log(`\n[BACKUP WRITTEN] ${backupPath}`);

  const PolicyVersion = getPolicyVersionModel();
  const existing = await PolicyVersion.findOne({ policyKey: 'default', version: 1 }).lean();
  if (existing) {
    console.log('[SKIP] Version 1 already exists in incentive_policy_versions.');
    process.exit(0);
  }

  const created = await PolicyVersion.create(candidate);
  console.log(`[APPLIED] Created incentive_policy_versions v1 (_id: ${created._id})`);
  process.exit(0);
}

main().catch((err) => {
  console.error('[migratePolicyVersions] Error:', err.message);
  process.exit(1);
});
