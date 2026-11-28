const express = require('express');
const router = express.Router();
const Notification = require('../models/Notification');
const { protect } = require('../middleware/authMiddleware');

// @desc    Get user notifications (scoped by role and village)
// @route   GET /api/notifications
// @access  Private
router.get('/', protect, async (req, res, next) => {
  try {
    const userRole = req.user.role;
    const villageId = req.user.village ? (req.user.village._id || req.user.village).toString() : null;

    let query = {};

    if (userRole === 'admin') {
      // Admin has system-wide oversight
      query = {};
    } else {
      // Coordinator and household only receive:
      // 1. Direct personal notifications addressed to their user ID
      // 2. Broadcasts with recipient: null matching their role, scoped to their village (or universal village: null)
      query = {
        $or: [
          { recipient: req.user._id },
          {
            recipient: null,
            targetRole: { $in: ['all', userRole] },
            $or: [
              ...(villageId ? [{ village: villageId }] : []),
              { village: null }
            ]
          }
        ]
      };
    }

    const notifications = await Notification.find(query)
      .sort({ createdAt: -1 })
      .limit(30)
      .populate('plant', 'plantName plantCode');

    const unreadCount = notifications.filter((n) => !n.isRead).length;

    res.json({
      success: true,
      unreadCount,
      data: notifications
    });
  } catch (error) {
    next(error);
  }
});

// @desc    Mark all visible notifications as read for current user
// @route   PUT /api/notifications/mark-all-read
// @access  Private
router.put('/mark-all-read', protect, async (req, res, next) => {
  try {
    const userRole = req.user.role;
    const villageId = req.user.village ? (req.user.village._id || req.user.village).toString() : null;

    let query = {};
    if (userRole === 'admin') {
      query = { isRead: false, recipient: req.user._id };
    } else {
      query = {
        isRead: false,
        $or: [
          { recipient: req.user._id },
          {
            recipient: null,
            targetRole: { $in: ['all', userRole] },
            $or: [
              ...(villageId ? [{ village: villageId }] : []),
              { village: null }
            ]
          }
        ]
      };
    }

    await Notification.updateMany(query, { isRead: true });
    res.json({
      success: true,
      message: 'All notifications marked as read'
    });
  } catch (error) {
    next(error);
  }
});

// @desc    Mark single notification as read
// @route   PUT /api/notifications/:id/read
// @access  Private
router.put('/:id/read', protect, async (req, res, next) => {
  try {
    const notification = await Notification.findByIdAndUpdate(
      req.params.id,
      { isRead: true },
      { new: true }
    );
    if (!notification) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }
    res.json({
      success: true,
      data: notification
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
