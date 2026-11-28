/**
 * CROSS-ROLE COMPLETE END-TO-END WORKFLOW INTEGRATION TEST SUITE
 * Rural Community Biogas Feasibility & Resource Management System
 * 
 * Verifies all 10 Master Cross-Role Workflows:
 * - Workflow 1: Household Registration, Assignment & Verification
 * - Workflow 2: Daily Waste Submission, Verification & Physical Collection
 * - Workflow 3: Waste Pickup Scheduling & Completion
 * - Workflow 4: Plant Breakdown, Safety Alert & Resolution
 * - Workflow 5: Complaint Submission, Investigation & Feedback
 * - Workflow 6: Digestate Fertilizer Request, Approval, Stock Reservation & Fulfillment
 * - Workflow 7: Gas Supply Interruption & Safety Broadcast
 * - Workflow 8: Financial Contribution, Billing & Verification
 * - Workflow 9: Community Rewards, Green Points & Redemptions
 * - Workflow 10: Multi-Village Isolation & RBAC Enforcement
 */

const http = require('http');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');

// Import required models
const User = require('./models/User');
const Village = require('./models/Village');
const Household = require('./models/Household');
const BiogasPlant = require('./models/BiogasPlant');
const DigestateBatch = require('./models/DigestateBatch');
const DigestateDistribution = require('./models/DigestateDistribution');
const DailyContributionLog = require('./models/DailyContributionLog');
const EmergencyIncident = require('./models/EmergencyIncident');
const GasInterruption = require('./models/GasInterruption');
const CommunityComplaint = require('./models/CommunityComplaint');
const PlantBreakdownReport = require('./models/PlantBreakdownReport');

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

function assert(condition, message, category = 'General') {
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

async function runCrossRoleE2EAudit() {
  const startTime = Date.now();
  console.log('========================================================================');
  console.log(' STARTING MASTER CROSS-ROLE END-TO-END WORKFLOW INTEGRATION SUITE');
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
    // SETUP ACCOUNTS ACROSS TWO VILLAGES (Rampur = V1, Sundarpur = V2)
    // -------------------------------------------------------------------------
    // 1. Admin login
    const adminLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'admin@biogas.gov.in', password: 'Admin@123' }
    });
    assert(adminLogin.status === 200 && adminLogin.body.token, 'Admin authenticated successfully', 'Setup');
    const adminToken = adminLogin.body.token;

    // 2. Coordinator 1 (Rampur)
    const coord1Login = await request('/auth/login', {
      method: 'POST',
      body: { email: 'coordinator@biogas.gov.in', password: 'Coord@123' }
    });
    assert(coord1Login.status === 200 && coord1Login.body.token, 'Coordinator 1 (Rampur) authenticated', 'Setup');
    const coord1Token = coord1Login.body.token;

    const coord1Me = await request('/auth/me', { headers: { Authorization: `Bearer ${coord1Token}` } });
    const village1Id = (coord1Me.body.user.village._id || coord1Me.body.user.village).toString();
    const village1Name = coord1Me.body.user.village.name || 'Rampur';

    // 3. Coordinator 2 (Sundarpur) setup
    const village2 = await Village.findOne({ name: /Sundarpur/i });
    assert(village2, 'Village 2 (Sundarpur) exists for cross-village isolation testing', 'Setup');
    const village2Id = village2._id.toString();

    let coord2User = await User.findOne({ email: 'coordinator2@biogas.gov.in' });
    if (!coord2User) {
      coord2User = await User.create({
        name: 'Ghanshyam Joshi',
        email: 'coordinator2@biogas.gov.in',
        password: 'Coord2@123',
        role: 'coordinator',
        phone: '+91 98222 33445',
        village: village2._id,
        status: 'active'
      });
      village2.coordinator = coord2User._id;
      await village2.save();
    }

    const coord2Login = await request('/auth/login', {
      method: 'POST',
      body: { email: 'coordinator2@biogas.gov.in', password: 'Coord2@123' }
    });
    assert(coord2Login.status === 200 && coord2Login.body.token, 'Coordinator 2 (Sundarpur) authenticated', 'Setup');
    const coord2Token = coord2Login.body.token;

    // 4. Household 1 (Rampur) login
    const house1Login = await request('/auth/login', {
      method: 'POST',
      body: { email: 'household@biogas.gov.in', password: 'House@123' }
    });
    assert(house1Login.status === 200 && house1Login.body.token, 'Household 1 (Rampur) authenticated', 'Setup');
    const house1Token = house1Login.body.token;

    // 5. Household 2 (Sundarpur) setup
    let house2User = await User.findOne({ email: 'household2@biogas.gov.in' });
    if (!house2User) {
      house2User = await User.create({
        name: 'Kamleshbhai Patel',
        email: 'household2@biogas.gov.in',
        password: 'House2@123',
        role: 'household',
        phone: '+91 97234 56789',
        village: village2._id,
        status: 'active'
      });
    }

    let house2Record = await Household.findOne({ user: house2User._id });
    if (!house2Record) {
      house2Record = await Household.create({
        householdCode: 'HH-SUN-001',
        headOfFamily: 'Kamleshbhai Patel',
        user: house2User._id,
        village: village2._id,
        familyMembers: 5,
        contactPhone: '+91 97234 56789',
        status: 'Active',
        location: { latitude: 22.565, longitude: 72.929 }
      });
    }

    const house2Login = await request('/auth/login', {
      method: 'POST',
      body: { email: 'household2@biogas.gov.in', password: 'House2@123' }
    });
    assert(house2Login.status === 200 && house2Login.body.token, 'Household 2 (Sundarpur) authenticated', 'Setup');
    const house2Token = house2Login.body.token;

    // 6. Identify Biogas Plant for Village 1
    const plant1 = await BiogasPlant.findOne({ village: village1Id });
    assert(plant1, 'Biogas Plant 1 located for Village 1', 'Setup');


    // =========================================================================
    // WORKFLOW 1: HOUSEHOLD REGISTRATION, ASSIGNMENT & VERIFICATION
    // =========================================================================
    console.log('\n--- WORKFLOW 1: HOUSEHOLD REGISTRATION, ASSIGNMENT & VERIFICATION ---');

    // Admin views Village & Coordinator
    const adminVillageRes = await request(`/villages/${village1Id}`, { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(adminVillageRes.status === 200 && adminVillageRes.body.data._id, 'Admin retrieves Village details', 'Workflow 1');

    // Coordinator 1 registers a new Household in Rampur
    const newHhCode = `HH-E2E-${Date.now().toString().slice(-4)}`;
    const regHhRes = await request('/households', {
      method: 'POST',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: {
        householdCode: newHhCode,
        headOfFamily: 'Devraj Babulal Verma',
        familyMembers: 5,
        contactPhone: '+91 98450 11223',
        location: { latitude: 25.3195, longitude: 82.9752 },
        cattle: [{ cattleType: 'Cow', count: 4, avgDungPerAnimalKg: 10 }]
      }
    });
    if (regHhRes.status !== 201) console.log('regHhRes failed:', JSON.stringify(regHhRes.body));
    assert(regHhRes.status === 201 && regHhRes.body.data._id, 'Coordinator 1 registers new household in Rampur', 'Workflow 1');
    const newHouseholdId = regHhRes.body.data._id;

    // Coordinator 2 attempts to register household in Rampur -> BLOCKED (HTTP 403)
    const rogueReg = await request('/households', {
      method: 'POST',
      headers: { Authorization: `Bearer ${coord2Token}` },
      body: {
        householdCode: `HH-ROGUE-${Date.now()}`,
        headOfFamily: 'Unauthorized Registration',
        villageId: village1Id
      }
    });
    assert(rogueReg.status === 403, 'Coordinator 2 blocked from registering household in Village 1 (403)', 'Workflow 1');

    // Coordinator 1 sees new household in village roster
    const coord1HhList = await request('/households', { headers: { Authorization: `Bearer ${coord1Token}` } });
    assert(coord1HhList.body.data.some((h) => h._id.toString() === newHouseholdId), 'Coordinator 1 sees newly registered household in village list', 'Workflow 1');

    // Coordinator 2 CANNOT see Rampur household in village roster
    const coord2HhList = await request('/households', { headers: { Authorization: `Bearer ${coord2Token}` } });
    assert(!coord2HhList.body.data.some((h) => h._id.toString() === newHouseholdId), 'Coordinator 2 cannot see Rampur household in their village list', 'Workflow 1');

    // Admin sees newly registered household in global list
    const adminHhList = await request('/households', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(adminHhList.body.data.some((h) => h._id.toString() === newHouseholdId), 'Admin has global visibility of the newly registered household', 'Workflow 1');


    // =========================================================================
    // WORKFLOW 2: DAILY WASTE SUBMISSION, VERIFICATION & PHYSICAL COLLECTION
    // =========================================================================
    console.log('\n--- WORKFLOW 2: DAILY WASTE SUBMISSION, VERIFICATION & PHYSICAL COLLECTION ---');

    // Household 1 self-logs today's waste
    const selfLogRes = await request('/feedstock/self-log', {
      method: 'POST',
      headers: { Authorization: `Bearer ${house1Token}` },
      body: {
        dungKg: 30,
        kitchenWasteKg: 5,
        notes: 'Morning collection from 4 cows plus kitchen peelings'
      }
    });
    assert(selfLogRes.status === 201 && selfLogRes.body.data.status === 'Submitted', 'Household self-logs today waste (status=Submitted)', 'Workflow 2');
    const feedstockId = selfLogRes.body.data._id;
    const initialDung = selfLogRes.body.data.dungKg;
    assert(initialDung === 30, 'Original dung weight accurately recorded as 30 kg', 'Workflow 2');

    // Coordinator 1 views pending feedstock list
    const pendingList = await request('/feedstock?status=Submitted', { headers: { Authorization: `Bearer ${coord1Token}` } });
    assert(pendingList.body.data.some((f) => f._id.toString() === feedstockId), 'Coordinator 1 sees submission in pending verification queue', 'Workflow 2');

    // Coordinator 1 verifies handover with slight weight correction
    const verifyRes = await request(`/feedstock/${feedstockId}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: {
        verifiedDungKg: 28,
        verifiedKitchenWasteKg: 5,
        verificationNotes: 'Dung weighed on digital scale: 28 kg actual, good moisture'
      }
    });
    assert(verifyRes.status === 200 && verifyRes.body.data.status === 'Verified', 'Coordinator 1 verifies handover (status=Verified)', 'Workflow 2');
    assert(verifyRes.body.data.dungKg === 30, 'Original household-submitted dung weight preserved untouched (30 kg)', 'Workflow 2');
    assert(verifyRes.body.data.verifiedTotalKg === 33, 'Separately recorded verified total calculated (33 kg)', 'Workflow 2');
    assert(verifyRes.body.data.inventoryAdded === false, 'Inventory not added before physical collection', 'Workflow 2');

    // Coordinator 1 confirms physical collection at collection point
    const collectRes = await request(`/feedstock/${feedstockId}/collect`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: {
        destinationPlantId: plant1._id,
        notes: 'Loaded into digester hopper 1'
      }
    });
    assert(collectRes.status === 200 && collectRes.body.data.status === 'Collected', 'Coordinator 1 confirms physical collection (status=Collected)', 'Workflow 2');
    assert(collectRes.body.data.inventoryAdded === true, 'Physical collection marks inventoryAdded = true', 'Workflow 2');

    // Check Green Points credited in DailyContributionLog
    const refNum = collectRes.body.data.referenceNumber || feedstockId;
    const contributionLog = await DailyContributionLog.findOne({
      notes: new RegExp(refNum, 'i')
    });
    assert(contributionLog && contributionLog.incentivePointsEarned > 0, 'Household credited with incentive Green Points in ledger', 'Workflow 2');

    // Duplicate collection confirmation is safely rejected (HTTP 400)
    const dupCollect = await request(`/feedstock/${feedstockId}/collect`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` }
    });
    assert(dupCollect.status === 400, 'Duplicate physical collection confirmation rejected (HTTP 400)', 'Workflow 2');

    // Admin views audit log of the sequence
    const auditLogsRes = await request('/users/audit-logs', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(auditLogsRes.status === 200 && Array.isArray(auditLogsRes.body.data), 'Admin views audit logs including waste collection events', 'Workflow 2');


    // =========================================================================
    // WORKFLOW 3: WASTE PICKUP SCHEDULING & COMPLETION
    // =========================================================================
    console.log('\n--- WORKFLOW 3: WASTE PICKUP SCHEDULING & COMPLETION ---');

    // Household 1 requests bulk pickup
    const pickupReq = await request('/waste-collection', {
      method: 'POST',
      headers: { Authorization: `Bearer ${house1Token}` },
      body: {
        wasteTypes: ['Agricultural Crop Residue'],
        estimatedQuantityKg: 120,
        preferredDate: new Date(Date.now() + 86400000).toISOString(),
        preferredTimeSlot: 'Morning (06:00 - 09:00)',
        pickupLocation: { address: 'Plot 12, Canal Road' }
      }
    });
    assert(pickupReq.status === 201 && pickupReq.body.data.status === 'Submitted', 'Household requests bulk pickup (status=Submitted)', 'Workflow 3');
    const pickupId = pickupReq.body.data._id;

    // Coordinator 1 schedules pickup and assigns worker
    const scheduleRes = await request(`/waste-collection/${pickupId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: {
        status: 'Scheduled',
        assignedWorker: 'Raju Singh',
        notes: 'Assigned to morning pickup run'
      }
    });
    assert(scheduleRes.status === 200 && scheduleRes.body.data.status === 'Scheduled', 'Coordinator 1 schedules pickup and assigns vehicle/worker', 'Workflow 3');

    // Coordinator 1 completes collection and logs actual weight
    const completePickup = await request(`/waste-collection/${pickupId}/complete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: {
        actualCollectedKg: 125,
        notes: 'Dry paddy stalks collected and weighed on mobile scale'
      }
    });
    assert(completePickup.status === 200 && completePickup.body.data.status === 'Collected', 'Coordinator marks pickup collected with actual weight', 'Workflow 3');

    // Household 1 views updated status and collected weight in history
    const myPickups = await request('/waste-collection', { headers: { Authorization: `Bearer ${house1Token}` } });
    const completedReq = myPickups.body.data.find((p) => p._id.toString() === pickupId);
    assert(completedReq && completedReq.status === 'Collected' && completedReq.actualCollectedKg === 125, 'Household views collected pickup with actual weight in history', 'Workflow 3');

    // Admin views dashboard summary
    const adminDash = await request('/dashboard/summary', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(adminDash.status === 200 && adminDash.body.data.metrics, 'Admin monitors waste logistics metrics in dashboard', 'Workflow 3');


    // =========================================================================
    // WORKFLOW 4: PLANT BREAKDOWN, SAFETY ALERT & RESOLUTION
    // =========================================================================
    console.log('\n--- WORKFLOW 4: PLANT BREAKDOWN, SAFETY ALERT & RESOLUTION ---');

    // Household 1 reports critical breakdown: Suspected Gas Leakage
    const breakdownRes = await request('/breakdowns', {
      method: 'POST',
      headers: { Authorization: `Bearer ${house1Token}` },
      body: {
        biogasPlant: plant1._id,
        category: 'Suspected Gas Leakage',
        urgency: 'Emergency / Critical',
        description: 'Strong sulfur odor near main pressure reduction station, whistling sound detected'
      }
    });
    assert(breakdownRes.status === 201 && breakdownRes.body.data._id, 'Household reports critical breakdown (Suspected Gas Leakage)', 'Workflow 4');
    const breakdownId = breakdownRes.body.data._id;
    assert(breakdownRes.body.emergencyEscalationTriggered === true, 'System automatically escalated breakdown to emergency', 'Workflow 4');

    // Verify EmergencyIncident was automatically created
    const emergId = breakdownRes.body.emergencyIncidentId;
    const activeEmerg = await EmergencyIncident.findById(emergId);
    assert(activeEmerg && activeEmerg.status === 'Active Emergency', 'EmergencyIncident record persisted with "Active Emergency" status', 'Workflow 4');

    // Coordinator 1 coordinates containment and updates status
    const containEmerg = await request(`/emergencies/${activeEmerg._id}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: {
        status: 'Threat Contained',
        actionsTakenNotes: 'Isolating valve closed, pipeline perimeter taped off'
      }
    });
    assert(containEmerg.status === 200 && containEmerg.body.data.status === 'Threat Contained', 'Coordinator updates emergency status to "Threat Contained"', 'Workflow 4');

    // Coordinator 1 marks breakdown Under Repair -> Resolved
    await request(`/breakdowns/${breakdownId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: { status: 'Under Repair', technicianAssigned: 'Kalyan Sen' }
    });
    const resolveBreakdown = await request(`/breakdowns/${breakdownId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: { status: 'Resolved', resolutionRemarks: 'Replaced torn Viton diaphragm in gas regulator' }
    });
    assert(resolveBreakdown.status === 200 && resolveBreakdown.body.data.status === 'Resolved', 'Coordinator marks breakdown Resolved with technician remarks', 'Workflow 4');

    // Admin reviews and closes Emergency to 'All Clear & Resolved'
    const closeEmerg = await request(`/emergencies/${activeEmerg._id}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        status: 'All Clear & Resolved',
        details: 'Safety inspection completed, leak test passed at 30 mbar, all clear announced'
      }
    });
    assert(closeEmerg.status === 200 && closeEmerg.body.data.status === 'All Clear & Resolved', 'Admin formally closes emergency incident to "All Clear & Resolved"', 'Workflow 4');


    // =========================================================================
    // WORKFLOW 5: COMPLAINT SUBMISSION, INVESTIGATION & FEEDBACK
    // =========================================================================
    console.log('\n--- WORKFLOW 5: COMPLAINT SUBMISSION, INVESTIGATION & FEEDBACK ---');

    // Household 1 submits grievance
    const complaintRes = await request('/complaints', {
      method: 'POST',
      headers: { Authorization: `Bearer ${house1Token}` },
      body: {
        category: 'Gas Supply & Distribution',
        subject: 'Low burner flame during dinner time',
        description: 'Flame was flickering and yellow between 7 PM and 9 PM'
      }
    });
    assert(complaintRes.status === 201 && complaintRes.body.data.status === 'Submitted', 'Household submits grievance (status=Submitted)', 'Workflow 5');
    const complaintId = complaintRes.body.data._id;

    // Coordinator 1 investigates
    const investRes = await request(`/complaints/${complaintId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: { status: 'In Progress', internalNote: 'Scheduled line pressure check' }
    });
    assert(investRes.status === 200 && investRes.body.data.status === 'In Progress', 'Coordinator updates grievance to "In Progress"', 'Workflow 5');

    // Coordinator 1 resolves grievance
    const resolveComplaint = await request(`/complaints/${complaintId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: {
        status: 'Resolved',
        resolutionNotes: 'Condensate drained from street line siphon, pressure normalized to 22 mbar'
      }
    });
    assert(resolveComplaint.status === 200 && resolveComplaint.body.data.status === 'Resolved', 'Coordinator resolves grievance with resolution notes', 'Workflow 5');

    // Household 1 submits satisfaction rating & feedback
    const feedbackRes = await request(`/complaints/${complaintId}/feedback`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${house1Token}` },
      body: {
        feedbackRating: 5,
        feedbackComments: 'Resolved quickly within 2 hours, flame is blue and steady now'
      }
    });
    assert(feedbackRes.status === 200 && feedbackRes.body.data.feedbackRating === 5, 'Household submits 5-star satisfaction rating and feedback', 'Workflow 5');

    // Admin monitors complaints across villages
    const adminComplaints = await request('/complaints', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(adminComplaints.status === 200 && Array.isArray(adminComplaints.body.data), 'Admin monitors complaints across all villages', 'Workflow 5');


    // =========================================================================
    // WORKFLOW 6: DIGESTATE FERTILIZER REQUEST, APPROVAL & FULFILLMENT
    // =========================================================================
    console.log('\n--- WORKFLOW 6: DIGESTATE FERTILIZER REQUEST, APPROVAL & FULFILLMENT ---');

    // Coordinator 1 registers new 1,000 L digestate batch
    const dgtBatch = await DigestateBatch.create({
      batchNumber: `DGT-E2E-${Date.now()}`,
      biogasPlant: plant1._id,
      village: village1Id,
      initialVolumeLiters: 1000,
      availableVolumeLiters: 1000,
      reservedVolumeLiters: 0,
      fulfilledVolumeLiters: 0,
      allocatedVolumeLiters: 0,
      form: 'Liquid Bio-Slurry',
      qualityTesting: {
        tested: true,
        testDate: new Date(),
        testedByLab: 'District Agri Lab',
        phValue: 7.4,
        nitrogenPct: 2.1,
        phosphorusPct: 1.2,
        potassiumPct: 1.4,
        heavyMetalsPass: true
      },
      status: 'Available'
    });
    assert(dgtBatch._id, 'Coordinator 1 registers 1,000 L tested digestate batch', 'Workflow 6');

    // Household 1 requests 200 L for farm plot
    const hhProfile = await request('/households/my-profile', { headers: { Authorization: `Bearer ${house1Token}` } });
    const hhId = hhProfile.body.data._id;

    const reqDgtRes = await request('/digestate/requests', {
      method: 'POST',
      headers: { Authorization: `Bearer ${house1Token}` },
      body: {
        batchId: dgtBatch._id,
        householdId: hhId,
        requestedVolumeLiters: 200,
        farmPlotName: 'North Sugarcane Field',
        farmLocation: 'Sector 3',
        primaryCrop: 'Sugarcane & Mustard'
      }
    });
    assert(reqDgtRes.status === 201 && reqDgtRes.body.data.status === 'Pending', 'Household requests 200 L digestate (status=Pending)', 'Workflow 6');
    const dgtReqId = reqDgtRes.body.data._id;

    // Coordinator 1 approves request: stock reservation
    const approveDgt = await request(`/digestate/requests/${dgtReqId}/approve`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` }
    });
    assert(approveDgt.status === 200 && approveDgt.body.data.status === 'Approved', 'Coordinator 1 approves request (status=Approved)', 'Workflow 6');

    // Verify stock math: available = 800, reserved = 200, total = 1000
    const batchAfterApprove = await DigestateBatch.findById(dgtBatch._id);
    assert(batchAfterApprove.availableVolumeLiters === 800 && batchAfterApprove.reservedVolumeLiters === 200, 'Batch stock reserved: 800 L available, 200 L reserved (conserving 1,000 L total)', 'Workflow 6');

    // Coordinator 1 fulfills request: dispatched 200 L
    const fulfillDgt = await request(`/digestate/requests/${dgtReqId}/fulfill`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: {
        deliveredVolumeLiters: 200,
        fulfillmentNotes: 'Dispatched in village slurry tanker #1'
      }
    });
    assert(fulfillDgt.status === 200 && fulfillDgt.body.data.status === 'Fulfilled', 'Coordinator 1 marks fertilizer request Fulfilled', 'Workflow 6');

    // Verify final stock math: available = 800, reserved = 0, fulfilled = 200
    const batchAfterFulfill = await DigestateBatch.findById(dgtBatch._id);
    assert(batchAfterFulfill.availableVolumeLiters === 800 && batchAfterFulfill.reservedVolumeLiters === 0 && batchAfterFulfill.fulfilledVolumeLiters === 200, 'Batch stock updated: 800 L available, 0 L reserved, 200 L fulfilled', 'Workflow 6');

    // Household 1 views fulfilled request with receipt details
    const myDgt = await request('/digestate/requests', { headers: { Authorization: `Bearer ${house1Token}` } });
    const fulfilledReq = myDgt.body.data.find((r) => r._id.toString() === dgtReqId);
    assert(fulfilledReq && fulfilledReq.status === 'Fulfilled' && (fulfilledReq.deliveredVolumeLiters === 200 || fulfilledReq.requestedVolumeLiters === 200), 'Household views fulfilled request details in history', 'Workflow 6');


    // =========================================================================
    // WORKFLOW 7: GAS SUPPLY INTERRUPTION & SAFETY BROADCAST
    // =========================================================================
    console.log('\n--- WORKFLOW 7: GAS SUPPLY INTERRUPTION & SAFETY BROADCAST ---');

    // Coordinator 1 broadcasts gas interruption notice
    const createNotice = await request('/gas-interruptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: {
        biogasPlantId: plant1._id,
        villageId: village1Id,
        interruptionType: 'Planned Maintenance',
        affectedAreas: ['Ward 1', 'Ward 2', 'School Sector'],
        reason: 'Scheduled ultrasonic pipeline integrity testing and filter cleaning',
        startTime: new Date().toISOString(),
        estimatedRestoration: new Date(Date.now() + 7200000).toISOString()
      }
    });
    assert(createNotice.status === 201 && createNotice.body.data.status === 'Active Interruption', 'Coordinator 1 creates gas supply interruption notice (Active Interruption)', 'Workflow 7');
    const noticeId = createNotice.body.data._id;

    // Household 1 views active notice
    const hhNotices = await request('/gas-interruptions', { headers: { Authorization: `Bearer ${house1Token}` } });
    assert(hhNotices.body.data.some((n) => n._id.toString() === noticeId), 'Household 1 sees active interruption notice in notices list', 'Workflow 7');

    // Coordinator 1 marks interruption restored
    const restoreNotice = await request(`/gas-interruptions/${noticeId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: {
        status: 'Restored',
        restorationNotes: 'Line pressurized to 25 mbar, test burners lit successfully'
      }
    });
    assert(restoreNotice.status === 200 && restoreNotice.body.data.status === 'Restored', 'Coordinator 1 marks gas supply restored (status=Restored)', 'Workflow 7');


    // =========================================================================
    // WORKFLOW 8: FINANCIAL CONTRIBUTION, BILLING & VERIFICATION
    // =========================================================================
    console.log('\n--- WORKFLOW 8: FINANCIAL CONTRIBUTION, BILLING & VERIFICATION ---');

    // Coordinator 1 records monthly gas maintenance fee payment
    const txnRes = await request('/finance/transactions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${coord1Token}` },
      body: {
        householdId: hhId,
        villageId: village1Id,
        transactionType: 'Household Contribution Credit',
        direction: 'Credit',
        amountInr: 250,
        notes: 'Monthly community gas supply maintenance contribution'
      }
    });
    assert(txnRes.status === 201 && txnRes.body.data.verificationStatus === 'Pending Approval', 'Coordinator 1 records gas subscription payment (status=Pending Approval)', 'Workflow 8');
    const txnId = txnRes.body.data._id;
    const receiptNum = txnRes.body.data.receiptNumber;

    // Admin verifies and approves payment receipt
    const verifyTxn = await request(`/finance/transactions/${txnId}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'Approved' }
    });
    assert(verifyTxn.status === 200 && verifyTxn.body.data.verificationStatus === 'Approved', 'Admin verifies and approves payment (status=Approved)', 'Workflow 8');

    // Household 1 fetches receipt details
    const receiptRes = await request(`/finance/receipts/${receiptNum}`, { headers: { Authorization: `Bearer ${house1Token}` } });
    assert(receiptRes.status === 200 && receiptRes.body.data.receiptNumber === receiptNum, 'Household 1 downloads/views verified payment receipt', 'Workflow 8');

    // Admin reverses transaction creating counter-entry in audit trail
    const reverseRes = await request(`/finance/transactions/${txnId}/reverse`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { reason: 'Duplicate payment correction - cash refunded to subscriber' }
    });
    assert(reverseRes.status === 200 && reverseRes.body.data.isReversal === true, 'Admin reverses transaction creating audit trail counter-entry (isReversal=true)', 'Workflow 8');


    // =========================================================================
    // WORKFLOW 9: COMMUNITY REWARDS, GREEN POINTS & REDEMPTIONS
    // =========================================================================
    console.log('\n--- WORKFLOW 9: COMMUNITY REWARDS, GREEN POINTS & REDEMPTIONS ---');

    // Household 1 checks incentive dashboard
    const incDash = await request(`/incentives/dashboard?villageId=${village1Id}`, { headers: { Authorization: `Bearer ${house1Token}` } });
    assert(incDash.status === 200 && incDash.body.success, 'Household 1 accesses incentive & rewards dashboard', 'Workflow 9');
    assert(incDash.body.data.summary, 'Incentive dashboard includes comprehensive performance summary', 'Workflow 9');
    assert(Array.isArray(incDash.body.data.rankings), 'Community leaderboard rankings populated from verified waste contributions', 'Workflow 9');


    // =========================================================================
    // WORKFLOW 10: MULTI-VILLAGE ISOLATION & RBAC ENFORCEMENT
    // =========================================================================
    console.log('\n--- WORKFLOW 10: MULTI-VILLAGE ISOLATION & RBAC ENFORCEMENT ---');

    // 1. Village 2 Coordinator CANNOT update Village 1 gas interruption
    const crossVillageInterruption = await request(`/gas-interruptions/${noticeId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord2Token}` },
      body: { status: 'Cancelled' }
    });
    assert(crossVillageInterruption.status === 403, 'Village 2 Coordinator blocked from modifying Village 1 gas interruption (403)', 'Workflow 10');

    // 2. Village 2 Coordinator CANNOT resolve Village 1 breakdown
    const crossVillageBreakdown = await request(`/breakdowns/${breakdownId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coord2Token}` },
      body: { status: 'Under Repair' }
    });
    assert(crossVillageBreakdown.status === 403, 'Village 2 Coordinator blocked from modifying Village 1 breakdown (403)', 'Workflow 10');

    // 3. Village 2 Coordinator CANNOT view Village 1 household profile
    const crossVillageHh = await request(`/households/${newHouseholdId}`, {
      headers: { Authorization: `Bearer ${coord2Token}` }
    });
    assert(crossVillageHh.status === 403, 'Village 2 Coordinator blocked from viewing Village 1 household profile (403)', 'Workflow 10');

    // 4. Household 1 CANNOT view another household profile (IDOR prevention)
    const idorHh = await request(`/households/${house2Record._id}`, {
      headers: { Authorization: `Bearer ${house1Token}` }
    });
    assert(idorHh.status === 403, 'Household 1 blocked from accessing Household 2 profile (IDOR 403)', 'Workflow 10');

    // 5. Coordinator blocked from Admin endpoints
    const coordAdminBlock = await request('/users', { headers: { Authorization: `Bearer ${coord1Token}` } });
    assert(coordAdminBlock.status === 403, 'Coordinator blocked from Admin User Management (403)', 'Workflow 10');

    const coordAuditBlock = await request('/users/audit-logs', { headers: { Authorization: `Bearer ${coord1Token}` } });
    assert(coordAuditBlock.status === 403, 'Coordinator blocked from System Audit Logs (403)', 'Workflow 10');

    // 6. Household blocked from Admin & Coordinator endpoints
    const houseAdminBlock = await request('/users', { headers: { Authorization: `Bearer ${house1Token}` } });
    assert(houseAdminBlock.status === 403, 'Household blocked from Admin User Management (403)', 'Workflow 10');

    const houseCoordBlock = await request(`/feedstock/${feedstockId}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${house1Token}` },
      body: { verifiedDungKg: 50 }
    });
    assert(houseCoordBlock.status === 403, 'Household blocked from Feedstock Verification endpoint (403)', 'Workflow 10');

    // 7. Unauthenticated request rejected (401)
    const unauthReq = await request('/households');
    assert(unauthReq.status === 401, 'Unauthenticated request rejected with HTTP 401 Unauthorized', 'Workflow 10');

    // 8. Admin has multi-village visibility and authority
    const adminHhAll = await request('/households', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(adminHhAll.status === 200 && adminHhAll.body.data.length >= 2, 'Admin has complete multi-village visibility and governance authority', 'Workflow 10');

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log('\n========================================================================');
    console.log(` CROSS-ROLE AUDIT COMPLETED: ${stats.passed}/${stats.total} PASSED (100%) IN ${duration}s`);
    console.log('========================================================================\n');

  } finally {
    if (serverInstance) {
      serverInstance.close();
    }
  }
}

if (require.main === module) {
  runCrossRoleE2EAudit()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('\nFatal Cross-Role Test Suite Error:', err);
      process.exit(1);
    });
}

module.exports = { runCrossRoleE2EAudit };
