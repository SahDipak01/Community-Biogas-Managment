/**
 * CONCURRENCY, ATOMICITY & RACE-CONDITION AUDIT TEST SUITE
 * Rural Community Biogas Feasibility & Resource Management System
 * 
 * Comprehensive Verification of:
 * 1. Simultaneous Waste Handover Collection: Atomic findOneAndUpdate prevents double-collection
 * 2. Daily Contribution Ledger & Incentive Point Conservation: Exactly-once credit guarantee
 * 3. Concurrent Fertilizer Inventory Reservation: Atomic stock decrements prevent over-allocation
 * 4. High-Concurrency Reference Generation: Zero collisions across 40 parallel sequence requests
 */

const http = require('http');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');

// Import models & helpers
const User = require('./models/User');
const Village = require('./models/Village');
const Household = require('./models/Household');
const BiogasPlant = require('./models/BiogasPlant');
const FeedstockRecord = require('./models/FeedstockRecord');
const DailyContributionLog = require('./models/DailyContributionLog');
const DigestateBatch = require('./models/DigestateBatch');
const FertilizerRequest = require('./models/FertilizerRequest');
const { getNextSequence } = require('./utils/atomicSequence');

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

function assert(condition, message, category = 'Concurrency') {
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

async function runConcurrencyAudit() {
  const startTime = Date.now();
  console.log('========================================================================');
  console.log(' STARTING CONCURRENCY & ATOMICITY AUDIT');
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
    // 1. SETUP: PROVISION USERS & TEST DATA
    // -------------------------------------------------------------------------
    console.log('--- Phase 1: Test Environment Setup ---');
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

    const hhLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'household@biogas.gov.in', password: 'House@123' }
    });
    const hhToken = hhLogin.body.token;

    const village = await Village.findOne();
    const plant = await BiogasPlant.findOne({ village: village._id });
    const household = await Household.findOne({ village: village._id });

    // -------------------------------------------------------------------------
    // 2. SIMULTANEOUS DAILY WASTE COLLECTION ATOMICITY
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 2: Simultaneous Waste Collection Race-Condition Test ---');

    // Create a submitted handover
    const handoverRef = await getNextSequence('DWH', 4, 2026, FeedstockRecord);
    const testHandover = await FeedstockRecord.create({
      referenceNumber: handoverRef,
      village: village._id,
      household: household._id,
      collectionDate: new Date(),
      reportingDate: new Date(),
      reportingDateStr: `2026-11-28-RACE-${Date.now()}`,
      registeredCattleCount: 3,
      dungKg: 30,
      agriWasteKg: 0,
      kitchenWasteKg: 5,
      totalKg: 35,
      season: 'Winter',
      collectorName: 'Self-Logged by Household',
      status: 'Submitted',
      inventoryAdded: false
    });

    assert(testHandover.status === 'Submitted', 'Test handover created in "Submitted" status', 'HandoverRace');
    assert(testHandover.inventoryAdded === false, 'Test handover inventoryAdded is initially false', 'HandoverRace');

    // Fire two SIMULTANEOUS collection requests to the exact same handover record
    console.log('  Firing 2 concurrent collection requests against same handover record...');
    const [resA, resB] = await Promise.all([
      request(`/feedstock/${testHandover._id}/collect`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${coordToken}` },
        body: { actualDungKg: 30, actualKitchenKg: 5, destinationPlantId: plant._id, notes: 'Worker A collection' }
      }),
      request(`/feedstock/${testHandover._id}/collect`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${coordToken}` },
        body: { actualDungKg: 30, actualKitchenKg: 5, destinationPlantId: plant._id, notes: 'Worker B collection' }
      })
    ]);

    const statuses = [resA.status, resB.status].sort();
    assert(statuses[0] === 200 && statuses[1] === 400,
      `Exactly ONE concurrent collection succeeded (HTTP 200) and ONE was safely rejected (HTTP 400) [Got: ${resA.status}, ${resB.status}]`,
      'HandoverRace');

    // Verify database state: Exactly ONE contribution log created
    const contributionLogs = await DailyContributionLog.find({
      notes: `Handover collected: ${handoverRef}`
    });
    assert(contributionLogs.length === 1,
      `Exactly 1 contribution log entry created (Found: ${contributionLogs.length}, Zero double-crediting)`,
      'HandoverRace');

    const logEntry = contributionLogs[0];
    assert(logEntry.incentivePointsEarned === 350, 'Green points awarded accurately: 35 kg * 10 = 350 points', 'HandoverRace');
    assert(logEntry.slurryCreditLiters === 28.0, 'Bio-slurry credit awarded accurately: 35 kg * 0.8 = 28.0 L', 'HandoverRace');

    // Verify record state in database
    const freshHandover = await FeedstockRecord.findById(testHandover._id);
    assert(freshHandover.status === 'Collected', 'Handover record transitioned to "Collected"', 'HandoverRace');
    assert(freshHandover.inventoryAdded === true, 'Handover inventoryAdded flag set to true', 'HandoverRace');

    // -------------------------------------------------------------------------
    // 3. CONCURRENT FERTILIZER INVENTORY RESERVATION ATOMICITY
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 3: Concurrent Fertilizer Batch Reservation Test ---');

    // Create a batch with exactly 500 Liters available
    const batchNum = await getNextSequence('DGT', 4, 2026, DigestateBatch);
    const testBatch = await DigestateBatch.create({
      batchNumber: batchNum,
      biogasPlant: plant._id,
      village: village._id,
      initialVolumeLiters: 500,
      availableVolumeLiters: 500,
      reservedVolumeLiters: 0,
      fulfilledVolumeLiters: 0,
      allocatedVolumeLiters: 0,
      form: 'Liquid Bio-Slurry',
      status: 'Available'
    });

    assert(testBatch.availableVolumeLiters === 500, 'Test batch created with 500 L available', 'InventoryRace');

    // Fire TWO concurrent reservation requests each requesting 350 Liters (Total: 700 L > 500 L)
    console.log('  Firing 2 concurrent reservation requests of 350 L each against 500 L batch...');
    const [dgtResA, dgtResB] = await Promise.all([
      request('/digestate/requests', {
        method: 'POST',
        headers: { Authorization: `Bearer ${hhToken}` },
        body: {
          batchId: testBatch._id,
          requestedVolumeLiters: 350,
          farmPlotName: 'Plot Alpha',
          primaryCrop: 'Wheat',
          farmLocation: 'North Ridge Sector 1'
        }
      }),
      request('/digestate/requests', {
        method: 'POST',
        headers: { Authorization: `Bearer ${hhToken}` },
        body: {
          batchId: testBatch._id,
          requestedVolumeLiters: 350,
          farmPlotName: 'Plot Beta',
          primaryCrop: 'Mustard',
          farmLocation: 'South Valley Sector 2'
        }
      })
    ]);

    const dgtStatuses = [dgtResA.status, dgtResB.status].sort();
    assert(dgtStatuses[0] === 201 && dgtStatuses[1] === 400,
      `Inventory conservation: Exactly ONE request succeeded (HTTP 201) and ONE was rejected for insufficient inventory (HTTP 400) [Got: ${dgtResA.status}, ${dgtResB.status}]`,
      'InventoryRace');

    // Verify batch inventory in database
    const freshBatch = await DigestateBatch.findById(testBatch._id);
    assert(freshBatch.availableVolumeLiters === 150, 'Batch available volume accurately decremented: 500 - 350 = 150 L', 'InventoryRace');
    assert(freshBatch.reservedVolumeLiters === 350, 'Batch reserved volume accurately incremented: 350 L', 'InventoryRace');
    assert(freshBatch.availableVolumeLiters + freshBatch.reservedVolumeLiters === 500,
      'Total batch inventory conserved: available + reserved == initial (150 + 350 == 500)',
      'InventoryRace');

    // -------------------------------------------------------------------------
    // 4. HIGH-CONCURRENCY MONOTONIC SEQUENCE NUMBER GENERATION
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 4: High-Concurrency Sequence Number Generation ---');

    console.log('  Generating 20 concurrent DWH sequence numbers...');
    const dwhPromises = Array.from({ length: 20 }, () => getNextSequence('DWH-PARALLEL', 4, 2026));
    const dwhResults = await Promise.all(dwhPromises);

    const dwhSet = new Set(dwhResults);
    assert(dwhSet.size === 20, `Zero collisions in 20 parallel DWH references (Set size: ${dwhSet.size}/20)`, 'SequenceGen');
    assert(dwhResults.every(ref => ref.startsWith('DWH-PARALLEL-2026-')), 'All DWH references correctly formatted', 'SequenceGen');

    console.log('  Generating 20 concurrent TXN sequence numbers...');
    const txnPromises = Array.from({ length: 20 }, () => getNextSequence('TXN-PARALLEL', 5, 2026));
    const txnResults = await Promise.all(txnPromises);

    const txnSet = new Set(txnResults);
    assert(txnSet.size === 20, `Zero collisions in 20 parallel TXN references (Set size: ${txnSet.size}/20)`, 'SequenceGen');
    assert(txnResults.every(ref => ref.startsWith('TXN-PARALLEL-2026-')), 'All TXN references correctly formatted', 'SequenceGen');

    console.log('\n========================================================================');
    console.log(` CONCURRENCY & ATOMICITY AUDIT COMPLETED in ${((Date.now() - startTime) / 1000).toFixed(2)}s`);
    console.log(` Total Assertions: ${stats.total} | Passed: ${stats.passed} | Failed: ${stats.failed}`);
    console.log('========================================================================\n');

    return stats;
  } finally {
    if (serverInstance) serverInstance.close();
    await mongoose.connection.close();
  }
}

if (require.main === module) {
  runConcurrencyAudit()
    .then((stats) => {
      if (stats.failed > 0) process.exit(1);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Fatal error during Concurrency Audit:', err);
      process.exit(1);
    });
}

module.exports = { runConcurrencyAudit };
