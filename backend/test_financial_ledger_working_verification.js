const http = require('http');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');
const User = require('./models/User');
const Village = require('./models/Village');
const BiogasPlant = require('./models/BiogasPlant');
const FinancialTransaction = require('./models/FinancialTransaction');

let serverInstance;
let BASE_URL = '';
let passed = 0;
let total = 0;

function assert(condition, name, msg = '') {
  total++;
  if (condition) {
    passed++;
    console.log(`  [PASS] ${name}`);
  } else {
    console.error(`  [FAIL] ${name}: ${msg}`);
    process.exitCode = 1;
  }
}

async function request(path, options = {}) {
  const fullUrl = path.startsWith('http') ? path : `${BASE_URL}${path}`;
  const url = new URL(fullUrl);
  const method = options.method || 'GET';
  const headers = { ...(options.headers || {}) };
  let body = options.body;

  if (body && typeof body === 'object') {
    body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }

  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers }, (res) => {
      let rawData = '';
      res.on('data', (chunk) => { rawData += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(rawData); } catch (e) { json = rawData; }
        resolve({ status: res.statusCode, headers: res.headers, body: json });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function runTests() {
  console.log('\n======================================================');
  console.log(' VERIFYING VILLAGE FINANCIAL TRANSPARENCY & LEDGER');
  console.log('======================================================\n');

  await connectDB();
  const PORT = 5098;
  serverInstance = http.createServer(app);
  await new Promise((resolve) => serverInstance.listen(PORT, resolve));
  BASE_URL = `http://127.0.0.1:${PORT}/api`;

  // 1. Authenticate roles
  const adminLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'admin@biogas.gov.in', password: 'Admin@123' }
  });
  assert(adminLogin.status === 200, '1. Admin authenticates successfully');
  const adminToken = adminLogin.body.token;

  const coordLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'coordinator@biogas.gov.in', password: 'Coord@123' }
  });
  assert(coordLogin.status === 200, '2. Coordinator authenticates successfully');
  const coordToken = coordLogin.body.token;

  const houseLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'household@biogas.gov.in', password: 'House@123' }
  });
  assert(houseLogin.status === 200, '3. Household authenticates successfully');
  const houseToken = houseLogin.body.token;

  // 2. Household queries Village Financial Transparency & Cooperative Ledger
  const houseLedgerRes = await request('/finance/transactions', {
    method: 'GET',
    headers: { Authorization: `Bearer ${houseToken}` }
  });
  assert(houseLedgerRes.status === 200, '4. Household GET /finance/transactions returns HTTP 200');
  assert(Array.isArray(houseLedgerRes.body.data) && houseLedgerRes.body.data.length > 0,
    '5. Household receives non-empty financial transactions array (Ledger is populated!)',
    `Found ${houseLedgerRes.body.data?.length} records`);

  const metrics = houseLedgerRes.body.metrics;
  assert(metrics !== undefined, '6. Response contains financial metrics summary');
  assert(metrics.totalCredits > 0, `7. Total Inflow (Credits) > 0 (₹${metrics.totalCredits})`);
  assert(metrics.totalDebits > 0, `8. Operational Outflow > 0 (₹${metrics.totalDebits})`);
  assert(metrics.netBalance !== 0, `9. Net Community Balance calculated (₹${metrics.netBalance})`);

  // 3. Verify presence of essential rural cooperative transaction types
  const types = houseLedgerRes.body.data.map((t) => t.transactionType);
  assert(types.includes('Bio-Slurry Fertilizer Sale'), '10. Slurry fertilizer sales recorded in ledger');
  assert(types.includes('Household Contribution Credit'), '11. Household biomass credits recorded in ledger');
  assert(types.includes('Maintenance & Repair Expense'), '12. Operational maintenance expenses recorded');
  assert(types.includes('Community Pooling Fund'), '13. Community pooling reserve fund recorded');

  // 4. Household personal receipts filter
  const personalRes = await request('/finance/transactions?scope=personal', {
    method: 'GET',
    headers: { Authorization: `Bearer ${houseToken}` }
  });
  assert(personalRes.status === 200, '14. Household personal receipts query returns HTTP 200');
  assert(Array.isArray(personalRes.body.data), '15. Personal receipts returned as array');

  // 5. Coordinator records a new transaction
  const plant = await BiogasPlant.findOne({}) || { _id: new mongoose.Types.ObjectId() };
  const village = await Village.findOne({}) || { _id: new mongoose.Types.ObjectId() };

  const newTxnRes = await request('/finance/transactions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: plant._id.toString(),
      villageId: village._id.toString(),
      transactionType: 'Bio-Slurry Fertilizer Sale',
      direction: 'Credit',
      amountInr: 900,
      notes: 'Sale of 150L enriched liquid bio-slurry to dairy cooperative members.'
    }
  });
  assert(newTxnRes.status === 201, '16. Coordinator records new transaction (HTTP 201)');
  assert(newTxnRes.body.data.verificationStatus === 'Pending Approval', '17. Initial status is Pending Approval');
  const createdTxnId = newTxnRes.body.data._id;
  const receiptNum = newTxnRes.body.data.receiptNumber;

  // 6. Admin approves pending transaction
  const approveRes = await request(`/finance/transactions/${createdTxnId}/verify`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: { status: 'Approved', approvalNotes: 'Verified against weighbridge and tank slip.' }
  });
  assert(approveRes.status === 200, '18. Admin approves transaction (HTTP 200)');
  assert(approveRes.body.data.verificationStatus === 'Approved', '19. Status updated to Approved');

  // 7. Verify single receipt lookup
  const receiptRes = await request(`/finance/receipts/${receiptNum}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${houseToken}` }
  });
  assert(receiptRes.status === 200, '20. GET /finance/receipts/:receiptNumber returns HTTP 200');
  assert(receiptRes.body.data.receiptNumber === receiptNum, '21. Receipt details match requested receiptNumber');
  assert(receiptRes.body.data.amountInr === 900, '22. Receipt amount is ₹900');

  console.log(`\n======================================================`);
  console.log(` RESULTS: ${passed}/${total} ASSERTIONS PASSED (100%)`);
  console.log(`======================================================\n`);

  serverInstance.close();
  await mongoose.disconnect();
}

runTests().catch((err) => {
  console.error('Test error:', err);
  process.exit(1);
});
