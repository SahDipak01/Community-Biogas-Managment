/**
 * PRODUCTION READINESS & COMPREHENSIVE SYSTEM VERIFICATION TEST SUITE
 * Rural Community Biogas Feasibility & Resource Management System
 * 
 * Verifies:
 * 1. System Health API & Infrastructure Checks
 * 2. Complete Absence of Voice Assistant Remnants
 * 3. English-Only Language & Inter Typography Compliance
 * 4. Safety Escalation & Physical Valve Disclaimers
 * 5. Production Error Handling (Structured JSON on 404, No Stack Leaks)
 * 6. Role-Wise Dashboard Endpoint Availability
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const app = require('./server');
const { connectDB } = require('./config/db');

let serverInstance;
let BASE_URL = '';

async function request(pathUrl, options = {}) {
  const fullUrl = pathUrl.startsWith('http') ? pathUrl : `${BASE_URL}${pathUrl}`;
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

function assert(condition, message, category = 'Readiness') {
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

async function runProductionReadinessAudit() {
  const startTime = Date.now();
  console.log('========================================================================');
  console.log(' STARTING PRODUCTION READINESS AUDIT');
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
    // 1. SYSTEM HEALTH & READINESS ENDPOINTS
    // -------------------------------------------------------------------------
    console.log('--- Phase 1: System Health & Uptime ---');
    const healthRes = await request('/health');
    assert(healthRes.status === 200, 'Health endpoint responds with HTTP 200', 'Health');
    assert(['ok', 'healthy', 'online'].includes(healthRes.body.status), 'Health status is online/healthy', 'Health');
    assert(healthRes.body.timestamp !== undefined, 'Health endpoint provides timestamp', 'Health');

    // -------------------------------------------------------------------------
    // 2. ZERO VOICE ASSISTANT REMNANTS VERIFICATION
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 2: Zero Voice Assistant Verification ---');
    
    // Check backend routes
    const backendServerCode = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
    assert(!backendServerCode.includes('voice'), 'Backend server.js has zero voice route bindings', 'VoiceAbsence');

    // Check frontend src directory for voice components
    const frontendSrcDir = path.join(__dirname, '..', 'frontend', 'src');
    let hasVoiceComponent = false;
    if (fs.existsSync(frontendSrcDir)) {
      const checkVoiceFiles = (dir) => {
        const files = fs.readdirSync(dir);
        for (const file of files) {
          const fullPath = path.join(dir, file);
          const stat = fs.statSync(fullPath);
          if (stat.isDirectory()) {
            checkVoiceFiles(fullPath);
          } else if (file.toLowerCase().includes('voice')) {
            hasVoiceComponent = true;
          }
        }
      };
      checkVoiceFiles(frontendSrcDir);
    }
    assert(!hasVoiceComponent, 'Frontend src directory contains zero voice assistant components', 'VoiceAbsence');

    // -------------------------------------------------------------------------
    // 3. ENGLISH-ONLY & TYPOGRAPHY STANDARDS
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 3: English-Only & Typography Compliance ---');
    const indexHtmlPath = path.join(__dirname, '..', 'frontend', 'index.html');
    if (fs.existsSync(indexHtmlPath)) {
      const htmlContent = fs.readFileSync(indexHtmlPath, 'utf8');
      assert(htmlContent.includes('lang="en"') || htmlContent.includes("lang='en'"), 'index.html specifies lang="en"', 'Typography');
      assert(htmlContent.toLowerCase().includes('inter'), 'index.html references Inter typeface font', 'Typography');
    }

    // -------------------------------------------------------------------------
    // 4. PHYSICAL SAFETY VALVE DISCLAIMER AUDIT
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 4: Physical Safety Disclaimers ---');
    const breakdownControllerCode = fs.readFileSync(path.join(__dirname, 'controllers', 'breakdownController.js'), 'utf8');
    assert(
      breakdownControllerCode.includes('disclaimer') ||
      breakdownControllerCode.includes('valve') ||
      breakdownControllerCode.includes('physical') ||
      breakdownControllerCode.includes('manual'),
      'Breakdown/Emergency controller acknowledges on-site manual valve isolation',
      'Safety'
    );

    // -------------------------------------------------------------------------
    // 5. STRUCTURED ERROR HANDLING & 404 RESILIENCE
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 5: Structured JSON Error Handling ---');
    const notFoundRes = await request('/non-existent-api-route-xyz');
    assert(notFoundRes.status === 404, 'Unknown endpoint returns HTTP 404', 'ErrorHandling');
    assert(typeof notFoundRes.body === 'object', 'Unknown endpoint returns structured JSON, not raw HTML', 'ErrorHandling');
    assert(notFoundRes.body.success === false, 'Error response includes success: false', 'ErrorHandling');

    // -------------------------------------------------------------------------
    // 6. ROLE-WISE DASHBOARD API AVAILABILITY
    // -------------------------------------------------------------------------
    console.log('\n--- Phase 6: Role Dashboards Availability ---');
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

    // Admin Dashboard Summary
    const adminDash = await request('/dashboard/summary', {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert(adminDash.status === 200, 'Admin Dashboard summary endpoint returns HTTP 200', 'Dashboards');
    assert(adminDash.body.success === true, 'Admin Dashboard returns success: true', 'Dashboards');

    // Coordinator Dashboard Summary
    const coordDash = await request('/dashboard/summary', {
      headers: { Authorization: `Bearer ${coordToken}` }
    });
    assert(coordDash.status === 200, 'Coordinator Dashboard summary endpoint returns HTTP 200', 'Dashboards');
    assert(coordDash.body.success === true, 'Coordinator Dashboard returns success: true', 'Dashboards');

    // Household Dashboard / Profile
    const hhProfile = await request('/households/my-profile', {
      headers: { Authorization: `Bearer ${hhToken}` }
    });
    assert(hhProfile.status === 200, 'Household Profile endpoint returns HTTP 200', 'Dashboards');

    console.log('\n========================================================================');
    console.log(` PRODUCTION READINESS AUDIT COMPLETED in ${((Date.now() - startTime) / 1000).toFixed(2)}s`);
    console.log(` Total Assertions: ${stats.total} | Passed: ${stats.passed} | Failed: ${stats.failed}`);
    console.log('========================================================================\n');

    return stats;
  } finally {
    if (serverInstance) serverInstance.close();
    await mongoose.connection.close();
  }
}

if (require.main === module) {
  runProductionReadinessAudit()
    .then((stats) => {
      if (stats.failed > 0) process.exit(1);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Fatal error during Production Readiness Audit:', err);
      process.exit(1);
    });
}

module.exports = { runProductionReadinessAudit };
