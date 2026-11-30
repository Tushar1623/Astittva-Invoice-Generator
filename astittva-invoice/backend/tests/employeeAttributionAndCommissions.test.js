process.env.NODE_ENV = 'test';
process.env.IS_TEST = 'true';
process.env.DB_NAME = 'astittva_invoice_test_db';
process.env.TEST_DB_NAME = 'astittva_invoice_test_db';

const { getTestServer, closeTestServer, testRequest } = require('./testHelper');
const { connectToDatabase, getInvoicesCollection } = require('../src/config/db');
const { Employee } = require('../src/team/models');

async function runTests() {
  console.log('============================================================');
  console.log(' VERIFYING INVOICE EMPLOYEE ATTRIBUTION & COMMISSIONS ENGINE (SANDBOX TEST DB)');
  console.log('============================================================\n');

  try {
    const { port } = await getTestServer();
    await connectToDatabase();

    // CHECK 1: Verify Employee Directory in Team Management DB
    console.log('--- CHECK 1: Employee Directory & CTC Data ---');
    const ansari = await Employee.findOne({ employeeId: 'AST-EMP-0004' });
    if (!ansari) throw new Error('Sales Executive AST-EMP-0004 not found');
    console.log(`✓ PASS: Found ${ansari.name} (${ansari.employeeId})`);
    console.log(`  Monthly Salary: ₹${ansari.monthlySalary}, Annual CTC: ₹${ansari.annualCTC}`);
    if (ansari.monthlySalary !== 25000) throw new Error(`Expected ₹25,000 monthly salary, got ${ansari.monthlySalary}`);
    console.log('✓ PASS: Half-Yearly CTC verified: ₹1,50,000 (6 × ₹25,000)\n');

    // CHECK 2: Create / Attribute an Invoice to Abdul Rahman Ansari
    console.log('--- CHECK 2: Invoice Attribution Persistence ---');
    const invoices = getInvoicesCollection();
    const testInv = await invoices.findOne({ invoiceNumber: '008/11/26' });
    if (!testInv) throw new Error('Test invoice 008/11/26 not found');

    const updateRes = await testRequest({
      path: `/api/invoices/${testInv._id}`,
      method: 'PUT'
    }, {
      ...testInv,
      teamEmployeeId: 'AST-EMP-0004',
      teamEmployeeName: 'Abdul Rahman Ansari'
    });

    if (!updateRes.data.success) {
      throw new Error(`Failed to update invoice: ${JSON.stringify(updateRes.data)}`);
    }

    const verifyDb = await invoices.findOne({ _id: testInv._id });
    if (verifyDb.teamEmployeeId !== 'AST-EMP-0004' || verifyDb.teamEmployeeName !== 'Abdul Rahman Ansari') {
      throw new Error(`DB did not save teamEmployeeId! Got: ${verifyDb.teamEmployeeId}`);
    }
    console.log(`✓ PASS: Invoice ${testInv.invoiceNumber} attributed to ${verifyDb.teamEmployeeName} (${verifyDb.teamEmployeeId}) in Sandbox DB!\n`);

    // CHECK 3: Verify GET /api/incentives/commissions Calculation
    console.log('--- CHECK 3: Live Commission & CTC Multiple Calculation ---');
    const commRes = await testRequest({
      path: '/api/incentives/commissions',
      method: 'GET'
    });

    if (!commRes.data.success) {
      throw new Error(`Failed to fetch commissions: ${JSON.stringify(commRes.data)}`);
    }

    const { summary, employees, unassignedInvoices } = commRes.data;
    console.log(`✓ Summary: Total Company Revenue: ₹${summary.totalCompanyRevenue}, Payable Commission: ₹${summary.totalCommissionsPayable}`);
    console.log(`✓ Top Performer: ${summary.topPerformer?.name} (${summary.topPerformer?.employeeId}) - ₹${summary.topPerformer?.commission}`);

    const ansariCalc = employees.find(e => e.employeeId === 'AST-EMP-0004');
    if (!ansariCalc) throw new Error('Ansari not in calculation results');

    console.log(`✓ Ansari Stats: Deals: ${ansariCalc.dealsCount}, Revenue: ₹${ansariCalc.totalRevenue}, CTC Multiple: ${ansariCalc.ctcMultiple}×`);
    console.log(`  Slab: ${ansariCalc.slabBadge}, Calculated Commission: ₹${ansariCalc.commission}`);
    console.log(`  Attributed Invoices: ${ansariCalc.invoices.length}`);

    if (ansariCalc.commission !== 5172) {
      throw new Error(`Expected commission ₹5,172, got ₹${ansariCalc.commission}`);
    }
    console.log('✓ PASS: Marginal CTC slab commission matches exact Astittva Incentive Policy formula!\n');

    // CHECK 4: Verify Multi-deal Telecaller & Manager calculation reactive formulas
    console.log('--- CHECK 4: Reactive Calculation Engine Endpoint ---');
    const telecallerRes = await testRequest({
      path: '/api/incentives/calculate',
      method: 'POST'
    }, { role: 'TELECALLER', dealsCount: 8 });

    if (telecallerRes.data.result?.calculatedIncentive !== 40000) {
      throw new Error(`Expected Telecaller 8 deals = ₹40,000, got ${telecallerRes.data.result?.calculatedIncentive}`);
    }
    console.log('✓ PASS: Telecaller 8 deals @ ₹5,000 = ₹40,000 verified.');

    const managerRes = await testRequest({
      path: '/api/incentives/calculate',
      method: 'POST'
    }, {
      role: 'MANAGER',
      monthlySalary: 52000,
      eligibleRevenue: 0,
      teamRevenue: 4000000,
      executiveSalaries: 1100000
    });

    if (managerRes.data.result?.calculatedIncentive !== 145000) {
      throw new Error(`Expected Manager team incentive ₹1,45,000, got ${managerRes.data.result?.calculatedIncentive}`);
    }
    console.log('✓ PASS: Manager 5% team override formula verified (₹1,45,000).\n');

    await closeTestServer();

    console.log('============================================================');
    console.log(' ALL INVOICE ATTRIBUTION & COMMISSION CHECKS PASSED (4/4) [SANDBOX TEST DB]');
    console.log('============================================================\n');
    process.exit(0);
  } catch (err) {
    console.error('✗ TEST FAILED:', err);
    await closeTestServer();
    process.exit(1);
  }
}

runTests();
