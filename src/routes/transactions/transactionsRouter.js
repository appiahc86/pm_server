const express = require('express');
const router = express.Router();
const { body, validationResult, query } = require('express-validator');
const { v4: uuidv4 } = require('uuid');

const db = require('../../../config/db');
const config = require('../../../config/config');
const { authenticateToken, verifyPin } = require('../../../middleware/auth');
const smsService = require('../../../services/smsServices');

const transactionsController = require('../../controllers/transactions/transactionsController');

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

//  Lookup Recipient card number
router.get('/lookup-recipient/:cardNumber',
    authenticateToken('user'),
    transactionsController.lookupCardNumber
    );

//  Transfer Money
router.post('/transfer',
    authenticateToken('user'),
    [
        body('recipientCardNumber')
            .isLength({ min: 10, max: 10 })
            .withMessage('Recipient card number must be exactly 10 digits')
            .isNumeric()
            .withMessage('Card number must contain only numbers'),

        body('amount')
            .isFloat({ min: config.business.minTransactionAmount })
            .withMessage(`Amount must be at least ${config.business.minTransactionAmount}`)
            .custom((value) => {
                if (value > config.business.maxTransactionAmount) {
                    throw new Error(`Amount cannot exceed ${config.business.maxTransactionAmount}`);
                }
                return true;
            }),

        body('description')
            .optional()
            .isLength({ max: 100 })
            .withMessage('Description cannot exceed 100 characters'),

        body('pin')
            .isLength({ min: 4, max: 4 })
            .withMessage('PIN must be exactly 4 digits')
            .isNumeric()
            .withMessage('PIN must contain only numbers')
    ],
    handleValidationErrors,
    // verifyPin,
    transactionsController.transfer
);


// Transfer History
router.get('/history',
    authenticateToken('user'),
    [
        query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
        query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Limit must be between 1 and 50'),
        query('type').optional().isIn(['user_transfer', 'wallet_load', 'wallet_to_card']).withMessage('Invalid Transaction type'),
        query('status').optional().isIn(['pending', 'completed', 'failed', 'cancelled'])
    ],
    handleValidationErrors,
    transactionsController.history
    );

//  Get recent transfer recipients
router.get('/recent-recipients',
    authenticateToken('user'),
    transactionsController.recentRecipients
);


//  Get single transaction
router.get('/:id',
    authenticateToken('user'),
    transactionsController.single
);


//  Generate transaction receipt
router.get('/:id/receipt',
    authenticateToken('user'),
    transactionsController.generateReceipt
);

// Get transaction statistics summary
router.get('/stats/summary',
    authenticateToken('user'),
    transactionsController.getSummary
);

module.exports = router;