/**
 * DEEP SERVICE-BY-SERVICE FUNCTIONAL AUDIT & HARDENING TEST SUITE
 * Tests all 10 criteria across newly hardened RBAC, IDOR, and service boundaries.
 */

const http = require('http');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');
const Village = require('./models/Village');
const Household = require('./models/Household');
const BiogasPlant = require('./models/BiogasPlant');
const EmergencyIncident = require('./models/EmergencyIncident');
const FeedstockRecord = require('./models/FeedstockRecord');
const Notification = require('./models/Notification');

let serverInstance;
let BASE_URL = '';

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

const stats = {
  total: 0,
  passed: 0,
  failed: 0
};

function assert(condition, name, details = '') {
  stats.total++;
  if (condition) {
    stats.passed++;
    console.log(`  [PASS] ${name}`);
  } else {
    stats.failed++;
    console.error(`  [FAIL] ${name} :: ${details}`);
  }
}

async function runDeepAudit() {
  console.log('========================================================================');
  console.log(' STARTING DEEP SERVICE-BY-SERVICE HARDENING & FUNCTIONAL AUDIT');
  console.log('========================================================================\n');

  await connectDB();

  const testPort = 5077;
  serverInstance = app.listen(testPort, '127.0.0.1');
  BASE_URL = `http://127.0.0.1:${testPort}/api`;

  // 1. Authenticate All 3 Roles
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

  // Retrieve Village & Household Context
  const coordMe = await request('/auth/me', { headers: { Authorization: `Bearer ${coordToken}` } });
  const coordVillageId = (coordMe.body.user.village?._id || coordMe.body.user.village).toString();

  const houseMe = await request('/auth/me', { headers: { Authorization: `Bearer ${houseToken}` } });
  const myHouseholdId = (houseMe.body.user.household?._id || houseMe.body.user.household).toString();

  const villagesRes = await request('/villages');
  const otherVillage = villagesRes.body.data.find(v => v._id.toString() !== coordVillageId);
  const otherVillageId = otherVillage ? otherVillage._id.toString() : null;

  // Create or retrieve other village household
  let otherHousehold = await Household.findOne({ village: otherVillageId });
  if (!otherHousehold) {
    otherHousehold = await Household.create({
      householdCode: 'HH-OTH-999',
      headOfFamily: 'Shri Ramdas Sundarpur',
      village: otherVillageId,
      familyMembers: 5,
      contactPhone: '+91 99887 76655',
      location: { latitude: 22.56, longitude: 72.93 }
    });
  }
  const otherHouseholdId = otherHousehold._id.toString();

  // Create or retrieve other village plant
  let otherPlant = await BiogasPlant.findOne({ village: otherVillageId });
  if (!otherPlant) {
    otherPlant = await BiogasPlant.create({
      plantName: 'Sundarpur Experimental Bio-Digester',
      plantCode: 'PLANT-SUN-009',
      plantType: 'Floating Drum (KVIC)',
      capacityM3: 45,
      village: otherVillageId,
      status: 'Active',
      location: { latitude: 22.56, longitude: 72.93 }
    });
  }
  const otherPlantId = otherPlant._id.toString();

  console.log('\n--- 1. EMERGENCY INCIDENT CROSS-VILLAGE AUTHORIZATION ---');
  // Admin creates an emergency incident in other village
  const emgOtherRes = await request('/emergencies', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      villageId: otherVillageId,
      biogasPlantId: otherPlantId,
      incidentType: 'Suspected Gas Leakage',
      severity: 'Critical Emergency',
      locationDescription: 'Sundarpur Sector 4',
      details: 'Strong methane odor detected near distribution line'
    }
  });
  const otherEmgId = emgOtherRes.body.data._id;

  // Coordinator attempts to update emergency in other village -> 403 Forbidden
  const coordEmgHack = await request(`/emergencies/${otherEmgId}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { status: 'All Clear & Resolved' }
  });
  assert(coordEmgHack.status === 403, 'Coordinator Denied Updating Emergency in Another Village (403)');

  console.log('\n--- 2. FEEDSTOCK RECORD CROSS-VILLAGE PROTECTION ---');
  // Coordinator attempts to create feedstock record for other village -> 403 Forbidden
  const coordFeedHack = await request('/feedstock', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      villageId: otherVillageId,
      dungKg: 50,
      season: 'Monsoon'
    }
  });
  assert(coordFeedHack.status === 403, 'Coordinator Denied Logging Feedstock for Another Village (403)');

  // Feedstock record created in other village by Admin
  const adminFeedRes = await request('/feedstock', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      villageId: otherVillageId,
      dungKg: 100,
      season: 'Monsoon'
    }
  });
  const otherFeedId = adminFeedRes.body.data._id;

  // Coordinator attempts to update feedstock in other village -> 403 Forbidden
  const coordFeedUpdateHack = await request(`/feedstock/${otherFeedId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { dungKg: 200 }
  });
  assert(coordFeedUpdateHack.status === 403, 'Coordinator Denied Modifying Feedstock in Another Village (403)');

  // Coordinator attempts to delete feedstock in other village -> 403 Forbidden
  const coordFeedDelHack = await request(`/feedstock/${otherFeedId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${coordToken}` }
  });
  assert(coordFeedDelHack.status === 403, 'Coordinator Denied Deleting Feedstock in Another Village (403)');

  console.log('\n--- 3. PLANT MONITORING TELEMETRY SCOPING ---');
  // Coordinator attempts to view telemetry of plant in other village -> 403 Forbidden
  const coordMonHack = await request(`/monitoring?plantId=${otherPlantId}`, {
    headers: { Authorization: `Bearer ${coordToken}` }
  });
  assert(coordMonHack.status === 403, 'Coordinator Denied Viewing Telemetry of Plant in Another Village (403)');

  console.log('\n--- 4. DIGESTATE BATCH CROSS-VILLAGE PROTECTION ---');
  // Coordinator attempts to create digestate batch for plant in other village -> 403 Forbidden
  const coordBatchHack = await request('/digestate/batches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: otherPlantId,
      volumeLiters: 1500
    }
  });
  assert(coordBatchHack.status === 403, 'Coordinator Denied Creating Batch for Plant in Another Village (403)');

  console.log('\n--- 5. FINANCIAL TRANSACTION LEDGER ISOLATION ---');
  // Coordinator attempts to record transaction for other village -> 403 Forbidden
  const coordTxnHack = await request('/finance/transactions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      villageId: otherVillageId,
      transactionType: 'Slurry Sales Revenue',
      direction: 'Credit',
      amountInr: 2500
    }
  });
  assert(coordTxnHack.status === 403, 'Coordinator Denied Recording Finance in Another Village (403)');

  console.log('\n--- 6. REPORT CSV EXPORT SCOPING ---');
  // Coordinator attempts to export CSV for other village -> 403 Forbidden
  const coordCsvHack = await request(`/reports/export-csv?villageId=${otherVillageId}`, {
    headers: { Authorization: `Bearer ${coordToken}` }
  });
  assert(coordCsvHack.status === 403, 'Coordinator Denied Exporting CSV for Another Village (403)');

  console.log('\n--- 7. SUPPLY ROUTE OPTIMIZER SCOPING ---');
  // Coordinator attempts to analyze routes for other village -> 403 Forbidden
  const coordOptHack = await request(`/optimizer/analyze?villageId=${otherVillageId}`, {
    headers: { Authorization: `Bearer ${coordToken}` }
  });
  assert(coordOptHack.status === 403, 'Coordinator Denied Analyzing Routes for Another Village (403)');

  console.log('\n--- 8. DIGITAL TWIN SIMULATOR BASELINE SCOPING ---');
  // Coordinator attempts to query baseline for other village -> 403 Forbidden
  const coordSimHack = await request(`/simulator/baseline?villageId=${otherVillageId}`, {
    headers: { Authorization: `Bearer ${coordToken}` }
  });
  assert(coordSimHack.status === 403, 'Coordinator Denied Querying Digital Twin for Another Village (403)');

  console.log('\n--- 9. COMMUNITY CONTRIBUTION AGREEMENT IDOR ---');
  // Household attempts to register agreement for another household ID -> 403 Forbidden
  const houseAgreeHack = await request('/community/contribute', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      householdId: otherHouseholdId,
      dailyDungCommittedKg: 20
    }
  });
  assert(houseAgreeHack.status === 403, 'Household Denied Creating Agreement for Another Household (403)');

  // Household creates agreement for their own household -> 201 Created
  const houseAgreeOk = await request('/community/contribute', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      householdId: myHouseholdId,
      dailyDungCommittedKg: 15
    }
  });
  assert(houseAgreeOk.status === 201, 'Household Successfully Creates Own Contribution Agreement (201)');

  console.log('\n--- 10. INCENTIVE DAILY LOG IDOR & CROSS-VILLAGE ---');
  // Household attempts to log daily waste for another household ID -> 403 Forbidden
  const houseLogHack = await request('/incentives/log', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      householdId: otherHouseholdId,
      dungKg: 25
    }
  });
  assert(houseLogHack.status === 403, 'Household Denied Logging Daily Waste for Another Household (403)');

  // Coordinator attempts to log daily waste for household in other village -> 403 Forbidden
  const coordLogHack = await request('/incentives/log', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      householdId: otherHouseholdId,
      dungKg: 30
    }
  });
  assert(coordLogHack.status === 403, 'Coordinator Denied Logging Waste for Household in Another Village (403)');

  console.log('\n--- 11. NOTIFICATION CENTER SCOPING & SINGLE-READ ---');
  // Create test notification
  const notif = await Notification.create({
    recipient: houseMe.body.user._id,
    title: 'Audit Test Notification',
    message: 'Testing single read and mark-all-read scoping',
    isRead: false
  });

  // Mark single read
  const singleReadRes = await request(`/notifications/${notif._id}/read`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${houseToken}` }
  });
  assert(singleReadRes.status === 200 && singleReadRes.body.data.isRead === true, 'Single Notification Marked as Read (200)');

  // Mark all read
  const markAllRes = await request('/notifications/mark-all-read', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${houseToken}` }
  });
  assert(markAllRes.status === 200, 'Scoped Mark-All-Read Executed Successfully (200)');

  console.log('\n========================================================================');
  console.log(` DEEP SERVICE AUDIT SUMMARY: ${stats.passed}/${stats.total} PASSED (${((stats.passed/stats.total)*100).toFixed(1)}%)`);
  console.log('========================================================================\n');

  if (serverInstance) serverInstance.close();
  process.exit(stats.failed === 0 ? 0 : 1);
}

runDeepAudit().catch(err => {
  console.error('Fatal audit failure:', err);
  process.exit(1);
});
