const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const { authenticateToken } = require('../../../middleware/auth');
const institutionController = require('../../controllers/admin/institutionController');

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

// ==================== REGION ROUTES ====================

// Get all regions
router.get('/regions',
    authenticateToken('admin'),
    institutionController.getAllRegions
);

// Create region
router.post('/regions',
    authenticateToken('admin'),
    [
        body('name')
            .trim()
            .isLength({ min: 3, max: 100 })
            .withMessage('Region name must be between 3 and 100 characters')
    ],
    handleValidationErrors,
    institutionController.createRegion
);

// Update region
router.put('/regions',
    authenticateToken('admin'),
    [
        body('id').isInt().withMessage('Region ID must be a valid integer'),
        body('name')
            .trim()
            .isLength({ min: 3, max: 100 })
            .withMessage('Region name must be between 3 and 100 characters')
    ],
    handleValidationErrors,
    institutionController.updateRegion
);

// Delete region
router.delete('/regions/:id',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Region ID must be a valid integer')
    ],
    handleValidationErrors,
    institutionController.deleteRegion
);

// ==================== INSTITUTION ROUTES ====================

// Get all institutions
router.get('/',
    authenticateToken('admin'),
    institutionController.getAllInstitutions
);

// Get institution statistics
// router.get('/stats',
//     authenticateToken('admin'),
//     institutionController.getInstitutionStats
// );


// Create institution
router.post('/',
    authenticateToken('admin'),
    [
        body('name')
            .trim()
            .isLength({ min: 4, max: 150 })
            .withMessage('Institution name must be between 4 and 150 characters'),
        body('regionId')
            .isInt()
            .withMessage('Please Select a region')
    ],
    handleValidationErrors,
    institutionController.createInstitution
);

// Update institution
router.put('/',
    authenticateToken('admin'),
    [
        body('id').isInt().withMessage('Institution ID must be a valid integer'),
        body('name')
            .trim()
            .isLength({ min: 5, max: 150 })
            .withMessage('Institution name must be between 5 and 150 characters'),
        body('regionId')
            .isInt()
            .withMessage('Region is required')
    ],
    handleValidationErrors,
    institutionController.updateInstitution
);

// Delete institution
router.delete('/:id',
    authenticateToken('admin'),
    [
        param('id').isInt().withMessage('Institution ID must be a valid integer')
    ],
    handleValidationErrors,
    institutionController.deleteInstitution
);

module.exports = router;
