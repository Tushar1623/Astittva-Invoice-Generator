const http = require('http');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { connectToDatabase, getInvoicesCollection, getCountersCollection } = require('../src/config/db');

function request(options, data) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(body || '{}') }));
    });
    req.on('error', reject);
    if (data) req.write(JSON.stringify(data));
    req.end();
  });
}

async function testDeletionProtection() {
  console.log('--- TESTING TWO-RECORD RETENTION DELETION PROTECTION ---');
  await connectToDatabase();
  const invoices = getInvoicesCollection();
  const counters = getCountersCollection();

  // Snapshot current invoices and counters to restore later
  const originalInvoices = await invoices.find().toArray();
  const originalCounter = await counters.findOne({ _id: '2026-11' });
  console.log(`Initial records count in DB: ${originalInvoices.length}`);

  // Create a temporary test invoice so we have > 2
  const tempRes = await request({
    hostname: 'localhost',
    port: 5000,
    path: '/api/invoices',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, {
    clientName: 'Temp Test Buyer',
    customerName: 'NK Realtors',
    pricePerUnit: 10000,
    invoiceDate: '2026-11-24'
  });

  const tempId = tempRes.data.invoice._id;
  console.log(`Created temporary test invoice: ${tempRes.data.invoice.invoiceNumber}`);

  // Deleting temporary invoice is allowed because count > 2
  const delTemp = await request({
    hostname: 'localhost',
    port: 5000,
    path: `/api/invoices/${tempId}`,
    method: 'DELETE'
  });
  console.log(`Delete temporary invoice status: ${delTemp.status} (${delTemp.data.message || delTemp.data.error})`);

  // Temporarily reduce count to exactly 2 records
  const currentInvoices = await invoices.find().toArray();
  const temporarilyRemoved = [];
  while (currentInvoices.length - temporarilyRemoved.length > 2) {
    const toRemove = currentInvoices[temporarilyRemoved.length];
    await invoices.deleteOne({ _id: toRemove._id });
    temporarilyRemoved.push(toRemove);
  }

  const exactlyTwoCount = await invoices.countDocuments();
  console.log(`Database count is now temporarily set to exactly: ${exactlyTwoCount}`);

  // Remaining 2 invoices in DB
  const remainingInvoices = await invoices.find().toArray();
  const targetToBlock = remainingInvoices[0];

  // Attempting to delete when only 2 remain MUST BE BLOCKED (HTTP 403)!
  const delBlocked = await request({
    hostname: 'localhost',
    port: 5000,
    path: `/api/invoices/${targetToBlock._id}`,
    method: 'DELETE'
  });

  console.log(`Attempt delete with 2 records remaining: status ${delBlocked.status}`);
  console.log(`Block message: "${delBlocked.data.error}"`);

  // Restore temporarily removed records back to DB with issued status
  for (const inv of temporarilyRemoved) {
    const toInsert = { ...inv };
    if (!toInsert.status || toInsert.status === 'trash') toInsert.status = 'issued';
    await invoices.insertOne(toInsert);
  }
  await invoices.updateMany({}, { $set: { status: 'issued' } });
  if (originalCounter) {
    await counters.replaceOne({ _id: '2026-11' }, originalCounter);
  }
  const restoredCount = await invoices.countDocuments();
  console.log(`Restored all records. Final count back to: ${restoredCount}`);

  if (delBlocked.status === 403 && delBlocked.data.error && delBlocked.data.error.includes('minimum of 2 retained invoice records')) {
    console.log('✓ PASS: Deletion protection successfully blocked deletion of retained invoices!');
    process.exit(0);
  } else {
    throw new Error(`FAIL: Deletion protection failed to block deletion (status: ${delBlocked.status}).`);
  }
}

testDeletionProtection().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
