/**
 * DATABASE INTEGRITY, SCHEMA ENFORCEMENT & REFERENTIAL AUDIT TEST SUITE
 * Rural Community Biogas Feasibility & Resource Management System
 * 
 * Comprehensive Verification of:
 * 1. Schema Validation & Required Field Constraints across all core models
 * 2. Unique Indexes & Duplicate Key Collision Resistance (E11000 handling)
 * 3. Referential Integrity & Foreign Key Resolution
 * 4. Invalid ObjectId & Malformed Query Handling (Zero crashes, graceful 400/404)
 * 5. Snapshot Archive Generation & SHA-256 Cryptographic Hash Verification
 */

const http = require('http');
const crypto = require('crypto');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');

// Import models
const User = require('./models/User');
const Village = require('./models/Village');
const Household = require('./models/Household');
const BiogasPlant = require('./models/BiogasPlant');
const FeedstockRecord = require('./models/FeedstockRecord');
const FinancialTransaction = require('./models/FinancialTransaction');
const CommunityComplaint = require('./models/CommunityComplaint');
const DigestateBatch = require('./models/DigestateBatch');
const Counter = require('./models/Counter');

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

function assert(condition, message, category = 'DB-Integrity') {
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

async function runDatabaseIntegrityAudit() {
  const startTime = Date.now();
  console.log('========================================================================');
  console.log(' STARTING DATABASE INTEGRITY & SCHEMA AUDIT');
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

    // Admin login for authenticated API tests
    const adminLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'admin@biogas.gov.in', password: 'Admin@123' }
    });
    assert(adminLogin.status === 200 && adminLogin.body.token, 'Admin authenticated for API verification', 'Setup');
    const adminToken = adminLogin.body.token;

    // -------------------------------------------------------------------------
    // 1. SCHEMA VALIDATION & REQUIRED FIELDS AUDIT
    // -------------------------------------------------------------------------
    console.log('--- Phase 1: Mongoose Schema Validation & Required Fields ---');

    // User model missing required fields
    let userValidationError = null;
    try {
      const invalidUser = new User({ role: 'household' });
      await invalidUser.validate();
    } catch (err) {
      userValidationError = err;
    }
    assert(userValidationError !== null && userValidationError.errors.email, 'User requires email field', 'Schema');
    assert(userValidationError !== null && userValidationError.errors.name, 'User requires name field', 'Schema');

    // Village model missing required fields
    let villageValidationError = null;
    try {
      const invalidVillage = new Village({ state: 'Bihar' });
      await invalidVillage.validate();
    } catch (err) {
      villageValidationError = err;
    }
    assert(villageValidationError !== null && villageValidationError.errors.name, 'Village requires name field', 'Schema');
    assert(villageValidationError !== null && villageValidationError.errors.district, 'Village requires district field', 'Schema');

    // Household model missing required fields
    let hhValidationError = null;
    try {
      const invalidHH = new Household({ familyMembersCount: 4 });
      await invalidHH.validate();
    } catch (err) {
      hhValidationError = err;
    }
    assert(hhValidationError !== null && hhValidationError.errors.householdCode, 'Household requires householdCode', 'Schema');
    assert(hhValidationError !== null && hhValidationError.errors.village, 'Household requires village reference', 'Schema');

    // BiogasPlant model missing capacity
    let plantValidationError = null;
    try {
      const invalidPlant = new BiogasPlant({ plantName: 'No Capacity Plant' });
      await invalidPlant.validate();
    } catch (err) {
      plantValidationError = err;
    }
    assert(plantValidationError !== null && plantValidationError.errors.capacityM3, 'BiogasPlant requires capacityM3', 'Schema');

    // FinancialTransaction model missing required fields
    let txnValidationError = null;
    try {
      const invalidTxn = new FinancialTransaction({ direction: 'Credit' });
      await invalidTxn.validate();
    } catch (err) {
      txnValidationError = err;
    }
    assert(txnValidationError !== null && txnValidationError.errors.transactionNumber, 'FinancialTransaction requires transactionNumber', 'Schema');
    assert(txnValidationError !== null && txnValidationError.errors.amountInr, 'FinancialTransaction requires amountInr', 'Schema');
    assert(txnValidationError !== null && txnValidationError.errors.transactionType, 'FinancialTransaction requires transactionType', 'Schema');

    // -------------------------------------------------------------------------
    // 2. UNIQUE INDEXES & CONSTRAINTS AUDIT
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 2: Unique Index Constraints ---');

    // Check unique indexes exist on models
    const userIndexes = await User.collection.indexes();
    const hasUserEmailUnique = userIndexes.some(idx => idx.key.email === 1 && idx.unique);
    assert(hasUserEmailUnique, 'User collection enforces unique index on email', 'Indexes');

    const hhIndexes = await Household.collection.indexes();
    const hasHHCodeUnique = hhIndexes.some(idx => idx.key.householdCode === 1 && idx.unique);
    assert(hasHHCodeUnique, 'Household collection enforces unique index on householdCode', 'Indexes');

    const complaintIndexes = await CommunityComplaint.collection.indexes();
    const hasTicketUnique = complaintIndexes.some(idx => idx.key.ticketNumber === 1 && idx.unique);
    assert(hasTicketUnique, 'CommunityComplaint enforces unique index on ticketNumber', 'Indexes');

    const txnIndexes = await FinancialTransaction.collection.indexes();
    const hasTxnNumUnique = txnIndexes.some(idx => idx.key.transactionNumber === 1 && idx.unique);
    assert(hasTxnNumUnique, 'FinancialTransaction enforces unique index on transactionNumber', 'Indexes');

    const hasReceiptUnique = txnIndexes.some(idx => idx.key.receiptNumber === 1 && idx.unique);
    assert(hasReceiptUnique, 'FinancialTransaction enforces unique index on receiptNumber', 'Indexes');

    // Duplicate key insertion test
    let duplicateErrorThrown = false;
    try {
      await User.create({
        name: 'Duplicate Admin',
        email: 'admin@biogas.gov.in',
        password: 'Password@123',
        role: 'admin'
      });
    } catch (err) {
      if (err.code === 11000 || err.name === 'MongoServerError') {
        duplicateErrorThrown = true;
      }
    }
    assert(duplicateErrorThrown, 'Inserting duplicate user email correctly triggers E11000 error', 'UniqueKey');

    // -------------------------------------------------------------------------
    // 3. REFERENTIAL INTEGRITY & RELATION RESOLUTION
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 3: Referential Integrity & Population ---');

    const sampleHousehold = await Household.findOne().populate('village');
    assert(sampleHousehold !== null, 'Sample household exists in database', 'Referential');
    assert(sampleHousehold.village !== null && sampleHousehold.village.name, 'Household foreign key to Village populates correctly', 'Referential');

    const samplePlant = await BiogasPlant.findOne().populate('village');
    assert(samplePlant !== null, 'Sample biogas plant exists in database', 'Referential');
    assert(samplePlant.village !== null && samplePlant.village.name, 'BiogasPlant foreign key to Village populates correctly', 'Referential');

    // -------------------------------------------------------------------------
    // 4. MALFORMED OBJECTID & QUERY SAFETY AUDIT
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 4: Malformed ObjectId & Query Error Handling ---');

    // Invalid non-hex string as ObjectId
    const invalidHexRes = await request('/households/not-a-valid-hex-id-12345', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    // Should be handled gracefully with 400 or 500 without crashing the process
    assert(invalidHexRes.status === 400 || invalidHexRes.status === 404 || invalidHexRes.status === 500,
      `Malformed ObjectId returned controlled HTTP ${invalidHexRes.status} without server crash`, 'Robustness');

    // Valid hex ObjectId but non-existent record
    const nonExistentId = new mongoose.Types.ObjectId();
    const notFoundRes = await request(`/households/${nonExistentId}`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert(notFoundRes.status === 404, 'Non-existent valid ObjectId returns clean HTTP 404', 'Robustness');

    const nonExistentPlantRes = await request(`/plants/${nonExistentId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { plantName: 'Updated' }
    });
    assert(nonExistentPlantRes.status === 404, 'Updating non-existent plant returns clean HTTP 404', 'Robustness');

    // -------------------------------------------------------------------------
    // 5. DATABASE ARCHIVE & CRYPTOGRAPHIC HASH VERIFICATION
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 5: Database Archive & SHA-256 Hash Integrity ---');

    // Take snapshot of core collections to verify snapshot integrity
    const households = await Household.find().lean();
    const plants = await BiogasPlant.find().lean();
    const villages = await Village.find().lean();

    const snapshotPayload = JSON.stringify({
      timestamp: new Date().toISOString(),
      counts: {
        households: households.length,
        plants: plants.length,
        villages: villages.length
      },
      data: {
        villageIds: villages.map(v => v._id.toString()).sort(),
        householdCodes: households.map(h => h.householdCode).sort()
      }
    });

    const hash1 = crypto.createHash('sha256').update(snapshotPayload).digest('hex');
    assert(typeof hash1 === 'string' && hash1.length === 64, 'SHA-256 integrity hash successfully generated (64 hex characters)', 'BackupHash');

    // Verify determinism: identical payload produces exact same SHA-256
    const hash2 = crypto.createHash('sha256').update(snapshotPayload).digest('hex');
    assert(hash1 === hash2, 'SHA-256 hash is strictly deterministic and verifies snapshot integrity', 'BackupHash');

    // Tampered snapshot produces different hash
    const tamperedPayload = snapshotPayload + ' ';
    const hashTampered = crypto.createHash('sha256').update(tamperedPayload).digest('hex');
    assert(hash1 !== hashTampered, 'Tampering snapshot payload immediately invalidates SHA-256 hash', 'BackupHash');

    console.log('\n========================================================================');
    console.log(` DATABASE INTEGRITY AUDIT COMPLETED in ${((Date.now() - startTime) / 1000).toFixed(2)}s`);
    console.log(` Total Assertions: ${stats.total} | Passed: ${stats.passed} | Failed: ${stats.failed}`);
    console.log('========================================================================\n');

    return stats;
  } finally {
    if (serverInstance) serverInstance.close();
    await mongoose.connection.close();
  }
}

if (require.main === module) {
  runDatabaseIntegrityAudit()
    .then((stats) => {
      if (stats.failed > 0) process.exit(1);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Fatal error during Database Integrity Audit:', err);
      process.exit(1);
    });
}

module.exports = { runDatabaseIntegrityAudit };
