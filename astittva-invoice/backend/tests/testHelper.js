const path = require('path');
process.env.NODE_ENV = 'test';
process.env.IS_TEST = 'true';
process.env.DB_NAME = 'astittva_invoice_test_db';
process.env.TEST_DB_NAME = 'astittva_invoice_test_db';
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const http = require('http');
const { connectToDatabase, getDb } = require('../src/config/db');
const app = require('../src/server');

let testServerInstance = null;
let testServerPort = null;

async function getTestServer() {
  if (testServerInstance && testServerPort) {
    return { server: testServerInstance, port: testServerPort };
  }

  await connectToDatabase();

  await new Promise((resolve) => {
    testServerInstance = http.createServer(app);
    testServerInstance.listen(0, '127.0.0.1', () => {
      testServerPort = testServerInstance.address().port;
      console.log(`[Test Helper] Sandboxed test server running on http://127.0.0.1:${testServerPort} (DB: astittva_invoice_test_db)`);
      resolve();
    });
  });

  return { server: testServerInstance, port: testServerPort };
}

async function closeTestServer() {
  if (testServerInstance) {
    await new Promise((resolve) => testServerInstance.close(resolve));
    testServerInstance = null;
    testServerPort = null;
  }
}

function testRequest(options, data) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: testServerPort || 5000,
      headers: { 'Content-Type': 'application/json', 'x-test-mode': 'true', ...(options.headers || {}) },
      ...options
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(body || '{}') });
        } catch {
          resolve({ status: res.statusCode, headers: res.headers, raw: body });
        }
      });
    });
    req.on('error', reject);
    if (data) req.write(typeof data === 'string' ? data : JSON.stringify(data));
    req.end();
  });
}

module.exports = {
  getTestServer,
  closeTestServer,
  testRequest
};
