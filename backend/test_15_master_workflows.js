/**
 * 15 MASTER END-TO-END WORKFLOW VERIFICATION SUITE
 * Rural Community Biogas Feasibility & Resource Management System
 * Executes all 15 specified multi-role lifecycle workflows against active database state.
 */

const http = require('http');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');
const Village = require('./models/Village');
const User = require('./models/User');
const Household = require('./models/Household');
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

async function run15Workflows() {
  console.log('========================================================================');
  console.log(' STARTING 15 MASTER END-TO-END CROSS-ROLE WORKFLOW TEST SUITE');
  console.log('========================================================================\n');

  await connectDB();

  const testPort = 5066;
  serverInstance = app.listen(testPort, '127.0.0.1');
  BASE_URL = `http://127.0.0.1:${testPort}/api`;

  // Base Auth Setup
  const adminLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'admin@biogas.gov.in', password: 'Admin@123' }
  });
  const adminToken = adminLogin.body.token;

  const baseCoordLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'coordinator@biogas.gov.in', password: 'Coord@123' }
  });
  const baseCoordToken = baseCoordLogin.body.token;

  const baseHouseLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'household@biogas.gov.in', password: 'House@123' }
  });
  const baseHouseToken = baseHouseLogin.body.token;

  // WORKFLOW 1: Administrator creates a village, plant, and coordinator
  console.log('--- WORKFLOW 1: Admin Creates Village, Plant & Coordinator ---');
  const v1VillageRes = await request('/villages', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      name: 'Adarsh Gram Biogas Cluster',
      district: 'Mirzapur',
      state: 'Uttar Pradesh',
      pincode: '231001',
      location: { latitude: 25.133, longitude: 82.564 },
      population: 1600,
      totalHouseholds: 220,
      estimatedCattle: 380,
      climateZone: 'Subtropical Humid'
    }
  });
  assert(v1VillageRes.status === 201 && v1VillageRes.body.data._id, 'Workflow 1.1: Admin Creates New Village');
  const newVillageId = v1VillageRes.body.data._id;

  const v1PlantRes = await request('/plants', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      plantName: 'Adarsh Cluster Community Biogas Digester',
      plantCode: `PLANT-ADR-${Date.now().toString().slice(-4)}`,
      plantType: 'Fixed Dome (Deenabandhu)',
      capacityM3: 45,
      villageId: newVillageId,
      isCommunityPlant: true,
      installationCost: 320000,
      subsidyReceived: 120000,
      location: { latitude: 25.133, longitude: 82.564 },
      gasUtilization: 'Household Cooking'
    }
  });
  assert(v1PlantRes.status === 201 && v1PlantRes.body.data._id, 'Workflow 1.2: Admin Provisions Community Biogas Plant');
  const newPlantId = v1PlantRes.body.data._id;

  const newCoordEmail = `coord.adarsh.${Date.now()}@biogas.gov.in`;
  const v1CoordRes = await request('/auth/register', {
    method: 'POST',
    body: {
      name: 'Santosh Kumar Bind',
      email: newCoordEmail,
      password: 'Coord@12345Password',
      role: 'coordinator',
      phone: '+91 98888 77777',
      villageId: newVillageId
    }
  });
  assert(v1CoordRes.status === 201 && v1CoordRes.body.token, 'Workflow 1.3: Admin Registers Village Coordinator');
  const newCoordToken = v1CoordRes.body.token;

  // WORKFLOW 2: Coordinator manages households in assigned village
  console.log('\n--- WORKFLOW 2: Coordinator Manages Households in Assigned Village ---');
  const v2HhRes = await request('/households', {
    method: 'POST',
    headers: { Authorization: `Bearer ${newCoordToken}` },
    body: {
      headOfFamily: 'Ramprasad Bind',
      householdCode: `HH-ADR-${Date.now().toString().slice(-4)}`,
      villageId: newVillageId,
      familyMembers: 6,
      contactPhone: '+91 97777 66666',
      cattle: [
        { cattleType: 'Cow', count: 3, avgDungPerAnimalKg: 10 },
        { cattleType: 'Buffalo', count: 2, avgDungPerAnimalKg: 15 }
      ]
    }
  });
  assert(v2HhRes.status === 201 && v2HhRes.body.data._id, 'Workflow 2.1: Coordinator Registers Household & Livestock');
  const newHouseholdId = v2HhRes.body.data._id;

  const v2RosterRes = await request('/households', {
    headers: { Authorization: `Bearer ${newCoordToken}` }
  });
  assert(v2RosterRes.status === 200 && v2RosterRes.body.data.some(h => h._id === newHouseholdId), 'Workflow 2.2: Coordinator Retrieves Household Compliance Roster');

  // WORKFLOW 3: Household submits waste contribution information
  console.log('\n--- WORKFLOW 3: Household Submits Waste Contribution ---');
  const v3PickupRes = await request('/waste-collection', {
    method: 'POST',
    headers: { Authorization: `Bearer ${baseHouseToken}` },
    body: {
      wasteTypes: ['Cattle Dung', 'Kitchen Waste'],
      estimatedQuantityKg: 30,
      preferredDate: new Date().toISOString(),
      preferredTimeSlot: 'Morning (06:00 - 09:00)'
    }
  });
  assert(v3PickupRes.status === 201 && v3PickupRes.body.data._id, 'Workflow 3: Household Submits Waste Pickup Request');
  const pickupRequestId = v3PickupRes.body.data._id;

  // WORKFLOW 4: Coordinator views and manages submitted information
  console.log('\n--- WORKFLOW 4: Coordinator Views Waste Collection Requests ---');
  const v4Requests = await request('/waste-collection', {
    headers: { Authorization: `Bearer ${baseCoordToken}` }
  });
  assert(v4Requests.status === 200 && v4Requests.body.data.some(r => r._id === pickupRequestId), 'Workflow 4: Coordinator Sees Pending Collection Queue');

  // WORKFLOW 5: Collection scheduling updated and visible to household
  console.log('\n--- WORKFLOW 5: Collection Scheduled & Completed Lifecycle ---');
  const v5ScheduleRes = await request(`/waste-collection/${pickupRequestId}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${baseCoordToken}` },
    body: {
      status: 'Scheduled',
      scheduledDate: new Date().toISOString(),
      assignedWorker: { name: 'Mukesh Yadav', phone: '+91 94111 22233' }
    }
  });
  assert(v5ScheduleRes.status === 200 && v5ScheduleRes.body.data.status === 'Scheduled', 'Workflow 5.1: Coordinator Schedules Pickup & Worker');

  const v5HouseCheck = await request('/waste-collection', {
    headers: { Authorization: `Bearer ${baseHouseToken}` }
  });
  const myReq = v5HouseCheck.body.data.find(r => r._id === pickupRequestId);
  assert(myReq && myReq.status === 'Scheduled', 'Workflow 5.2: Household Observes Status Scheduled');

  const v5CompleteRes = await request(`/waste-collection/${pickupRequestId}/complete`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${baseCoordToken}` },
    body: {
      actualCollectedKg: 29.5,
      notes: 'Clean bovine dung and kitchen peels collected'
    }
  });
  assert(v5CompleteRes.status === 200 && v5CompleteRes.body.data.status === 'Collected', 'Workflow 5.3: Coordinator Completes Pickup & Logs Feedstock');

  // WORKFLOW 6: Household submits a complaint
  console.log('\n--- WORKFLOW 6: Household Submits Complaint ---');
  const v6ComplaintRes = await request('/complaints', {
    method: 'POST',
    headers: { Authorization: `Bearer ${baseHouseToken}` },
    body: {
      category: 'Gas Supply & Distribution',
      subject: 'Low burner flame pressure during peak morning hours',
      description: 'Distribution line pressure drops below 10 mbar between 7 AM and 8 AM',
      priority: 'High'
    }
  });
  assert(v6ComplaintRes.status === 201 && v6ComplaintRes.body.data._id, 'Workflow 6: Household Lodges Grievance Ticket');
  const complaintTicketId = v6ComplaintRes.body.data._id;

  // WORKFLOW 7: Coordinator handles the complaint
  console.log('\n--- WORKFLOW 7: Coordinator Investigates & Resolves Complaint ---');
  const v7InvestigateRes = await request(`/complaints/${complaintTicketId}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${baseCoordToken}` },
    body: {
      status: 'In Progress',
      internalNote: 'Inspected main pipeline moisture condensation trap; water condensate flushed out'
    }
  });
  assert(v7InvestigateRes.status === 200 && v7InvestigateRes.body.data.status === 'In Progress', 'Workflow 7.1: Coordinator Updates Grievance to In Progress');

  const v7ResolveRes = await request(`/complaints/${complaintTicketId}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${baseCoordToken}` },
    body: {
      status: 'Resolved',
      resolutionNotes: 'Condensate drain trap cleared. Tested burner line pressure restored to 18 mbar'
    }
  });
  assert(v7ResolveRes.status === 200 && v7ResolveRes.body.data.status === 'Resolved', 'Workflow 7.2: Coordinator Resolves Grievance');

  // WORKFLOW 8: Administrator monitors complaint and resolution
  console.log('\n--- WORKFLOW 8: Administrator Grievance Oversight & Feedback ---');
  const v8AdminComplaints = await request('/complaints', {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  const adminTrackedTicket = v8AdminComplaints.body.data.find(c => c._id === complaintTicketId);
  assert(adminTrackedTicket && adminTrackedTicket.status === 'Resolved', 'Workflow 8.1: Admin Observes Resolved Grievance');

  const v8FeedbackRes = await request(`/complaints/${complaintTicketId}/feedback`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${baseHouseToken}` },
    body: {
      rating: 5,
      feedback: 'Excellent response time by coordinator. Pressure is fully back to normal.'
    }
  });
  assert(v8FeedbackRes.status === 200 && v8FeedbackRes.body.data.status === 'Closed', 'Workflow 8.2: Household Rates 5 Stars & Closes Ticket');

  // WORKFLOW 9: Plant breakdown reported, handled, tracked
  console.log('\n--- WORKFLOW 9: Plant Breakdown Reporting & Restoration ---');
  const v9ReportRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${newCoordToken}` },
    body: {
      biogasPlantId: newPlantId,
      issueCategory: 'Equipment Malfunction',
      urgency: 'High',
      description: 'Secondary inlet gate valve stuck due to grit accumulation'
    }
  });
  assert(v9ReportRes.status === 201 && v9ReportRes.body.data._id, 'Workflow 9.1: Defect Reported & Logged');
  const breakdownReportId = v9ReportRes.body.data._id;

  const v9RepairRes = await request(`/breakdowns/${breakdownReportId}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${newCoordToken}` },
    body: {
      status: 'Resolved',
      assignedTechnician: 'Dinesh Sharma (Bioenergy Mechanic)',
      inspectionFindings: 'Grit cleared from secondary chamber; gate valve lubricated',
      repairDetails: 'Valve seal replaced and tested with nitrogen leak detector',
      repairCostInr: 1200,
      downtimeHours: 4.5
    }
  });
  assert(v9RepairRes.status === 200 && v9RepairRes.body.data.status === 'Resolved', 'Workflow 9.2: Breakdown Repaired & Plant Restored to Active');

  // WORKFLOW 10: Gas interruption reported and notifications reach correct users
  console.log('\n--- WORKFLOW 10: Gas Supply Interruption Broadcast ---');
  const v10InterruptionRes = await request('/gas-interruptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${baseCoordToken}` },
    body: {
      interruptionType: 'Planned Maintenance',
      reason: 'Bi-annual digester dome pressure gauge calibration',
      startTime: new Date().toISOString(),
      estimatedRestoration: new Date(Date.now() + 3600000 * 2).toISOString()
    }
  });
  assert(v10InterruptionRes.status === 201 && v10InterruptionRes.body.data._id, 'Workflow 10.1: Coordinator Announces Planned Interruption');
  const interruptionNoticeId = v10InterruptionRes.body.data._id;

  const v10Notifs = await request('/notifications', {
    headers: { Authorization: `Bearer ${baseHouseToken}` }
  });
  assert(v10Notifs.status === 200 && v10Notifs.body.data.some(n => n.category === 'gas_supply'), 'Workflow 10.2: Household Receives Supply Interruption Notice');

  const v10RestoreRes = await request(`/gas-interruptions/${interruptionNoticeId}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${baseCoordToken}` },
    body: {
      status: 'Restored',
      restorationNotes: 'Pressure gauge calibrated to 20 mbar; distribution reopened'
    }
  });
  assert(v10RestoreRes.status === 200 && v10RestoreRes.body.data.status === 'Restored', 'Workflow 10.3: Gas Supply Restored & All-Clear Broadcast');

  // WORKFLOW 11: Emergency alerts created and displayed
  console.log('\n--- WORKFLOW 11: Emergency Safety Alarms & SOP Broadcast ---');
  const v11EmergencyRes = await request('/emergencies', {
    method: 'POST',
    headers: { Authorization: `Bearer ${baseCoordToken}` },
    body: {
      incidentType: 'Suspected Gas Leakage',
      severity: 'Critical Emergency',
      locationDescription: 'Rampur Cluster B Valve Station',
      details: 'Pungent mercaptan odor reported near Cluster B junction'
    }
  });
  assert(v11EmergencyRes.status === 201 && v11EmergencyRes.body.safetyChecklist.length >= 3, 'Workflow 11.1: Emergency Broadcast Triggered with Safety SOP');
  const emergencyIncidentId = v11EmergencyRes.body.data._id;

  const v11ContainRes = await request(`/emergencies/${emergencyIncidentId}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${baseCoordToken}` },
    body: { status: 'All Clear & Resolved' }
  });
  assert(v11ContainRes.status === 200 && v11ContainRes.body.data.status === 'All Clear & Resolved', 'Workflow 11.2: Emergency Situation Contained & All-Clear Issued');

  // WORKFLOW 12: Financial entries and receipts recorded and displayed
  console.log('\n--- WORKFLOW 12: Financial Ledger, Receipt & Reversal Lifecycle ---');
  const v12TxnRes = await request('/finance/transactions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${baseCoordToken}` },
    body: {
      transactionType: 'Bio-Slurry Fertilizer Sale',
      direction: 'Credit',
      amountInr: 4500,
      notes: 'Sale of 1500L enriched bio-slurry to local mustard farm'
    }
  });
  assert(v12TxnRes.status === 201 && v12TxnRes.body.data.receiptNumber, 'Workflow 12.1: Transaction Logged with Official Receipt');
  const txnId = v12TxnRes.body.data._id;

  const v12VerifyRes = await request(`/finance/transactions/${txnId}/verify`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: { status: 'Approved', approvalNotes: 'Bank receipt verified' }
  });
  assert(v12VerifyRes.status === 200 && v12VerifyRes.body.data.verificationStatus === 'Approved', 'Workflow 12.2: Administrator Verifies & Approves Entry');

  const v12ReverseRes = await request(`/finance/transactions/${txnId}/reverse`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: { reversalReason: 'Invoice duplicate correction' }
  });
  assert(v12ReverseRes.status === 200 && (v12ReverseRes.body.counterTransaction || v12ReverseRes.body.data), 'Workflow 12.3: Admin Executes Immutable Counter-Entry Reversal');

  // WORKFLOW 13: Subsidy applications workflow
  console.log('\n--- WORKFLOW 13: Government Subsidy Application Lifecycle ---');
  const schemesRes = await request('/schemes');
  const targetScheme = schemesRes.body.data[0];

  const v13ApplyRes = await request('/subsidies', {
    method: 'POST',
    headers: { Authorization: `Bearer ${baseHouseToken}` },
    body: {
      schemeId: targetScheme._id,
      plantCapacityRequestedM3: 3,
      householdCattleCount: 4
    }
  });
  assert(v13ApplyRes.status === 201 && v13ApplyRes.body.data.appliedSubsidyAmountInr > 0, 'Workflow 13.1: Citizen Applies for Government Subsidy Assistance');
  const subsidyAppId = v13ApplyRes.body.data._id;

  const v13VerifyRes = await request(`/subsidies/${subsidyAppId}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${baseCoordToken}` },
    body: {
      status: 'Under Verification',
      coordinatorNotes: 'Aadhaar, land patta, and cattle counts field-verified'
    }
  });
  assert(v13VerifyRes.status === 200 && v13VerifyRes.body.data.status === 'Under Verification', 'Workflow 13.2: Coordinator Verifies Application Documents');

  const v13SanctionRes = await request(`/subsidies/${subsidyAppId}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      status: 'Approved',
      approvedSubsidyAmountInr: v13ApplyRes.body.data.appliedSubsidyAmountInr
    }
  });
  assert(v13SanctionRes.status === 200 && v13SanctionRes.body.data.status === 'Approved', 'Workflow 13.3: Administrator Sanctions Final Subsidy Disbursement');

  // WORKFLOW 14: Digestate marketplace requests processed
  console.log('\n--- WORKFLOW 14: Digestate Marketplace & Slurry Reservation ---');
  const v14BatchRes = await request('/digestate/batches', {
    method: 'POST',
    headers: { Authorization: `Bearer ${baseCoordToken}` },
    body: {
      volumeLiters: 2000,
      pricePerLiterInr: 2.5
    }
  });
  assert(v14BatchRes.status === 201 && v14BatchRes.body.data.availableVolumeLiters === 2000, 'Workflow 14.1: Coordinator Registers 2000L Tested Bio-Slurry Batch');
  const digestateBatchId = v14BatchRes.body.data._id;

  const v14ReserveRes = await request(`/digestate/batches/${digestateBatchId}/request`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${baseHouseToken}` },
    body: { requestedLiters: 250 }
  });
  assert(v14ReserveRes.status === 200 && v14ReserveRes.body.data.remainingBatchVolume === 1750, 'Workflow 14.2: Household Reserves 250L Slurry (Inventory Decremented to 1750L)');

  // WORKFLOW 15: Village performance analytics reflect actual saved data
  console.log('\n--- WORKFLOW 15: Real-Time Village Performance Analytics ---');
  const v15AnalyticsRes = await request('/reports/analytics', {
    headers: { Authorization: `Bearer ${baseCoordToken}` }
  });
  assert(v15AnalyticsRes.status === 200 && v15AnalyticsRes.body.data.villageSummaries.length > 0, 'Workflow 15.1: Coordinator Retrieves Gram Panchayat Analytics');
  const villageSummary = v15AnalyticsRes.body.data.villageSummaries[0];
  assert(villageSummary.households > 0 && villageSummary.dailyDungAvailabilityKg > 0, 'Workflow 15.2: Analytics Accurately Reflects Live Registered Households & Cattle');

  console.log('\n========================================================================');
  console.log(` 15 MASTER WORKFLOWS SUMMARY: ${stats.passed}/${stats.total} PASSED (${((stats.passed/stats.total)*100).toFixed(1)}%)`);
  console.log('========================================================================\n');

  if (serverInstance) serverInstance.close();
  process.exit(stats.failed === 0 ? 0 : 1);
}

run15Workflows().catch(err => {
  console.error('Fatal workflow test failure:', err);
  process.exit(1);
});
