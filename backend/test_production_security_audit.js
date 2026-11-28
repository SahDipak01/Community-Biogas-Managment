/**
 * PRODUCTION SECURITY & ACCESS CONTROL AUDIT TEST SUITE
 * Rural Community Biogas Feasibility & Resource Management System
 * 
 * Comprehensive Verification of:
 * 1. Authentication & Token Cryptographic Integrity (Missing, Tampered, Malformed tokens)
 * 2. Role-Based Access Control (RBAC) across Admin, Coordinator, Household
 * 3. Multi-Village Isolation & Insecure Direct Object References (IDOR)
 * 4. Mass-Assignment & Parameter Tampering Protection
 * 5. Input Validation, SQL/NoSQL Injection Resistance & Security Headers
 */

const http = require('http');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');

// Import models
const User = require('./models/User');
const Village = require('./models/Village');
const Household = require('./models/Household');
const BiogasPlant = require('./models/BiogasPlant');
const FeedstockRecord = require('./models/FeedstockRecord');
const WasteCollectionRequest = require('./models/WasteCollectionRequest');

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

const stats = { total: 0, passed: 0, failed: 0 };

function assert(condition, message, category = 'Security') {
  stats.total++;
  if (condition) {
    stats.passed++;
    console.log(`  [PASS] [${category}] ${message}`);
  } else {
    stats.failed++;
    console.error(`  [FAIL] [${category}] ${message}`);
    throw new Error(`Assertion failed: [${category}] ${message}`);
  }
}

async function runSecurityAudit() {
  const startTime = Date.now();
  console.log('========================================================================');
  console.log(' STARTING PRODUCTION SECURITY & ACCESS CONTROL AUDIT');
  console.log('========================================================================\n');

  try {
    await connectDB();

    serverInstance = http.createServer(app);
    await new Promise((resolve) => {
      serverInstance.listen(0, '127.0.0.1', () => {
        const port = serverInstance.address().port;
        BASE_URL = `http://127.0.0.1:${port}/api`;
        console.log(`[Test Server] Running on ephemeral port: ${port}\n`);
        resolve();
      });
    });

    // -------------------------------------------------------------------------
    // 1. SETUP: PROVISION 2 VILLAGES AND ROLE USERS
    // -------------------------------------------------------------------------
    console.log('--- Phase 1: Environment & Credential Setup ---');
    const adminLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'admin@biogas.gov.in', password: 'Admin@123' }
    });
    assert(adminLogin.status === 200 && adminLogin.body.token, 'Admin authenticated successfully', 'Auth');
    const adminToken = adminLogin.body.token;

    // Fetch villages
    const vRes = await request('/villages', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(vRes.status === 200 && vRes.body.data?.length >= 2, 'At least 2 distinct villages exist', 'Setup');
    const village1 = vRes.body.data[0];
    const village2 = vRes.body.data[1];
    console.log(`  Target Village 1: ${village1.name} (${village1._id})`);
    console.log(`  Target Village 2: ${village2.name} (${village2._id})`);

    // Ensure Coordinator for Village 1
    let coord1User = await User.findOne({ email: 'coordinator@biogas.gov.in' });
    if (!coord1User) {
      coord1User = await User.create({
        name: 'Coord Rampur',
        email: 'coordinator@biogas.gov.in',
        password: 'Coord@123',
        role: 'coordinator',
        village: village1._id
      });
    } else {
      coord1User.village = village1._id;
      await coord1User.save();
    }

    // Ensure Coordinator for Village 2
    let coord2User = await User.findOne({ email: 'coord.village2@biogas.gov.in' });
    if (!coord2User) {
      coord2User = await User.create({
        name: 'Coord Sundarpur',
        email: 'coord.village2@biogas.gov.in',
        password: 'Coord@123',
        role: 'coordinator',
        village: village2._id
      });
    } else {
      coord2User.village = village2._id;
      await coord2User.save();
    }

    // Ensure Household in Village 1
    let hh1User = await User.findOne({ email: 'household@biogas.gov.in' });
    let hh1Record = await Household.findOne({ user: hh1User?._id }) || await Household.findOne({ village: village1._id });
    if (!hh1Record) {
      hh1Record = await Household.create({
        householdCode: 'HH-RAM-001',
        headOfFamily: 'Ramesh Patel',
        user: hh1User?._id,
        village: village1._id,
        familyMembersCount: 4,
        cattleCount: 3,
        location: { latitude: 25.3176, longitude: 82.9739 },
        status: 'Active'
      });
    }

    // Ensure Household in Village 2
    let hh2User = await User.findOne({ email: 'hh.village2@biogas.gov.in' });
    if (!hh2User) {
      hh2User = await User.create({
        name: 'Sunil Kumar',
        email: 'hh.village2@biogas.gov.in',
        password: 'House@123',
        role: 'household',
        village: village2._id
      });
    }
    let hh2Record = await Household.findOne({ village: village2._id, user: hh2User._id }) || await Household.findOne({ village: village2._id });
    if (!hh2Record) {
      hh2Record = await Household.create({
        householdCode: 'HH-SUN-001',
        headOfFamily: 'Sunil Kumar',
        user: hh2User._id,
        village: village2._id,
        familyMembersCount: 5,
        cattleCount: 4,
        location: { latitude: 25.3210, longitude: 82.9810 },
        status: 'Active'
      });
    }

    // Authenticate roles
    const coord1Login = await request('/auth/login', {
      method: 'POST',
      body: { email: 'coordinator@biogas.gov.in', password: 'Coord@123' }
    });
    const coord1Token = coord1Login.body.token;

    const coord2Login = await request('/auth/login', {
      method: 'POST',
      body: { email: 'coord.village2@biogas.gov.in', password: 'Coord@123' }
    });
    const coord2Token = coord2Login.body.token;

    const hh1Login = await request('/auth/login', {
      method: 'POST',
      body: { email: 'household@biogas.gov.in', password: 'House@123' }
    });
    const hh1Token = hh1Login.body.token;

    const hh2Login = await request('/auth/login', {
      method: 'POST',
      body: { email: 'hh.village2@biogas.gov.in', password: 'House@123' }
    });
    const hh2Token = hh2Login.body.token;

    // -------------------------------------------------------------------------
    // 2. AUTHENTICATION & TOKEN INTEGRITY AUDIT
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 2: Token Security & Auth Protection ---');
    
    // Missing token
    const noTokenRes = await request('/households/my-profile');
    assert(noTokenRes.status === 401, 'Request without token rejected with HTTP 401', 'Auth');

    // Malformed token
    const malformedTokenRes = await request('/households/my-profile', {
      headers: { Authorization: 'Bearer this-is-not-a-valid-jwt-token' }
    });
    assert(malformedTokenRes.status === 401, 'Request with malformed token rejected with HTTP 401', 'Auth');

    // Tampered token payload
    const parts = adminToken.split('.');
    const tamperedPayload = Buffer.from(JSON.stringify({ id: hh1User._id, role: 'admin' })).toString('base64');
    const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;
    const tamperedRes = await request('/households/my-profile', {
      headers: { Authorization: `Bearer ${tamperedToken}` }
    });
    assert(tamperedRes.status === 401, 'Request with tampered token payload rejected with HTTP 401', 'Auth');

    // Invalid login credentials
    const invalidLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'admin@biogas.gov.in', password: 'WrongPassword999' }
    });
    assert(invalidLogin.status === 401, 'Login with invalid password rejected with HTTP 401', 'Auth');

    // -------------------------------------------------------------------------
    // 3. ROLE-BASED ACCESS CONTROL (RBAC) ENFORCEMENT
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 3: RBAC Privilege Separation ---');

    // Household attempting Admin endpoints
    const hhCreateVillage = await request('/villages', {
      method: 'POST',
      headers: { Authorization: `Bearer ${hh1Token}` },
      body: { name: 'Unauthorized Village', district: 'Varanasi', state: 'Uttar Pradesh' }
    });
    assert(hhCreateVillage.status === 403, 'Household denied creating village (HTTP 403)', 'RBAC');

    const hhViewAuditLogs = await request('/users/audit-logs', {
      headers: { Authorization: `Bearer ${hh1Token}` }
    });
    assert(hhViewAuditLogs.status === 403, 'Household denied viewing audit logs (HTTP 403)', 'RBAC');

    const hhPostFinance = await request('/finance/transactions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${hh1Token}` },
      body: { village: village1._id, amountInr: 500, direction: 'Credit', transactionType: 'Fee' }
    });
    assert(hhPostFinance.status === 403, 'Household denied recording financial transactions (HTTP 403)', 'RBAC');

    // Household attempting Coordinator endpoints
    const hhCreatePlant = await request('/plants', {
      method: 'POST',
      headers: { Authorization: `Bearer ${hh1Token}` },
      body: { plantName: 'Unauthorized Plant', capacityM3: 4, villageId: village1._id }
    });
    assert(hhCreatePlant.status === 403, 'Household denied registering biogas plant (HTTP 403)', 'RBAC');

    const hhCreateBatch = await request('/digestate/batches', {
      method: 'POST',
      headers: { Authorization: `Bearer ${hh1Token}` },
      body: { plantId: new mongoose.Types.ObjectId(), volumeLiters: 1000 }
    });
    assert(hhCreateBatch.status === 403, 'Household denied creating digestate batches (HTTP 403)', 'RBAC');

    // Coordinator attempting Admin endpoints
    const coordCreateVillage = await request('/villages', {
      method: 'POST',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: { name: 'Coordinator Created Village', district: 'Varanasi', state: 'Uttar Pradesh' }
    });
    assert(coordCreateVillage.status === 403, 'Coordinator denied creating village (HTTP 403)', 'RBAC');

    const coordAuditLogs = await request('/users/audit-logs', {
      headers: { Authorization: `Bearer ${coord1Token}` }
    });
    assert(coordAuditLogs.status === 403, 'Coordinator denied viewing audit logs (HTTP 403)', 'RBAC');

    const coordReverseFinance = await request(`/finance/transactions/${new mongoose.Types.ObjectId()}/reverse`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: { reversalReason: 'Unauthorized test reversal' }
    });
    assert(coordReverseFinance.status === 403, 'Coordinator denied reversing financial transactions (HTTP 403)', 'RBAC');

    // -------------------------------------------------------------------------
    // 4. MULTI-VILLAGE ISOLATION & IDOR PROTECTION
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 4: Multi-Village Isolation & IDOR Protection ---');

    // Coordinator 1 attempting to view Village 2 households explicitly
    const coord1CrossVillageHH = await request(`/households?villageId=${village2._id}`, {
      headers: { Authorization: `Bearer ${coord1Token}` }
    });
    // In our implementation, coordinators querying outside their village receive HTTP 403
    assert(coord1CrossVillageHH.status === 403, 'Coordinator 1 querying Village 2 households returns HTTP 403', 'IDOR');

    // Coordinator 1 attempting to update Village 2 household
    const coord1UpdateHH2 = await request(`/households/${hh2Record._id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: { headOfFamily: 'Hacked Head of Family' }
    });
    assert(coord1UpdateHH2.status === 403, 'Coordinator 1 modifying Village 2 household returns HTTP 403', 'IDOR');

    // Coordinator 1 attempting to register plant in Village 2
    const coord1PlantInV2 = await request('/plants', {
      method: 'POST',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: { plantName: 'Cross Village Plant', capacityM3: 6, villageId: village2._id }
    });
    assert(coord1PlantInV2.status === 403, 'Coordinator 1 registering plant in Village 2 returns HTTP 403', 'IDOR');

    // Coordinator 1 attempting cross-village registration using 'village' parameter alias
    const coord1PlantInV2Alias = await request('/plants', {
      method: 'POST',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: { plantName: 'Cross Village Plant Alias', capacityM3: 6, village: village2._id }
    });
    assert(coord1PlantInV2Alias.status === 403, 'Coordinator 1 using "village" alias for Village 2 returns HTTP 403', 'IDOR');

    // Coordinator 1 attempting to cancel a waste collection belonging to Village 2
    const wcrV2 = await WasteCollectionRequest.create({
      requestNumber: `WCR-2026-TEST-${Date.now().toString().slice(-4)}`,
      household: hh2Record._id,
      user: hh2User._id,
      village: village2._id,
      wasteTypes: ['Cattle Dung'],
      estimatedQuantityKg: 50,
      preferredDate: new Date(),
      status: 'Submitted'
    });

    const coord1CancelWcrV2 = await request(`/waste-collection/${wcrV2._id}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: { reason: 'Unauthorized cancellation by foreign coordinator' }
    });
    assert(coord1CancelWcrV2.status === 403, 'Coordinator 1 cancelling Village 2 pickup returns HTTP 403', 'IDOR');

    // Household 1 attempting to cancel Household 2's waste pickup
    const hh1CancelWcrV2 = await request(`/waste-collection/${wcrV2._id}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${hh1Token}` },
      body: { reason: 'Unauthorized cancellation by other household' }
    });
    assert(hh1CancelWcrV2.status === 403, 'Household 1 cancelling Household 2 pickup returns HTTP 403', 'IDOR');

    // Household 1 attempting to update Household 2's profile
    const hh1UpdateHH2 = await request(`/households/${hh2Record._id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${hh1Token}` },
      body: { headOfFamily: 'Tampered Head' }
    });
    assert(hh1UpdateHH2.status === 403, 'Household 1 updating Household 2 returns HTTP 403', 'IDOR');

    // -------------------------------------------------------------------------
    // 5. MASS-ASSIGNMENT & IMMUTABILITY PROTECTION
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 5: Mass-Assignment & Parameter Tampering ---');

    // Household updating own profile attempting to modify restricted fields
    const hh1Profile = await Household.findOne({ user: hh1User._id }) || hh1Record;
    const originalHouseholdCode = hh1Profile.householdCode;
    const originalVillage = hh1Profile.village.toString();

    const massAssignRes = await request(`/households/${hh1Profile._id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${hh1Token}` },
      body: {
        headOfFamily: 'Ramesh Patel Updated',
        householdCode: 'FORGED-CODE-999',
        village: village2._id,
        status: 'Suspended'
      }
    });
    assert(massAssignRes.status === 200, 'Household update request succeeds for allowed fields', 'MassAssign');

    const freshHH1 = await Household.findById(hh1Profile._id);
    assert(freshHH1.headOfFamily === 'Ramesh Patel Updated', 'Allowed field (headOfFamily) was updated', 'MassAssign');
    assert(freshHH1.householdCode === originalHouseholdCode, 'Restricted field (householdCode) was NOT modified', 'MassAssign');
    assert(freshHH1.village.toString() === originalVillage, 'Restricted field (village) was NOT modified', 'MassAssign');
    assert(freshHH1.status !== 'Suspended', 'Restricted field (status) was NOT modified by household', 'MassAssign');

    // -------------------------------------------------------------------------
    // 6. INPUT SANITIZATION & SECURITY HEADERS
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 6: Input Sanitization & Security Headers ---');

    // Complaint with invalid category
    const invalidCatComplaint = await request('/complaints', {
      method: 'POST',
      headers: { Authorization: `Bearer ${hh1Token}` },
      body: {
        category: 'Malicious Injected Category',
        subject: 'Valid Subject',
        description: 'Valid complaint description exceeding minimum length'
      }
    });
    assert(invalidCatComplaint.status === 400, 'Complaint with invalid category rejected with HTTP 400', 'Sanitization');

    // Complaint with description too short
    const shortDescComplaint = await request('/complaints', {
      method: 'POST',
      headers: { Authorization: `Bearer ${hh1Token}` },
      body: {
        category: 'Gas Supply & Distribution',
        subject: 'Short',
        description: 'No'
      }
    });
    assert(shortDescComplaint.status === 400, 'Complaint with too short description rejected with HTTP 400', 'Sanitization');

    // Waste collection double cancellation
    const cancelOnce = await request(`/waste-collection/${wcrV2._id}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord2Token}` },
      body: { reason: 'Legitimate cancellation by Village 2 coordinator' }
    });
    assert(cancelOnce.status === 200, 'First cancellation succeeds with HTTP 200', 'StateIntegrity');

    const cancelTwice = await request(`/waste-collection/${wcrV2._id}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord2Token}` },
      body: { reason: 'Duplicate cancellation attempt' }
    });
    assert(cancelTwice.status === 400, 'Duplicate cancellation rejected with HTTP 400', 'StateIntegrity');

    // Verify security headers
    const healthRes = await request('/health');
    assert(healthRes.headers['x-content-type-options'] === 'nosniff', 'Header X-Content-Type-Options: nosniff present', 'Headers');
    assert(healthRes.status === 200, 'GET /api/health returned HTTP 200', 'Health');

    console.log('\n========================================================================');
    console.log(` PRODUCTION SECURITY AUDIT COMPLETED in ${((Date.now() - startTime) / 1000).toFixed(2)}s`);
    console.log(` Total Assertions: ${stats.total} | Passed: ${stats.passed} | Failed: ${stats.failed}`);
    console.log('========================================================================\n');

    return stats;
  } finally {
    if (serverInstance) serverInstance.close();
    await mongoose.connection.close();
  }
}

if (require.main === module) {
  runSecurityAudit()
    .then((stats) => {
      if (stats.failed > 0) process.exit(1);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Fatal error during Security Audit:', err);
      process.exit(1);
    });
}

module.exports = { runSecurityAudit };
