const mongoose = require('mongoose');
const FeedstockRecord = require('../models/FeedstockRecord');
const Household = require('../models/Household');
const Village = require('../models/Village');
const CattleRecord = require('../models/CattleRecord');
const Notification = require('../models/Notification');
const DailyContributionLog = require('../models/DailyContributionLog');
const { computeSeasonalForecastWithMetrics } = require('./reportController');
const { validateNumberInRange, collectErrors } = require('../utils/validators');
const { logAuditEvent } = require('../utils/auditLogger');
const { getNextSequence } = require('../utils/atomicSequence');

// Helper to determine season
const getSeason = (d = new Date()) => {
  const m = d.getMonth() + 1;
  if (m >= 12 || m <= 2) return 'Winter';
  if (m >= 3 && m <= 5) return 'Summer';
  if (m >= 6 && m <= 9) return 'Monsoon';
  return 'Post-Monsoon';
};

// @desc    Get feedstock collection records with filters & pagination
// @route   GET /api/feedstock
// @access  Private
const getFeedstockRecords = async (req, res, next) => {
  try {
    const { villageId, householdId, season, status, startDate, endDate, page = 1, limit = 20 } = req.query;

    const query = {};

    // Role-based scoping
    if (req.user.role === 'household') {
      let hh = await Household.findOne({ user: req.user._id });
      if (!hh && req.user.household) hh = await Household.findById(req.user.household);
      if (hh) query.household = hh._id;
      else query.household = null;
    } else if (req.user.role === 'coordinator' && req.user.village) {
      const coordVid = (req.user.village._id || req.user.village).toString();
      if (villageId && villageId !== 'all' && villageId.toString() !== coordVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Coordinator cannot view feedstock records from another village.'
        });
      }
      query.village = mongoose.Types.ObjectId.isValid(coordVid)
        ? new mongoose.Types.ObjectId(coordVid)
        : coordVid;
    } else if (villageId && villageId !== 'all') {
      query.village = mongoose.Types.ObjectId.isValid(villageId)
        ? new mongoose.Types.ObjectId(villageId)
        : villageId;
    }

    if (householdId && req.user.role !== 'household') {
      query.household = householdId;
    }

    if (season && season !== 'all') {
      query.season = season;
    }

    if (status && status !== 'all') {
      query.status = status;
    }

    if (startDate || endDate) {
      query.collectionDate = {};
      if (startDate) query.collectionDate.$gte = new Date(startDate);
      if (endDate) {
        const eDate = new Date(endDate);
        eDate.setHours(23, 59, 59, 999);
        query.collectionDate.$lte = eDate;
      }
    }

    const total = await FeedstockRecord.countDocuments(query);
    const records = await FeedstockRecord.find(query)
      .sort({ collectionDate: -1, createdAt: -1 })
      .skip((Number(page) - 1) * Number(limit))
      .limit(Number(limit))
      .populate('village', 'name district state')
      .populate('household', 'householdCode headOfFamily contactPhone')
      .populate('destinationPlant', 'plantName plantCode')
      .populate('verifiedBy', 'name role')
      .populate('collectedBy', 'name role');

    // Calculate overall statistics for this filtered set
    const aggregateTotals = await FeedstockRecord.aggregate([
      { $match: query },
      {
        $group: {
          _id: null,
          totalDung: { $sum: '$dungKg' },
          totalAgri: { $sum: '$agriWasteKg' },
          totalKitchen: { $sum: '$kitchenWasteKg' },
          grandTotal: { $sum: '$totalKg' }
        }
      }
    ]);

    const stats = aggregateTotals[0] || {
      totalDung: 0,
      totalAgri: 0,
      totalKitchen: 0,
      grandTotal: 0
    };

    res.json({
      success: true,
      count: records.length,
      total,
      totalPages: Math.ceil(total / Number(limit)),
      currentPage: Number(page),
      stats,
      data: records
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get single feedstock / handover record by ID
// @route   GET /api/feedstock/:id
// @access  Private
const getFeedstockRecordById = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid record ID format.' });
    }

    const record = await FeedstockRecord.findById(req.params.id)
      .populate('village', 'name district state')
      .populate('household', 'householdCode headOfFamily contactPhone location')
      .populate('destinationPlant', 'plantName plantCode capacityM3')
      .populate('verifiedBy', 'name role')
      .populate('collectedBy', 'name role');

    if (!record) {
      return res.status(404).json({ success: false, message: 'Feedstock record not found.' });
    }

    // Role-based IDOR isolation
    if (req.user.role === 'household') {
      let hh = await Household.findOne({ user: req.user._id });
      if (!hh && req.user.household) hh = await Household.findById(req.user.household);
      const userHhId = hh ? hh._id.toString() : '';
      const recHhId = record.household?._id
        ? record.household._id.toString()
        : (record.household ? record.household.toString() : '');
      if (userHhId !== recHhId) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: You cannot view feedstock records of another household.'
        });
      }
    } else if (req.user.role === 'coordinator' && req.user.village) {
      const coordVid = (req.user.village._id || req.user.village || '').toString();
      const recVid = record.village?._id
        ? record.village._id.toString()
        : (record.village ? record.village.toString() : '');
      if (coordVid !== recVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Coordinator cannot view feedstock records outside assigned village.'
        });
      }
    }

    res.json({
      success: true,
      data: record
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Household Self-Log Daily Waste Handover
// @route   POST /api/feedstock/self-log or POST /api/feedstock/daily-handover
// @access  Private (Household, Coordinator, Admin)
const submitDailyHandover = async (req, res, next) => {
  try {
    let targetHousehold = null;

    if (req.user.status && req.user.status.toLowerCase() !== 'active') {
      return res.status(400).json({
        success: false,
        message: 'Household user account is inactive. Please contact your village coordinator.'
      });
    }

    if (req.user.role === 'household') {
      targetHousehold = await Household.findOne({ user: req.user._id });
      if (!targetHousehold && req.user.household) {
        targetHousehold = await Household.findById(req.user.household);
      }
      if (!targetHousehold) {
        return res.status(400).json({
          success: false,
          message: 'No registered household profile found for your account.'
        });
      }
      if (targetHousehold.status && targetHousehold.status.toLowerCase() !== 'active') {
        return res.status(400).json({
          success: false,
          message: 'Household account is inactive. Please contact your village coordinator.'
        });
      }
    } else {
      // Coordinator or Admin logging on behalf of a household
      const targetHhId = req.body.householdId || req.body.household;
      if (!targetHhId) {
        return res.status(400).json({
          success: false,
          message: 'Household ID is required.'
        });
      }
      targetHousehold = await Household.findById(targetHhId);
      if (!targetHousehold) {
        return res.status(400).json({
          success: false,
          message: 'Registered household not found.'
        });
      }
      if (targetHousehold.status && targetHousehold.status !== 'Active') {
        return res.status(400).json({
          success: false,
          message: 'Household account is inactive.'
        });
      }

      if (req.user.role === 'coordinator' && req.user.village) {
        const coordVid = (req.user.village._id || req.user.village).toString();
        const hhVid = targetHousehold.village ? targetHousehold.village.toString() : '';
        if (coordVid !== hhVid) {
          return res.status(403).json({
            success: false,
            message: 'Access denied: Coordinator cannot log daily waste for households outside assigned village.'
          });
        }
      }
    }

    const assignedVillage = targetHousehold.village;
    if (!assignedVillage) {
      return res.status(400).json({
        success: false,
        message: 'Household is not linked to a valid village.'
      });
    }

    // 1. Fetch registered cattle count from authenticated household profile (never trust frontend)
    const cattleRecords = await CattleRecord.find({ household: targetHousehold._id });
    const registeredCattleCount = cattleRecords.reduce((acc, c) => acc + (c.count || 0), 0);
    const estimatedDungKg = cattleRecords.reduce(
      (acc, c) => acc + (c.dailyDungTotalKg || (c.count * 13)),
      0
    ) || (registeredCattleCount * 13);

    // 2. Validate Bovine Dung Quantity
    const rawDung = req.body.dungKg !== undefined ? req.body.dungKg : req.body.bovineDungKg;
    if (rawDung === undefined || rawDung === null || (typeof rawDung === 'string' && rawDung.trim() === '')) {
      return res.status(400).json({
        success: false,
        message: 'Bovine dung quantity is required.'
      });
    }

    const dungNum = Number(rawDung);
    if (isNaN(dungNum) || !isFinite(dungNum)) {
      return res.status(400).json({
        success: false,
        message: 'Bovine dung quantity must be a valid number.'
      });
    }

    if (dungNum < 0) {
      return res.status(400).json({
        success: false,
        message: 'Bovine dung quantity cannot be negative.'
      });
    }

    const dungStr = String(rawDung).trim();
    if (dungStr.includes('.') && dungStr.split('.')[1].length > 2) {
      return res.status(400).json({
        success: false,
        message: 'Bovine dung quantity cannot exceed 2 decimal places.'
      });
    }

    if (dungNum > 2000) {
      return res.status(400).json({
        success: false,
        message: 'Bovine dung quantity exceeds maximum allowed daily limit (2,000 kg).'
      });
    }

    // 3. Validate Domestic Kitchen Scrap Quantity
    const rawKitchen = req.body.kitchenWasteKg !== undefined ? req.body.kitchenWasteKg : req.body.kitchenScrapsKg;
    let kitchenNum = 0;
    if (rawKitchen !== undefined && rawKitchen !== null && rawKitchen !== '') {
      kitchenNum = Number(rawKitchen);
      if (isNaN(kitchenNum) || !isFinite(kitchenNum)) {
        return res.status(400).json({
          success: false,
          message: 'Domestic kitchen scrap quantity must be a valid number.'
        });
      }

      if (kitchenNum < 0) {
        return res.status(400).json({
          success: false,
          message: 'Domestic kitchen scrap quantity cannot be negative.'
        });
      }

      const kitchenStr = String(rawKitchen).trim();
      if (kitchenStr.includes('.') && kitchenStr.split('.')[1].length > 2) {
        return res.status(400).json({
          success: false,
          message: 'Kitchen scrap quantity cannot exceed 2 decimal places.'
        });
      }

      if (kitchenNum > 100) {
        return res.status(400).json({
          success: false,
          message: 'Domestic kitchen scrap quantity exceeds maximum allowed daily limit (100 kg).'
        });
      }
    }

    // 4. Recalculate Total Feedstock Independently on Backend
    const calculatedTotalKg = Number((dungNum + kitchenNum).toFixed(2));

    // 5. Reporting Date & Duplicate Handover Prevention
    const rawDate = req.body.reportingDate || req.body.collectionDate;
    let reportDateObj = new Date();
    if (rawDate) {
      const parsed = new Date(rawDate);
      if (!isNaN(parsed.getTime())) {
        reportDateObj = parsed;
      }
    }
    const reportingDateStr = reportDateObj.toISOString().split('T')[0];

    // Check for duplicate active handover on same date for this household
    const existingHandover = await FeedstockRecord.findOne({
      household: targetHousehold._id,
      reportingDateStr,
      status: { $nin: ['Cancelled', 'Rejected'] }
    });

    if (existingHandover) {
      return res.status(409).json({
        success: false,
        message: `A daily waste handover has already been submitted for this household on ${reportingDateStr} (Reference: ${existingHandover.referenceNumber || existingHandover._id}).`,
        data: { existingReference: existingHandover.referenceNumber }
      });
    }

    // 6. Generate Unique Handover Reference (Atomic & Concurrency-Safe)
    const referenceNumber = await getNextSequence('DWH', 4, reportDateObj.getFullYear(), FeedstockRecord);

    // 7. Persist Record
    const record = await FeedstockRecord.create({
      referenceNumber,
      village: assignedVillage,
      household: targetHousehold._id,
      collectionDate: reportDateObj,
      reportingDate: reportDateObj,
      reportingDateStr,
      registeredCattleCount,
      estimatedDungKg,
      dungKg: dungNum,
      agriWasteKg: 0,
      kitchenWasteKg: kitchenNum,
      totalKg: calculatedTotalKg,
      season: getSeason(reportDateObj),
      collectorName: 'Self-Logged by Household',
      status: 'Submitted',
      submissionTimestamp: new Date(),
      inventoryAdded: false,
      notes: req.body.notes || '',
      statusHistory: [
        {
          status: 'Submitted',
          changedBy: req.user._id,
          changedAt: new Date(),
          notes: 'Daily waste handover logged by household'
        }
      ]
    });

    // 8. Notify Village Coordinator
    await Notification.create({
      recipient: null,
      targetRole: 'coordinator',
      village: assignedVillage,
      type: 'info',
      category: 'COMMUNITY_UPDATE',
      title: `New Daily Waste Handover: ${referenceNumber}`,
      message: `Household ${targetHousehold.householdCode} has logged ${calculatedTotalKg} kg of daily feedstock for handover.`
    });

    // 9. Audit Logging
    await logAuditEvent(req, {
      action: 'DAILY_WASTE_HANDOVER_SUBMITTED',
      entityType: 'FeedstockRecord',
      entityId: record._id,
      summary: `Submitted daily waste handover ${referenceNumber} (${calculatedTotalKg} kg)`,
      metadata: { referenceNumber, dungKg: dungNum, kitchenWasteKg: kitchenNum, totalKg: calculatedTotalKg, registeredCattleCount }
    });

    res.status(201).json({
      success: true,
      message: `Daily waste handover (${referenceNumber}) submitted successfully for ${calculatedTotalKg} kg.`,
      data: record
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A daily waste handover has already been submitted for this household today.'
      });
    }
    next(error);
  }
};

// @desc    Record new daily feedstock collection (Coordinator / Admin Intake)
// @route   POST /api/feedstock
// @access  Private
const createFeedstockRecord = async (req, res, next) => {
  // If called by household, delegate directly to submitDailyHandover
  if (req.user && req.user.role === 'household') {
    return submitDailyHandover(req, res, next);
  }

  try {
    const {
      villageId,
      householdId,
      collectionDate,
      dungKg,
      agriWasteKg = 0,
      kitchenWasteKg = 0,
      season,
      collectorName,
      status,
      destinationPlantId,
      notes
    } = req.body;

    let assignedVillage = villageId || (req.user.village ? req.user.village._id || req.user.village : null);

    if (req.user.role === 'coordinator' && req.user.village) {
      const coordVid = (req.user.village._id || req.user.village).toString();
      if (villageId && villageId.toString() !== coordVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Coordinator cannot record feedstock for another village.'
        });
      }
      assignedVillage = coordVid;
    }

    if (!assignedVillage) {
      return res.status(400).json({
        success: false,
        message: 'Village ID is required for feedstock recording'
      });
    }

    const errors = collectErrors([
      validateNumberInRange(dungKg, 'Dung quantity (kg)', 0, 50000),
      validateNumberInRange(agriWasteKg, 'Agricultural waste (kg)', 0, 50000),
      validateNumberInRange(kitchenWasteKg, 'Kitchen waste (kg)', 0, 50000)
    ]);

    const totalKg = (Number(dungKg) || 0) + (Number(agriWasteKg) || 0) + (Number(kitchenWasteKg) || 0);
    if (totalKg <= 0) {
      errors.push('Total feedstock weight must be greater than 0 kg.');
    } else if (totalKg > 50000) {
      errors.push('Total single feedstock collection record cannot exceed 50,000 kg.');
    }

    if (errors.length > 0) {
      return res.status(400).json({
        success: false,
        message: errors[0],
        errors
      });
    }

    const repDate = collectionDate ? new Date(collectionDate) : new Date();
    const referenceNumber = await getNextSequence('FST', 4, repDate.getFullYear(), FeedstockRecord);

    const record = await FeedstockRecord.create({
      referenceNumber,
      village: assignedVillage,
      household: householdId || null,
      collectionDate: repDate,
      reportingDate: repDate,
      dungKg: Number(dungKg) || 0,
      agriWasteKg: Number(agriWasteKg) || 0,
      kitchenWasteKg: Number(kitchenWasteKg) || 0,
      totalKg,
      season: season || getSeason(repDate),
      collectorName: collectorName || req.user.name,
      status: status || 'Fed to Digester',
      destinationPlant: destinationPlantId || null,
      notes: notes || '',
      inventoryAdded: status === 'Fed to Digester' || status === 'Recorded'
    });

    await logAuditEvent(req, {
      action: 'CREATE_FEEDSTOCK',
      entityType: 'FeedstockRecord',
      entityId: record._id,
      summary: `Logged ${totalKg} kg feedstock (${record.season})`,
      metadata: { dungKg: record.dungKg, agriWasteKg: record.agriWasteKg, kitchenWasteKg: record.kitchenWasteKg, totalKg }
    });

    res.status(201).json({
      success: true,
      data: record
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Verify daily waste handover (Coordinator / Admin)
// @route   PUT /api/feedstock/:id/verify
// @access  Private (Coordinator, Admin)
const verifyDailyHandover = async (req, res, next) => {
  try {
    const record = await FeedstockRecord.findById(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, message: 'Feedstock record not found.' });
    }

    if (req.user.role === 'household') {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Household users cannot verify their own handover records.'
      });
    }

    if (req.user.role === 'coordinator' && req.user.village) {
      const coordVid = (req.user.village._id || req.user.village).toString();
      const recVid = record.village ? record.village.toString() : '';
      if (coordVid !== recVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Coordinator cannot verify records outside assigned village.'
        });
      }
    }

    if (!['Submitted', 'Pending Verification'].includes(record.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot verify record in "${record.status}" status.`
      });
    }

    const { verifiedDungKg, verifiedKitchenKg, coordinatorRemarks, notes } = req.body;

    const vDung = verifiedDungKg !== undefined ? Number(verifiedDungKg) : record.dungKg;
    const vKitchen = verifiedKitchenKg !== undefined ? Number(verifiedKitchenKg) : record.kitchenWasteKg;

    if (isNaN(vDung) || vDung < 0) {
      return res.status(400).json({ success: false, message: 'Verified bovine dung quantity must be a non-negative number.' });
    }
    if (isNaN(vKitchen) || vKitchen < 0) {
      return res.status(400).json({ success: false, message: 'Verified kitchen scrap quantity must be a non-negative number.' });
    }

    const vTotal = Number((vDung + vKitchen).toFixed(2));
    const remarks = coordinatorRemarks || notes || 'Verified by coordinator';

    record.status = 'Verified';
    record.verifiedBy = req.user._id;
    record.verifiedAt = new Date();
    record.verifiedDungKg = vDung;
    record.verifiedKitchenKg = vKitchen;
    record.verifiedTotalKg = vTotal;
    record.coordinatorRemarks = remarks;
    // Note: inventoryAdded remains false until physically collected!

    record.statusHistory.push({
      status: 'Verified',
      changedBy: req.user._id,
      changedAt: new Date(),
      notes: remarks
    });

    await record.save();

    // Notify household
    if (record.household) {
      const hh = await Household.findById(record.household);
      if (hh && hh.user) {
        await Notification.create({
          recipient: hh.user,
          targetRole: 'household',
          village: record.village,
          type: 'success',
          category: 'COMMUNITY_UPDATE',
          title: `Daily Handover Verified: ${record.referenceNumber || record._id}`,
          message: `Your daily waste handover has been verified (${vTotal} kg).`
        });
      }
    }

    await logAuditEvent(req, {
      action: 'DAILY_WASTE_HANDOVER_VERIFIED',
      entityType: 'FeedstockRecord',
      entityId: record._id,
      summary: `Verified daily handover ${record.referenceNumber || record._id} (${vTotal} kg)`,
      metadata: { verifiedTotalKg: vTotal, coordinatorRemarks: remarks }
    });

    res.json({
      success: true,
      message: `Daily handover ${record.referenceNumber || record._id} successfully verified.`,
      data: record
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Reject daily waste handover (Coordinator / Admin)
// @route   PUT /api/feedstock/:id/reject
// @access  Private (Coordinator, Admin)
const rejectDailyHandover = async (req, res, next) => {
  try {
    const record = await FeedstockRecord.findById(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, message: 'Feedstock record not found.' });
    }

    if (req.user.role === 'household') {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Household users cannot reject handover records.'
      });
    }

    if (req.user.role === 'coordinator' && req.user.village) {
      const coordVid = (req.user.village._id || req.user.village).toString();
      const recVid = record.village ? record.village.toString() : '';
      if (coordVid !== recVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Coordinator cannot reject records outside assigned village.'
        });
      }
    }

    if (['Collected', 'Rejected', 'Cancelled'].includes(record.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot reject record in "${record.status}" status.`
      });
    }

    const reason = req.body.rejectionReason || req.body.reason;
    if (!reason || !reason.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Rejection reason is required.'
      });
    }

    record.status = 'Rejected';
    record.rejectionReason = reason.trim();
    record.statusHistory.push({
      status: 'Rejected',
      changedBy: req.user._id,
      changedAt: new Date(),
      notes: reason.trim()
    });

    await record.save();

    if (record.household) {
      const hh = await Household.findById(record.household);
      if (hh && hh.user) {
        await Notification.create({
          recipient: hh.user,
          targetRole: 'household',
          village: record.village,
          type: 'warning',
          category: 'COMMUNITY_UPDATE',
          title: `Daily Handover Rejected: ${record.referenceNumber || record._id}`,
          message: `Your daily waste handover was rejected: ${reason.trim()}`
        });
      }
    }

    await logAuditEvent(req, {
      action: 'DAILY_WASTE_HANDOVER_REJECTED',
      entityType: 'FeedstockRecord',
      entityId: record._id,
      summary: `Rejected daily handover ${record.referenceNumber || record._id}: ${reason.trim()}`
    });

    res.json({
      success: true,
      message: `Daily handover ${record.referenceNumber || record._id} rejected.`,
      data: record
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Cancel daily waste handover (Household, Coordinator, Admin)
// @route   PUT /api/feedstock/:id/cancel
// @access  Private (Household, Coordinator, Admin)
const cancelDailyHandover = async (req, res, next) => {
  try {
    const record = await FeedstockRecord.findById(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, message: 'Feedstock record not found.' });
    }

    if (req.user.role === 'household') {
      let hh = await Household.findOne({ user: req.user._id });
      if (!hh && req.user.household) hh = await Household.findById(req.user.household);
      const userHhId = hh ? hh._id.toString() : '';
      const recHhId = record.household ? record.household.toString() : '';
      if (userHhId !== recHhId) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: You can only cancel your own household handover records.'
        });
      }
    } else if (req.user.role === 'coordinator' && req.user.village) {
      const coordVid = (req.user.village._id || req.user.village).toString();
      const recVid = record.village ? record.village.toString() : '';
      if (coordVid !== recVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Coordinator cannot cancel records outside assigned village.'
        });
      }
    }

    if (['Verified', 'Collected', 'Cancelled', 'Rejected'].includes(record.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot cancel handover record with status "${record.status}".`
      });
    }

    const cancellationReason = req.body.cancellationReason || req.body.reason || 'Cancelled by household';

    record.status = 'Cancelled';
    record.cancellationReason = cancellationReason;
    record.statusHistory.push({
      status: 'Cancelled',
      changedBy: req.user._id,
      changedAt: new Date(),
      notes: cancellationReason
    });

    await record.save();

    await logAuditEvent(req, {
      action: 'DAILY_WASTE_HANDOVER_CANCELLED',
      entityType: 'FeedstockRecord',
      entityId: record._id,
      summary: `Cancelled daily handover ${record.referenceNumber || record._id}`
    });

    res.json({
      success: true,
      message: `Daily handover ${record.referenceNumber || record._id} cancelled successfully.`,
      data: record
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Physically Collect Daily Waste Handover & Update Feedstock Inventory
// @route   PUT /api/feedstock/:id/collect or POST /api/feedstock/:id/complete
// @access  Private (Coordinator, Admin)
const collectDailyHandover = async (req, res, next) => {
  try {
    const record = await FeedstockRecord.findById(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, message: 'Feedstock record not found.' });
    }

    if (req.user.role === 'household') {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Household users cannot mark waste as collected.'
      });
    }

    if (req.user.role === 'coordinator' && req.user.village) {
      const coordVid = (req.user.village._id || req.user.village).toString();
      const recVid = record.village ? record.village.toString() : '';
      if (coordVid !== recVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Coordinator cannot collect waste outside assigned village.'
        });
      }
    }

    // Duplicate collection check
    if (record.status === 'Collected' || record.inventoryAdded === true) {
      return res.status(400).json({
        success: false,
        message: 'Duplicate collection rejected: Handover has already been collected.'
      });
    }

    if (!['Submitted', 'Pending Verification', 'Verified', 'Collection Scheduled', 'Recorded'].includes(record.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot collect record in "${record.status}" status.`
      });
    }

    const cDung = req.body.actualDungKg !== undefined
      ? Number(req.body.actualDungKg)
      : (record.verifiedDungKg !== null && record.verifiedDungKg !== undefined ? record.verifiedDungKg : record.dungKg);
    const cKitchen = req.body.actualKitchenKg !== undefined
      ? Number(req.body.actualKitchenKg)
      : (record.verifiedKitchenKg !== null && record.verifiedKitchenKg !== undefined ? record.verifiedKitchenKg : record.kitchenWasteKg);

    if (isNaN(cDung) || cDung < 0) {
      return res.status(400).json({ success: false, message: 'Actual collected dung quantity must be a non-negative number.' });
    }
    if (isNaN(cKitchen) || cKitchen < 0) {
      return res.status(400).json({ success: false, message: 'Actual collected kitchen scrap quantity must be a non-negative number.' });
    }

    const cTotal = Number((cDung + cKitchen).toFixed(2));

    // Atomic update to prevent race conditions during concurrent collection
    const updatePayload = {
      status: 'Collected',
      collectedBy: req.user._id,
      collectedAt: new Date(),
      collectedDungKg: cDung,
      collectedKitchenKg: cKitchen,
      collectedTotalKg: cTotal,
      inventoryAdded: true,
      inventoryAddedAt: new Date()
    };
    if (req.body.destinationPlantId) {
      updatePayload.destinationPlant = req.body.destinationPlantId;
    }

    const updatedRecord = await FeedstockRecord.findOneAndUpdate(
      {
        _id: req.params.id,
        status: { $ne: 'Collected' },
        inventoryAdded: { $ne: true }
      },
      {
        $set: updatePayload,
        $push: {
          statusHistory: {
            status: 'Collected',
            changedBy: req.user._id,
            changedAt: new Date(),
            notes: req.body.notes || 'Waste physically collected and added to feedstock inventory'
          }
        }
      },
      { new: true }
    );

    if (!updatedRecord) {
      return res.status(400).json({
        success: false,
        message: 'Duplicate collection rejected: Handover has already been collected or is no longer eligible for collection.'
      });
    }

    // Inventory & Contribution Ledger Integration
    if (updatedRecord.household) {
      await DailyContributionLog.create({
        village: updatedRecord.village,
        household: updatedRecord.household,
        contributionDate: updatedRecord.collectionDate || new Date(),
        dungKg: cDung,
        agriWasteKg: 0,
        kitchenWasteKg: cKitchen,
        totalKg: cTotal,
        incentivePointsEarned: Math.round(cTotal * 10),
        incentiveValueINR: Math.round(cTotal * 1.5),
        slurryCreditLiters: Number((cTotal * 0.8).toFixed(1)),
        verified: true,
        recordedBy: req.user._id,
        notes: `Handover collected: ${updatedRecord.referenceNumber || updatedRecord._id}`
      });
    }

    // Notify household
    if (updatedRecord.household) {
      const hh = await Household.findById(updatedRecord.household);
      if (hh && hh.user) {
        await Notification.create({
          recipient: hh.user,
          targetRole: 'household',
          village: updatedRecord.village,
          type: 'success',
          category: 'COMMUNITY_UPDATE',
          title: `Daily Waste Collected: ${updatedRecord.referenceNumber || updatedRecord._id}`,
          message: `Your daily waste handover (${updatedRecord.referenceNumber || updatedRecord._id}) of ${cTotal} kg has been collected and added to the biogas digester.`
        });
      }
    }

    await logAuditEvent(req, {
      action: 'DAILY_WASTE_COLLECTION_CONFIRMED',
      entityType: 'FeedstockRecord',
      entityId: updatedRecord._id,
      summary: `Confirmed collection for handover ${updatedRecord.referenceNumber || updatedRecord._id} (${cTotal} kg)`,
      metadata: { collectedDungKg: cDung, collectedKitchenKg: cKitchen, collectedTotalKg: cTotal }
    });

    res.json({
      success: true,
      message: `Daily waste handover ${updatedRecord.referenceNumber || updatedRecord._id} successfully collected and added to digester inventory.`,
      data: updatedRecord
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get seasonal availability, utilization trends & MAE/RMSE forecast accuracy
// @route   GET /api/feedstock/seasonal-trends
// @access  Private
const getSeasonalTrends = async (req, res, next) => {
  try {
    const { villageId } = req.query;
    const query = {};

    if (villageId && villageId !== 'all') {
      query.village = mongoose.Types.ObjectId.isValid(villageId)
        ? new mongoose.Types.ObjectId(villageId)
        : villageId;
    }

    const seasonalStats = await FeedstockRecord.aggregate([
      { $match: query },
      {
        $group: {
          _id: '$season',
          avgDungKg: { $avg: '$dungKg' },
          avgAgriKg: { $avg: '$agriWasteKg' },
          avgKitchenKg: { $avg: '$kitchenWasteKg' },
          totalCollectedKg: { $sum: '$totalKg' },
          recordCount: { $sum: 1 }
        }
      }
    ]);

    // Available vs Utilized comparison
    const statusStats = await FeedstockRecord.aggregate([
      { $match: query },
      {
        $group: {
          _id: '$status',
          totalKg: { $sum: '$totalKg' },
          count: { $sum: 1 }
        }
      }
    ]);

    // Real time-series forecast & MAE/RMSE evaluation
    const chronologicalRecords = await FeedstockRecord.find(query).sort({ collectionDate: 1 }).limit(365);
    const forecast = computeSeasonalForecastWithMetrics(chronologicalRecords);

    res.json({
      success: true,
      data: {
        seasonal: seasonalStats,
        utilization: statusStats,
        forecast
      }
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update existing feedstock record
// @route   PUT /api/feedstock/:id
// @access  Private (Coordinator or Admin)
const updateFeedstockRecord = async (req, res, next) => {
  try {
    const record = await FeedstockRecord.findById(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, message: 'Feedstock record not found' });
    }

    if (req.user.role === 'coordinator' && req.user.village) {
      const coordVid = (req.user.village._id || req.user.village).toString();
      if (record.village && record.village.toString() !== coordVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Coordinator cannot modify feedstock records outside assigned village.'
        });
      }
    }

    const { dungKg, agriWasteKg, kitchenWasteKg, status, collectorName, season, notes } = req.body;

    if (dungKg !== undefined) record.dungKg = Number(dungKg);
    if (agriWasteKg !== undefined) record.agriWasteKg = Number(agriWasteKg);
    if (kitchenWasteKg !== undefined) record.kitchenWasteKg = Number(kitchenWasteKg);
    if (status) record.status = status;
    if (collectorName) record.collectorName = collectorName;
    if (season) record.season = season;
    if (notes !== undefined) record.notes = notes;

    record.totalKg = (record.dungKg || 0) + (record.agriWasteKg || 0) + (record.kitchenWasteKg || 0);

    await record.save();

    await logAuditEvent(req, {
      action: 'UPDATE_FEEDSTOCK',
      entityType: 'FeedstockRecord',
      entityId: record._id,
      summary: `Updated feedstock record ${record._id} (total: ${record.totalKg} kg, status: ${record.status})`,
      metadata: { totalKg: record.totalKg, status: record.status }
    });

    res.json({
      success: true,
      data: record
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete feedstock record
// @route   DELETE /api/feedstock/:id
// @access  Private (Coordinator or Admin)
const deleteFeedstockRecord = async (req, res, next) => {
  try {
    const record = await FeedstockRecord.findById(req.params.id);
    if (!record) {
      return res.status(404).json({ success: false, message: 'Feedstock record not found' });
    }

    if (req.user.role === 'coordinator' && req.user.village) {
      const coordVid = (req.user.village._id || req.user.village).toString();
      if (record.village && record.village.toString() !== coordVid) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: Coordinator cannot modify feedstock records outside assigned village.'
        });
      }
    }

    await record.deleteOne();

    await logAuditEvent(req, {
      action: 'DELETE_FEEDSTOCK',
      entityType: 'FeedstockRecord',
      entityId: record._id,
      summary: `Deleted feedstock collection record ${record._id}`
    });

    res.json({
      success: true,
      message: 'Feedstock record deleted successfully'
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getFeedstockRecords,
  getFeedstockRecordById,
  createFeedstockRecord,
  submitDailyHandover,
  verifyDailyHandover,
  rejectDailyHandover,
  cancelDailyHandover,
  collectDailyHandover,
  updateFeedstockRecord,
  deleteFeedstockRecord,
  getSeasonalTrends
};