const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../../../middleware/auth');
const dashboardController = require('../../controllers/admin/dashboardController');

// Get comprehensive dashboard statistics
router.get('/stats',
    authenticateToken('admin'),
    dashboardController.getDashboardStats
);

// Get transaction analytics
router.get('/analytics/transactions',
    authenticateToken('admin'),
    dashboardController.getTransactionAnalytics
);

// Get user growth analytics
router.get('/analytics/user-growth',
    authenticateToken('admin'),
    dashboardController.getUserGrowth
);

// Get system health metrics
router.get('/health',
    authenticateToken('admin'),
    dashboardController.getSystemHealth
);

module.exports = router;
