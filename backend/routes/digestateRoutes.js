const express = require('express');
const router = express.Router();
const {
  getDigestateSummary,
  registerFarmerLand,
  createDigestateDistribution,
  updateDistributionStatus,
  getBatches,
  createBatch,
  requestBatchAllocation,
  getFertilizerRequests,
  getFertilizerRequestById,
  approveFertilizerRequest,
  rejectFertilizerRequest,
  cancelFertilizerRequest,
  fulfillFertilizerRequest
} = require('../controllers/digestateController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.get('/summary', protect, getDigestateSummary);
router.get('/batches', protect, getBatches);
router.post('/batches', protect, authorize('admin', 'coordinator'), createBatch);
router.post('/batches/:id/request', protect, requestBatchAllocation);

// Organic Fertilizer Requests API
router.get('/requests', protect, getFertilizerRequests);
router.post('/requests', protect, requestBatchAllocation);
router.get('/requests/:id', protect, getFertilizerRequestById);
router.put('/requests/:id/approve', protect, authorize('admin', 'coordinator'), approveFertilizerRequest);
router.put('/requests/:id/reject', protect, authorize('admin', 'coordinator'), rejectFertilizerRequest);
router.put('/requests/:id/cancel', protect, cancelFertilizerRequest);
router.put('/requests/:id/fulfill', protect, authorize('admin', 'coordinator'), fulfillFertilizerRequest);

router.post('/farmers', protect, registerFarmerLand);
router.post('/distributions', protect, authorize('admin', 'coordinator'), createDigestateDistribution);
router.put('/distributions/:id', protect, authorize('admin', 'coordinator'), updateDistributionStatus);

module.exports = router;
