const express = require('express');
const router = express.Router();
const {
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
} = require('../controllers/feedstockController');
const { protect, authorize } = require('../middleware/authMiddleware');

// Dedicated Daily Waste Handover endpoints
router.post('/self-log', protect, submitDailyHandover);
router.post('/daily-handover', protect, submitDailyHandover);

router.get('/seasonal-trends', protect, getSeasonalTrends);
router.get('/', protect, getFeedstockRecords);
router.post('/', protect, createFeedstockRecord);

router.get('/:id', protect, getFeedstockRecordById);
router.put('/:id/verify', protect, authorize('coordinator', 'admin'), verifyDailyHandover);
router.put('/:id/reject', protect, authorize('coordinator', 'admin'), rejectDailyHandover);
router.put('/:id/cancel', protect, cancelDailyHandover);
router.put('/:id/collect', protect, authorize('coordinator', 'admin'), collectDailyHandover);
router.post('/:id/complete', protect, authorize('coordinator', 'admin'), collectDailyHandover);

router.put('/:id', protect, authorize('admin', 'coordinator'), updateFeedstockRecord);
router.delete('/:id', protect, authorize('admin', 'coordinator'), deleteFeedstockRecord);

module.exports = router;
