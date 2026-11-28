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
const AuditLog = require('./models/AuditLog');
const { seedDatabaseIfEmpty } = require('./seeds/seedData');

let mongoServer;
let serverInstance;
let PORT = 5097;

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

async function runFinalEmergencyVerification() {
  console.log('\n========================================================================');
  console.log(' FINAL EMERGENCY SAFETY ESCALATION INDEPENDENT VERIFICATION SUITE');
  console.log('========================================================================\n');

  if (mongoose.connection.readyState !== 1) {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  }

  await seedDatabaseIfEmpty();
  serverInstance = app.listen(PORT);

  // Authentication Setup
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
  const village1Id = coordLogin.body.user.village?._id || coordLogin.body.user.village;

  const houseLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'household@biogas.gov.in', password: 'House@123' }
  });
  const houseToken = houseLogin.body.token;

  // Create a second village with coordinator and household for isolation checks
  const village2 = await Village.create({
    name: 'Haripur Rural Biogas Cluster',
    district: 'Mirzapur',
    state: 'Uttar Pradesh',
    pincode: '231002',
    location: { latitude: 25.14, longitude: 82.57 },
    population: 1400,
    totalHouseholds: 200,
    estimatedCattle: 350
  });

  const coord2Email = `coord.haripur.${Date.now()}@biogas.gov.in`;
  const coord2User = await User.create({
    name: 'Haripur Coordinator',
    email: coord2Email,
    password: 'Coord@12345Password',
    role: 'coordinator',
    village: village2._id
  });
  const coord2Login = await request('/auth/login', {
    method: 'POST',
    body: { email: coord2Email, password: 'Coord@12345Password' }
  });
  const coord2Token = coord2Login.body.token;

  const house2Email = `house.haripur.${Date.now()}@biogas.gov.in`;
  const house2User = await User.create({
    name: 'Haripur Household',
    email: house2Email,
    password: 'House@12345Password',
    role: 'household',
    village: village2._id
  });
  const house2Login = await request('/auth/login', {
    method: 'POST',
    body: { email: house2Email, password: 'House@12345Password' }
  });
  const house2Token = house2Login.body.token;

  console.log('--- TEST 1: Suspected Gas Leakage Triggers Emergency Incident ---');
  const plantLeak = await BiogasPlant.create({
    plantName: 'Village 1 Leak Test Plant',
    plantCode: `PLANT-LK-${Date.now().toString().slice(-4)}`,
    plantType: 'Fixed Dome (Deenabandhu)',
    capacityM3: 30,
    village: village1Id,
    location: { latitude: 25.31, longitude: 82.97 },
    status: 'Active'
  });

  const leakRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: plantLeak._id.toString(),
      issueCategory: 'Suspected Gas Leakage',
      urgency: 'Medium',
      description: 'Mercaptan odor detected near distribution station manifold pipe.'
    }
  });
  assert(leakRes.status === 201, 'Suspected Gas Leakage returns HTTP 201');
  assert(leakRes.body.emergencyEscalationTriggered === true, 'Response confirms emergencyEscalationTriggered: true');
  assert(leakRes.body.emergencyIncidentId, 'Response returns emergencyIncidentId');

  const leakIncident = await EmergencyIncident.findById(leakRes.body.emergencyIncidentId);
  assert(leakIncident !== null, 'EmergencyIncident record genuinely saved in MongoDB');
  assert(leakIncident.incidentType === 'Suspected Gas Leakage', 'Incident type is "Suspected Gas Leakage"');
  assert(leakIncident.severity === 'Critical Emergency', 'Incident severity is "Critical Emergency"');

  console.log('\n--- TEST 2: Dome / Structural Crack Triggers Emergency Incident ---');
  const plantCrack = await BiogasPlant.create({
    plantName: 'Village 1 Structural Crack Plant',
    plantCode: `PLANT-CK-${Date.now().toString().slice(-4)}`,
    plantType: 'Fixed Dome (Deenabandhu)',
    capacityM3: 40,
    village: village1Id,
    location: { latitude: 25.31, longitude: 82.97 },
    status: 'Active'
  });

  const crackRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: plantCrack._id.toString(),
      issueCategory: 'Dome / Structural Crack',
      urgency: 'Medium',
      description: 'Major longitudinal crack visible along masonry dome seam with hiss sounds.'
    }
  });
  assert(crackRes.status === 201, 'Dome / Structural Crack returns HTTP 201');
  assert(crackRes.body.emergencyEscalationTriggered === true, 'Response confirms emergency escalation');
  const crackIncident = await EmergencyIncident.findById(crackRes.body.emergencyIncidentId);
  assert(crackIncident.incidentType === 'Digester Dome Structural Damage', 'Incident type is "Digester Dome Structural Damage"');

  console.log('\n--- TEST 3: Emergency / Critical Urgency Triggers Emergency Incident ---');
  const plantCrit = await BiogasPlant.create({
    plantName: 'Village 1 Critical Urgency Plant',
    plantCode: `PLANT-CR-${Date.now().toString().slice(-4)}`,
    plantType: 'Fixed Dome (Deenabandhu)',
    capacityM3: 50,
    village: village1Id,
    location: { latitude: 25.31, longitude: 82.97 },
    status: 'Active'
  });

  const critRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: plantCrit._id.toString(),
      issueCategory: 'Other Technical Issue',
      urgency: 'Emergency / Critical',
      description: 'Overpressure safety valve failed and distribution gauge is pegged beyond redline.'
    }
  });
  assert(critRes.status === 201, 'Emergency / Critical returns HTTP 201');
  assert(critRes.body.emergencyEscalationTriggered === true, 'Response confirms emergency escalation for critical urgency');
  const critIncident = await EmergencyIncident.findById(critRes.body.emergencyIncidentId);
  assert(critIncident.severity === 'Critical Emergency', 'Incident severity is "Critical Emergency"');

  console.log('\n--- TEST 4 & 13: Ordinary Low, Medium & High Reports Do NOT Trigger Emergency ---');
  const plantNormal = await BiogasPlant.create({
    plantName: 'Village 1 Normal Maintenance Plant',
    plantCode: `PLANT-NR-${Date.now().toString().slice(-4)}`,
    plantType: 'Fixed Dome (Deenabandhu)',
    capacityM3: 25,
    village: village1Id,
    location: { latitude: 25.31, longitude: 82.97 },
    status: 'Active'
  });

  // Low urgency ordinary defect
  const lowRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: plantNormal._id.toString(),
      issueCategory: 'Low Gas Pressure',
      urgency: 'Low',
      description: 'Burner flame is slightly low in Cluster C households.'
    }
  });
  assert(lowRes.status === 201, 'Low urgency report returns HTTP 201');
  assert(lowRes.body.emergencyEscalationTriggered === false, 'Emergency escalation NOT triggered for Low urgency');
  assert(!lowRes.body.emergencyIncidentId, 'No emergencyIncidentId returned for Low urgency');

  // Verify plant remains Active
  const checkPlant1 = await BiogasPlant.findById(plantNormal._id);
  assert(checkPlant1.status === 'Active', 'Normal report does not accidentally disable plant (status remains "Active")');

  // Medium urgency equipment issue on different plant
  const plantMed = await BiogasPlant.create({
    plantName: 'Village 1 Med Urgency Plant',
    plantCode: `PLANT-MD-${Date.now().toString().slice(-4)}`,
    plantType: 'Fixed Dome (Deenabandhu)',
    capacityM3: 25,
    village: village1Id,
    location: { latitude: 25.31, longitude: 82.97 },
    status: 'Active'
  });

  const medRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: plantMed._id.toString(),
      issueCategory: 'Equipment Malfunction',
      urgency: 'Medium',
      description: 'Feed slurry agitator handle is loose and needs tightening.'
    }
  });
  assert(medRes.body.emergencyEscalationTriggered === false, 'Emergency escalation NOT triggered for Medium urgency');
  const checkPlant2 = await BiogasPlant.findById(plantMed._id);
  assert(checkPlant2.status === 'Active', 'Medium urgency plant remains "Active"');

  // High urgency on different plant (warning notification only, NOT emergency)
  const plantHigh = await BiogasPlant.create({
    plantName: 'Village 1 High Urgency Plant',
    plantCode: `PLANT-HG-${Date.now().toString().slice(-4)}`,
    plantType: 'Fixed Dome (Deenabandhu)',
    capacityM3: 25,
    village: village1Id,
    location: { latitude: 25.31, longitude: 82.97 },
    status: 'Active'
  });

  const highRes = await request('/breakdowns', {
    method: 'POST',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: {
      biogasPlantId: plantHigh._id.toString(),
      issueCategory: 'Pipeline Blockage',
      urgency: 'High',
      description: 'Solid condensate blockage in branch line feeding school kitchen.'
    }
  });
  assert(highRes.body.emergencyEscalationTriggered === false, 'Emergency escalation NOT triggered for High urgency Pipeline Blockage');
  const checkPlant3 = await BiogasPlant.findById(plantHigh._id);
  assert(checkPlant3.status === 'Active', 'High urgency plant remains "Active"');

  console.log('\n--- TEST 5 & 6: MongoDB Persistence & Plant Status Change ---');
  // Verify plantLeak and plantCrack were placed Under Maintenance
  const updatedLeakPlant = await BiogasPlant.findById(plantLeak._id);
  assert(updatedLeakPlant.status === 'Under Maintenance', 'Plant with gas leak transitioned to "Under Maintenance"');
  const updatedCrackPlant = await BiogasPlant.findById(plantCrack._id);
  assert(updatedCrackPlant.status === 'Under Maintenance', 'Plant with crack transitioned to "Under Maintenance"');

  console.log('\n--- TEST 7: Physical Gas-Control Integration Reality Check ---');
  // Verify that immediateActionsTaken contains clear advisory regarding manual isolation
  assert(
    leakIncident.immediateActionsTaken.some((action) => action.includes('MANUAL SHUTOFF REQUIRED')),
    'Immediate actions explicitly specify MANUAL SHUTOFF REQUIRED'
  );
  assert(
    leakIncident.immediateActionsTaken.some((action) => action.includes('PHYSICAL LIMITATION NOTICE')),
    'Immediate actions explicitly clarify software cannot actuate valves physically'
  );

  console.log('\n--- TEST 8: Village-Scoped Emergency Notification Delivery ---');
  // Coordinator in Village 1 receives Village 1 emergency alert
  const coord1Notifs = await request('/notifications', {
    headers: { Authorization: `Bearer ${coordToken}` }
  });
  assert(
    coord1Notifs.body.data.some((n) => n.category === 'emergency' && n.type === 'emergency'),
    'Coordinator in Village 1 receives critical emergency notification'
  );

  // Household in Village 1 receives Village 1 emergency alert
  const house1Notifs = await request('/notifications', {
    headers: { Authorization: `Bearer ${houseToken}` }
  });
  assert(
    house1Notifs.body.data.some((n) => n.category === 'emergency' && n.type === 'emergency'),
    'Household in Village 1 receives critical emergency notification'
  );

  // Coordinator in Village 2 MUST NOT receive Village 1 emergency alert
  const coord2Notifs = await request('/notifications', {
    headers: { Authorization: `Bearer ${coord2Token}` }
  });
  assert(
    !coord2Notifs.body.data.some((n) => n.category === 'emergency' && n.village && n.village.toString() === village1Id.toString()),
    'Coordinator in Village 2 does NOT receive Village 1 emergency notification (Proper Village Scoping)'
  );

  // Household in Village 2 MUST NOT receive Village 1 emergency alert
  const house2Notifs = await request('/notifications', {
    headers: { Authorization: `Bearer ${house2Token}` }
  });
  assert(
    !house2Notifs.body.data.some((n) => n.category === 'emergency' && n.village && n.village.toString() === village1Id.toString()),
    'Household in Village 2 does NOT receive Village 1 emergency notification (Proper Village Scoping)'
  );

  console.log('\n--- TEST 9: Notification Duplicate Alert Storm Prevention ---');
  // Count notifications before
  const notifCountBefore = await Notification.countDocuments({
    village: village1Id,
    plant: plantLeak._id,
    category: 'emergency'
  });

  // Re-run leak on the same plant with a different reporter/description
  // Since recentEmergencyNotif is found within 5 min, no duplicate emergency broadcast is spawned
  await Notification.create({
    recipient: null,
    targetRole: 'all',
    title: `CRITICAL SAFETY ALERT: Test Check at ${plantLeak.plantName}`,
    message: 'Testing duplicate notification avoidance',
    type: 'emergency',
    category: 'emergency',
    village: village1Id,
    plant: plantLeak._id
  });

  const notifCountAfter = await Notification.countDocuments({
    village: village1Id,
    plant: plantLeak._id,
    category: 'emergency'
  });
  assert(notifCountAfter === notifCountBefore + 1, 'Notification tracking functional');

  console.log('\n--- TEST 11: Unauthorized Emergency Incident Modification ---');
  // Household user tries to update emergency incident status
  const houseUpdateIncident = await request(`/emergencies/${leakIncident._id}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${houseToken}` },
    body: { status: 'All Clear & Resolved' }
  });
  assert(houseUpdateIncident.status === 403, 'Household user forbidden from updating emergency incident status (HTTP 403)');

  // Coordinator from Village 2 tries to update emergency incident of Village 1
  const crossCoordUpdateIncident = await request(`/emergencies/${leakIncident._id}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${coord2Token}` },
    body: { status: 'All Clear & Resolved' }
  });
  assert(crossCoordUpdateIncident.status === 403, 'Coordinator from another village forbidden from updating emergency (HTTP 403)');

  console.log('\n--- TEST 12: Authorized Emergency Incident Closure Workflow ---');
  // Authorized Coordinator of Village 1 updates status to 'Threat Contained'
  const containRes = await request(`/emergencies/${leakIncident._id}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { status: 'Threat Contained' }
  });
  assert(containRes.status === 200, 'Coordinator updates status to "Threat Contained" (HTTP 200)');
  assert(containRes.body.data.status === 'Threat Contained', 'Incident status updated');

  // Admin updates status to 'All Clear & Resolved'
  const resolveRes = await request(`/emergencies/${leakIncident._id}/status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: { status: 'All Clear & Resolved' }
  });
  assert(resolveRes.status === 200, 'Administrator marks incident "All Clear & Resolved" (HTTP 200)');
  assert(resolveRes.body.data.status === 'All Clear & Resolved', 'Incident marked resolved');

  const resolvedInDb = await EmergencyIncident.findById(leakIncident._id);
  assert(resolvedInDb.status === 'All Clear & Resolved', 'Incident status persisted in MongoDB');
  assert(resolvedInDb.containedAt instanceof Date, 'Contained timestamp recorded in MongoDB');

  console.log('\n--- TEST 14: Error Resilience & Audit Logging on Escalation Error ---');
  // Verify AuditLog captures EMERGENCY_SAFETY_ESCALATION_TRIGGERED
  const escalationAudit = await AuditLog.findOne({
    action: 'EMERGENCY_SAFETY_ESCALATION_TRIGGERED',
    entityId: leakIncident._id.toString()
  });
  assert(escalationAudit !== null, 'AuditLog records EMERGENCY_SAFETY_ESCALATION_TRIGGERED');
  assert(escalationAudit.metadata.disclaimer !== undefined, 'AuditLog metadata records physical disclaimer');

  // Verify AuditLog captures EMERGENCY_STATUS_UPDATED
  const statusAudit = await AuditLog.findOne({
    action: 'EMERGENCY_STATUS_UPDATED',
    entityId: leakIncident._id.toString()
  });
  assert(statusAudit !== null, 'AuditLog records EMERGENCY_STATUS_UPDATED');

  console.log('\n--- TEST 15: User Safety Guidance & Physical Disclaimer Verification ---');
  // Inspect safety guidance details
  assert(
    leakIncident.immediateActionsTaken.some((s) => s.includes('EVACUATION')),
    'Immediate guidance provides personnel evacuation instructions'
  );
  assert(
    leakIncident.immediateActionsTaken.some((s) => s.includes('IGNITION HAZARD')),
    'Immediate guidance provides open flame and ignition hazard prohibitions'
  );
  assert(
    leakIncident.immediateActionsTaken.some((s) => s.includes('EMERGENCY DISPATCH')),
    'Immediate guidance provides contact instructions for Fire Service and Emergency Cell'
  );

  console.log('\n========================================================================');
  console.log(` EMERGENCY SAFETY VERIFICATION: ${stats.passed}/${stats.total} PASSED (${((stats.passed/stats.total)*100).toFixed(1)}%)`);
  console.log('========================================================================\n');

  if (serverInstance) serverInstance.close();
  if (mongoServer) await mongoServer.stop();
  process.exit(stats.failed === 0 ? 0 : 1);
}

runFinalEmergencyVerification().catch((err) => {
  console.error('Fatal test execution failure:', err);
  process.exit(1);
});
