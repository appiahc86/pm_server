const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { authenticateToken, verifyPin } = require('../../../middleware/auth');

const db = require('../../../config/db');

const studentRegistrationController = require('../../controllers/fieldAgents/studentRegistrationController');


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



//  Load Institutions
router.get('/institutions',
    authenticateToken('field_agent'),
    studentRegistrationController.institutions
);

//  Register a new student
router.post('/register',
    authenticateToken('field_agent'),
    [
        body('name')
            .trim()
            .isLength({ min: 2, max: 150 })
            .withMessage('Name must be between 2 and 150 characters'),

        body('gender')
            .trim()
            .notEmpty()
            .withMessage('Gender is required')
            .isIn(['male', 'female'])
            .withMessage('Invalid Gender Type')
            .isLength({ min: 4, max: 6 })
            .withMessage('Name must be between 2 and 150 characters'),

        body('level')
            .trim()
            .notEmpty()
            .withMessage('Level is required')
            .isIn(['Level 1', 'Level 2', 'Level 3'])
            .withMessage('Selected level is invalid'),

        body('institution_id')
            .isNumeric()
        .withMessage('Please Select Institution'),

        body('pin')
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
            }),


        body('photo_url')
            .isURL()
            .withMessage('Invalid photo URL'),

    ],
    handleValidationErrors,
    studentRegistrationController.register
);


//Fetch registered users
router.get('/',
    authenticateToken('field_agent'),
    studentRegistrationController.getStudents
    )

//Single Student details
router.get('/:id',
    authenticateToken('field_agent'),
    studentRegistrationController.studentDetails
)


module.exports = router;