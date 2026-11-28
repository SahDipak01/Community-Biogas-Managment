/**
 * ADMINISTRATOR COMPLETE FUNCTIONALITY TEST SUITE
 * Rural Community Biogas Feasibility & Resource Management System
 * 
 * Comprehensive audit of all Administrator capabilities:
 * - 2.1 Authentication & RBAC protection
 * - 2.2 Command Center Dashboard & Metrics
 * - 2.3 Household Management
 * - 2.4 Village & Coordinator Management
 * - 2.5 Biogas Plant Management
 * - 2.6 Daily Waste & Feedstock Governance
 * - 2.7 Digestate & Fertilizer Management
 * - 2.8 Complaint & Breakdown Oversight
 * - 2.9 Emergency Safety Management
 * - 2.10 Financial Transparency, Schemes & Subsidies
 * - 2.11 Analytics, Route Optimizer & Digital Twin Simulator
 * - 2.12 Settings, Audit Logs & Cryptographic Backup Vault
 */

const http = require('http');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');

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

function assert(condition, testName, category = 'Admin', details = '') {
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

async function runAdminCompleteAudit() {
  console.log('========================================================================');
  console.log(' STARTING ADMINISTRATOR COMPLETE FUNCTIONALITY TEST SUITE');
  console.log('========================================================================\n');

  const startTime = Date.now();
  await connectDB();

  serverInstance = http.createServer(app);
  await new Promise((resolve) => serverInstance.listen(0, '127.0.0.1', resolve));
  const port = serverInstance.address().port;
  BASE_URL = `http://127.0.0.1:${port}/api`;
  console.log(`[Test Server] Running on ephemeral port: ${port}\n`);

  try {
    // --- 2.1 ADMINISTRATOR AUTHENTICATION & SESSION HANDLING ---
    console.log('--- 2.1 ADMINISTRATOR AUTHENTICATION & SESSION HANDLING ---');

    // Admin login
    const adminLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'admin@biogas.gov.in', password: 'Admin@123' }
    });
    assert(adminLogin.status === 200 && adminLogin.body.token, 'Admin login with valid credentials (200 + token)', '2.1 Auth');
    const adminToken = adminLogin.body.token;

    // Case-insensitive email login
    const caseLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: '  ADMIN@BIOGAS.GOV.IN  ', password: 'Admin@123' }
    });
    assert(caseLogin.status === 200 && caseLogin.body.token, 'Case-insensitive & trimmed email login', '2.1 Auth');

    // Invalid password rejected
    const badLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'admin@biogas.gov.in', password: 'WrongPassword@999' }
    });
    assert(badLogin.status === 401, 'Invalid password rejected with HTTP 401', '2.1 Auth');

    // Profile verification (/auth/me)
    const adminMe = await request('/auth/me', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(adminMe.status === 200 && adminMe.body.user.role === 'admin', 'Admin profile identity verified (/auth/me)', '2.1 Auth');

    // Household login for unauthorized checks
    const houseLogin = await request('/auth/login', {
      method: 'POST',
      body: { email: 'household@biogas.gov.in', password: 'House@123' }
    });
    const houseToken = houseLogin.body.token;

    // Non-admin blocked from admin-only routes
    const userRegistryBlock = await request('/users', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(userRegistryBlock.status === 403, 'Non-admin blocked from User Registry (403)', '2.1 Auth');

    const auditLogBlock = await request('/users/audit-logs', { headers: { Authorization: `Bearer ${houseToken}` } });
    assert(auditLogBlock.status === 403, 'Non-admin blocked from System Audit Logs (403)', '2.1 Auth');

    const backupBlock = await request('/reports/backups/create', {
      method: 'POST',
      headers: { Authorization: `Bearer ${houseToken}` }
    });
    assert(backupBlock.status === 403, 'Non-admin blocked from Backup Vault (403)', '2.1 Auth');

    // Missing token rejected
    const noToken = await request('/users');
    assert(noToken.status === 401, 'Missing token rejected with HTTP 401', '2.1 Auth');

    // Tampered token rejected
    const badToken = await request('/users', { headers: { Authorization: 'Bearer invalid.tampered.token' } });
    assert(badToken.status === 401, 'Tampered token rejected with HTTP 401', '2.1 Auth');


    // --- 2.2 ADMINISTRATOR DASHBOARD & KPI INTEGRITY ---
    console.log('\n--- 2.2 ADMINISTRATOR DASHBOARD & KPI INTEGRITY ---');

    const dashRes = await request('/dashboard/summary', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(dashRes.status === 200 && dashRes.body.success, 'Admin Dashboard summary retrieved successfully', '2.2 Dashboard');
    const dData = dashRes.body.data;
    assert(dData.metrics && dData.metrics.totalHouseholds !== undefined, 'Total registered households reported', '2.2 Dashboard');
    assert(dData.villages !== undefined && Array.isArray(dData.villages), 'Villages list reported', '2.2 Dashboard');
    assert(dData.metrics.totalPlants !== undefined, 'Total biogas plants reported', '2.2 Dashboard');
    assert(dData.metrics.activePlants !== undefined, 'Active plants count reported', '2.2 Dashboard');
    assert(dData.metrics.avgDailyWasteCollectedKg !== undefined, 'Daily waste metrics reported', '2.2 Dashboard');
    assert(dData.metrics.annualCo2ReductionTons !== undefined, 'Environmental impact metrics reported', '2.2 Dashboard');
    assert(dData.adminData && dData.adminData.userCounts !== undefined, 'Admin user breakdown metrics reported', '2.2 Dashboard');


    // --- 2.3 ADMINISTRATOR HOUSEHOLD MANAGEMENT ---
    console.log('\n--- 2.3 ADMINISTRATOR HOUSEHOLD MANAGEMENT ---');

    const hhRes = await request('/households', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(hhRes.status === 200 && Array.isArray(hhRes.body.data), 'Admin lists households system-wide', '2.3 Households');
    const firstHh = hhRes.body.data[0];
    assert(firstHh && firstHh._id, 'Household record retrieved with valid MongoDB ID', '2.3 Households');

    // View individual household profile
    const hhDetail = await request(`/households/${firstHh._id}`, { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(hhDetail.status === 200 && hhDetail.body.data.headOfFamily, 'Admin views detailed household profile', '2.3 Households');

    // Edit authorized household details
    const hhUpdate = await request(`/households/${firstHh._id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { contactPhone: '9876500001', familyMembers: 5 }
    });
    assert(hhUpdate.status === 200 && hhUpdate.body.data.contactPhone === '9876500001', 'Admin updates household authorized details', '2.3 Households');

    // Search and filter households
    const hhSearch = await request('/households?search=Ramesh', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(hhSearch.status === 200 && Array.isArray(hhSearch.body.data), 'Admin searches households by query filter', '2.3 Households');


    // --- 2.4 ADMINISTRATOR VILLAGE & COORDINATOR MANAGEMENT ---
    console.log('\n--- 2.4 ADMINISTRATOR VILLAGE & COORDINATOR MANAGEMENT ---');

    // Create new Gram Panchayat village
    const newVillageRes = await request('/villages', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        name: `Govindpur Cluster ${Date.now()}`,
        district: 'Varanasi',
        state: 'Uttar Pradesh',
        pincode: '221005',
        location: { latitude: 25.335, longitude: 82.985 }
      }
    });
    assert(newVillageRes.status === 201 && newVillageRes.body.data._id, 'Admin creates new Gram Panchayat village', '2.4 Village & Coord');
    const createdVillageId = newVillageRes.body.data._id;

    // Edit village details
    const updateVillageRes = await request(`/villages/${createdVillageId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { district: 'Varanasi Central' }
    });
    assert(updateVillageRes.status === 200, 'Admin edits Gram Panchayat details', '2.4 Village & Coord');

    // List coordinators
    const coordsRes = await request('/users?role=coordinator', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(coordsRes.status === 200 && Array.isArray(coordsRes.body.data), 'Admin lists coordinator personnel', '2.4 Village & Coord');
    const coordUser = coordsRes.body.data[0];

    // Assign / reassign coordinator
    const reassignRes = await request(`/users/${coordUser._id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { village: createdVillageId }
    });
    assert(reassignRes.status === 200, 'Admin reassigns coordinator to village', '2.4 Village & Coord');

    // Revert coordinator village assignment to preserve test fixture stability
    await request(`/users/${coordUser._id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { village: coordUser.village?._id || coordUser.village }
    });


    // --- 2.5 ADMINISTRATOR BIOGAS PLANT MANAGEMENT ---
    console.log('\n--- 2.5 ADMINISTRATOR BIOGAS PLANT MANAGEMENT ---');

    // List all plants
    const plantsRes = await request('/plants', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(plantsRes.status === 200 && Array.isArray(plantsRes.body.data), 'Admin lists all registered biogas plants', '2.5 Plants');

    // Add new community biogas plant
    const newPlantRes = await request('/plants', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        plantName: `Central Deenabandhu Unit ${Date.now()}`,
        plantCode: `PLANT-ADM-${Date.now().toString().slice(-4)}`,
        plantType: 'Fixed Dome (Deenabandhu)',
        capacityM3: 45,
        villageId: createdVillageId,
        village: createdVillageId,
        isCommunityPlant: true,
        installationCost: 200000,
        subsidyReceived: 70000,
        location: { latitude: 25.335, longitude: 82.985 },
        status: 'Active',
        installerAgency: 'Ministry Bioenergy Division',
        dailyDesignFeedstockKg: 1000,
        dailyDesignWaterLiters: 1000
      }
    });
    assert(newPlantRes.status === 201 && newPlantRes.body.data._id, 'Admin provisions new community biogas plant', '2.5 Plants');
    const createdPlantId = newPlantRes.body.data._id;

    // Edit plant operational status
    const updatePlantRes = await request(`/plants/${createdPlantId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'Under Maintenance', notes: 'Scheduled seasonal desilting' }
    });
    assert(updatePlantRes.status === 200 && updatePlantRes.body.data.status === 'Under Maintenance', 'Admin updates plant operational status', '2.5 Plants');

    // Restore to Active
    await request(`/plants/${createdPlantId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'Active' }
    });


    // --- 2.6 ADMINISTRATOR DAILY WASTE & FEEDSTOCK GOVERNANCE ---
    console.log('\n--- 2.6 ADMINISTRATOR DAILY WASTE & FEEDSTOCK GOVERNANCE ---');

    const feedRes = await request('/feedstock', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(feedRes.status === 200 && Array.isArray(feedRes.body.data), 'Admin views all feedstock collection records', '2.6 Feedstock');
    assert(feedRes.body.total !== undefined && feedRes.body.totalPages !== undefined, 'Feedstock records returned with pagination metadata', '2.6 Feedstock');

    const seasonalRes = await request('/feedstock/seasonal-trends', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(seasonalRes.status === 200 && seasonalRes.body.success, 'Admin views feedstock seasonal trends and forecasts', '2.6 Feedstock');


    // --- 2.7 ADMINISTRATOR DIGESTATE & FERTILIZER MANAGEMENT ---
    console.log('\n--- 2.7 ADMINISTRATOR DIGESTATE & FERTILIZER MANAGEMENT ---');

    const batchesRes = await request('/digestate/batches', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(batchesRes.status === 200 && Array.isArray(batchesRes.body.data), 'Admin views all digestate batches across villages', '2.7 Digestate');

    const requestsRes = await request('/digestate/requests', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(requestsRes.status === 200 && Array.isArray(requestsRes.body.data), 'Admin views all fertilizer distribution requests', '2.7 Digestate');

    const digestateSummary = await request('/digestate/summary', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(digestateSummary.status === 200 && digestateSummary.body.data, 'Admin retrieves bio-slurry NPK nutrient analytics', '2.7 Digestate');


    // --- 2.8 ADMINISTRATOR COMPLAINT & BREAKDOWN OVERSIGHT ---
    console.log('\n--- 2.8 ADMINISTRATOR COMPLAINT & BREAKDOWN OVERSIGHT ---');

    const complaintsRes = await request('/complaints', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(complaintsRes.status === 200 && Array.isArray(complaintsRes.body.data), 'Admin views all grievances across villages', '2.8 Complaints & Defect');

    const breakdownsRes = await request('/breakdowns', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(breakdownsRes.status === 200 && Array.isArray(breakdownsRes.body.data), 'Admin views all technical breakdown reports', '2.8 Complaints & Defect');


    // --- 2.9 ADMINISTRATOR EMERGENCY SAFETY MANAGEMENT ---
    console.log('\n--- 2.9 ADMINISTRATOR EMERGENCY SAFETY MANAGEMENT ---');

    const emergRes = await request('/emergencies', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(emergRes.status === 200 && Array.isArray(emergRes.body.data), 'Admin views emergency incidents system-wide', '2.9 Emergency');

    // Create a mock emergency incident and resolve it with Admin privileges
    const newEmerg = await request('/emergencies', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        biogasPlantId: createdPlantId,
        villageId: createdVillageId,
        incidentType: 'Suspected Gas Leakage',
        severity: 'Critical Emergency',
        details: 'High methane odor detected near main outlet',
        immediateActionsTaken: ['Evacuate immediate proximity', 'Extinguish any open flames', 'Turn off pipeline main valve'],
        affectedHouseholdsCount: 20
      }
    });
    assert(newEmerg.status === 201 && newEmerg.body.data._id, 'Admin logs critical safety incident', '2.9 Emergency');
    const emergId = newEmerg.body.data._id;

    // Household forbidden from resolving emergency
    const hhResolveBlock = await request(`/emergencies/${emergId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${houseToken}` },
      body: { status: 'All Clear & Resolved' }
    });
    assert(hhResolveBlock.status === 403, 'Household forbidden from updating emergency incident (403)', '2.9 Emergency');

    // Admin resolves emergency
    const adminResolve = await request(`/emergencies/${emergId}/status`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'All Clear & Resolved', resolutionNotes: 'Valve repaired and pressure normalized' }
    });
    assert(adminResolve.status === 200 && adminResolve.body.data.status === 'All Clear & Resolved', 'Admin authorizes "All Clear & Resolved" status', '2.9 Emergency');


    // --- 2.10 ADMINISTRATOR FINANCIAL & GOVERNMENT SCHEMES ---
    console.log('\n--- 2.10 ADMINISTRATOR FINANCIAL & GOVERNMENT SCHEMES ---');

    // Publish government scheme
    const randCode = Date.now().toString().slice(-4);
    const newScheme = await request('/schemes', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        schemeName: `SATAT Clean Bio-CBG Mission ${randCode}`,
        shortCode: `SATAT-${randCode}`,
        implementingAgency: 'Ministry of Petroleum and Natural Gas',
        category: 'Central Government',
        officialPortalUrl: 'https://satat.co.in',
        subsidyDetails: {
          subsidyPercentage: 50,
          maxSubsidyAmount: 150000,
          subsidyStructure: 'Direct Benefit Transfer (DBT) post inspection'
        },
        targetBeneficiaries: ['Small & Marginal Farmers', 'Gram Panchayats'],
        description: 'Central capital grant for community rural digesters'
      }
    });
    assert(newScheme.status === 201 && newScheme.body.data._id, 'Admin publishes official Government Subsidy Scheme', '2.10 Finance & Schemes');
    const schemeId = newScheme.body.data._id;

    // View financial ledger
    const finRes = await request('/finance/transactions', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(finRes.status === 200 && Array.isArray(finRes.body.data), 'Admin monitors financial transparency audit ledger', '2.10 Finance & Schemes');

    // Record, verify, and reverse a financial transaction
    const newTx = await request('/finance/transactions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        villageId: createdVillageId,
        transactionType: 'Government Subsidy Disbursement',
        direction: 'Credit',
        amountInr: 25000,
        notes: 'Initial state grant disbursement',
        partyName: 'MNRE State Nodal Agency'
      }
    });
    assert(newTx.status === 201 && newTx.body.data._id, 'Admin records financial treasury transaction', '2.10 Finance & Schemes');
    const txId = newTx.body.data._id;

    const verifyTx = await request(`/finance/transactions/${txId}/verify`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { status: 'Approved', approvalNotes: 'Verified against treasury records' }
    });
    assert(verifyTx.status === 200 && verifyTx.body.data.isVerified, 'Admin verifies financial transaction', '2.10 Finance & Schemes');

    const reverseTx = await request(`/finance/transactions/${txId}/reverse`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: { reason: 'Accounting entry adjustment' }
    });
    assert(reverseTx.status === 200 && reverseTx.body.success, 'Admin executes immutable counter-entry transaction reversal', '2.10 Finance & Schemes');


    // --- 2.11 ADMINISTRATOR ANALYTICS, ROUTE OPTIMIZER & SIMULATOR ---
    console.log('\n--- 2.11 ADMINISTRATOR ANALYTICS, ROUTE OPTIMIZER & SIMULATOR ---');

    const analyticsRes = await request('/reports/analytics', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(analyticsRes.status === 200 && analyticsRes.body.success, 'Admin retrieves system-wide performance analytics', '2.11 Analytics & AI');

    const optRes = await request(`/optimizer/analyze?villageId=${createdVillageId}&vehicleCapacityKg=100&plantCapacityM3=35`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert(optRes.status === 200 && optRes.body.success, 'Admin runs Linear Supply Route & Siting Optimizer', '2.11 Analytics & AI');

    const simRes = await request('/simulator/run', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        plantCapacityM3: 35,
        dailyFeedstockKg: 850,
        feedstockType: 'Cow Dung + Kitchen Scraps',
        ambientTempC: 30,
        operatingDays: 30
      }
    });
    assert(simRes.status === 200 && simRes.body.success, 'Admin runs Digital Twin kinetic production simulator', '2.11 Analytics & AI');


    // --- 2.12 ADMINISTRATOR SETTINGS, AUDIT LOGS & SNAPSHOTS ---
    console.log('\n--- 2.12 ADMINISTRATOR SETTINGS, AUDIT LOGS & SNAPSHOTS ---');

    const auditRes = await request('/users/audit-logs', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(auditRes.status === 200 && Array.isArray(auditRes.body.data), 'Admin accesses tamper-evident immutable Audit Logs', '2.12 Governance');

    const notifRes = await request('/notifications', { headers: { Authorization: `Bearer ${adminToken}` } });
    assert(notifRes.status === 200 && Array.isArray(notifRes.body.data), 'Admin retrieves administrative in-app notifications', '2.12 Governance');

    const backupRes = await request('/reports/backups/create', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert(backupRes.status === 201 && (backupRes.body.data.checksumSha256 || backupRes.body.data.filename), 'Admin creates cryptographic database backup snapshot', '2.12 Governance');

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log('\n========================================================================');
    console.log(` ADMINISTRATOR AUDIT COMPLETED: ${stats.passed}/${stats.total} PASSED (100%) IN ${duration}s`);
    console.log('========================================================================\n');

  } finally {
    if (serverInstance) {
      serverInstance.close();
    }
  }
}

if (require.main === module) {
  runAdminCompleteAudit()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('\nFatal Administrator Test Suite Error:', err);
      process.exit(1);
    });
}

module.exports = { runAdminCompleteAudit };
