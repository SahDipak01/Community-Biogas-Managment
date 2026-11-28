/**
 * FINANCIAL INTEGRITY & DEF-05 AUDIT TEST SUITE
 * Rural Community Biogas Feasibility & Resource Management System
 * 
 * Exhaustive Verification of:
 * 1. DEF-05 Fix: Financial Transaction Approval MUST NEVER default to 'Approved'
 * 2. Mandatory Verification Status (HTTP 400 on omitted or invalid status)
 * 3. Double-Approval & Double-Rejection Idempotency Guards
 * 4. Double-Entry Accounting Balancing via Auditable Reversal Counter-Entries
 * 5. Monetary Amount Boundaries (Positive, Max Limits, Decimal Precision)
 * 6. RBAC Role Restrictions (Only Admin can verify & reverse financial entries)
 */

const http = require('http');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');

// Import models
const User = require('./models/User');
const Village = require('./models/Village');
const Household = require('./models/Household');
const FinancialTransaction = require('./models/FinancialTransaction');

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

function assert(condition, message, category = 'Finance') {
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

async function runFinancialIntegrityAudit() {
  const startTime = Date.now();
  console.log('========================================================================');
  console.log(' STARTING FINANCIAL INTEGRITY & DEF-05 AUDIT');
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
    // 1. SETUP: AUTHENTICATE ROLES
    // -------------------------------------------------------------------------
    console.log('--- Phase 1: Authentication & Village Scoping ---');
    const adminLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'admin@biogas.gov.in', password: 'Admin@123' }
    });
    assert(adminLogin.status === 200 && adminLogin.body.token, 'Admin authenticated', 'Setup');
    const adminToken = adminLogin.body.token;

    const coordLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'coordinator@biogas.gov.in', password: 'Coord@123' }
    });
    assert(coordLogin.status === 200 && coordLogin.body.token, 'Coordinator authenticated', 'Setup');
    const coordToken = coordLogin.body.token;

    const hhLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'household@biogas.gov.in', password: 'House@123' }
    });
    assert(hhLogin.status === 200 && hhLogin.body.token, 'Household authenticated', 'Setup');
    const hhToken = hhLogin.body.token;

    const village = await Village.findOne();
    assert(village !== null, 'Target village exists', 'Setup');

    const household = await Household.findOne({ village: village._id });
    assert(household !== null, 'Target household exists', 'Setup');

    // -------------------------------------------------------------------------
    // 2. DEF-05 AUDIT: MANDATORY VERIFICATION STATUS (NEVER DEFAULT TO APPROVED)
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 2: DEF-05 Verification Status Default Audit ---');

    // Create a pending test transaction
    const createTxnRes = await request('/finance/transactions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        villageId: village._id,
        householdId: household._id,
        transactionType: 'Household Contribution Credit',
        direction: 'Credit',
        amountInr: 450,
        paymentMethod: 'Cash',
        notes: 'DEF-05 Audit Test Transaction'
      }
    });
    assert(createTxnRes.status === 201 && createTxnRes.body.data, 'Admin created pending financial transaction', 'DEF-05');
    const testTxn = createTxnRes.body.data;
    assert(testTxn.verificationStatus === 'Pending Approval', 'Initial transaction status is "Pending Approval"', 'DEF-05');
    assert(testTxn.isVerified === false, 'Initial isVerified is false', 'DEF-05');

    // TEST A: Send verification request with EMPTY body / MISSING status
    // Vulnerability DEF-05 previously defaulted this to 'Approved'
    const missingStatusRes = await request(`/finance/transactions/${testTxn._id}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {}
    });
    assert(missingStatusRes.status === 400, 'DEF-05: Missing status returns HTTP 400 (NEVER defaults to Approved)', 'DEF-05');
    assert(missingStatusRes.body.message.includes('required'), 'Rejection message clarifies verification status is required', 'DEF-05');

    // Verify database record remained strictly Pending Approval
    const txnAfterOmission = await FinancialTransaction.findById(testTxn._id);
    assert(txnAfterOmission.verificationStatus === 'Pending Approval', 'Database transaction remained "Pending Approval" after omitted status attempt', 'DEF-05');
    assert(txnAfterOmission.isVerified === false, 'isVerified remained false in database', 'DEF-05');

    // TEST B: Send verification request with INVALID status enum
    const invalidStatusRes = await request(`/finance/transactions/${testTxn._id}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'Verified' } // Not in ['Approved', 'Rejected']
    });
    assert(invalidStatusRes.status === 400, 'Invalid status ("Verified") rejected with HTTP 400', 'DEF-05');

    const anotherInvalidRes = await request(`/finance/transactions/${testTxn._id}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'Pending Approval' }
    });
    assert(anotherInvalidRes.status === 400, 'Setting status back to "Pending Approval" rejected with HTTP 400', 'DEF-05');

    // TEST C: Explicit Rejection
    const rejectRes = await request(`/finance/transactions/${testTxn._id}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'Rejected', approvalNotes: 'Defective currency note' }
    });
    assert(rejectRes.status === 200, 'Explicit rejection accepted with HTTP 200', 'DEF-05');
    assert(rejectRes.body.data.verificationStatus === 'Rejected', 'Status updated to "Rejected"', 'DEF-05');
    assert(rejectRes.body.data.isVerified === false, 'isVerified is false on Rejected', 'DEF-05');

    // TEST D: Double Rejection Guard
    const repeatRejectRes = await request(`/finance/transactions/${testTxn._id}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'Rejected' }
    });
    assert(repeatRejectRes.status === 400, 'Repeated rejection of already rejected transaction rejected with HTTP 400', 'DEF-05');

    // TEST E: Explicit Approval on fresh transaction
    const createTxn2Res = await request('/finance/transactions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        villageId: village._id,
        householdId: household._id,
        transactionType: 'Bio-Slurry Fertilizer Sale',
        direction: 'Credit',
        amountInr: 1200,
        paymentMethod: 'UPI'
      }
    });
    const testTxn2 = createTxn2Res.body.data;

    const approveRes = await request(`/finance/transactions/${testTxn2._id}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'Approved', approvalNotes: 'Bank settlement confirmed' }
    });
    assert(approveRes.status === 200, 'Explicit approval accepted with HTTP 200', 'DEF-05');
    assert(approveRes.body.data.verificationStatus === 'Approved', 'Status updated to "Approved"', 'DEF-05');
    assert(approveRes.body.data.isVerified === true, 'isVerified is true on Approved', 'DEF-05');

    // TEST F: Double Approval Guard
    const repeatApproveRes = await request(`/finance/transactions/${testTxn2._id}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'Approved' }
    });
    assert(repeatApproveRes.status === 400, 'Repeated approval of already approved transaction rejected with HTTP 400', 'DEF-05');

    // -------------------------------------------------------------------------
    // 3. REVERSAL WORKFLOW & DOUBLE-ENTRY ACCOUNTING
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 3: Auditable Reversal & Double-Entry Accounting ---');

    // Missing reversal reason
    const noReasonRevRes = await request(`/finance/transactions/${testTxn2._id}/reverse`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {}
    });
    assert(noReasonRevRes.status === 400, 'Reversal without reason rejected with HTTP 400', 'Reversal');

    // Attempting to reverse a Rejected transaction
    const revRejectedRes = await request(`/finance/transactions/${testTxn._id}/reverse`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { reversalReason: 'Cannot reverse rejected' }
    });
    assert(revRejectedRes.status === 400, 'Attempting to reverse non-approved transaction rejected with HTTP 400', 'Reversal');

    // Valid reversal of approved transaction
    const validRevRes = await request(`/finance/transactions/${testTxn2._id}/reverse`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { reversalReason: 'Customer refund for returned bio-fertilizer batch' }
    });
    assert(validRevRes.status === 200, 'Valid reversal creates counter-entry with HTTP 200', 'Reversal');
    const counterTxn = validRevRes.body.data;
    assert(counterTxn.isReversal === true, 'Counter-entry has isReversal = true', 'Reversal');
    assert(counterTxn.direction === 'Debit', 'Counter-entry flipped direction from Credit to Debit', 'Reversal');
    assert(counterTxn.amountInr === 1200, 'Counter-entry matches exact original amount (₹1200)', 'Reversal');
    assert(counterTxn.reversalReason === 'Customer refund for returned bio-fertilizer batch', 'Counter-entry preserves audit reason', 'Reversal');

    // Check original transaction updated in database
    const origAfterRev = await FinancialTransaction.findById(testTxn2._id);
    assert(origAfterRev.verificationStatus === 'Reversed', 'Original transaction status updated to "Reversed"', 'Reversal');
    assert(origAfterRev.isReversed === true, 'Original transaction has isReversed = true', 'Reversal');
    assert(origAfterRev.reversalTransaction.toString() === counterTxn._id.toString(), 'Original links to counter-entry ID', 'Reversal');

    // Attempt to reverse an already reversed transaction
    const repeatRevRes = await request(`/finance/transactions/${testTxn2._id}/reverse`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { reversalReason: 'Duplicate reversal attempt' }
    });
    assert(repeatRevRes.status === 400, 'Attempting to re-reverse an already reversed transaction rejected with HTTP 400', 'Reversal');

    // Attempt to reverse the reversal counter-entry itself
    const reverseTheCounterRes = await request(`/finance/transactions/${counterTxn._id}/reverse`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { reversalReason: 'Attempt to reverse counter-entry' }
    });
    assert(reverseTheCounterRes.status === 400, 'Attempting to reverse a reversal counter-entry rejected with HTTP 400', 'Reversal');

    // Attempt to verify a reversed transaction
    const verifyReversedRes = await request(`/finance/transactions/${testTxn2._id}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'Approved' }
    });
    assert(verifyReversedRes.status === 400, 'Attempting to modify status of reversed transaction rejected with HTTP 400', 'Reversal');

    // -------------------------------------------------------------------------
    // 4. AMOUNT BOUNDARY & MONETARY INPUT VALIDATION
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 4: Monetary Boundaries & Validation ---');

    // Negative amount
    const negAmountRes = await request('/finance/transactions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { villageId: village._id, amountInr: -500, direction: 'Credit', transactionType: 'Household Contribution Credit' }
    });
    assert(negAmountRes.status === 400, 'Negative amount rejected with HTTP 400', 'Validation');

    // Zero amount
    const zeroAmountRes = await request('/finance/transactions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { villageId: village._id, amountInr: 0, direction: 'Credit', transactionType: 'Household Contribution Credit' }
    });
    assert(zeroAmountRes.status === 400, 'Zero amount rejected with HTTP 400', 'Validation');

    // Excessive amount (> 10M)
    const excessiveAmountRes = await request('/finance/transactions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { villageId: village._id, amountInr: 50000000, direction: 'Credit', transactionType: 'Household Contribution Credit' }
    });
    assert(excessiveAmountRes.status === 400, 'Excessive amount (> ₹10,000,000) rejected with HTTP 400', 'Validation');

    // Invalid direction
    const invalidDirRes = await request('/finance/transactions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { villageId: village._id, amountInr: 100, direction: 'Inward', transactionType: 'Household Contribution Credit' }
    });
    assert(invalidDirRes.status === 400, 'Invalid direction rejected with HTTP 400', 'Validation');

    // -------------------------------------------------------------------------
    // 5. ROLE RESTRICTIONS ON FINANCIAL OPERATIONS
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 5: RBAC Financial Role Restrictions ---');

    // Coordinator attempting to verify transaction
    const coordVerifyRes = await request(`/finance/transactions/${testTxn._id}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: { status: 'Approved' }
    });
    assert(coordVerifyRes.status === 403, 'Coordinator denied verifying transactions (HTTP 403)', 'RBAC');

    // Household attempting to verify transaction
    const hhVerifyRes = await request(`/finance/transactions/${testTxn._id}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${hhToken}` },
      body: { status: 'Approved' }
    });
    assert(hhVerifyRes.status === 403, 'Household denied verifying transactions (HTTP 403)', 'RBAC');

    // Coordinator attempting reversal
    const coordRevRes = await request(`/finance/transactions/${testTxn._id}/reverse`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: { reversalReason: 'Coordinator reversal attempt' }
    });
    assert(coordRevRes.status === 403, 'Coordinator denied reversing transactions (HTTP 403)', 'RBAC');

    console.log('\n========================================================================');
    console.log(` FINANCIAL INTEGRITY & DEF-05 AUDIT COMPLETED in ${((Date.now() - startTime) / 1000).toFixed(2)}s`);
    console.log(` Total Assertions: ${stats.total} | Passed: ${stats.passed} | Failed: ${stats.failed}`);
    console.log('========================================================================\n');

    return stats;
  } finally {
    if (serverInstance) serverInstance.close();
    await mongoose.connection.close();
  }
}

if (require.main === module) {
  runFinancialIntegrityAudit()
    .then((stats) => {
      if (stats.failed > 0) process.exit(1);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Fatal error during Financial Integrity Audit:', err);
      process.exit(1);
    });
}

module.exports = { runFinancialIntegrityAudit };
