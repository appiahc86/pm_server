const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { authenticateToken, verifyPin } = require('../../../middleware/auth');

const db = require('../../../config/db');

const agentIndexController = require('../../controllers/fieldAgents/agentIndexController');


// Helper function to handle validation errors
const handleValidationErrors = (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Validation failed',
            errors: errors.array().map(error => error.msg)
        });
    }
    next();
};


//Fetch registered users
router.get('/dashboard',
    authenticateToken('field_agent'),
    agentIndexController.dashboard
)


//Fetch registered users
router.get('/agent-data',
    authenticateToken('field_agent'),
    agentIndexController.getAgentData
)

module.exports = router;