const express = require('express');
const router = express.Router();

// Import all admin route modules
const userRoutes = require('./userRoutes');
const merchantRoutes = require('./merchantRoutes');
const fieldAgentRoutes = require('./fieldAgentRoutes');
const institutionRoutes = require('./institutionRoutes');
const transactionRoutes = require('./transactionRoutes');
const dashboardRoutes = require('./dashboardRoutes');

// Mount routes
router.use('/users', userRoutes);
router.use('/merchants', merchantRoutes);
router.use('/field-agents', fieldAgentRoutes);
router.use('/institutions', institutionRoutes);
router.use('/transactions', transactionRoutes);
router.use('/dashboard', dashboardRoutes);

module.exports = router;
