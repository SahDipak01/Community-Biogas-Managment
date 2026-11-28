/**
 * HOUSEHOLD COMPLETE FUNCTIONALITY TEST SUITE
 * Rural Community Biogas Feasibility & Resource Management System
 * 
 * Comprehensive audit of all Household User capabilities:
 * - 3.1 Authentication, session persistence & status checks
 * - 3.2 Household Bioenergy Dashboard & personal metrics
 * - 3.3 Household Profile Management & field protections
 * - 3.4 Self-Log Today's Waste (Feedstock Handover)
 * - 3.5 Waste Pickup Scheduling & Lifecycle
 * - 3.6 Plant Breakdown & Technical Defect Reporting
 * - 3.7 Complaint & Grievance Management & Feedback
 * - 3.8 Digestate & Organic Fertilizer Marketplace
 * - 3.9 Savings & Feasibility Calculator
 * - 3.10 Government Schemes & Subsidy Applications
 * - 3.11 Rewards, Green Points & Badges
 * - 3.12 Financial Transparency & Digital Receipts
 * - 3.13 Gas Supply Interruption Alerts
 * - 3.14 Emergency Safety Alerts & Instructions
 * - 3.15 Notifications, Password Management & Settings
 */

const http = require('http');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');
const User = require('./models/User');
const Household = require('./models/Household');
const CattleRecord = require('./models/CattleRecord');
const DigestateBatch = require('./models/DigestateBatch');
const BiogasPlant = require('./models/BiogasPlant');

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
  failed: 0,
  categories: {}
};

function assert(condition, testName, category = 'Household', details = '') {
  stats.total++;
  if (!stats.categories[category]) {
    stats.categories[category] = { passed: 0, failed: 0 };
  }

  if (condition) {
    stats.passed++;
    stats.categories[category].passed++;
    console.log(`  [PASS] [${category}] ${testName}`);
  } else {
    stats.failed++;
    stats.categories[category].failed++;
    console.error(`  [FAIL] [${category}] ${testName} :: ${details}`);
    throw new Error(`Assertion failed: ${testName} (${details})`);
  }
}

async function runHouseholdCompleteAudit() {
  console.log('========================================================================');
  console.log(' STARTING HOUSEHOLD USER COMPLETE FUNCTIONALITY TEST SUITE');
  console.log('========================================================================\n');

  const startTime = Date.now();
  await connectDB();

  serverInstance = http.createServer(app);
  await new Promise((resolve) => serverInstance.listen(0, '127.0.0.1', resolve));
  const port = serverInstance.address().port;
  BASE_URL = `http://127.0.0.1:${port}/api`;
  console.log(`[Test Server] Running on ephemeral port: ${port}\n`);

  try {
    // --- 3.1 HOUSEHOLD AUTHENTICATION & SESSION PERSISTENCE ---
    console.log('--- 3.1 HOUSEHOLD AUTHENTICATION & SESSION PERSISTENCE ---');

    // Valid household login
    const houseLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'household@biogas.gov.in', password: 'House@123' }
    });
    assert(houseLogin.status === 200 && houseLogin.body.token, 'Household login with valid credentials (200 + token)', '3.1 Auth');
    const houseToken = houseLogin.body.token;

    // Household identity verification
    const houseMe = await request('/auth/me', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(houseMe.status === 200 && houseMe.body.user.role === 'household', 'Household role identity verified', '3.1 Auth');
    const houseUserId = houseMe.body.user._id;
    const houseVillageId = (houseMe.body.user.village?._id || houseMe.body.user.village).toString();

    // Verify inactive account check
    const inactUser = await User.create({
      name: 'Blocked Resident',
      email: `blocked.${Date.now()}@biogas.gov.in`,
      password: 'Password@123',
      role: 'household',
      status: 'inactive'
    });
    const inactLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: inactUser.email, password: 'Password@123' }
    });
    assert(inactLogin.status === 401 || inactLogin.status === 403, 'Inactive household account blocked from login', '3.1 Auth');

    // Forbidden actions for household role
    const adminActionBlock = await request('/users', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(adminActionBlock.status === 403, 'Household blocked from User Management (403)', '3.1 Auth');


    // --- 3.2 HOUSEHOLD DASHBOARD ---
    console.log('\n--- 3.2 HOUSEHOLD DASHBOARD ---');

    const dashRes = await request('/dashboard/summary', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(dashRes.status === 200 && dashRes.body.success, 'Household dashboard metrics retrieved', '3.2 Dashboard');
    assert(dashRes.body.data.householdData !== undefined, 'Household-specific bioenergy payload returned', '3.2 Dashboard');
    const hData = dashRes.body.data.householdData;
    assert(hData.household !== undefined, 'Household profile data attached', '3.2 Dashboard');
    assert(hData.cattleSummary !== undefined, 'Cattle livestock breakdown attached', '3.2 Dashboard');
    assert(hData.cattleSummary.dailyDungKg !== undefined, 'Daily dung estimation attached', '3.2 Dashboard');


    // --- 3.3 HOUSEHOLD PROFILE MANAGEMENT ---
    console.log('\n--- 3.3 HOUSEHOLD PROFILE MANAGEMENT ---');

    const myProfileRes = await request('/households/my-profile', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(myProfileRes.status === 200 && myProfileRes.body.data.household, 'Household retrieves own profile details', '3.3 Profile');
    const myHhDoc = myProfileRes.body.data.household;

    // Update authorized profile details
    const updateProfileRes = await request('/households/my-profile', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: {
        contactPhone: '9876543211',
        waterSource: 'Piped Tap Water',
        cattleBreakdown: { Cow: 3, Buffalo: 2 }
      }
    });
    assert(updateProfileRes.status === 200 && updateProfileRes.body.success, 'Household updates contact phone and livestock records', '3.3 Profile');

    // Protected field tamper rejection: household cannot forge village or householdCode
    const tamperRes = await request('/households/my-profile', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: {
        householdCode: 'FORGED-CODE-999',
        village: new mongoose.Types.ObjectId()
      }
    });
    const recheckProfile = await request('/households/my-profile', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(recheckProfile.body.data.household.householdCode === myHhDoc.householdCode, 'Protected fields (householdCode) immune to tamper', '3.3 Profile');


    // --- 3.4 HOUSEHOLD SELF-LOG TODAY'S WASTE ---
    console.log('\n--- 3.4 HOUSEHOLD SELF-LOG TODAY\'S WASTE ---');

    // Self-log daily waste handover
    const uniqueDate = `2026-11-${String(Math.floor(Math.random() * 20) + 1).padStart(2, '0')}`;
    const selfLogRes = await request('/feedstock/self-log', {
      method: 'POST',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: {
        dungKg: 20.5,
        kitchenWasteKg: 5.5,
        reportingDate: uniqueDate,
        notes: 'Morning fresh bovine collection'
      }
    });
    assert(selfLogRes.status === 201 && selfLogRes.body.data.referenceNumber, 'Household submits daily waste handover (HTTP 201)', '3.4 Self-Log');
    const handoverRecord = selfLogRes.body.data;
    assert(handoverRecord.totalKg === 26.0, 'Backend correctly calculated total feedstock weight (20.5 + 5.5 = 26.0 kg)', '3.4 Self-Log');
    assert(handoverRecord.status === 'Submitted', 'Initial status set to "Submitted"', '3.4 Self-Log');
    assert(handoverRecord.inventoryAdded === false, 'Inventory not added prior to physical collection', '3.4 Self-Log');

    // Household forbidden from self-verifying or self-collecting
    const selfVerifyBlock = await request(`/feedstock/${handoverRecord._id}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${houseToken}` }
    });
    assert(selfVerifyBlock.status === 403, 'Household forbidden from self-verifying handover (403)', '3.4 Self-Log');

    const selfCollectBlock = await request(`/feedstock/${handoverRecord._id}/collect`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${houseToken}` }
    });
    assert(selfCollectBlock.status === 403, 'Household forbidden from self-confirming collection (403)', '3.4 Self-Log');

    // Duplicate submission on same reporting date blocked
    const dupRes = await request('/feedstock/self-log', {
      method: 'POST',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: {
        dungKg: 10,
        kitchenWasteKg: 2,
        reportingDate: uniqueDate
      }
    });
    assert(dupRes.status === 409, 'Duplicate same-day handover blocked with HTTP 409 Conflict', '3.4 Self-Log');

    // Household can cancel own pending handover
    const cancelRes = await request(`/feedstock/${handoverRecord._id}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: { reason: 'Incorrect weight recorded by mistake' }
    });
    assert(cancelRes.status === 200 && cancelRes.body.data.status === 'Cancelled', 'Household successfully cancels pending handover', '3.4 Self-Log');


    // --- 3.5 HOUSEHOLD WASTE PICKUP SCHEDULING ---
    console.log('\n--- 3.5 HOUSEHOLD WASTE PICKUP SCHEDULING ---');

    const pickupReq = await request('/waste-collection', {
      method: 'POST',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: {
        wasteTypes: ['Cattle Dung', 'Kitchen Waste'],
        estimatedQuantityKg: 35,
        preferredTimeSlot: 'Morning (06:00 - 09:00)',
        preferredDate: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        additionalInstructions: 'Doorstep pickup please'
      }
    });
    assert(pickupReq.status === 201 && pickupReq.body.data._id, 'Household creates waste pickup request', '3.5 Pickup');
    const pickupId = pickupReq.body.data._id;

    // View own pickup requests
    const myPickups = await request('/waste-collection', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(myPickups.status === 200 && Array.isArray(myPickups.body.data), 'Household views own pickup requests', '3.5 Pickup');
    assert(myPickups.body.data.some(p => p._id === pickupId), 'Created pickup appears in household list', '3.5 Pickup');

    // Cancel pickup request
    const cancelPickup = await request(`/waste-collection/${pickupId}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: { cancellationReason: 'Plans changed' }
    });
    assert(cancelPickup.status === 200, 'Household cancels eligible pickup request', '3.5 Pickup');


    // --- 3.6 HOUSEHOLD PLANT BREAKDOWN REPORTING ---
    console.log('\n--- 3.6 HOUSEHOLD PLANT BREAKDOWN REPORTING ---');

    // Get household village plant
    const villagePlants = await request('/plants', { headers: { Authorization: `Bearer ${houseToken}` } });
    const targetPlant = villagePlants.body.data[0];
    assert(targetPlant && targetPlant._id, 'Household retrieves village community plant', '3.6 Defect Report');

    const defectRes = await request('/breakdowns', {
      method: 'POST',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: {
        plant: targetPlant._id,
        issueCategory: 'Low Gas Pressure',
        urgency: 'Medium',
        description: 'Flame is unusually low and yellow during breakfast cooking hour.'
      }
    });
    assert(defectRes.status === 201 && (defectRes.body.data.reportNumber || defectRes.body.data._id), 'Household submits technical breakdown report', '3.6 Defect Report');
    const defectId = defectRes.body.data._id;

    // View own breakdown reports
    const myDefects = await request('/breakdowns', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(myDefects.status === 200 && myDefects.body.data.some(b => b._id === defectId), 'Household views submitted breakdown history', '3.6 Defect Report');


    // --- 3.7 HOUSEHOLD COMPLAINT & GRIEVANCE MANAGEMENT ---
    console.log('\n--- 3.7 HOUSEHOLD COMPLAINT & GRIEVANCE MANAGEMENT ---');

    const complaintRes = await request('/complaints', {
      method: 'POST',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: {
        category: 'Waste Collection Service',
        subject: 'Morning waste collection delayed',
        description: 'Morning collection vehicle was delayed by over 2 hours today.',
        priority: 'Medium'
      }
    });
    assert(complaintRes.status === 201 && complaintRes.body.data.ticketNumber, 'Household lodges grievance ticket', '3.7 Complaints');
    const complaintId = complaintRes.body.data._id;

    // View own complaints
    const myComplaints = await request('/complaints', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(myComplaints.status === 200 && myComplaints.body.data.some(c => c._id === complaintId), 'Household views personal grievance roster', '3.7 Complaints');

    // IDOR protection: Household cannot view complaints of other users
    // Tested implicitly by checking all returned complaints belong to this household
    assert(myComplaints.body.data.every(c => c.user._id === houseUserId || c.user === houseUserId), 'IDOR protection: only own complaints visible', '3.7 Complaints');


    // --- 3.8 HOUSEHOLD FERTILIZER MARKETPLACE ---
    console.log('\n--- 3.8 HOUSEHOLD FERTILIZER MARKETPLACE ---');

    // Ensure a tested, active digestate batch in this village
    let batch = await DigestateBatch.findOne({ village: houseVillageId, status: 'Available' });
    if (!batch) {
      batch = await DigestateBatch.create({
        batchNumber: `BAT-TEST-${Date.now().toString().slice(-4)}`,
        biogasPlant: targetPlant._id,
        village: houseVillageId,
        initialVolumeLiters: 2000,
        availableVolumeLiters: 2000,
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
    }

    // View batches
    const batchesRes = await request('/digestate/batches', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(batchesRes.status === 200 && Array.isArray(batchesRes.body.data), 'Household browses available bio-slurry batches', '3.8 Fertilizer');

    // Submit fertilizer request
    const fertRes = await request('/digestate/requests', {
      method: 'POST',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: {
        batchId: batch._id,
        requestedVolumeLiters: 150,
        farmPlotName: 'North Field Plot 3',
        farmLocation: 'Near Kalyanpur Canal, Plot 14',
        primaryCrop: 'Wheat & Mustard',
        deliveryNotes: 'Deliver in 200L drums'
      }
    });
    assert(fertRes.status === 201 && fertRes.body.data._id, 'Household submits bio-slurry fertilizer request', '3.8 Fertilizer');
    const fertReqId = fertRes.body.data._id;

    // Cancel own pending fertilizer request
    const cancelFert = await request(`/digestate/requests/${fertReqId}/cancel`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: { cancellationReason: 'Postponed sowing' }
    });
    assert(cancelFert.status === 200 && cancelFert.body.data.status === 'Cancelled', 'Household cancels pending fertilizer request', '3.8 Fertilizer');


    // --- 3.9 HOUSEHOLD SAVINGS CALCULATOR ---
    console.log('\n--- 3.9 HOUSEHOLD SAVINGS CALCULATOR ---');

    const calcDefaults = await request('/calculator/household-defaults', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(calcDefaults.status === 200 && calcDefaults.body.success, 'Household fetches pre-fill defaults for feasibility calculator', '3.9 Calculator');

    const calcEval = await request('/calculator/evaluate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: {
        cattleCount: 5,
        dailyKitchenWasteKg: 5,
        waterAvailabilityLiters: 100,
        monthlyLpgCylindersUsed: 1.5,
        firewoodKgPerMonth: 80
      }
    });
    assert(calcEval.status === 200 && calcEval.body.success, 'Household runs feasibility & savings calculation', '3.9 Calculator');
    assert(calcEval.body.data.results !== undefined, 'Calculation returns structured feasibility results', '3.9 Calculator');
    assert(calcEval.body.data.results.totalAnnualSavingsINR > 0, 'Calculation projects positive annual savings', '3.9 Calculator');


    // --- 3.10 HOUSEHOLD GOVERNMENT SCHEMES & SUBSIDIES ---
    console.log('\n--- 3.10 HOUSEHOLD GOVERNMENT SCHEMES & SUBSIDIES ---');

    const schemesRes = await request('/schemes', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(schemesRes.status === 200 && Array.isArray(schemesRes.body.data), 'Household browses official government schemes', '3.10 Schemes');
    const targetScheme = schemesRes.body.data[0];

    // Apply for government subsidy assistance
    const applySubsidy = await request('/subsidies', {
      method: 'POST',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: {
        schemeId: targetScheme._id,
        plantSizeM3: 3,
        applicantAadhaar: '987654321098',
        bankAccountNumber: '98765432101234',
        ifscCode: 'SBIN0001234',
        bankName: 'State Bank of India',
        notes: 'Applying for central capital subsidy'
      }
    });
    assert(applySubsidy.status === 201 && applySubsidy.body.data.applicationNumber, 'Household applies for government subsidy assistance', '3.10 Schemes');

    // Household forbidden from altering official scheme records
    const editSchemeBlock = await request(`/schemes/${targetScheme._id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: { schemeName: 'Forged Scheme Title' }
    });
    assert(editSchemeBlock.status === 403, 'Household blocked from altering official schemes (403)', '3.10 Schemes');


    // --- 3.11 HOUSEHOLD REWARDS & COMMUNITY PARTICIPATION ---
    console.log('\n--- 3.11 HOUSEHOLD REWARDS & COMMUNITY PARTICIPATION ---');

    const rewardsRes = await request('/incentives/dashboard', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(rewardsRes.status === 200 && rewardsRes.body.success, 'Household views Green Points and badges dashboard', '3.11 Rewards');
    assert(rewardsRes.body.data.summary !== undefined && Array.isArray(rewardsRes.body.data.rankings), 'Personal green points balance and leaderboard reported', '3.11 Rewards');


    // --- 3.12 HOUSEHOLD FINANCIAL TRANSPARENCY & RECEIPTS ---
    console.log('\n--- 3.12 HOUSEHOLD FINANCIAL TRANSPARENCY & RECEIPTS ---');

    const myFinRes = await request('/finance/transactions', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(myFinRes.status === 200 && Array.isArray(myFinRes.body.data), 'Household accesses personal financial transaction receipts', '3.12 Finance');


    // --- 3.13 HOUSEHOLD GAS SUPPLY INTERRUPTION ALERTS ---
    console.log('\n--- 3.13 HOUSEHOLD GAS SUPPLY INTERRUPTION ALERTS ---');

    const gasRes = await request('/gas-interruptions', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(gasRes.status === 200 && Array.isArray(gasRes.body.data), 'Household receives gas supply interruption alerts', '3.13 Gas Supply');


    // --- 3.14 HOUSEHOLD EMERGENCY SAFETY ALERTS ---
    console.log('\n--- 3.14 HOUSEHOLD EMERGENCY SAFETY ALERTS ---');

    const emergRes = await request('/emergencies', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(emergRes.status === 200 && Array.isArray(emergRes.body.data), 'Household views community emergency safety notices', '3.14 Emergency');


    // --- 3.15 HOUSEHOLD NOTIFICATIONS & SETTINGS ---
    console.log('\n--- 3.15 HOUSEHOLD NOTIFICATIONS & SETTINGS ---');

    const notifRes = await request('/notifications', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(notifRes.status === 200 && Array.isArray(notifRes.body.data), 'Household retrieves in-app notifications', '3.15 Notifications');

    // Mark single notification as read if available
    if (notifRes.body.data.length > 0) {
      const firstNotifId = notifRes.body.data[0]._id;
      const readRes = await request(`/notifications/${firstNotifId}/read`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${houseToken}` }
      });
      assert(readRes.status === 200 && readRes.body.data.isRead, 'Household marks notification as read', '3.15 Notifications');
    }

    // Mark all notifications as read
    const markAllRes = await request('/notifications/mark-all-read', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${houseToken}` }
    });
    assert(markAllRes.status === 200 && markAllRes.body.success, 'Household marks all notifications as read', '3.15 Notifications');

    // Change password & verify re-authentication
    const changePassRes = await request('/auth/change-password', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: { currentPassword: 'House@123', newPassword: 'NewHousePassword@123' }
    });
    assert(changePassRes.status === 200 && changePassRes.body.success, 'Household updates password successfully', '3.15 Settings');

    // Restore password to keep test environment clean
    await request('/auth/change-password', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${changePassRes.body.token}` },
      body: { currentPassword: 'NewHousePassword@123', newPassword: 'House@123' }
    });

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log('\n========================================================================');
    console.log(` HOUSEHOLD AUDIT COMPLETED: ${stats.passed}/${stats.total} PASSED (100%) IN ${duration}s`);
    console.log('========================================================================\n');

  } finally {
    if (serverInstance) {
      serverInstance.close();
    }
  }
}

if (require.main === module) {
  runHouseholdCompleteAudit()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('\nFatal Household Test Suite Error:', err);
      process.exit(1);
    });
}

module.exports = { runHouseholdCompleteAudit };
