const http = require('http');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('./server');

const User = require('./models/User');
const Village = require('./models/Village');
const BiogasPlant = require('./models/BiogasPlant');
const Household = require('./models/Household');
const PlantBreakdownReport = require('./models/PlantBreakdownReport');
const EmergencyIncident = require('./models/EmergencyIncident');
const Notification = require('./models/Notification');
const { seedDatabaseIfEmpty } = require('./seeds/seedData');

let mongoServer;
let serverInstance;
let PORT = 5098;

const stats = { total: 0, passed: 0, failed: 0 };

function assert(condition, message) {
  stats.total++;
  if (condition) {
    stats.passed++;
    console.log(`  [PASS] ${message}`);
  } else {
    stats.failed++;
    console.error(`  [FAIL] ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
}

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const postData = options.body ? JSON.stringify(options.body) : '';
    const reqOptions = {
      hostname: '127.0.0.1',
      port: PORT,
      path: `/api${path}`,
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    };
    if (postData) {
      reqOptions.headers['Content-Length'] = Buffer.byteLength(postData);
    }

    const req = http.request(reqOptions, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, body: data });
        }
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function runBreakdownDefectTests() {
  console.log('\n========================================================================');
  console.log(' STARTING BIOGAS PLANT TECHNICAL BREAKDOWN & DEFECT FORM TEST SUITE');
  console.log('========================================================================\n');

  // Start in-memory mongo if not connected
  if (mongoose.connection.readyState !== 1) {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  }

  // Seed sample data
  await seedDatabaseIfEmpty();

  // Start express server
  serverInstance = app.listen(PORT);

  // Authenticate Admin, Coordinator, and Household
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
  const coordVillageId = coordLogin.body.user.village?._id || coordLogin.body.user.village;

  const houseLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'household@biogas.gov.in', password: 'House@123' }
  });
  const houseToken = houseLogin.body.token;
  const houseVillageId = houseLogin.body.user.village?._id || houseLogin.body.user.village;

  // Retrieve plants in Coordinator's village (Rampur)
  const rampurPlantsRes = await request('/plants', {
    headers: { Authorization: `Bearer ${coordToken}` }
  });
  const rampurPlant = rampurPlantsRes.body.data[0];
  assert(rampurPlant && rampurPlant._id, 'Prerequisite: Rampur plant retrieved for coordinator');

  // Create a second village with a second plant for cross-village testing
  const village2 = await Village.create({
    name: 'Sonpur Secondary Biogas Cluster',
    district: 'Varanasi',
    state: 'Uttar Pradesh',
    pincode: '221002',
    location: { latitude: 25.32, longitude: 82.98 },
    population: 1200,
    totalHouseholds: 180,
    estimatedCattle: 320
  });

  const plant2 = await BiogasPlant.create({
    plantName: 'Sonpur Cluster Biogas Digester',
    plantCode: `PLANT-SNP-${Date.now().toString().slice(-4)}`,
    plantType: 'Fixed Dome (Deenabandhu)',
    capacityM3: 35,
    village: village2._id,
    location: { latitude: 25.32, longitude: 82.98 },
    status: 'Active'
  });

  console.log('\n--- POINT 1: Plant Field Mandatory & Role-Based Plant Loading ---');
  // Admin sees all plants
  const adminPlantsRes = await request('/plants', {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert(adminPlantsRes.status === 200 && adminPlantsRes.body.data.length >= 2, 'Admin loads plants from all villages');

  // Coordinator only sees plants from their village
  const coordPlantsRes = await request('/plants', {
    headers: { Authorization: `Bearer ${coordToken}` }
  });
  assert(
    coordPlantsRes.status === 200 &&
    coordPlantsRes.body.data.every((p) => p.village._id.toString() === coordVillageId.toString()),
    'Coordinator loads only plants scoped to assigned village'
  );

  // Household only sees plants in their village
  const housePlantsRes = await request('/plants', {
    headers: { Authorization: `Bearer ${houseToken}` }
  });
  assert(
    housePlantsRes.status === 200 &&
    housePlantsRes.body.data.every((p) => p.village._id.toString() === houseVillageId.toString()),
    'Household loads only plants in their village'
  );

  // Mandatory check: submitting with invalid/empty plant ID returns 400
  const missingPlantRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      biogasPlantId: 'invalid-object-id-12345',
      issueCategory: 'Low Gas Pressure',
      urgency: 'Medium',
      description: 'Distribution line pressure fluctuates wildly during peak hours'
    }
  });
  assert(missingPlantRes.status === 400, 'Invalid Plant ID format rejected with HTTP 400');

  const nonExistentPlantRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      biogasPlantId: new mongoose.Types.ObjectId().toString(),
      issueCategory: 'Low Gas Pressure',
      urgency: 'Medium',
      description: 'Distribution line pressure fluctuates wildly during peak hours'
    }
  });
  assert(nonExistentPlantRes.status === 400, 'Non-existent Plant ID rejected with HTTP 400');

  console.log('\n--- POINT 2: Verify All Nine Defect Categories ---');
  const all9Categories = [
    'Low Gas Pressure',
    'Gas Supply Interruption',
    'Pipeline Blockage',
    'Suspected Gas Leakage',
    'Equipment Malfunction',
    'Unusual Odor / Smell',
    'Digester Slurry Overflow',
    'Dome / Structural Crack',
    'Other Technical Issue'
  ];

  for (let i = 0; i < all9Categories.length; i++) {
    const cat = all9Categories[i];
    // Create a unique plant for each to avoid 5-minute duplicate submission collision
    const testPlant = await BiogasPlant.create({
      plantName: `Test Digester for ${cat.slice(0, 10)}`,
      plantCode: `BG-TEST-${Date.now().toString().slice(-4)}-${i}`,
      plantType: 'Fixed Dome (Deenabandhu)',
      capacityM3: 20,
      village: coordVillageId,
      location: { latitude: 25.31, longitude: 82.97 },
      status: 'Active'
    });

    const catRes = await request('/breakdowns', {
      method: 'POST',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        biogasPlantId: testPlant._id.toString(),
        issueCategory: cat,
        urgency: 'Medium',
        description: `Verified testing for category: ${cat}. Systematic inspection logged.`
      }
    });
    assert(
      catRes.status === 201 && catRes.body.data.issueCategory === cat,
      `Category accepted: "${cat}"`
    );
  }

  // Invalid category rejected
  const invalidCatRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: rampurPlant._id.toString(),
      issueCategory: 'Alien Interference With Digester',
      urgency: 'Medium',
      description: 'Unidentified anomaly detected in digester chamber.'
    }
  });
  assert(invalidCatRes.status === 400, 'Invalid defect category rejected with HTTP 400');

  console.log('\n--- POINT 3: Verify All Four Urgency Levels ---');
  const all4Urgencies = ['Low', 'Medium', 'High', 'Emergency / Critical'];

  for (let i = 0; i < all4Urgencies.length; i++) {
    const urg = all4Urgencies[i];
    const urgPlant = await BiogasPlant.create({
      plantName: `Test Digester Urgency ${urg.slice(0, 5)}`,
      plantCode: `BG-URG-${Date.now().toString().slice(-4)}-${i}`,
      plantType: 'Fixed Dome (Deenabandhu)',
      capacityM3: 20,
      village: coordVillageId,
      location: { latitude: 25.31, longitude: 82.97 },
      status: 'Active'
    });

    const urgRes = await request('/breakdowns', {
      method: 'POST',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        biogasPlantId: urgPlant._id.toString(),
        issueCategory: 'Equipment Malfunction',
        urgency: urg,
        description: `Logging breakdown ticket with validated urgency level: ${urg}.`
      }
    });
    assert(
      urgRes.status === 201 && urgRes.body.data.urgency === urg,
      `Urgency level accepted: "${urg}"`
    );
  }

  // Invalid urgency rejected
  const invalidUrgRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: rampurPlant._id.toString(),
      issueCategory: 'Equipment Malfunction',
      urgency: 'Super Urgent Maximum',
      description: 'Valve is experiencing vibration issues during operation.'
    }
  });
  assert(invalidUrgRes.status === 400, 'Invalid urgency level rejected with HTTP 400');

  console.log('\n--- POINT 4: Problem Description Mandatory, Length & Content Checks ---');
  // Empty description
  const emptyDescRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: rampurPlant._id.toString(),
      issueCategory: 'Pipeline Blockage',
      urgency: 'Medium',
      description: ''
    }
  });
  assert(emptyDescRes.status === 400, 'Empty description rejected with HTTP 400');

  // Whitespace only description
  const wsDescRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: rampurPlant._id.toString(),
      issueCategory: 'Pipeline Blockage',
      urgency: 'Medium',
      description: '          '
    }
  });
  assert(wsDescRes.status === 400, 'Whitespace-only description rejected with HTTP 400');

  // Too short (<10 chars)
  const shortDescRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: rampurPlant._id.toString(),
      issueCategory: 'Pipeline Blockage',
      urgency: 'Medium',
      description: 'Leak bad'
    }
  });
  assert(shortDescRes.status === 400, 'Short description (<10 chars) rejected with HTTP 400');

  // Excessively long description (>2000 chars)
  const longDescRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: rampurPlant._id.toString(),
      issueCategory: 'Pipeline Blockage',
      urgency: 'Medium',
      description: 'A'.repeat(2005)
    }
  });
  assert(longDescRes.status === 400, 'Excessively long description (>2000 chars) rejected with HTTP 400');

  console.log('\n--- POINT 5, 6 & 7: Save to MongoDB, Persistence, Data Integrity & GET by ID ---');
  const validDesc = 'Digester slurry outlet valve jammed due to high solids accumulation in secondary pit';
  const validPlant = await BiogasPlant.create({
    plantName: 'Persistence Verification Digester',
    plantCode: `BG-PER-${Date.now().toString().slice(-4)}`,
    plantType: 'Fixed Dome (Deenabandhu)',
    capacityM3: 25,
    village: coordVillageId,
    location: { latitude: 25.31, longitude: 82.97 },
    status: 'Active'
  });

  const validSubmitRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: validPlant._id.toString(),
      issueCategory: 'Digester Slurry Overflow',
      urgency: 'Medium',
      description: validDesc
    }
  });
  assert(validSubmitRes.status === 201 && validSubmitRes.body.data._id, 'Valid report submitted successfully (HTTP 201)');
  const savedReportId = validSubmitRes.body.data._id;
  const savedReportNumber = validSubmitRes.body.data.reportNumber;

  // Direct MongoDB verification
  const dbRecord = await PlantBreakdownReport.findById(savedReportId);
  assert(dbRecord !== null, 'Report genuinely persisted in MongoDB database');
  assert(dbRecord.biogasPlant.toString() === validPlant._id.toString(), 'Persisted plant ID matches input');
  assert(dbRecord.village.toString() === coordVillageId.toString(), 'Persisted village ID correctly recorded');
  assert(dbRecord.reporterRole === 'coordinator', 'Persisted reporterRole is "coordinator"');
  assert(dbRecord.issueCategory === 'Digester Slurry Overflow', 'Persisted issueCategory matches');
  assert(dbRecord.urgency === 'Medium', 'Persisted urgency is "Medium"');
  assert(dbRecord.description === validDesc, 'Persisted description matches exactly');
  assert(dbRecord.status === 'Reported', 'Initial status is "Reported"');
  assert(dbRecord.createdAt instanceof Date, 'Valid timestamp recorded');

  // Verify GET /api/breakdowns/:id
  const getByIdRes = await request(`/breakdowns/${savedReportId}`, {
    headers: { Authorization: `Bearer ${coordToken}` }
  });
  assert(
    getByIdRes.status === 200 && getByIdRes.body.data.reportNumber === savedReportNumber,
    'GET /api/breakdowns/:id returns persisted report with full details'
  );

  console.log('\n--- POINT 8: Duplicate Submissions & Safe Handling ---');
  // Attempt duplicate submission immediately (same plant, category & user)
  const duplicateRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: validPlant._id.toString(),
      issueCategory: 'Digester Slurry Overflow',
      urgency: 'Medium',
      description: validDesc
    }
  });
  assert(duplicateRes.status === 409, 'Duplicate submission within 5 min safely prevented with HTTP 409 Conflict');
  assert(duplicateRes.body.duplicateReportNumber === savedReportNumber, 'Duplicate response references existing ticket number');

  console.log('\n--- POINT 9: Coordinator Cross-Village Isolation ---');
  // Coordinator attempts to report on Plant 2 (Sonpur village)
  const crossVillageReport = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: plant2._id.toString(),
      issueCategory: 'Pipeline Blockage',
      urgency: 'Medium',
      description: 'Attempting to submit breakdown for another village plant'
    }
  });
  assert(crossVillageReport.status === 403, 'Coordinator reporting on foreign village plant rejected with HTTP 403 Forbidden');

  // Coordinator attempts to update status of breakdown on Plant 2 (Sonpur village)
  const foreignReport = await PlantBreakdownReport.create({
    reportNumber: `BRK-SNP-${Date.now().toString().slice(-4)}`,
    biogasPlant: plant2._id,
    village: village2._id,
    reportedBy: new mongoose.Types.ObjectId(),
    reporterRole: 'coordinator',
    issueCategory: 'Pipeline Blockage',
    urgency: 'Medium',
    description: 'Foreign village plant defect needing resolution',
    status: 'Reported'
  });

  const crossVillageUpdate = await request(`/breakdowns/${foreignReport._id}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { status: 'Resolved' }
  });
  assert(crossVillageUpdate.status === 403, 'Coordinator modifying breakdown of another village rejected with HTTP 403');

  const crossVillageReopen = await request(`/breakdowns/${foreignReport._id}/reopen`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { reason: 'Unauthorized reopen attempt' }
  });
  assert(crossVillageReopen.status === 403, 'Coordinator reopening breakdown of another village rejected with HTTP 403');

  console.log('\n--- POINT 10: Role Verification: Admin & Household Permissions ---');
  // Admin can submit for any plant across villages
  const adminForeignSubmit = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      biogasPlantId: plant2._id.toString(),
      issueCategory: 'Equipment Malfunction',
      urgency: 'Medium',
      description: 'Administrator logging maintenance ticket for Sonpur cluster digester'
    }
  });
  assert(adminForeignSubmit.status === 201, 'Administrator can report breakdown for any village plant (HTTP 201)');

  // Admin can update breakdown status
  const adminUpdateRes = await request(`/breakdowns/${foreignReport._id}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: {
      status: 'Resolved',
      assignedTechnician: 'Master Bio-mechanic',
      repairDetails: 'Clearing valve and seals replaced'
    }
  });
  assert(adminUpdateRes.status === 200, 'Administrator can update breakdown status across any village');

  // Household can report for their village's plant
  const houseReportPlant = await BiogasPlant.create({
    plantName: 'Household Community Digester',
    plantCode: `BG-HHD-${Date.now().toString().slice(-4)}`,
    plantType: 'Fixed Dome (Deenabandhu)',
    capacityM3: 20,
    village: houseVillageId,
    location: { latitude: 25.31, longitude: 82.97 },
    status: 'Active'
  });

  const houseReportRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: {
      biogasPlantId: houseReportPlant._id.toString(),
      issueCategory: 'Low Gas Pressure',
      urgency: 'Low',
      description: 'Stove flame appears weaker than usual in the morning'
    }
  });
  assert(houseReportRes.status === 201, 'Household user can report breakdown for their village plant');

  // Household CANNOT update breakdown status
  const houseUpdateRes = await request(`/breakdowns/${houseReportRes.body.data._id}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: { status: 'Resolved' }
  });
  assert(houseUpdateRes.status === 403, 'Household user forbidden from updating breakdown status (HTTP 403)');

  console.log('\n--- POINT 11: Emergency Safety Escalation & High-Priority Notifications ---');
  // Test A: High priority report (generates warning notification)
  const highPlant = await BiogasPlant.create({
    plantName: 'High Priority Test Digester',
    plantCode: `BG-HIGH-${Date.now().toString().slice(-4)}`,
    plantType: 'Fixed Dome (Deenabandhu)',
    capacityM3: 20,
    village: coordVillageId,
    location: { latitude: 25.31, longitude: 82.97 },
    status: 'Active'
  });

  const highRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: highPlant._id.toString(),
      issueCategory: 'Low Gas Pressure',
      urgency: 'High',
      description: 'Significant pressure drop across cluster main manifold pipeline'
    }
  });
  assert(highRes.status === 201, 'High-priority defect submitted successfully');

  const highNotif = await Notification.findOne({
    village: coordVillageId,
    category: 'PLANT_ANOMALY',
    type: 'warning'
  }).sort({ createdAt: -1 });
  assert(highNotif !== null, 'High-priority breakdown triggers warning Notification');

  // Test B: Suspected Gas Leakage (triggers Emergency Safety Protocol)
  const leakPlant = await BiogasPlant.create({
    plantName: 'Gas Leak Test Digester',
    plantCode: `BG-LEAK-${Date.now().toString().slice(-4)}`,
    plantType: 'Fixed Dome (Deenabandhu)',
    capacityM3: 30,
    village: coordVillageId,
    location: { latitude: 25.31, longitude: 82.97 },
    status: 'Active'
  });

  const leakRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: leakPlant._id.toString(),
      issueCategory: 'Suspected Gas Leakage',
      urgency: 'High',
      description: 'Pungent mercaptan odor detected near distribution station manifold'
    }
  });
  assert(leakRes.status === 201, 'Suspected Gas Leakage report submitted');
  assert(leakRes.body.emergencyEscalationTriggered === true, 'Emergency escalation flag returned in response');
  assert(leakRes.body.emergencyIncidentId, 'Emergency incident ID returned in response');

  // Verify plant automatically placed Under Maintenance
  const updatedLeakPlant = await BiogasPlant.findById(leakPlant._id);
  assert(updatedLeakPlant.status === 'Under Maintenance', 'Plant automatically transitioned to "Under Maintenance"');

  // Verify EmergencyIncident created in MongoDB
  const emergencyIncident = await EmergencyIncident.findById(leakRes.body.emergencyIncidentId);
  assert(emergencyIncident !== null, 'EmergencyIncident record created in MongoDB');
  assert(emergencyIncident.incidentType === 'Suspected Gas Leakage', 'Incident type is "Suspected Gas Leakage"');
  assert(emergencyIncident.severity === 'Critical Emergency', 'Incident severity is "Critical Emergency"');

  // Verify Emergency broadcast notification
  const emergencyNotif = await Notification.findOne({
    village: coordVillageId,
    category: 'emergency',
    type: 'emergency'
  }).sort({ createdAt: -1 });
  assert(emergencyNotif !== null, 'Critical emergency notification broadcast to village consumers');

  // Test C: Dome / Structural Crack
  const crackPlant = await BiogasPlant.create({
    plantName: 'Structural Crack Test Digester',
    plantCode: `BG-CRK-${Date.now().toString().slice(-4)}`,
    plantType: 'Fixed Dome (Deenabandhu)',
    capacityM3: 40,
    village: coordVillageId,
    location: { latitude: 25.31, longitude: 82.97 },
    status: 'Active'
  });

  const crackRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: crackPlant._id.toString(),
      issueCategory: 'Dome / Structural Crack',
      urgency: 'Medium',
      description: 'Visible hairline crack in upper brick masonry dome with hiss sounds'
    }
  });
  assert(crackRes.status === 201 && crackRes.body.emergencyEscalationTriggered === true, 'Dome / Structural Crack triggers emergency escalation');
  const crackIncident = await EmergencyIncident.findById(crackRes.body.emergencyIncidentId);
  assert(crackIncident.incidentType === 'Digester Dome Structural Damage', 'Incident type is "Digester Dome Structural Damage"');

  // Test D: Emergency / Critical urgency
  const critPlant = await BiogasPlant.create({
    plantName: 'Critical Hazard Test Digester',
    plantCode: `BG-CRIT-${Date.now().toString().slice(-4)}`,
    plantType: 'Fixed Dome (Deenabandhu)',
    capacityM3: 50,
    village: coordVillageId,
    location: { latitude: 25.31, longitude: 82.97 },
    status: 'Active'
  });

  const critRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: critPlant._id.toString(),
      issueCategory: 'Other Technical Issue',
      urgency: 'Emergency / Critical',
      description: 'Severe overpressure rupture disk bulging near main outlet manifold'
    }
  });
  assert(critRes.status === 201 && critRes.body.emergencyEscalationTriggered === true, 'Emergency / Critical urgency triggers emergency escalation');

  console.log('\n========================================================================');
  console.log(` BREAKDOWN DEFECT FORM AUDIT: ${stats.passed}/${stats.total} PASSED (${((stats.passed/stats.total)*100).toFixed(1)}%)`);
  console.log('========================================================================\n');

  if (serverInstance) serverInstance.close();
  if (mongoServer) await mongoServer.stop();
  process.exit(stats.failed === 0 ? 0 : 1);
}

runBreakdownDefectTests().catch((err) => {
  console.error('Fatal test execution failure:', err);
  process.exit(1);
});
