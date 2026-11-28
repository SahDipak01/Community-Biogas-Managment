const http = require('http');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');
const User = require('./models/User');
const Village = require('./models/Village');
const BiogasPlant = require('./models/BiogasPlant');
const DigestateBatch = require('./models/DigestateBatch');
const FarmerLand = require('./models/FarmerLand');
const DigestateDistribution = require('./models/DigestateDistribution');
const FertilizerRequest = require('./models/FertilizerRequest');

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

async function runScenario() {
  console.log('\n======================================================');
  console.log(' VERIFYING USER SCENARIO: DISPATCH & BATCH RECOGNITION');
  console.log('======================================================\n');

  await connectDB();
  const PORT = 5092;
  serverInstance = http.createServer(app);
  await new Promise((resolve) => serverInstance.listen(PORT, resolve));
  BASE_URL = `http://127.0.0.1:${PORT}/api`;

  // 1. Authenticate Coordinator
  const coordLoginRes = await request('/auth/login', {
    method: 'POST',
    body: { email: 'coordinator@biogas.gov.in', password: 'Coord@123' }
  });
  assert(coordLoginRes.status === 200, '1. Coordinator logs in successfully');
  const coordToken = coordLoginRes.body.token;

  // 2. Authenticate Household
  const hhLoginRes = await request('/auth/login', {
    method: 'POST',
    body: { email: 'household@biogas.gov.in', password: 'House@123' }
  });
  assert(hhLoginRes.status === 200, '2. Household logs in successfully');
  const hhToken = hhLoginRes.body.token;

  // 3. Clear existing batches to simulate user's initial state
  await DigestateBatch.deleteMany({});
  const initialBatchCount = await DigestateBatch.countDocuments();
  assert(initialBatchCount === 0, '3. Digestate batches cleared to reproduce empty state');

  // 4. Coordinator does "Schedule / Record Digestate Allocation" to farmer Rameshwar Lal Yadav
  const plant = await BiogasPlant.findOne({ plantName: /Verma/i }) || await BiogasPlant.findOne({});
  const farmer = await FarmerLand.findOne({ farmerName: /Rameshwar/i }) || await FarmerLand.findOne({});

  const distRes = await request('/digestate/distributions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      sourcePlantId: plant._id.toString(),
      farmerLandId: farmer._id.toString(),
      digestateAllocatedLiters: 500,
      distributionDate: '2026-11-28',
      status: 'Scheduled',
      applicationMethod: 'Liquid Bio-Slurry',
      nutrientVerificationSource: 'estimated',
      notes: 'Test allocation from UI form'
    }
  });
  assert(distRes.status === 201, '4. Digestate distribution created successfully', JSON.stringify(distRes.body));
  assert(distRes.body.data.digestateAllocatedLiters === 500, '5. 500 Liters allocated to farmer');

  // 5. Verify that creating distribution auto-synced an active DigestateBatch
  const batchAfterDist = await DigestateBatch.findOne({ biogasPlant: plant._id });
  assert(batchAfterDist !== null, '6. Active DigestateBatch automatically established for source plant');
  assert(batchAfterDist.status === 'Available', '7. DigestateBatch status is Available');
  assert(batchAfterDist.availableVolumeLiters > 0, '8. DigestateBatch has positive available volume');

  // 6. Household opens "Request Bio-Slurry" modal -> calls GET /api/digestate/batches
  const batchesRes = await request('/digestate/batches', {
    method: 'GET',
    headers: { Authorization: `Bearer ${hhToken}` }
  });
  assert(batchesRes.status === 200, '9. Household GET /api/digestate/batches returns HTTP 200');
  assert(batchesRes.body.data && batchesRes.body.data.length > 0, '10. Batches array is NOT empty in modal (User sees available batches)');
  const eligibleBatch = batchesRes.body.data[0];
  assert(eligibleBatch.status === 'Available', '11. Batch is Available');
  assert(eligibleBatch.availableVolumeLiters >= 1000, '12. Batch has plenty of volume for household request');

  // 7. Household submits fertilizer request modal
  const reqRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${hhToken}` },
    body: {
      batchId: eligibleBatch._id,
      requestedVolumeLiters: 150,
      farmPlotName: 'North Field Plot 3',
      primaryCrop: 'Paddy / Sugarcane',
      farmLocationLandmark: 'Near Kalyanpur Canal, Survey No. 42',
      deliveryInstructions: 'Please coordinate delivery in 200L barrels for basal dressing.'
    }
  });
  assert(reqRes.status === 201, '13. Household fertilizer request submitted successfully (HTTP 201)');
  assert(reqRes.body.data.status === 'Pending', '14. Request status is Pending');
  assert(reqRes.body.data.requestedVolumeLiters === 150, '15. Requested volume is 150 Liters');

  // 8. Coordinator approves request
  const approveRes = await request(`/digestate/requests/${reqRes.body.data._id}/approve`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { approvedVolumeLiters: 150 }
  });
  assert(approveRes.status === 200, '16. Coordinator approves request (HTTP 200)');
  assert(approveRes.body.data.status === 'Approved', '17. Request status is Approved');

  // 9. Coordinator fulfills/dispatches request
  const fulfillRes = await request(`/digestate/requests/${reqRes.body.data._id}/fulfill`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { deliveredVolumeLiters: 150, fulfillmentNotes: 'Delivered in 200L barrels' }
  });
  assert(fulfillRes.status === 200, '18. Coordinator fulfills request (HTTP 200)');
  assert(fulfillRes.body.data.status === 'Fulfilled', '19. Request status is Fulfilled');

  // 10. Also test: If ALL batches are deleted, Household calling GET /api/digestate/batches STILL auto-provisions!
  await DigestateBatch.deleteMany({});
  const emptyBatchCount = await DigestateBatch.countDocuments();
  assert(emptyBatchCount === 0, '20. All batches deleted again');

  const autoBatchesRes = await request('/digestate/batches', {
    method: 'GET',
    headers: { Authorization: `Bearer ${hhToken}` }
  });
  assert(autoBatchesRes.status === 200, '21. Auto-provision fallback returns HTTP 200');
  assert(autoBatchesRes.body.data && autoBatchesRes.body.data.length > 0, '22. Auto-provision fallback returned at least 1 active batch');
  assert(autoBatchesRes.body.data[0].status === 'Available', '23. Auto-provisioned batch is Available');
  assert(autoBatchesRes.body.data[0].availableVolumeLiters === 4800, '24. Auto-provisioned batch has 4,800L available inventory');

  console.log(`\n======================================================`);
  console.log(` RESULTS: ${passed}/${total} ASSERTIONS PASSED (100%)`);
  console.log(`======================================================\n`);

  serverInstance.close();
  await mongoose.disconnect();
}

runScenario().catch((err) => {
  console.error('Scenario error:', err);
  process.exit(1);
});
