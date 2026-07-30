const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const { authenticateToken } = require('../../../middleware/auth');
const userController = require('../../controllers/admin/userController');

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

// Get all users with filters and pagination
router.get('/',
    authenticateToken('admin'),
    userController.getAllUsers
);

//Edit User
router.patch('/edit',
    authenticateToken('admin'),
    [
        body('id')
            .notEmpty().withMessage('Cannot find user'),
        body('name')
            .trim()
            .notEmpty().withMessage('Name is required')
            .isLength({ min: 3 }).withMessage('Name cannot be less than 3 characters'),
        body('status')
            .notEmpty()
            .isIn(['active', 'pending', 'inactive', 'suspended']).withMessage('Status is invalid'),
        body('institution_id')
            .optional(),
        body('gender')
            .notEmpty().withMessage('Gender is required')
            .isIn(['male', 'female']).withMessage('Gender is invalid'),
    ],
    handleValidationErrors,
    userController.editUser
);

// Get user statistics
router.get('/stats',
    authenticateToken('admin'),
    userController.getUserStats
);

// Get user by ID
router.get('/:id',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('User ID must be a valid integer')
    ],
    handleValidationErrors,
    userController.getUserById
);

// Get user transactions
router.get('/:id/transactions',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('User ID must be a valid integer')
    ],
    handleValidationErrors,
    userController.getUserTransactions
);

// Update user status
router.patch('/:id/status',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('User ID must be a valid integer'),
        body('status')
            .isIn(['pending', 'active', 'inactive', 'suspended'])
            .withMessage('Status must be one of: pending, active, inactive, suspended')
    ],
    handleValidationErrors,
    userController.updateUserStatus
);

// Update user balance
router.patch('/:id/balance',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('User ID must be a valid integer'),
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
    userController.updateUserBalance
);

// Reset user PIN
router.post('/:id/reset-pin',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('User ID must be a valid integer'),
        body('newPin')
            .isLength({ min: 4, max: 4 })
            .withMessage('PIN must be exactly 4 digits')
            .isNumeric()
            .withMessage('PIN must contain only numbers')
            .custom((value) => {
                // Check for sequential numbers
                if (value === '1234' || value === '4321' || value === '0123') {
                    throw new Error('PIN cannot be sequential numbers');
                }
                // Check for repeating digits
                if (/^(\d)\1{3}$/.test(value)) {
                    throw new Error('PIN cannot be all the same digit');
                }
                return true;
            })
    ],
    handleValidationErrors,
    userController.resetUserPin
);

// Delete user
router.delete('/:id',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('User ID must be a valid integer')
    ],
    handleValidationErrors,
    userController.deleteUser
);

module.exports = router;
