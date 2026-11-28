const mongoose = require('mongoose');
const PlantBreakdownReport = require('../models/PlantBreakdownReport');
const BiogasPlant = require('../models/BiogasPlant');
const EmergencyIncident = require('../models/EmergencyIncident');
const Notification = require('../models/Notification');
const Household = require('../models/Household');
const AuditLog = require('../models/AuditLog');
const { getNextSequence } = require('../utils/atomicSequence');

const VALID_CATEGORIES = [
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

const VALID_URGENCIES = ['Low', 'Medium', 'High', 'Emergency / Critical'];

// @desc    Get plant breakdown reports
// @route   GET /api/breakdowns
// @access  Private
const getBreakdowns = async (req, res, next) => {
  try {
    const { status, plantId, villageId, urgency } = req.query;
    const query = {};

    if (req.user.role === 'coordinator' && req.user.village) {
      query.village = req.user.village._id || req.user.village;
    } else if (villageId && villageId !== 'all') {
      query.village = villageId;
    }

    if (plantId && plantId !== 'all') {
      query.biogasPlant = plantId;
    }

    if (status && status !== 'all') {
      query.status = status;
    }

    if (urgency && urgency !== 'all') {
      query.urgency = urgency;
    }

    const reports = await PlantBreakdownReport.find(query)
      .populate('biogasPlant', 'plantName plantCode capacityM3 plantType location')
      .populate('village', 'name district state')
      .populate('reportedBy', 'name role email')
      .sort({ createdAt: -1 })
      .limit(100);

    const counts = {
      total: reports.length,
      open: reports.filter((r) => !['Resolved', 'Verified', 'Closed'].includes(r.status)).length,
      critical: reports.filter((r) => r.urgency === 'Emergency / Critical').length,
      resolved: reports.filter((r) => ['Resolved', 'Verified', 'Closed'].includes(r.status)).length
    };

    res.json({
      success: true,
      count: reports.length,
      summary: counts,
      data: reports
    });
  } catch (error) {
    console.error('breakdownController reportBreakdown error:', error);
    next(error);
  }
};

// @desc    Get single breakdown report by ID
// @route   GET /api/breakdowns/:id
// @access  Private
const getBreakdownById = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid Breakdown Report ID format.' });
    }

    const report = await PlantBreakdownReport.findById(req.params.id)
      .populate('biogasPlant', 'plantName plantCode capacityM3 plantType location')
      .populate('village', 'name district state')
      .populate('reportedBy', 'name role email')
      .populate('verifiedBy', 'name role email');

    if (!report) {
      return res.status(404).json({ success: false, message: 'Breakdown report not found.' });
    }

    if (req.user.role === 'coordinator' && req.user.village) {
      const coordVid = (req.user.village._id || req.user.village).toString();
      const reportVid = (report.village?._id || report.village)?.toString();
      if (reportVid && reportVid !== coordVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Coordinator cannot view breakdown reports outside assigned village.'
        });
      }
    }

    res.json({
      success: true,
      data: report
    });
  } catch (error) {
    console.error('breakdownController reportBreakdown error:', error);
    next(error);
  }
};

// @desc    Report a plant technical breakdown / defect
// @route   POST /api/breakdowns
// @access  Private
const reportBreakdown = async (req, res, next) => {
  try {
    const {
      biogasPlantId,
      villageId,
      issueCategory,
      urgency,
      description,
      photoUrl
    } = req.body;

    // 1. Description validation: mandatory, min 10 chars, max 2000 chars
    if (!description || !String(description).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Problem description is required.'
      });
    }

    const trimmedDesc = String(description).trim();
    if (trimmedDesc.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Problem description must be at least 10 characters long.'
      });
    }

    if (String(description).length > 2000) {
      return res.status(400).json({
        success: false,
        message: 'Problem description cannot exceed 2000 characters.'
      });
    }

    // 2. Validate issue category
    const finalCategory = issueCategory || 'Other Technical Issue';
    if (!VALID_CATEGORIES.includes(finalCategory)) {
      return res.status(400).json({
        success: false,
        message: `Invalid defect category. Allowed: ${VALID_CATEGORIES.join(', ')}`
      });
    }

    // 3. Validate urgency level
    const finalUrgency = urgency || 'Medium';
    if (!VALID_URGENCIES.includes(finalUrgency)) {
      return res.status(400).json({
        success: false,
        message: `Invalid urgency level. Allowed: ${VALID_URGENCIES.join(', ')}`
      });
    }

    // 4. Resolve target plant
    const plantIdInput = biogasPlantId || req.body.biogasPlant;
    let targetPlant = null;

    if (plantIdInput) {
      if (!mongoose.Types.ObjectId.isValid(plantIdInput)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid Biogas Plant ID format.'
        });
      }
      targetPlant = await BiogasPlant.findById(plantIdInput);
    } else {
      // Find default plant in user's village if not explicitly provided
      const vid = villageId || (req.user.village?._id || req.user.village);
      if (vid) {
        targetPlant = await BiogasPlant.findOne({ village: vid });
      }
    }

    if (!targetPlant) {
      return res.status(400).json({
        success: false,
        message: 'Valid Biogas Plant is required. Please specify a valid plant.'
      });
    }

    // 5. Scoping authorization checks
    if (req.user.role === 'coordinator' && req.user.village) {
      const coordVid = (req.user.village._id || req.user.village).toString();
      if (targetPlant.village && targetPlant.village.toString() !== coordVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Coordinator cannot report breakdowns for plants outside assigned village.'
        });
      }
    } else if (req.user.role === 'household') {
      let householdVid = req.user.village ? (req.user.village._id || req.user.village).toString() : null;
      if (!householdVid) {
        const hh = await Household.findOne({ user: req.user._id });
        if (hh && hh.village) householdVid = hh.village.toString();
      }
      if (householdVid && targetPlant.village && targetPlant.village.toString() !== householdVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Household users cannot report breakdowns for plants outside their village.'
        });
      }
    }

    // 6. Duplicate submission check (same plant, category & reporter within 5 minutes)
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
    const recentDuplicate = await PlantBreakdownReport.findOne({
      biogasPlant: targetPlant._id,
      issueCategory: finalCategory,
      reportedBy: req.user._id,
      status: { $in: ['Reported', 'Acknowledged', 'Assigned', 'Inspection Scheduled', 'Under Repair'] },
      createdAt: { $gte: fiveMinutesAgo }
    });

    if (recentDuplicate) {
      return res.status(409).json({
        success: false,
        message: `A breakdown report for this plant with category '${finalCategory}' was recently submitted (${recentDuplicate.reportNumber}). Duplicate submission prevented.`,
        duplicateReportNumber: recentDuplicate.reportNumber,
        reportId: recentDuplicate._id
      });
    }

    // 7. Generate report number and create report
    const reportNumber = await getNextSequence('BRK', 4, new Date().getFullYear(), PlantBreakdownReport);

    const report = await PlantBreakdownReport.create({
      reportNumber,
      biogasPlant: targetPlant._id,
      village: targetPlant.village,
      reportedBy: req.user._id,
      reporterRole: req.user.role,
      issueCategory: finalCategory,
      urgency: finalUrgency,
      description: trimmedDesc,
      photoUrl: photoUrl || '',
      status: 'Reported'
    });

    // 8. Emergency safety escalation workflow
    let emergencyIncident = null;
    const isCriticalEmergency =
      finalUrgency === 'Emergency / Critical' ||
      finalCategory === 'Suspected Gas Leakage' ||
      finalCategory === 'Dome / Structural Crack';

    if (isCriticalEmergency) {
      try {
        // Place plant under maintenance in database (administrative/operational status)
        targetPlant.status = 'Under Maintenance';
        await targetPlant.save();

        // Trigger emergency incident record
        const incidentNumber = await getNextSequence('EMG', 4, new Date().getFullYear(), EmergencyIncident);

        let incidentType = 'Other Safety Threat';
        if (finalCategory === 'Suspected Gas Leakage') incidentType = 'Suspected Gas Leakage';
        else if (finalCategory === 'Dome / Structural Crack') incidentType = 'Digester Dome Structural Damage';

        emergencyIncident = await EmergencyIncident.create({
          incidentNumber,
          biogasPlant: targetPlant._id,
          village: targetPlant.village,
          reportedBy: req.user._id,
          incidentType,
          severity: 'Critical Emergency',
          locationDescription: `${targetPlant.plantName} (${targetPlant.plantCode})`,
          details: `Emergency Safety Escalation from Breakdown Report ${reportNumber}: ${trimmedDesc}`,
          immediateActionsTaken: [
            `EMERGENCY ADVISORY: Software alert logged from breakdown ${reportNumber}`,
            'MANUAL SHUTOFF REQUIRED: On-site personnel must manually close the physical biogas dome ball valve',
            'EVACUATION: Evacuate all personnel at least 50 meters upwind from the digester perimeter',
            'IGNITION HAZARD: Prohibit all open flames, stoves, smoking, and spark sources within 100 meters',
            'EMERGENCY DISPATCH: Contact local Fire Service (101) and District Bioenergy Response Cell',
            'PHYSICAL LIMITATION NOTICE: Software status update does not physically isolate gas flow; manual closure required.'
          ],
          techniciansContacted: true,
          status: 'Active Emergency',
          broadcastSent: true
        });

        // Check if an emergency broadcast was already sent recently (within 5 minutes) to avoid duplicate spam
        const recentEmergencyNotif = await Notification.findOne({
          village: targetPlant.village,
          plant: targetPlant._id,
          category: 'emergency',
          createdAt: { $gte: fiveMinutesAgo }
        });

        if (!recentEmergencyNotif) {
          // Broadcast emergency notification to village
          await Notification.create({
            recipient: null,
            targetRole: 'all',
            title: `CRITICAL SAFETY ALERT: ${finalCategory} at ${targetPlant.plantName}`,
            message: `Immediate safety escalation triggered from breakdown report ${reportNumber}. Emergency response active for ${targetPlant.plantName}. Extinguish open flames, keep clear of perimeter, and manually close dome valve.`,
            type: 'emergency',
            category: 'emergency',
            village: targetPlant.village,
            plant: targetPlant._id
          });
        }

        // Audit log for emergency escalation
        await AuditLog.create({
          actor: req.user._id,
          actorName: req.user.name,
          actorEmail: req.user.email,
          actorRole: req.user.role,
          action: 'EMERGENCY_SAFETY_ESCALATION_TRIGGERED',
          entityType: 'EmergencyIncident',
          entityId: emergencyIncident._id.toString(),
          summary: `Emergency safety escalation triggered for plant "${targetPlant.plantName}" (${targetPlant.plantCode}) due to ${finalCategory} (${finalUrgency})`,
          metadata: {
            breakdownReportId: report._id.toString(),
            breakdownReportNumber: reportNumber,
            incidentNumber,
            plantCode: targetPlant.plantCode,
            category: finalCategory,
            urgency: finalUrgency,
            plantStatus: targetPlant.status,
            disclaimer: 'Software status update only; requires manual physical valve closure.'
          }
        });
      } catch (escalationErr) {
        console.error('Failed to complete emergency escalation side-effects:', escalationErr);
        await AuditLog.create({
          actor: req.user._id,
          actorName: req.user.name,
          actorEmail: req.user.email,
          actorRole: req.user.role,
          action: 'EMERGENCY_ESCALATION_ERROR',
          entityType: 'PlantBreakdownReport',
          entityId: report._id.toString(),
          summary: `Emergency escalation encountered an error: ${escalationErr.message}`,
          metadata: { error: escalationErr.message }
        });
      }
    } else if (finalUrgency === 'High') {
      // High-priority breakdown notification (check for recent notification within 5 min)
      const recentHighNotif = await Notification.findOne({
        village: targetPlant.village,
        plant: targetPlant._id,
        category: 'PLANT_ANOMALY',
        createdAt: { $gte: fiveMinutesAgo }
      });

      if (!recentHighNotif) {
        await Notification.create({
          recipient: null,
          targetRole: 'all',
          title: `High-Priority Defect: ${finalCategory}`,
          message: `High-urgency defect reported for ${targetPlant.plantName} (${reportNumber}). Maintenance technician prioritized.`,
          type: 'warning',
          category: 'PLANT_ANOMALY',
          village: targetPlant.village,
          plant: targetPlant._id
        });
      }
    }

    // 9. Audit log entry
    await AuditLog.create({
      actor: req.user._id,
      actorName: req.user.name,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'PLANT_BREAKDOWN_REPORTED',
      entityType: 'PlantBreakdownReport',
      entityId: report._id.toString(),
      summary: `Reported issue ${reportNumber} for ${targetPlant.plantName}: ${finalCategory} (${finalUrgency})`,
      metadata: {
        reportNumber,
        plantCode: targetPlant.plantCode,
        urgency: finalUrgency,
        issueCategory: finalCategory,
        isCriticalEmergency,
        emergencyIncidentId: emergencyIncident ? emergencyIncident._id : null
      }
    });

    res.status(201).json({
      success: true,
      message: isCriticalEmergency
        ? 'Plant breakdown report submitted and emergency safety escalation triggered'
        : 'Plant breakdown report submitted successfully',
      data: report,
      emergencyEscalationTriggered: isCriticalEmergency,
      emergencyIncidentId: emergencyIncident ? emergencyIncident._id : null
    });
  } catch (error) {
    console.error('breakdownController reportBreakdown error:', error);
    next(error);
  }
};

// @desc    Update breakdown status / record repairs
// @route   PUT /api/breakdowns/:id/status
// @access  Private (Coordinator, Admin)
const updateBreakdownStatus = async (req, res, next) => {
  try {
    const {
      status,
      assignedTechnician,
      inspectionFindings,
      repairDetails,
      repairCostInr,
      downtimeHours
    } = req.body;

    const report = await PlantBreakdownReport.findById(req.params.id).populate('biogasPlant');
    if (!report) {
      return res.status(404).json({ success: false, message: 'Breakdown report not found' });
    }

    if (req.user.role === 'coordinator' && req.user.village) {
      const coordVid = (req.user.village._id || req.user.village).toString();
      if (report.village && report.village.toString() !== coordVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Coordinator cannot update breakdowns outside assigned village.'
        });
      }
    }

    if (status) report.status = status;
    if (assignedTechnician) {
      report.assignedTechnician = typeof assignedTechnician === 'string'
        ? { name: assignedTechnician, assignedAt: new Date() }
        : assignedTechnician;
    }
    if (inspectionFindings) report.inspectionFindings = inspectionFindings;
    if (repairDetails) report.repairDetails = repairDetails;
    if (repairCostInr !== undefined) report.repairCostInr = Number(repairCostInr);
    if (downtimeHours !== undefined) report.downtimeHours = Number(downtimeHours);

    if (status === 'Resolved' || status === 'Verified' || status === 'Closed') {
      report.resolvedAt = new Date();
      report.verifiedBy = req.user._id;

      // If plant was down, restore status
      if (report.biogasPlant) {
        report.biogasPlant.status = 'Active';
        await report.biogasPlant.save();
      }
    }

    await report.save();

    await AuditLog.create({
      actor: req.user._id,
      actorName: req.user.name,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'BREAKDOWN_STATUS_UPDATED',
      entityType: 'PlantBreakdownReport',
      entityId: report._id.toString(),
      summary: `Updated breakdown ${report.reportNumber} status to ${status}`,
      metadata: { status, repairCostInr, downtimeHours }
    });

    res.json({
      success: true,
      message: `Report status updated to ${report.status}`,
      data: report
    });
  } catch (error) {
    console.error('breakdownController reportBreakdown error:', error);
    next(error);
  }
};

// @desc    Reopen a previously resolved breakdown
// @route   POST /api/breakdowns/:id/reopen
// @access  Private
const reopenBreakdown = async (req, res, next) => {
  try {
    const { reason } = req.body;
    const report = await PlantBreakdownReport.findById(req.params.id);

    if (!report) {
      return res.status(404).json({ success: false, message: 'Breakdown report not found' });
    }

    if (req.user.role === 'coordinator' && req.user.village) {
      const coordVid = (req.user.village._id || req.user.village).toString();
      if (report.village && report.village.toString() !== coordVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Coordinator cannot reopen reports outside assigned village.'
        });
      }
    }

    report.status = 'Reported';
    report.reopenHistory.push({
      reopenedAt: new Date(),
      reopenedBy: req.user._id,
      reason: reason || 'Issue recurring after repair'
    });

    await report.save();

    await AuditLog.create({
      actor: req.user._id,
      actorName: req.user.name,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'BREAKDOWN_REOPENED',
      entityType: 'PlantBreakdownReport',
      entityId: report._id.toString(),
      summary: `Reopened breakdown report ${report.reportNumber}: ${reason}`,
      metadata: { reason }
    });

    res.json({
      success: true,
      message: 'Breakdown report reopened for technician inspection',
      data: report
    });
  } catch (error) {
    console.error('breakdownController reportBreakdown error:', error);
    next(error);
  }
};

module.exports = {
  getBreakdowns,
  getBreakdownById,
  reportBreakdown,
  updateBreakdownStatus,
  reopenBreakdown,
  VALID_CATEGORIES,
  VALID_URGENCIES
};
