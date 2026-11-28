const express = require('express');
const router = express.Router();
const { getMapFeatures } = require('../controllers/mapController');
const { protect } = require('../middleware/authMiddleware');

router.get('/features', protect, getMapFeatures);

module.exports = router;
