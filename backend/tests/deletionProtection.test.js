const path = require('path');
process.env.NODE_ENV = 'test';
process.env.IS_TEST = 'true';
process.env.DB_NAME = 'astittva_invoice_test_db';
process.env.TEST_DB_NAME = 'astittva_invoice_test_db';

const { getTestServer, closeTestServer, testRequest } = require('./testHelper');
const { connectToDatabase, getInvoicesCollection, getCountersCollection } = require('../src/config/db');

async function testDeletionProtection() {
  console.log('--- TESTING TWO-RECORD RETENTION DELETION PROTECTION (SANDBOX TEST DB) ---');
  await getTestServer();
  await connectToDatabase();
  const invoices = getInvoicesCollection();
  const counters = getCountersCollection();

  // Snapshot current invoices and counters in test DB
  const originalInvoices = await invoices.find().toArray();
  const originalCounter = await counters.findOne({ _id: '2026-11' });
  console.log(`Initial records count in Test DB: ${originalInvoices.length}`);

  // Create a temporary test invoice so we have > 2
  const tempRes = await testRequest({
    path: '/api/invoices',
    method: 'POST'
  }, {
    clientName: 'Temp Test Buyer',
    customerName: 'NK Realtors',
    pricePerUnit: 10000,
    invoiceDate: '2026-11-24'
  });

  const tempId = tempRes.data.invoice._id;
  console.log(`Created temporary test invoice in Test DB: ${tempRes.data.invoice.invoiceNumber}`);

  // Deleting temporary invoice is allowed because count > 2
  const delTemp = await testRequest({
    path: `/api/invoices/${tempId}`,
    method: 'DELETE'
  });
  console.log(`Delete temporary invoice status: ${delTemp.status} (${delTemp.data.message || delTemp.data.error})`);

  // Temporarily reduce count to exactly 2 records in test DB
  const currentInvoices = await invoices.find().toArray();
  const temporarilyRemoved = [];
  while (currentInvoices.length - temporarilyRemoved.length > 2) {
    const toRemove = currentInvoices[temporarilyRemoved.length];
    await invoices.deleteOne({ _id: toRemove._id });
    temporarilyRemoved.push(toRemove);
  }

  const exactlyTwoCount = await invoices.countDocuments();
  console.log(`Test database count is now temporarily set to exactly: ${exactlyTwoCount}`);

  // Remaining 2 invoices in DB
  const remainingInvoices = await invoices.find().toArray();
  const targetToBlock = remainingInvoices[0];

  // Attempting to delete when only 2 remain MUST BE BLOCKED (HTTP 403)!
  const delBlocked = await testRequest({
    path: `/api/invoices/${targetToBlock._id}`,
    method: 'DELETE'
  });

  console.log(`Attempt delete with 2 records remaining: status ${delBlocked.status}`);
  console.log(`Block message: "${delBlocked.data.error}"`);

  // Restore temporarily removed records back to Test DB with active status
  for (const inv of temporarilyRemoved) {
    const toInsert = { ...inv };
    if (!toInsert.status || toInsert.status === 'trash') toInsert.status = 'active';
    await invoices.insertOne(toInsert);
  }
  await invoices.updateMany({}, { $set: { status: 'active' } });
  if (originalCounter) {
    await counters.replaceOne({ _id: '2026-11' }, originalCounter);
  }
  const restoredCount = await invoices.countDocuments();
  console.log(`Restored all records in Test DB. Final count back to: ${restoredCount}`);

  await closeTestServer();

  if (delBlocked.status === 403 && delBlocked.data.error && (delBlocked.data.error.includes('retained invoice records') || delBlocked.data.error.includes('permanently protected'))) {
    console.log('✓ PASS: Deletion protection successfully blocked deletion of retained invoices!');
    process.exit(0);
  } else {
    throw new Error(`FAIL: Deletion protection failed to block deletion (status: ${delBlocked.status}).`);
  }
}

testDeletionProtection().catch(async (err) => {
  console.error('Test error:', err);
  await closeTestServer();
  process.exit(1);
});
