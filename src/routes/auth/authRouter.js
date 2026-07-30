const express = require("express");
const router = express.Router();
const { body, validationResult } = require('express-validator');
const userAuthController = require("../../controllers/auth/authController");
const {validate, userRegistrationSchema,requestOTPSchema, verifyOTPSchema} = require('../../../functions/validation')
const rateLimit = require("express-rate-limit");
const {validateGhanaPhone} = require("../../../utils/phoneUtils");




// Rate limiting for auth endpoints
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // 5 attempts per window
    message: {
        success: false,
        message: 'Too many authentication attempts. Please try again later.'
    },
    standardHeaders: 'draft-7',
    legacyHeaders: false,
});

const otpLimiter = rateLimit({
    windowMs: 5 * 60 * 1000, // 5 minutes
    max: 3, // 3 OTP requests per window
    message: {
        success: false,
        message: 'Too many OTP requests. Please try again later.'
    }
});

// Validation middleware
const validatePhone = body('phone')
    .notEmpty()
    .withMessage('Phone number is required')
    .custom((value) => {
        const validation = validateGhanaPhone(value);
        if (!validation.isValid) {
            throw new Error(validation.errors.join(', '));
        }
        return true;
    });

const validatePin = body('pin')
    .isLength({ min: 4, max: 4 })
    .withMessage('PIN must be exactly 4 digits')
    .isNumeric()
    .withMessage('PIN must contain only numbers');

const validateOTP = body('otp')
    .isLength({ min: 6, max: 6 })
    .withMessage('OTP must be exactly 6 digits')
    .isNumeric()
    .withMessage('OTP must contain only numbers');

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



// Lock account after failed attempts
const handleFailedLogin = async (userType, phone) => {
    const table = userType === 'user' ? 'users' : userType === 'merchant' ? 'merchants' : 'admins';

    await db(table)
        .where('phone', phone)
        .increment('failed_login_attempts', 1)
        .update({ updated_at: new Date() });

    const user = await db(table).where('phone', phone).first();

    if (user && user.failed_login_attempts >= config.business.maxFailedLoginAttempts) {
        const lockUntil = new Date(Date.now() + config.business.loginLockoutDuration);
        await db(table)
            .where('phone', phone)
            .update({
                locked_until: lockUntil,
                updated_at: new Date()
            });
    }
};



// Request Otp
router.post('/request-otp', otpLimiter,
    [
        validatePhone,
        body('purpose')
            .isIn(['registration', 'login', 'password_reset'])
            .withMessage('Invalid OTP purpose'),
        body('user_type')
            .optional()
            .isIn(['user', 'merchant', 'admin', 'field_agent'])
            .withMessage('Invalid user type')
    ],
    handleValidationErrors,
    userAuthController.requestOtp);

// Verify Otp
router.post('/verify-otp',
    [
        validatePhone,
        validateOTP,
        body('purpose')
            .isIn(['registration', 'login', 'password_reset'])
            .withMessage('Invalid OTP purpose')
    ],
    handleValidationErrors,
     userAuthController.verifyOtp);


//Register new user
router.post("/register",
    authLimiter,
    [
        body('name')
            .trim()
            .isLength({ min: 2, max: 100 })
            .withMessage('Name must be between 2 and 100 characters'),
        validatePhone,
        validatePin,
        body('otpId')
            .isNumeric()
            .withMessage('Valid OTP verification is required')
    ],
    handleValidationErrors,
    validate(userRegistrationSchema), userAuthController.register);



//Login
router.post('/login',
    authLimiter,
    [
        validatePhone,
        body('user_type')
            .isIn(['user', 'merchant', 'admin','field_agent'])
            .withMessage('Invalid user type'),
        body('credential')
            .notEmpty()
            .withMessage('Invalid credentials')
    ],
    handleValidationErrors,
    userAuthController.login);



// Reset PIN
router.post('/reset-pin',
    authLimiter,
    [
        validatePhone,
        body('newPin')
            .isLength({ min: 4, max: 4 })
            .withMessage('New PIN must be exactly 4 digits')
            .isNumeric()
            .withMessage('New PIN must contain only numbers'),
        body('otpId')
            .isNumeric()
            .withMessage('Valid OTP verification is required')

    ],
    handleValidationErrors,
    userAuthController.resetPin);


// Reset password
router.post('/reset-password',
    authLimiter,
    [
        validatePhone,
        body('userType')
            .isIn([ 'merchant', 'admin','field_agent'])
            .withMessage('Invalid user type'),
        body('newPassword')
            .trim()
            .isLength({ min: 7 })
            .withMessage('Password must be more than 6 characters'),
        body('otpId')
            .isNumeric()
            .withMessage('Valid OTP verification is required')

    ],
    handleValidationErrors,
    userAuthController.resetPassword);

module.exports = router;