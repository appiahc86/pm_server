const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const { authenticateToken } = require('../../../middleware/auth');
const merchantController = require('../../controllers/admin/merchantController');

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

// Get all merchants with filters and pagination
router.get('/',
    authenticateToken('admin'),
    merchantController.getAllMerchants
);

// Get merchant statistics
router.get('/stats',
    authenticateToken('admin'),
    merchantController.getMerchantStats
);

// Get merchant by ID
router.get('/:id',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Merchant ID must be a valid integer')
    ],
    handleValidationErrors,
    merchantController.getMerchantById
);

// Get merchant transactions
router.get('/:id/transactions',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Merchant ID must be a valid integer')
    ],
    handleValidationErrors,
    merchantController.getMerchantTransactions
);

// Create new merchant
router.post('/',
    authenticateToken('admin'),
    [
        body('name')
            .trim()
            .isLength({ min: 2, max: 100 })
            .withMessage('Merchant name must be between 2 and 100 characters'),
        body('phone')
            .isMobilePhone()
            .withMessage('Invalid phone number'),
        body('institutionId')
            .isInt()
            .withMessage('Institution ID must be a valid integer'),
    ],
    handleValidationErrors,
    merchantController.createMerchant
);

// Update merchant
router.put('/',
    authenticateToken('admin'),
    [
        body('id').isInt().withMessage('Merchant ID must be a valid integer'),
        body('name')
            .optional()
            .trim()
            .isLength({ min: 2, max: 100 })
            .withMessage('Merchant name must be between 2 and 100 characters'),
        body('phone')
            .optional()
            .isMobilePhone()
            .withMessage('Invalid phone number')
            .isLength({min: 10, max:10}).withMessage('Phone number must be 10 digits'),
        body('institutionId')
            .optional()
            .isInt()
            .withMessage('Institution ID must be a valid integer'),
        body('status')
            .optional()
            .isIn(['pending', 'active', 'inactive', 'suspended'])
            .withMessage('Status must be one of: pending, active, inactive, suspended')
    ],
    handleValidationErrors,
    merchantController.updateMerchant
);

// Update merchant status
router.patch('/:id/status',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Merchant ID must be a valid integer'),
        body('status')
            .isIn(['pending', 'active', 'inactive', 'suspended'])
            .withMessage('Status must be one of: pending, active, inactive, suspended')
    ],
    handleValidationErrors,
    merchantController.updateMerchantStatus
);

// Update merchant balance
router.patch('/:id/balance',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Merchant ID must be a valid integer'),
        body('amount')
            .isFloat({ min: 0.01 })
            .withMessage('Amount must be greater than 0'),
        body('action')
            .isIn(['add', 'deduct'])
            .withMessage('Action must be either "add" or "deduct"'),
        body('description')
            .optional()
            .trim()
            .isLength({ max: 255 })
            .withMessage('Description must not exceed 255 characters')
    ],
    handleValidationErrors,
    merchantController.updateMerchantBalance
);

// Reset merchant password
router.post('/:id/reset-password',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Merchant ID must be a valid integer'),
        body('newPassword')
            .isLength({ min: 6 })
            .withMessage('Password must be at least 6 characters long')
    ],
    handleValidationErrors,
    merchantController.resetMerchantPassword
);

// Delete merchant
router.delete('/:id',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Merchant ID must be a valid integer')
    ],
    handleValidationErrors,
    merchantController.deleteMerchant
);

module.exports = router;
