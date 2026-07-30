const express = require('express');
const router = express.Router();
const { param, validationResult } = require('express-validator');
const { authenticateToken } = require('../../../middleware/auth');
const transactionController = require('../../controllers/admin/transactionController');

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

// Get all transactions with filters and pagination
router.get('/',
    authenticateToken('admin'),
    transactionController.getAllTransactions
);

// Get transaction statistics
router.get('/stats',
    authenticateToken('admin'),
    transactionController.getTransactionStats
);

// Get transaction volume by date
router.get('/volume',
    authenticateToken('admin'),
    transactionController.getTransactionVolumeByDate
);

// Get failed transactions
router.get('/failed',
    authenticateToken('admin'),
    transactionController.getFailedTransactions
);

// Get wallet loads
router.get('/wallet-loads',
    authenticateToken('admin'),
    transactionController.getWalletLoads
);

// Get transaction by ID
router.get('/:id',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Transaction ID must be a valid integer')
    ],
    handleValidationErrors,
    transactionController.getTransactionById
);

module.exports = router;
