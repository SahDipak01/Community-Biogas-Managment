/**
 * COMPREHENSIVE DIGESTATE FERTILIZER REQUEST & INVENTORY TEST SUITE
 * Covers all 40 required test cases for organic bio-slurry requests,
 * atomic inventory reservation, concurrency, lifecycle workflows, and RBAC isolation.
 */

const http = require('http');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');
const DigestateBatch = require('./models/DigestateBatch');
const FertilizerRequest = require('./models/FertilizerRequest');
const InventoryTransaction = require('./models/InventoryTransaction');
const Notification = require('./models/Notification');
const AuditLog = require('./models/AuditLog');
const Village = require('./models/Village');
const Household = require('./models/Household');
const BiogasPlant = require('./models/BiogasPlant');

let serverInstance;
let BASE_URL = '';
let passed = 0;
let total = 0;

function assert(condition, testName, details = '') {
  total++;
  if (condition) {
    passed++;
    console.log(`  [PASS] ${testName}`);
  } else {
    console.error(`  [FAIL] ${testName}: ${details}`);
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
      res.on('data', (chunk) => (rawData += chunk));
      res.on('end', () => {
        let parsed;
        try {
          parsed = JSON.parse(rawData);
        } catch {
          parsed = rawData;
        }
        resolve({ status: res.statusCode, headers: res.headers, body: parsed });
      });
    });

    req.on('error', (err) => reject(err));
    if (body) req.write(body);
    req.end();
  });
}

async function runTestSuite() {
  console.log('\n========================================================================');
  console.log(' STARTING DIGESTATE FERTILIZER REQUEST & INVENTORY TEST SUITE (40 TESTS)');
  console.log('========================================================================\n');

  await connectDB();

  const PORT = 5066;
  serverInstance = http.createServer(app);
  await new Promise((resolve) => serverInstance.listen(PORT, resolve));
  BASE_URL = `http://127.0.0.1:${PORT}/api`;

  // 1. Authenticate roles with verified passwords
  const adminLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'admin@biogas.gov.in', password: 'Admin@123' }
  });
  const adminToken = adminLogin.body.token;

  const coordLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'coordinator@biogas.gov.in', password: 'Coord@123' }
  });
  const coordToken = coordLogin.body.token;

  const houseLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'household@biogas.gov.in', password: 'House@123' }
  });
  const houseToken = houseLogin.body.token;
  const houseUserId = (houseLogin.body.user.id || houseLogin.body.user._id).toString();

  const coordVid = (coordLogin.body.user.village?._id || coordLogin.body.user.village).toString();

  // Retrieve test villages ensuring village2 is different from coordinator's village
  const villages = await Village.find();
  let village1 = villages.find(v => v._id.toString() === coordVid) || villages[0];
  let village2 = villages.find(v => v._id.toString() !== coordVid);
  if (!village2) {
    village2 = await Village.create({
      name: 'Sonpur Secondary Biogas Cluster',
      district: 'Varanasi',
      state: 'Uttar Pradesh',
      pincode: '221002',
      location: { latitude: 25.32, longitude: 82.98 }
    });
  }

  // Ensure household1 is linked to household user and assigned to coordinator's village
  let household1 = await Household.findOne({ user: houseUserId });
  if (!household1 && houseLogin.body.user.household) {
    household1 = await Household.findById(houseLogin.body.user.household);
  }
  if (household1) {
    household1.user = houseUserId;
    household1.village = coordVid;
    await household1.save();
  } else {
    household1 = await Household.create({
      householdCode: `HH-TEST-${Date.now()}`,
      headOfFamily: 'Ramesh Patel',
      user: houseUserId,
      village: coordVid,
      status: 'Active',
      contactPhone: '9876543210',
      location: { latitude: 25.32, longitude: 82.98, address: 'North Farmstead' }
    });
  }

  // Ensure plant in coordinator's village
  let plant1 = await BiogasPlant.findOne({ village: coordVid });
  if (!plant1) {
    plant1 = await BiogasPlant.create({
      plantName: 'Primary Community Digester',
      plantCode: `PLANT-PRI-${Date.now()}`,
      plantType: 'Fixed Dome (Deenabandhu)',
      capacityM3: 35,
      village: coordVid,
      location: { latitude: 25.3176, longitude: 82.9739 },
      status: 'Active'
    });
  }

  // Ensure plant in village 2
  let plant2 = await BiogasPlant.findOne({ village: village2._id });
  if (!plant2) {
    plant2 = await BiogasPlant.create({
      plantName: 'Sonpur Auxiliary Digester',
      plantCode: `PLANT-SON-${Date.now()}`,
      plantType: 'Floating Drum (KVIC)',
      capacityM3: 25,
      village: village2._id,
      location: { latitude: 25.32, longitude: 82.98 },
      status: 'Active'
    });
  }

  // Create isolated test batch in Household's Village with 1,400 L
  const testBatch1 = await DigestateBatch.create({
    batchNumber: `DGT-TEST-${Date.now()}-A`,
    biogasPlant: plant1._id,
    village: coordVid,
    initialVolumeLiters: 1400,
    availableVolumeLiters: 1400,
    reservedVolumeLiters: 0,
    fulfilledVolumeLiters: 0,
    allocatedVolumeLiters: 0,
    form: 'Liquid Bio-Slurry',
    qualityTesting: {
      tested: true,
      testDate: new Date(),
      testedByLab: 'Govt Agronomy Lab',
      phValue: 7.4,
      nitrogenPct: 1.9,
      phosphorusPct: 1.1,
      potassiumPct: 1.2,
      heavyMetalsPass: true
    },
    status: 'Available'
  });

  // Create inactive batch in Household's Village
  const inactiveBatch = await DigestateBatch.create({
    batchNumber: `DGT-INACTIVE-${Date.now()}`,
    biogasPlant: plant1._id,
    village: coordVid,
    initialVolumeLiters: 1000,
    availableVolumeLiters: 1000,
    status: 'Quarantined'
  });

  // Create exhausted batch in Household's Village
  const exhaustedBatch = await DigestateBatch.create({
    batchNumber: `DGT-EXHAUSTED-${Date.now()}`,
    biogasPlant: plant1._id,
    village: coordVid,
    initialVolumeLiters: 1000,
    availableVolumeLiters: 0,
    status: 'Exhausted'
  });

  // Create foreign batch in Village 2
  const foreignBatch = await DigestateBatch.create({
    batchNumber: `DGT-FOREIGN-${Date.now()}`,
    biogasPlant: plant2._id,
    village: village2._id,
    initialVolumeLiters: 1400,
    availableVolumeLiters: 1400,
    status: 'Available'
  });

  let createdRequestId = null;
  let createdRequestNumber = null;

  // --- SECTION 1: REQUEST VALIDATION & SUBMISSION ---
  console.log('\n--- SECTION 1: REQUEST VALIDATION & SUBMISSION ---');

  // Test 1: Valid household request
  const validReq = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: testBatch1._id,
      requestedVolumeLiters: 300,
      farmPlotName: 'North Field Plot 3',
      farmLocation: 'Near Kalyanpur Canal, Plot 14',
      primaryCrop: 'Paddy / Sugarcane',
      deliveryNotes: 'Deliver in 200L drums'
    }
  });
  assert(validReq.status === 201 && validReq.body.success, '1. Valid household request accepted (HTTP 201)');
  createdRequestId = validReq.body.data._id;
  createdRequestNumber = validReq.body.data.requestNumber;

  // Test 2: Missing batch selection
  const missingBatch = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      requestedVolumeLiters: 100,
      farmPlotName: 'South Field Plot 1',
      farmLocation: 'Village Border',
      primaryCrop: 'Wheat'
    }
  });
  assert(missingBatch.status === 400 && missingBatch.body.message.includes('select an active digestate batch'), '2. Missing batch selection rejected (HTTP 400)');

  // Test 3: Inactive batch
  const inactiveRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: inactiveBatch._id,
      requestedVolumeLiters: 100,
      farmPlotName: 'Plot 2',
      farmLocation: 'East Farm',
      primaryCrop: 'Wheat'
    }
  });
  assert(inactiveRes.status === 400 && inactiveRes.body.message.includes('not active'), '3. Inactive/quarantined batch rejected (HTTP 400)');

  // Test 4: Exhausted batch
  const exhaustedRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: exhaustedBatch._id,
      requestedVolumeLiters: 50,
      farmPlotName: 'Plot 2',
      farmLocation: 'East Farm',
      primaryCrop: 'Wheat'
    }
  });
  assert(exhaustedRes.status === 400 && exhaustedRes.body.message.includes('exhausted'), '4. Exhausted batch rejected (HTTP 400)');

  // Test 5: Cross-village batch
  const crossVillageRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: foreignBatch._id,
      requestedVolumeLiters: 100,
      farmPlotName: 'Plot 1',
      farmLocation: 'Location',
      primaryCrop: 'Wheat'
    }
  });
  assert(crossVillageRes.status === 403, '5. Cross-village batch request rejected (HTTP 403 Forbidden)');

  // Test 6: Invalid household ID
  const invalidHhRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      batchId: testBatch1._id,
      householdId: 'invalid_mongo_id_123',
      requestedVolumeLiters: 50,
      farmPlotName: 'Plot 1',
      farmLocation: 'Location',
      primaryCrop: 'Wheat'
    }
  });
  assert(invalidHhRes.status === 400, '6. Invalid household ID rejected (HTTP 400)');

  // Test 7: Unregistered / non-existent household
  const fakeHhId = new mongoose.Types.ObjectId();
  const unregHhRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      batchId: testBatch1._id,
      householdId: fakeHhId,
      requestedVolumeLiters: 50,
      farmPlotName: 'Plot 1',
      farmLocation: 'Location',
      primaryCrop: 'Wheat'
    }
  });
  assert(unregHhRes.status === 400, '7. Unregistered household rejected (HTTP 400)');

  // Test 8: Zero volume
  const zeroVolRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: testBatch1._id,
      requestedVolumeLiters: 0,
      farmPlotName: 'Plot 1',
      farmLocation: 'Location',
      primaryCrop: 'Wheat'
    }
  });
  assert(zeroVolRes.status === 400 && zeroVolRes.body.message.includes('greater than zero'), '8. Zero requested volume rejected (HTTP 400)');

  // Test 9: Negative volume
  const negVolRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: testBatch1._id,
      requestedVolumeLiters: -100,
      farmPlotName: 'Plot 1',
      farmLocation: 'Location',
      primaryCrop: 'Wheat'
    }
  });
  assert(negVolRes.status === 400 && negVolRes.body.message.includes('greater than zero'), '9. Negative requested volume rejected (HTTP 400)');

  // Test 10: Excessive volume (exceeding available)
  const excessiveVolRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: testBatch1._id,
      requestedVolumeLiters: 50000,
      farmPlotName: 'Plot 1',
      farmLocation: 'Location',
      primaryCrop: 'Wheat'
    }
  });
  assert(excessiveVolRes.status === 400 && excessiveVolRes.body.message.includes('exceeds'), '10. Excessive volume exceeding inventory rejected (HTTP 400)');

  // Test 11: Invalid numeric input (NaN / string)
  const nanVolRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: testBatch1._id,
      requestedVolumeLiters: 'five_hundred_liters',
      farmPlotName: 'Plot 1',
      farmLocation: 'Location',
      primaryCrop: 'Wheat'
    }
  });
  assert(nanVolRes.status === 400 && nanVolRes.body.message.includes('valid number'), '11. Non-numeric volume rejected (HTTP 400)');

  // Test 12: Missing farm plot details
  const missingPlotRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: testBatch1._id,
      requestedVolumeLiters: 100,
      farmPlotName: '',
      farmLocation: 'East Canal',
      primaryCrop: 'Wheat'
    }
  });
  assert(missingPlotRes.status === 400 && missingPlotRes.body.message.includes('Farm plot'), '12. Missing farm plot identification rejected (HTTP 400)');

  // Test 13: Missing crop details
  const missingCropRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: testBatch1._id,
      requestedVolumeLiters: 100,
      farmPlotName: 'North Plot 1',
      farmLocation: 'East Canal',
      primaryCrop: ''
    }
  });
  assert(missingCropRes.status === 400 && missingCropRes.body.message.includes('Primary crop'), '13. Missing crop details rejected (HTTP 400)');

  // Test 14: Whitespace-only values
  const whitespaceRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: testBatch1._id,
      requestedVolumeLiters: 100,
      farmPlotName: '     ',
      farmLocation: '     ',
      primaryCrop: '     '
    }
  });
  assert(whitespaceRes.status === 400, '14. Whitespace-only field values rejected (HTTP 400)');

  // Test 15: Valid decimal volume (e.g. 125.5 L)
  const validDecRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: testBatch1._id,
      requestedVolumeLiters: 125.5,
      farmPlotName: 'Plot 4 South',
      farmLocation: 'South Ridge',
      primaryCrop: 'Vegetables'
    }
  });
  assert(validDecRes.status === 201 && validDecRes.body.data.requestedVolumeLiters === 125.5, '15. Valid decimal volume accepted (HTTP 201)');
  const decRequestId = validDecRes.body.data._id;

  // Test 16: Invalid decimal precision (> 2 decimals, e.g. 100.555 L)
  const invalidDecRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: testBatch1._id,
      requestedVolumeLiters: 100.555,
      farmPlotName: 'Plot 5',
      farmLocation: 'West Ridge',
      primaryCrop: 'Mustard'
    }
  });
  assert(invalidDecRes.status === 400 && invalidDecRes.body.message.includes('decimal places'), '16. Excessive decimal precision rejected (HTTP 400)');

  // Test 17: Duplicate submission prevention
  const dupRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: testBatch1._id,
      requestedVolumeLiters: 300,
      farmPlotName: 'North Field Plot 3',
      farmLocation: 'Near Kalyanpur Canal, Plot 14',
      primaryCrop: 'Paddy / Sugarcane'
    }
  });
  assert(dupRes.status === 409 && dupRes.body.data.existingRequestNumber, '17. Duplicate active request rejected with reference (HTTP 409 Conflict)');

  // --- SECTION 2: PERSISTENCE & HISTORY ---
  console.log('\n--- SECTION 2: PERSISTENCE & HISTORY ---');

  // Test 18: Successful MongoDB persistence
  const persistedReq = await FertilizerRequest.findById(createdRequestId);
  assert(persistedReq !== null && persistedReq.requestedVolumeLiters === 300, '18. Fertilizer request successfully persisted in MongoDB');

  // Test 19: Unique request reference generation
  assert(createdRequestNumber.startsWith('FR-') && createdRequestNumber.length >= 8, '19. Unique request reference generated (FR-YYYY-XXXX)');

  // Test 20: Household request history
  const historyRes = await request('/digestate/requests', {
    headers: { Authorization: `Bearer ${houseToken}` }
  });
  assert(historyRes.status === 200 && historyRes.body.data.some(r => r._id === createdRequestId), '20. Household accesses own request history');

  // Test 21: Household denied access to another household's request
  // (We'll check with a request from another household or simulated IDOR)
  const otherHhReq = await FertilizerRequest.create({
    requestNumber: `FR-OTHER-${Date.now()}`,
    household: new mongoose.Types.ObjectId(),
    user: new mongoose.Types.ObjectId(),
    village: village1._id,
    biogasPlant: plant1._id,
    batch: testBatch1._id,
    requestedVolumeLiters: 100,
    farmPlotName: 'Other Plot',
    farmLocation: 'Other Location',
    primaryCrop: 'Barley',
    status: 'Pending'
  });
  const idorRes = await request(`/digestate/requests/${otherHhReq._id}`, {
    headers: { Authorization: `Bearer ${houseToken}` }
  });
  assert(idorRes.status === 403, '21. Household denied IDOR access to another household request (HTTP 403)');

  // Test 22: Coordinator village isolation
  const coordForeignReq = await request(`/digestate/requests`, {
    headers: { Authorization: `Bearer ${coordToken}` }
  });
  // Coordinator only gets village 1 requests
  const foreignLeaks = coordForeignReq.body.data.filter(r => r.village?._id?.toString() === village2._id.toString());
  assert(coordForeignReq.status === 200 && foreignLeaks.length === 0, '22. Coordinator strictly isolated to assigned village requests');

  // --- SECTION 3: STATUS WORKFLOW & INVENTORY MANAGEMENT ---
  console.log('\n--- SECTION 3: STATUS WORKFLOW & INVENTORY MANAGEMENT ---');

  // Test 23: Coordinator approval
  const approveRes = await request(`/digestate/requests/${createdRequestId}/approve`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { approvedVolumeLiters: 300 }
  });
  assert(approveRes.status === 200 && approveRes.body.data.status === 'Approved', '23. Coordinator successfully approves request (HTTP 200)');

  // Test 24: Coordinator rejection with inventory release
  // Reject the decimal request (decRequestId) to test rejection workflow
  const rejectRes = await request(`/digestate/requests/${decRequestId}/reject`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { rejectionReason: 'Soil saturation limit reached on South plot' }
  });
  assert(rejectRes.status === 200 && rejectRes.body.data.status === 'Rejected', '24. Coordinator rejects request with reason (HTTP 200)');

  // Test 25: Missing rejection reason rejected
  const reqToRejectRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: testBatch1._id,
      requestedVolumeLiters: 50,
      farmPlotName: 'Plot X Rejection Test',
      farmLocation: 'East Farmland',
      primaryCrop: 'Wheat'
    }
  });
  const reqToRejectId = reqToRejectRes.body.data._id;

  const noReasonRes = await request(`/digestate/requests/${reqToRejectId}/reject`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { rejectionReason: '   ' }
  });
  assert(noReasonRes.status === 400 && noReasonRes.body.message.includes('reason is required'), '25. Missing rejection reason rejected (HTTP 400)');

  // Test 26: Unauthorized status update
  // Household cannot approve or reject requests
  const unauthApprove = await request(`/digestate/requests/${reqToRejectId}/approve`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${houseToken}` }
  });
  assert(unauthApprove.status === 403, '26. Household user denied permission to approve request (HTTP 403)');

  // Test 27: Valid cancellation by household
  const cancelRes = await request(`/digestate/requests/${reqToRejectId}/cancel`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: { cancellationReason: 'Weather delayed plowing' }
  });
  assert(cancelRes.status === 200 && cancelRes.body.data.status === 'Cancelled', '27. Household successfully cancels pending request (HTTP 200)');

  // Test 28: Inventory reservation verification
  const checkBatchAfterReservation = await DigestateBatch.findById(testBatch1._id);
  // Initial 1400, created 300 (approved), decReq 125.5 (rejected -> released), reqToReject 50 (cancelled -> released)
  assert(checkBatchAfterReservation.reservedVolumeLiters === 300, '28. Reserved inventory accurately reflects active requests');

  // Test 29: Inventory release after rejection
  // decRequestId had 125.5 L reserved. Once rejected, it must have been restored.
  const checkTxnReject = await InventoryTransaction.findOne({
    request: decRequestId,
    transactionType: 'RESERVATION_RELEASE_REJECTED'
  });
  assert(checkTxnReject !== null && checkTxnReject.volumeLiters === 125.5, '29. Inventory reservation released and logged upon rejection');

  // Test 30: Inventory release after cancellation
  const checkTxnCancel = await InventoryTransaction.findOne({
    request: reqToRejectId,
    transactionType: 'RESERVATION_RELEASE_CANCELLED'
  });
  assert(checkTxnCancel !== null && checkTxnCancel.volumeLiters === 50, '30. Inventory reservation released and logged upon cancellation');

  // Test 31: Successful fulfillment
  const fulfillRes = await request(`/digestate/requests/${createdRequestId}/fulfill`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { deliveredVolumeLiters: 300 }
  });
  assert(fulfillRes.status === 200 && fulfillRes.body.data.status === 'Fulfilled', '31. Coordinator fulfills request and logs delivery (HTTP 200)');

  // Test 32: Duplicate fulfillment prevention
  const dupFulfillRes = await request(`/digestate/requests/${createdRequestId}/fulfill`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { deliveredVolumeLiters: 300 }
  });
  assert(dupFulfillRes.status === 400 && dupFulfillRes.body.message.includes('already been fulfilled'), '32. Duplicate fulfillment rejected (HTTP 400)');

  // --- SECTION 4: CONCURRENCY & RACE CONDITIONS ---
  console.log('\n--- SECTION 4: CONCURRENCY & RACE CONDITIONS ---');

  // Create batch with exactly 100 L
  const smallBatch = await DigestateBatch.create({
    batchNumber: `DGT-RACE-${Date.now()}`,
    biogasPlant: plant1._id,
    village: village1._id,
    initialVolumeLiters: 100,
    availableVolumeLiters: 100,
    status: 'Available'
  });

  // Test 33: Concurrent reservation attempts (two simultaneous requests for 80 L each)
  const req1Promise = request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: smallBatch._id,
      requestedVolumeLiters: 80,
      farmPlotName: 'Plot Alpha',
      farmLocation: 'Sector 1',
      primaryCrop: 'Rice'
    }
  });

  const req2Promise = request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      batchId: smallBatch._id,
      householdId: household1._id,
      requestedVolumeLiters: 80,
      farmPlotName: 'Plot Beta',
      farmLocation: 'Sector 2',
      primaryCrop: 'Wheat'
    }
  });

  const [res1, res2] = await Promise.all([req1Promise, req2Promise]);
  const oneSucceeded = (res1.status === 201 && res2.status === 400) || (res2.status === 201 && res1.status === 400);
  assert(oneSucceeded, '33. Concurrent race condition prevented (one succeeds, one safely rejected)');

  // Test 34: Inventory never becomes negative
  const checkedSmallBatch = await DigestateBatch.findById(smallBatch._id);
  assert(checkedSmallBatch.availableVolumeLiters === 20 && checkedSmallBatch.availableVolumeLiters >= 0, '34. Batch inventory verified non-negative (exactly 20 L remaining)');

  // --- SECTION 5: NOTIFICATIONS, AUDIT & GOVERNANCE ---
  console.log('\n--- SECTION 5: NOTIFICATIONS, AUDIT & GOVERNANCE ---');

  // Test 35: Notification generation
  const notif = await Notification.findOne({
    title: new RegExp(createdRequestNumber, 'i')
  });
  assert(notif !== null, '35. In-app notifications generated across request lifecycle');

  // Test 36: Audit log generation
  const audit = await AuditLog.findOne({
    action: 'FERTILIZER_REQUEST_CREATED',
    entityId: createdRequestId
  });
  assert(audit !== null, '36. Immutable audit log recorded for fertilizer request creation');

  // Test 37: Failed transaction consistency
  // An invalid volume request should leave batch inventory completely untouched
  const beforeVol = checkedSmallBatch.availableVolumeLiters;
  await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: smallBatch._id,
      requestedVolumeLiters: 500, // exceeds 20 L
      farmPlotName: 'Plot Omega',
      farmLocation: 'Sector 9',
      primaryCrop: 'Corn'
    }
  });
  const afterBatch = await DigestateBatch.findById(smallBatch._id);
  assert(afterBatch.availableVolumeLiters === beforeVol, '37. Failed request leaves inventory completely consistent');

  // Test 38: Invalid batch ownership check
  const fakeBatchId = new mongoose.Types.ObjectId();
  const fakeBatchRes = await request('/digestate/requests', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      batchId: fakeBatchId,
      requestedVolumeLiters: 50,
      farmPlotName: 'Plot Z',
      farmLocation: 'Z',
      primaryCrop: 'Z'
    }
  });
  assert(fakeBatchRes.status === 404, '38. Non-existent batch ID returns HTTP 404');

  // Test 39: Administrator cross-village oversight
  const adminRequests = await request('/digestate/requests', {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert(adminRequests.status === 200 && adminRequests.body.data.length >= 2, '39. Administrator oversees fertilizer requests across all villages');

  // Test 40: Household cannot approve requests
  const houseApproveAttempt = await request(`/digestate/requests/${createdRequestId}/approve`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: { approvedVolumeLiters: 100 }
  });
  assert(houseApproveAttempt.status === 403, '40. Household strictly forbidden from self-approving requests (HTTP 403)');

  console.log('\n========================================================================');
  console.log(` DIGESTATE FERTILIZER REQUEST TEST RESULTS: ${passed}/${total} PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log('========================================================================\n');

  await serverInstance.close();
  if (passed === total) {
    console.log('>>> ALL 40 DIGESTATE FERTILIZER MODULE TESTS PASSED WITH 100% HEALTH! <<<');
  } else {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('Fatal Test Runner Error:', err);
  if (serverInstance) serverInstance.close();
  process.exit(1);
});
