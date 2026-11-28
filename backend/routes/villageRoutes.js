const express = require('express');
const router = express.Router();
const {
  getVillages,
  getVillageById,
  createVillage,
  updateVillage
} = require('../controllers/villageController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.get('/', getVillages);
router.get('/:id', getVillageById);
router.post('/', protect, authorize('admin'), createVillage);
router.put('/:id', protect, authorize('admin', 'coordinator'), updateVillage);

module.exports = router;
