# Rural Community Biogas Feasibility and Resource Management System

## Live Deployments & Links

- **Frontend Application (GitHub Pages):** [https://sahdipak01.github.io/Community-Biogas-Managment/](https://sahdipak01.github.io/Community-Biogas-Managment/)
- **Backend API (Railway Production):** [https://biogas-web-app-production.up.railway.app/api](https://biogas-web-app-production.up.railway.app/api)
- **API Health Check:** [https://biogas-web-app-production.up.railway.app/api/health](https://biogas-web-app-production.up.railway.app/api/health)
- **GitHub Source Repository:** [https://github.com/SahDipak01/Community-Biogas-Managment](https://github.com/SahDipak01/Community-Biogas-Managment)

## About the Project

A full-stack MERN-based web application designed to help rural communities assess biogas plant feasibility, manage organic waste resources, monitor biogas production, and promote sustainable energy generation through community-based resource sharing.

The system supports households, village coordinators, and administrators through centralized resource management, feasibility analysis, plant monitoring, and geographical visualization.

## Key Features

- **Admin Management:** Manage villages, users, households, biogas plants, and government schemes.
- **Village Management:** Maintain village information, household registrations, cattle records, and community resources.
- **Biogas Feasibility Calculator:** Evaluate biogas production potential, recommended plant capacity, installation costs, subsidies, savings, and estimated payback period.
- **Smart Waste Collection Scheduling:** Doorstep pickup requests, multi-waste categorization (cattle dung, kitchen waste, agricultural residues), worker scheduling, collection verification, and missed pickup reporting.
- **Plant Breakdown & Technical Issue Tracking:** Defect logging, severity tagging, technician dispatch, maintenance resolution, and audit logs.
- **Community Grievance & Feedback Redressal:** Escalated citizen ticketing, coordinator resolution tracking, and household satisfaction ratings.
- **Gas Supply Interruption Notices:** Planned maintenance and emergency outage broadcasts with estimated restoration windows.
- **Digestate & Bio-Slurry Marketplace:** Nutrient-tested (NPK) liquid bio-slurry batch tracking and agricultural farmer reservations.
- **Government Subsidies & Schemes:** Direct MNRE / GOBARdhan Central Financial Assistance application and multi-stage verification.
- **Financial Transparency & Immutable Ledger:** Community contribution credits, expenditure tracking, and tamper-evident counter-entry reversals.
- **Offline Data & Synchronization Hub:** Browser-cached IndexedDB field logging with deterministic, idempotent server synchronization.
- **Feedstock Management:** Track daily organic waste collection, including cattle dung, agricultural residues, and kitchen waste.
- **Community Resource Sharing:** Combine organic waste contributions from multiple households to support shared biogas plants.
- **Plant Monitoring & Kinetic Digital Twin:** Real-time biochemical telemetry (pH, temperature, pressure), automatic hazard alert triggering, and predictive kinetic simulations.
- **Linear Route & Siting Optimizer:** Optimize transport collection routes and community digester centroid placement.
- **GIS Mapping:** Visualize households, biogas plants, waste collection points, and potential community plant locations using interactive maps.
- **Reports and Analytics:** Monitor biogas production, resource availability, household contributions, and overall system performance.

## User Roles

- **Administrator:** Manages the overall system, users, villages, plants, government schemes, and reports.
- **Village Coordinator:** Manages village households, cattle records, daily waste collection, community contributions, and plant monitoring.
- **Household User:** Manages household information, tracks cattle and waste contributions, evaluates biogas feasibility, and monitors plant performance.

## Demo Login Credentials

Use the following credentials to access the application with different user roles.

| User Role | Email | Password |
|---|---|---|
| Administrator | admin@biogas.gov.in | Admin@123 |
| Village Coordinator | coordinator@biogas.gov.in | Coord@123 |
| Household User | household@biogas.gov.in | House@123 |

**Note:** These are demonstration credentials. Use them only for testing and evaluation. Do not use real government accounts or production credentials.

## Technology Stack

- **Frontend:** React.js 18, Vite, Tailwind CSS
- **Backend:** Node.js, Express.js
- **Database:** MongoDB, Mongoose
- **Authentication:** JWT, bcrypt.js
- **Libraries:** Axios, React Router DOM, Recharts, Leaflet, OpenStreetMap, Lucide React

## Installation & Local Setup

### 1. Clone the Repository
```bash
git clone https://github.com/SahDipak01/Community-Biogas-Managment.git
cd Community-Biogas-Managment
```

### 2. Install Dependencies
```bash
# Install both backend and frontend dependencies
npm run install:all
```

### 3. Environment Configuration
Copy the placeholder environment configuration:
```bash
cp .env.example backend/.env
```
> **Zero-Setup Database Notice:** If a local MongoDB instance is not active, the backend automatically starts an in-memory MongoDB database pre-seeded with all 14 operational collections (households, plants, feedstock, schemes, and telemetry) for immediate evaluation.

### 4. Start the Application
```bash
# Option A: Start backend server
npm run server

# Option B: Start frontend client
npm run client
```
Open [http://localhost:3000](http://localhost:3000) (or Vite assigned port) in your browser.

## Testing & Quality Assurance

The system includes three comprehensive automated test suites providing 157 automated assertions across all architectural layers:

```bash
# Suite 1: Master QA Test Suite (Authentication, RBAC, Feedstock, Telemetry, GIS & Analytics - 70 tests)
npm test

# Suite 2: Role Separation, IDOR Security & Cross-Role Workflows (Admin, Coordinator, Household - 60 tests)
node backend/test_master_role_verification.js

# Suite 3: Advanced Community Features & Idempotent Sync (Pickups, Breakdowns, Grievances, Outages - 27 tests)
node backend/test_advanced_features.js
```

## Project Objective

To develop a centralized digital platform that promotes renewable energy adoption in rural communities by evaluating biogas feasibility, improving organic waste management, encouraging community resource sharing, and supporting sustainable rural development.
