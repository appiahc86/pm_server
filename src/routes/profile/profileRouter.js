const express = require('express');
const router = express.Router();
const { body, validationResult, query } = require('express-validator');
const { v4: uuidv4 } = require('uuid');

const db = require('../../../config/db');
const config = require('../../../config/config');
const { authenticateToken, verifyPin } = require('../../../middleware/auth');
const smsService = require('../../../services/smsServices');

const profileController = require('../../controllers/profile/profileController');

// Validation middleware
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

//  Get user profile
router.get('/',
    authenticateToken('user'),
    profileController.getProfile
);


//  Update user profile
router.put('/',
    authenticateToken('user'),
    profileController.updateProfile
);

module.exports = router;