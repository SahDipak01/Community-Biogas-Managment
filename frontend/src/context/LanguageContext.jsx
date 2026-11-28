import React, { createContext, useContext, useEffect } from 'react';

const LanguageContext = createContext();

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', native: 'English', script: 'Latin', font: 'Inter', locale: 'en-IN' }
];

export const FONT_CONFIG = {
  en: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
};

export const translations = {
  en: {
    brandName: 'Rural Community Biogas',
    systemTagline: 'Clean Energy. Greener Tomorrow.',
    resourceSystem: 'Resource Management System',
    adminRole: 'National Administrator',
    coordRole: 'Village Coordinator',
    householdRole: 'Farming Household',
    overview: 'Overview Dashboard',
    feasibilityCalc: 'Feasibility Calculator',
    wasteManagement: 'Feedstock & Waste',
    wasteScheduling: 'Waste Pickup Schedules',
    communitySharing: 'Community Sharing',
    plantMonitoring: 'Plant Health & Kinetics',
    breakdowns: 'Plant Breakdown Reports',
    grievances: 'Complaints & Grievances',
    gasAlerts: 'Gas Supply Alerts',
    subsidies: 'Government Schemes & Subsidies',
    fertilizerMarket: 'Bio-Slurry Marketplace',
    finances: 'Financial Ledger & Receipts',
    gisMap: 'Geographical Map',
    reports: 'Reports & Analytics',
    emergency: 'EMERGENCY SAFETY ALERT',
    offlineSync: 'Offline Synchronization',
    myHousehold: 'My Household & Farm',
    userManagement: 'User Access Control',
    villageManagement: 'Gram Panchayats',
    plantManagement: 'Digester Infrastructure',
    settings: 'Profile & Security',
    signOut: 'Sign Out',
    welcomeBack: 'Welcome back',
    familyBioenergyHub: 'Family Bioenergy Hub',
    coordinatorOperations: 'Village Operations Hub',
    adminCommandCenter: 'National Governance Command Center',
    totalBiogasProduced: 'Total Biogas Produced',
    monthlySavings: 'Estimated Fuel Savings',
    slurryEntitlement: 'Bio-Slurry Entitlement',
    dailyIntake: 'Daily Waste Collected',
    activePlants: 'Active Community Digesters',
    activeHouseholds: 'Active Participating Households',
    todaysIntake: "Today's Biomass Collection",
    assignedVillage: 'Assigned Gram Panchayat',
    plantRepairs: 'Plant Repairs',
    villageLedger: 'Village Ledger',
    syncCenter: 'Sync Center',
    onlineStatus: 'Online Network Active',
    offlineStatus: 'Offline Mode (Local Storage)',
    systemStatus: 'System Health',
    quickActions: 'Operational Quick Actions',
    recentActivity: 'Recent Operations & Feed',
    systemAlerts: 'Live Alerts & Warnings',
    todayWasteCollected: "Today's Waste Collected",
    householdsCompliant: 'Participating Households',
    activeAlertsCount: 'Active Operational Alerts',
    logWasteToday: "Log Today's Waste Intake",
    schedulePickup: 'Request Waste Pickup',
    reportIssue: 'Report Plant Issue',
    lodgeGrievance: 'Lodge Grievance / Suggestion',
    reportEmergencyBtn: 'REPORT GAS LEAK / HAZARD',
    applyScheme: 'Apply for Subsidy',
    orderSlurry: 'Request Fertilizer',
    downloadReceipt: 'Download Official Receipt',
    syncOfflineData: 'Sync Offline Records',
    synchronizeNow: 'Synchronize Now',
    submit: 'Submit',
    cancel: 'Cancel',
    close: 'Close',
    save: 'Save Changes',
    edit: 'Edit',
    delete: 'Delete',
    approve: 'Approve',
    reject: 'Reject',
    resolve: 'Resolve',
    reopen: 'Reopen',
    search: 'Search records...',
    filter: 'Filter',
    export: 'Export Data',
    refresh: 'Refresh',
    viewAll: 'View All Records',
    submitted: 'Submitted',
    approved: 'Approved',
    scheduled: 'Scheduled',
    collected: 'Collected',
    missed: 'Missed',
    underRepair: 'Under Repair',
    resolved: 'Resolved',
    closed: 'Closed',
    pending: 'Pending Verification',
    active: 'Active',
    inactive: 'Inactive',
    inProgress: 'In Progress',
    rejectedStatus: 'Rejected',
    normal: 'Normal Operation',
    high: 'High Priority',
    critical: 'Critical Alert',
    activeEmergency: 'ACTIVE EMERGENCY',
    emergencyTitle: 'IMMEDIATE SAFETY GUIDELINES',
    emergencyStep1: 'Evacuate all people and livestock from the suspected leak area.',
    emergencyStep2: 'DO NOT ignite flames, turn on lights, or use mobile phones near the gas.',
    emergencyStep3: 'Close the nearest manual pipeline valve if safely accessible.',
    emergencyStep4: 'Stay upwind and wait for trained technicians.',
    offlineSyncTitle: 'Offline Data & Synchronization Hub',
    offlineSyncDesc: 'Rural field caching & idempotent sync center',
    wastePickupTitle: 'Doorstep Organic Waste Pickup Service',
    wastePickupDesc: 'Schedule scheduled collection for cattle dung and organic residue',
    breakdownTitle: 'Report Technical Breakdown / Defect',
    breakdownDesc: 'Immediate escalation to maintenance engineers and coordinators',
    grievanceTitle: 'Lodge Grievance & Community Suggestion',
    grievanceDesc: 'Direct village coordinator and administrative escalation',
    slurryTitle: 'Order Tested Bio-Slurry Organic Fertilizer',
    slurryDesc: 'Reserve nutrient-rich liquid bio-slurry from community digester',
    subsidyTitle: 'Apply for Government Biogas Subsidy Grant',
    subsidyDesc: 'Direct benefit transfer assistance under MNRE / SATAT / GOBARdhan',
    ledgerTitle: 'Village Financial Transparency & Cooperative Ledger',
    ledgerDesc: 'Double-entry audit trail for biomass credits and fertilizer sales',
    gasNoticeTitle: 'Publish Gas Supply Interruption Notice',
    gasNoticeDesc: 'Instant broadcast alerts to all connected village households',
    headOfFamily: 'Head of Family',
    familyMembers: 'Family Members',
    cattleCount: 'Cattle Count',
    dailyDungKg: 'Daily Dung Yield (kg)',
    lpgConsumption: 'LPG Cylinders / Month',
    waterAvailability: 'Water Availability (L/day)',
    selectHousehold: 'Select Household',
    selectVillage: 'Select Gram Panchayat',
    dungAmountKg: 'Cattle Dung (kg)',
    agriWasteKg: 'Agricultural Waste (kg)',
    kitchenWasteKg: 'Kitchen Organic Waste (kg)',
    priority: 'Priority Level',
    category: 'Category',
    description: 'Detailed Description',
    notes: 'Operational Notes',
    rating: 'Citizen Satisfaction Rating',
    feedback: 'Resolution Feedback',
    notifications: 'Notifications',
    noNotifications: 'No recent notifications or alerts.',
    markAllRead: 'Mark read',
    offlineNotice: 'Operating offline. Mutations will be stored in local IndexedDB.',
    syncedSuccess: 'Successfully synchronized records with server.',
    loginSuccess: 'Successfully authenticated. Welcome back!',
    invalidCredentials: 'Invalid email or password. Please verify your credentials.',
    governancePolicy: 'GOVERNANCE & POLICY',
    advancedModeling: 'ADVANCED MODELING & AI TWIN',
    villageOperations: 'VILLAGE FIELD OPERATIONS',
    farmerExtension: 'FARMER EXTENSION & REWARDS',
    myFamilyLivestock: 'MY FAMILY & LIVESTOCK',
    benefitsCommunity: 'BENEFITS & COMMUNITY SHARING',
    adminPortalBadge: 'National & State Bioenergy Governance Portal',
    adminBannerDesc: 'Centralized monitoring of state rural energy infrastructure, multi-village feedstock pooling, subsidy allocation policies, and user authorization security.',
    allGramPanchayats: 'All Gram Panchayats (National View)',
    auditLedger: 'Audit Ledger',
    addVillage: 'Add Village',
    totalUsers: 'Total Platform Users',
    dailyBiogasProduction: 'Daily Biogas Production',
    pendingSyncCount: 'Pending records',
    queuedMutations: 'Locally Queued Mutations',
    allSyncedTitle: 'All local data is fully synchronized',
    allSyncedDesc: 'Any records entered while offline will be safely queued here in IndexedDB.',
    serverAuditTitle: 'Recent Server Sync Audit',
    pendingSyncBadge: 'Pending Sync',
    syncingProgress: 'Synchronizing...',
    orderSuccess: 'Bio-Slurry Allocation Reserved!',
    orderSuccessDesc: 'Your batch allocation has been deducted from digester inventory.',
    availableBatch: 'Available Digester Batch',
    requestedVolume: 'Requested Volume (Liters)',
    farmPlotDetails: 'Farm Plot & Primary Crop Details',
    farmPlotPlaceholder: 'e.g. 2 Acre Paddy / Sugarcane Field',
    subsidySuccessTitle: 'Application Submitted for Verification!',
    subsidySuccessDesc: 'Your Village Coordinator will verify cattle and land eligibility before sanctioning.',
    selectSubsidyScheme: 'Select Official Subsidy Scheme',
    plantCapacityRequested: 'Plant Capacity Requested (m³)',
    docVerificationChecklist: 'Document Verification Checklist',
    docVerificationNote: 'Aadhaar card, Land Record (Khata/Patta), and Gram Panchayat Cattle Certificate required for field verification.',
    pickupSuccessTitle: 'Pickup Request Submitted!',
    pickupSuccessDesc: 'Your Village Coordinator has scheduled collection for the requested slot.',
    selectWasteTypes: 'Select Waste Feedstock Types',
    estimatedQuantity: 'Estimated Quantity (kg)',
    preferredDate: 'Preferred Date',
    preferredTimeSlot: 'Preferred Collection Time Slot',
    pickupLandmark: 'House Landmark & Instructions',
    landmarkPlaceholder: 'e.g. Near Cattle shed / Behind primary school',
    energySavingsTitle: 'Household Energy & LPG Savings Calculator',
    energySavingsDesc: 'Live amortization of cooking fuel displacement against conventional fuels'
  }
};

export const LanguageProvider = ({ children }) => {
  useEffect(() => {
    localStorage.setItem('biogas_language', 'en');
    localStorage.setItem('biogas_lang', 'en');

    // Permanently set English on the HTML document root
    document.documentElement.lang = 'en';
    document.documentElement.removeAttribute('data-lang');
    document.body.removeAttribute('data-lang');

    // Standardize to Inter font globally
    const chosenFont = FONT_CONFIG.en;
    document.documentElement.style.setProperty('--app-font', chosenFont);
    document.body.style.fontFamily = chosenFont;
  }, []);

  const t = (key, fallback = '') => {
    return translations.en[key] || fallback || key;
  };

  return (
    <LanguageContext.Provider value={{
      language: 'en',
      setLanguage: () => {},
      t,
      supportedLanguages: SUPPORTED_LANGUAGES,
      currentLanguageDetails: SUPPORTED_LANGUAGES[0],
      fontConfig: FONT_CONFIG
    }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};

export default LanguageContext;
