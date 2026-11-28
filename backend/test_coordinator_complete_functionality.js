/**
 * VILLAGE COORDINATOR COMPLETE FUNCTIONALITY TEST SUITE
 * Rural Community Biogas Feasibility & Resource Management System
 * 
 * Comprehensive audit of all Village Coordinator capabilities:
 * - 4.1 Authentication, session scoping & access control
 * - 4.2 Coordinator Operations Dashboard & Village KPIs
 * - 4.3 Household Management & Village Boundary Scoping
 * - 4.4 Daily Waste Handover Verification & Collection Confirmation
 * - 4.5 Waste Collection Scheduling & Operational Pickup Routing
 * - 4.6 Biogas Plant Operations & Monitoring Supervision
 * - 4.7 Technical Defect & Breakdown Resolution Management
 * - 4.8 Community Grievance Investigation & Resolution
 * - 4.9 Digestate Batch Registration & Distribution Lifecycle
 * - 4.10 Emergency Containment & First Responder Coordination
 * - 4.11 Government Scheme Verification & Community Participation
 * - 4.12 Coordinator Notifications & Village Performance Reports
 */

const http = require('http');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');
const User = require('./models/User');
const Household = require('./models/Household');
const CattleRecord = require('./models/CattleRecord');
const BiogasPlant = require('./models/BiogasPlant');
const FeedstockRecord = require('./models/FeedstockRecord');
const WasteCollectionRequest = require('./models/WasteCollectionRequest');
const PlantBreakdownReport = require('./models/PlantBreakdownReport');
const CommunityComplaint = require('./models/CommunityComplaint');
const DigestateBatch = require('./models/DigestateBatch');
const EmergencyIncident = require('./models/EmergencyIncident');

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

function assert(condition, testName, category = 'Coordinator', details = '') {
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

async function runCoordinatorCompleteAudit() {
  console.log('========================================================================');
  console.log(' STARTING VILLAGE COORDINATOR COMPLETE FUNCTIONALITY TEST SUITE');
  console.log('========================================================================\n');

  const startTime = Date.now();
  await connectDB();

  serverInstance = http.createServer(app);
  await new Promise((resolve) => serverInstance.listen(0, '127.0.0.1', resolve));
  const port = serverInstance.address().port;
  BASE_URL = `http://127.0.0.1:${port}/api`;
  console.log(`[Test Server] Running on ephemeral port: ${port}\n`);

  try {
    // --- 4.1 COORDINATOR AUTHENTICATION & ACCESS SCOPING ---
    console.log('--- 4.1 COORDINATOR AUTHENTICATION & ACCESS SCOPING ---');

    const coordLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'coordinator@biogas.gov.in', password: 'Coord@123' }
    });
    assert(coordLogin.status === 200 && coordLogin.body.token, 'Coordinator login with valid credentials (200 + token)', '4.1 Auth');
    const coordToken = coordLogin.body.token;

    const coordMe = await request('/auth/me', { headers: { Authorization: `Bearer ${coordToken}` } });
    assert(coordMe.status === 200 && coordMe.body.user.role === 'coordinator', 'Coordinator role identity verified', '4.1 Auth');
    const coordVillageId = (coordMe.body.user.village?._id || coordMe.body.user.village).toString();
    assert(coordVillageId, 'Coordinator profile has assigned Gram Panchayat village', '4.1 Auth');

    // Coordinator denied administrative endpoints
    const adminBlock = await request('/users', { headers: { Authorization: `Bearer ${coordToken}` } });
    assert(adminBlock.status === 403, 'Coordinator blocked from Admin User Management (403)', '4.1 Auth');

    const auditBlock = await request('/users/audit-logs', { headers: { Authorization: `Bearer ${coordToken}` } });
    assert(auditBlock.status === 403, 'Coordinator blocked from System Audit Logs (403)', '4.1 Auth');


    // --- 4.2 COORDINATOR OPERATIONS DASHBOARD ---
    console.log('\n--- 4.2 COORDINATOR OPERATIONS DASHBOARD ---');

    const dashRes = await request('/dashboard/summary', { headers: { Authorization: `Bearer ${coordToken}` } });
    assert(dashRes.status === 200 && dashRes.body.success, 'Coordinator dashboard retrieved', '4.2 Dashboard');
    assert(dashRes.body.data.coordinatorData !== undefined, 'Coordinator-specific operational payload returned', '4.2 Dashboard');
    const cData = dashRes.body.data.coordinatorData;
    assert(cData.householdsTotal !== undefined, 'Total village households reported', '4.2 Dashboard');
    assert(cData.todayIntake !== undefined, 'Today feedstock collection totals reported', '4.2 Dashboard');
    assert(Array.isArray(cData.householdRoster), 'Village household compliance roster attached', '4.2 Dashboard');

    // Coordinator blocked from cross-village dashboard query
    const foreignVillage = await Household.findOne({ village: { $ne: coordVillageId } });
    if (foreignVillage) {
      const crossDash = await request(`/dashboard/summary?villageId=${foreignVillage.village}`, {
        headers: { Authorization: `Bearer ${coordToken}` }
      });
      assert(crossDash.status === 403, 'Coordinator blocked from querying other village dashboard (403)', '4.2 Dashboard');
    }


    // --- 4.3 COORDINATOR HOUSEHOLD MANAGEMENT ---
    console.log('\n--- 4.3 COORDINATOR HOUSEHOLD MANAGEMENT ---');

    const hhRes = await request('/households', { headers: { Authorization: `Bearer ${coordToken}` } });
    assert(hhRes.status === 200 && Array.isArray(hhRes.body.data), 'Coordinator lists assigned village households', '4.3 Households');
    assert(hhRes.body.data.every(h => (h.village?._id || h.village).toString() === coordVillageId), 'All returned households strictly scoped to assigned village', '4.3 Households');

    const villageHousehold = hhRes.body.data[0];
    assert(villageHousehold && villageHousehold._id, 'Assigned village household found for testing', '4.3 Households');

    // Coordinator views household profile
    const hhDetail = await request(`/households/${villageHousehold._id}`, { headers: { Authorization: `Bearer ${coordToken}` } });
    assert(hhDetail.status === 200 && hhDetail.body.data.headOfFamily, 'Coordinator views household detailed profile', '4.3 Households');

    // Coordinator denied viewing household in another village
    if (foreignVillage) {
      const foreignHhDetail = await request(`/households/${foreignVillage._id}`, {
        headers: { Authorization: `Bearer ${coordToken}` }
      });
      assert(foreignHhDetail.status === 403, 'Coordinator blocked from viewing foreign village household (403)', '4.3 Households');
    }


    // --- 4.4 COORDINATOR DAILY WASTE VERIFICATION & COLLECTION ---
    console.log('\n--- 4.4 COORDINATOR DAILY WASTE VERIFICATION & COLLECTION ---');

    // Create a submitted handover for verification
    const testHandover = await FeedstockRecord.create({
      referenceNumber: `DWH-TEST-${Date.now()}`,
      village: coordVillageId,
      household: villageHousehold._id,
      collectionDate: new Date(),
      reportingDate: new Date(),
      reportingDateStr: new Date().toISOString().split('T')[0],
      dungKg: 25.0,
      kitchenWasteKg: 5.0,
      totalKg: 30.0,
      status: 'Submitted',
      inventoryAdded: false,
      collectorName: 'Self-Logged by Household'
    });

    // Coordinator rejects without reason -> 400
    const badReject = await request(`/feedstock/${testHandover._id}/reject`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {}
    });
    assert(badReject.status === 400, 'Coordinator rejection requires a mandatory reason (HTTP 400)', '4.4 Waste Verification');

    // Coordinator verifies handover with separate verified weights
    const verifyRes = await request(`/feedstock/${testHandover._id}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        verifiedDungKg: 24.0,
        verifiedKitchenKg: 4.5,
        coordinatorRemarks: 'Verified on doorstep scale'
      }
    });
    assert(verifyRes.status === 200 && verifyRes.body.data.status === 'Verified', 'Coordinator verifies handover (status=Verified)', '4.4 Waste Verification');
    assert(verifyRes.body.data.dungKg === 25.0, 'Original household-submitted dung quantity preserved untouched (25 kg)', '4.4 Waste Verification');
    assert(verifyRes.body.data.verifiedTotalKg === 28.5, 'Separately recorded verified total calculated (28.5 kg)', '4.4 Waste Verification');
    assert(verifyRes.body.data.inventoryAdded === false, 'Verification does not add inventory before collection', '4.4 Waste Verification');

    // Coordinator confirms physical collection
    const collectRes = await request(`/feedstock/${testHandover._id}/collect`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        collectedDungKg: 24.0,
        collectedKitchenKg: 4.5,
        collectorName: 'Ramu Field Assistant'
      }
    });
    assert(collectRes.status === 200 && collectRes.body.data.status === 'Collected', 'Coordinator confirms physical collection (status=Collected)', '4.4 Waste Verification');
    assert(collectRes.body.data.inventoryAdded === true, 'Physical collection marks inventoryAdded=true', '4.4 Waste Verification');

    // Duplicate collection blocked
    const dupCollect = await request(`/feedstock/${testHandover._id}/collect`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coordToken}` }
    });
    assert(dupCollect.status === 400, 'Duplicate collection confirmation rejected (HTTP 400)', '4.4 Waste Verification');


    // --- 4.5 COORDINATOR WASTE COLLECTION SCHEDULING ---
    console.log('\n--- 4.5 COORDINATOR WASTE COLLECTION SCHEDULING ---');

    const newPickup = await WasteCollectionRequest.create({
      requestNumber: `WCR-COORD-${Date.now()}`,
      household: villageHousehold._id,
      user: villageHousehold.user || coordMe.body.user._id,
      village: coordVillageId,
      wasteTypes: ['Cattle Dung'],
      estimatedQuantityKg: 40,
      preferredDate: new Date(),
      status: 'Submitted'
    });

    // Coordinator schedules pickup
    const scheduleRes = await request(`/waste-collection/${newPickup._id}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        status: 'Scheduled',
        assignedWorker: { name: 'Sunil Driver', phone: '9876543212' },
        scheduledDate: new Date().toISOString()
      }
    });
    assert(scheduleRes.status === 200 && scheduleRes.body.data.status === 'Scheduled', 'Coordinator schedules pickup and assigns worker', '4.5 Pickup Schedule');

    // Coordinator completes collection
    const completePickup = await request(`/waste-collection/${newPickup._id}/complete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: { actualCollectedKg: 42, notes: 'Collected directly into trailer' }
    });
    assert(completePickup.status === 200 && completePickup.body.data.status === 'Collected', 'Coordinator marks pickup complete and logs actual weight', '4.5 Pickup Schedule');


    // --- 4.6 COORDINATOR BIOGAS PLANT MANAGEMENT ---
    console.log('\n--- 4.6 COORDINATOR BIOGAS PLANT MANAGEMENT ---');

    const plantsRes = await request('/plants', { headers: { Authorization: `Bearer ${coordToken}` } });
    assert(plantsRes.status === 200 && Array.isArray(plantsRes.body.data), 'Coordinator lists assigned village plants', '4.6 Plant Ops');
    assert(plantsRes.body.data.every(p => (p.village?._id || p.village).toString() === coordVillageId), 'All plants strictly scoped to assigned village', '4.6 Plant Ops');
    const villagePlant = plantsRes.body.data[0];

    // Record daily telemetry monitoring
    const teleRes = await request('/monitoring', {
      method: 'POST',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        plantId: villagePlant._id,
        date: new Date().toISOString(),
        feedstockInputKg: 80,
        waterAddedLiters: 80,
        gasProducedM3: 3.2,
        temperatureC: 32,
        phLevel: 7.3,
        pressureKPa: 2.5,
        slurryProducedLiters: 150,
        notes: 'Optimal kinetic output observed'
      }
    });
    assert(teleRes.status === 201 && teleRes.body.data._id, 'Coordinator records daily plant telemetry readings', '4.6 Plant Ops');


    // --- 4.7 COORDINATOR PLANT BREAKDOWN RESOLUTION ---
    console.log('\n--- 4.7 COORDINATOR PLANT BREAKDOWN RESOLUTION ---');

    const testBreakdown = await PlantBreakdownReport.create({
      reportNumber: `BRK-COORD-${Date.now()}`,
      biogasPlant: villagePlant._id,
      village: coordVillageId,
      reportedBy: coordMe.body.user._id,
      reporterRole: 'coordinator',
      issueCategory: 'Pipeline Blockage',
      urgency: 'Medium',
      description: 'Minor condensate blockage in East supply branch',
      status: 'Reported'
    });

    // Coordinator updates status to In Progress
    const updateDefect = await request(`/breakdowns/${testBreakdown._id}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        status: 'Under Repair',
        technicianAssigned: 'Kalyan Technician',
        coordinatorNotes: 'Flushing condensate trap'
      }
    });
    assert(updateDefect.status === 200 && updateDefect.body.data.status === 'Under Repair', 'Coordinator assigns technician and marks defect Under Repair', '4.7 Breakdown Ops');

    // Coordinator resolves breakdown
    const resolveDefect = await request(`/breakdowns/${testBreakdown._id}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        status: 'Resolved',
        resolutionRemarks: 'Trap flushed, normal gas pressure restored'
      }
    });
    assert(resolveDefect.status === 200 && resolveDefect.body.data.status === 'Resolved', 'Coordinator marks breakdown Resolved with remarks', '4.7 Breakdown Ops');


    // --- 4.8 COORDINATOR COMPLAINT MANAGEMENT ---
    console.log('\n--- 4.8 COORDINATOR COMPLAINT MANAGEMENT ---');

    const testComplaint = await CommunityComplaint.create({
      ticketNumber: `CMP-COORD-${Date.now()}`,
      household: villageHousehold._id,
      user: villageHousehold.user || coordMe.body.user._id,
      village: coordVillageId,
      category: 'Gas Supply & Distribution',
      subject: 'Low evening burner pressure',
      description: 'Pressure dropped during evening meal preparation',
      status: 'Submitted'
    });

    // Coordinator investigates and resolves complaint
    const resolveComplaint = await request(`/complaints/${testComplaint._id}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        status: 'Resolved',
        resolutionNotes: 'Inspected regulator at household meter, adjusted pressure setting to 20 mbar'
      }
    });
    assert(resolveComplaint.status === 200 && resolveComplaint.body.data.status === 'Resolved', 'Coordinator investigates and resolves grievance with resolution notes', '4.8 Complaints');


    // --- 4.9 COORDINATOR DIGESTATE & FERTILIZER MANAGEMENT ---
    console.log('\n--- 4.9 COORDINATOR DIGESTATE & FERTILIZER MANAGEMENT ---');

    // Register batch
    const newBatch = await DigestateBatch.create({
      batchNumber: `DGT-COORD-${Date.now()}`,
      biogasPlant: villagePlant._id,
      village: coordVillageId,
      initialVolumeLiters: 1500,
      availableVolumeLiters: 1500,
      reservedVolumeLiters: 0,
      fulfilledVolumeLiters: 0,
      allocatedVolumeLiters: 0,
      form: 'Liquid Bio-Slurry',
      qualityTesting: {
        tested: true,
        testDate: new Date(),
        testedByLab: 'Govt Agronomy Lab',
        phValue: 7.5,
        nitrogenPct: 2.0,
        phosphorusPct: 1.1,
        potassiumPct: 1.3,
        heavyMetalsPass: true
      },
      status: 'Available'
    });
    assert(newBatch._id, 'Coordinator registers 1500 L tested bio-slurry batch', '4.9 Digestate Ops');

    // Request fertilizer
    const fertReqRes = await request('/digestate/requests', {
      method: 'POST',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        batchId: newBatch._id,
        householdId: villageHousehold._id,
        requestedVolumeLiters: 200,
        farmPlotName: 'Plot 7',
        farmLocation: 'Near Primary School',
        primaryCrop: 'Vegetables & Legumes'
      }
    });
    assert(fertReqRes.status === 201 && fertReqRes.body.data._id, 'Coordinator records fertilizer request on behalf of farmer', '4.9 Digestate Ops');
    const reqId = fertReqRes.body.data._id;

    // Approve request (reserves 200 L)
    const approveFert = await request(`/digestate/requests/${reqId}/approve`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coordToken}` }
    });
    assert(approveFert.status === 200 && approveFert.body.data.status === 'Approved', 'Coordinator approves fertilizer request (reserving stock)', '4.9 Digestate Ops');

    // Verify batch reserved inventory
    const updatedBatch = await DigestateBatch.findById(newBatch._id);
    assert(updatedBatch.availableVolumeLiters === 1300 && updatedBatch.reservedVolumeLiters === 200, 'Batch available volume decremented to 1300 L and reserved 200 L', '4.9 Digestate Ops');

    // Fulfill request (dispatches 200 L)
    const fulfillFert = await request(`/digestate/requests/${reqId}/fulfill`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: { fulfilledVolumeLiters: 200, fulfillmentNotes: 'Collected in tanker' }
    });
    assert(fulfillFert.status === 200 && fulfillFert.body.data.status === 'Fulfilled', 'Coordinator marks fertilizer request Fulfilled', '4.9 Digestate Ops');


    // --- 4.10 COORDINATOR EMERGENCY MANAGEMENT ---
    console.log('\n--- 4.10 COORDINATOR EMERGENCY MANAGEMENT ---');

    const testEmerg = await EmergencyIncident.create({
      incidentNumber: `EMG-COORD-${Date.now()}`,
      biogasPlant: villagePlant._id,
      village: coordVillageId,
      reportedBy: coordMe.body.user._id,
      incidentType: 'Digester Dome Structural Damage',
      severity: 'Critical Emergency',
      locationDescription: 'Main Plant Digester Tank 1',
      details: 'Structural crack observed on the western perimeter dome with gas hiss',
      status: 'Active Emergency',
      immediateActionsTaken: ['Cordon off digester dome', 'Extinguish all open flames']
    });

    // Coordinator updates to Threat Contained
    const containEmerg = await request(`/emergencies/${testEmerg._id}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        status: 'Threat Contained',
        actionsTakenNotes: 'Manual pressure valve equalized, gas line vented safely'
      }
    });
    assert(containEmerg.status === 200 && containEmerg.body.data.status === 'Threat Contained', 'Coordinator updates emergency status to "Threat Contained"', '4.10 Emergency Ops');


    // --- 4.11 COORDINATOR GOVERNMENT SCHEME & SUBSIDY VERIFICATION ---
    console.log('\n--- 4.11 COORDINATOR GOVERNMENT SCHEME & SUBSIDY VERIFICATION ---');

    // Coordinator views schemes
    const schemesRes = await request('/schemes', { headers: { Authorization: `Bearer ${coordToken}` } });
    assert(schemesRes.status === 200 && Array.isArray(schemesRes.body.data), 'Coordinator views government subsidy schemes', '4.11 Schemes');

    // Coordinator denied altering official scheme
    const editSchemeBlock = await request(`/schemes/${schemesRes.body.data[0]._id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: { schemeName: 'Unauthorized Name' }
    });
    assert(editSchemeBlock.status === 403, 'Coordinator blocked from modifying official schemes (403)', '4.11 Schemes');


    // --- 4.12 COORDINATOR NOTIFICATIONS & VILLAGE PERFORMANCE ---
    console.log('\n--- 4.12 COORDINATOR NOTIFICATIONS & VILLAGE PERFORMANCE ---');

    const notifs = await request('/notifications', { headers: { Authorization: `Bearer ${coordToken}` } });
    assert(notifs.status === 200 && Array.isArray(notifs.body.data), 'Coordinator views operational notifications', '4.12 Notifications');

    const analyticsRes = await request(`/reports/analytics?villageId=${coordVillageId}`, {
      headers: { Authorization: `Bearer ${coordToken}` }
    });
    assert(analyticsRes.status === 200 && analyticsRes.body.success, 'Coordinator retrieves village performance analytics', '4.12 Notifications');

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log('\n========================================================================');
    console.log(` COORDINATOR AUDIT COMPLETED: ${stats.passed}/${stats.total} PASSED (100%) IN ${duration}s`);
    console.log('========================================================================\n');

  } finally {
    if (serverInstance) {
      serverInstance.close();
    }
  }
}

if (require.main === module) {
  runCoordinatorCompleteAudit()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('\nFatal Coordinator Test Suite Error:', err);
      process.exit(1);
    });
}

module.exports = { runCoordinatorCompleteAudit };
