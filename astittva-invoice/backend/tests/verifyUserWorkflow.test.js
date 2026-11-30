const assert = require('assert');
process.env.NODE_ENV = 'test';
process.env.IS_TEST = 'true';
process.env.DB_NAME = 'astittva_invoice_test_db';
process.env.TEST_DB_NAME = 'astittva_invoice_test_db';

const { getTestServer, closeTestServer, testRequest } = require('./testHelper');
const { connectToDatabase, ObjectId } = require('../src/config/db');

async function runWorkflowTest() {
  console.log('============================================================');
  console.log(' VERIFYING USER WORKFLOW (SANDBOX TEST DB: astittva_invoice_test_db)');
  console.log('============================================================\n');

  await getTestServer();
  const { db } = await connectToDatabase();
  const invoices = db.collection('invoices');

  // 1. Verify RERA Number
  console.log('--- CHECK 1: RERA Number Verification ---');
  const settingsRes = await testRequest({ path: '/api/settings', method: 'GET' });
  assert.strictEqual(settingsRes.status, 200, 'Settings API returned 200');
  assert.strictEqual(settingsRes.data.settings.rera, 'WBRERA/A/NOR/2026/001132', 'RERA must be WBRERA/A/NOR/2026/001132');
  console.log('✓ PASS: Official RERA number verified:', settingsRes.data.settings.rera);

  // 2. Fetch existing invoices from test DB
  console.log('\n--- CHECK 2: Invoices Retrieval & Target Selection ---');
  const invListRes = await testRequest({ path: '/api/invoices', method: 'GET' });
  assert.strictEqual(invListRes.status, 200);
  assert(invListRes.data.invoices.length >= 3, 'At least 3 baseline invoices exist in Test DB');
  
  const target = invListRes.data.invoices.find(i => i.invoiceNumber === '008/11/26');
  assert(target, 'Target invoice 008/11/26 found');
  console.log('✓ PASS: Target invoice found with ID:', target._id, 'Invoice #:', target.invoiceNumber);

  // 3. Test Editing & Saving Invoice
  console.log('\n--- CHECK 3: Edit & Save Invoice via PUT /api/invoices/:id ---');
  const updatePayload = {
    ...target,
    flatNumber: 'Tower B, Unit B12-WorkflowTest',
    clientName: 'Aparajita Das WorkflowTest',
    cvAmount: 5500000,
    brokeragePercentage: 2,
    selectedBankAccountId: 'account_2', // switch to ICICI Bank
    invoiceDate: '2026-11-20'
  };

  const updateRes = await testRequest({
    path: `/api/invoices/${target._id}`,
    method: 'PUT'
  }, updatePayload);

  assert.strictEqual(updateRes.status, 200, `Expected 200, got ${updateRes.status}: ${updateRes.data?.error}`);
  assert.strictEqual(updateRes.data.success, true, 'Update must be successful');
  console.log('✓ PASS: Invoice updated successfully via API in Test DB');

  // 4. Verify Database Persistence in Sandbox DB
  console.log('\n--- CHECK 4: Verify Persistence in MongoDB Atlas Test DB ---');
  const updatedDoc = await invoices.findOne({ $or: [{ _id: new ObjectId(target._id) }, { _id: target._id }] });
  assert(updatedDoc, 'Updated invoice document must be found in Test DB');
  assert.strictEqual(updatedDoc.flatNumber, 'Tower B, Unit B12-WorkflowTest');
  assert.strictEqual(updatedDoc.clientName, 'Aparajita Das WorkflowTest');
  assert.strictEqual(updatedDoc.bankDetails.bankName, 'ICICI Bank Limited');
  assert.strictEqual(updatedDoc.financials.finalTotal, 129800);
  console.log('✓ PASS: All edited fields persisted accurately in Test DB');

  // 5. Revert back to original clean values in Test DB
  console.log('\n--- CHECK 5: Revert to Original Clean State ---');
  const revertPayload = {
    ...target,
    flatNumber: 'Tower B, Unit B12',
    clientName: 'Aparajita Das',
    cvAmount: 5172400,
    brokeragePercentage: 2,
    selectedBankAccountId: 'account_1',
    invoiceDate: '2026-11-06'
  };

  const revertRes = await testRequest({
    path: `/api/invoices/${target._id}`,
    method: 'PUT'
  }, revertPayload);

  assert.strictEqual(revertRes.status, 200);
  console.log('✓ PASS: Restored target invoice cleanly to original values');

  await closeTestServer();

  console.log('\n============================================================');
  console.log(' ALL USER WORKFLOW VERIFICATION CHECKS PASSED (5/5) [TEST DB ISOLATED]');
  console.log('============================================================\n');
  process.exit(0);
}

runWorkflowTest().catch(async (err) => {
  console.error('❌ Workflow test failed:', err);
  await closeTestServer();
  process.exit(1);
});
