const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const { authenticateToken } = require('../../../middleware/auth');
const fieldAgentController = require('../../controllers/admin/fieldAgentController');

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

// Get all field agents with filters and pagination
router.get('/',
    authenticateToken('admin'),
    fieldAgentController.getAllFieldAgents
);

// Get field agent statistics
router.get('/stats',
    authenticateToken('admin'),
    fieldAgentController.getFieldAgentStats
);

// Get field agent by ID
router.get('/:id',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Field agent ID must be a valid integer')
    ],
    handleValidationErrors,
    fieldAgentController.getFieldAgentById
);

// Get agent registrations
router.get('/:id/registrations',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Field agent ID must be a valid integer')
    ],
    handleValidationErrors,
    fieldAgentController.getAgentRegistrations
);

// Create new field agent
router.post('/',
    authenticateToken('admin'),
    [
        body('name')
            .trim()
            .isLength({ min: 2, max: 100 })
            .withMessage('Agent name must be between 2 and 100 characters'),
        body('phone')
            .isMobilePhone()
            .withMessage('Invalid phone number'),
        body('institution_id')
            .isInt()
            .withMessage('Please select Institution'),
    ],
    handleValidationErrors,
    fieldAgentController.createFieldAgent
);

// Update field agent
router.put('/',
    authenticateToken('admin'),
    [
        body('id').isInt().withMessage('ID must be a valid integer'),
        body('name')
            .optional()
            .trim()
            .isLength({ min: 2, max: 100 })
            .withMessage('Name must be between 2 and 100 characters'),
        body('phone')
            .optional()
            .isMobilePhone()
            .withMessage('Invalid phone number')
            .isLength({min: 10, max:10}).withMessage('Phone number must be 10 digits'),
        body('institution_id')
            .optional()
            .isInt()
            .withMessage('Institution ID must be a valid integer'),
        body('status')
            .optional()
            .isIn(['pending', 'active', 'inactive', 'suspended'])
            .withMessage('Status must be one of: pending, active, inactive, suspended')
    ],
    handleValidationErrors,
    fieldAgentController.updateFieldAgent
);

// Update field agent status
router.patch('/:id/status',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Field agent ID must be a valid integer'),
        body('status')
            .isIn(['active', 'inactive', 'suspended'])
            .withMessage('Status must be one of: active, inactive, suspended')
    ],
    handleValidationErrors,
    fieldAgentController.updateFieldAgentStatus
);

// Reset field agent password
router.post('/:id/reset-password',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Field agent ID must be a valid integer'),
        body('newPassword')
            .isLength({ min: 6 })
            .withMessage('Password must be at least 6 characters long')
    ],
    handleValidationErrors,
    fieldAgentController.resetFieldAgentPassword
);

// Reset daily registrations
router.post('/:id/reset-daily-registrations',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Field agent ID must be a valid integer')
    ],
    handleValidationErrors,
    fieldAgentController.resetDailyRegistrations
);

// Delete field agent
router.delete('/:id',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Field agent ID must be a valid integer')
    ],
    handleValidationErrors,
    fieldAgentController.deleteFieldAgent
);

module.exports = router;
