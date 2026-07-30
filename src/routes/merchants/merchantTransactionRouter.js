const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { authenticateToken, verifyPin } = require('../../../middleware/auth');

const config = require("../../../config/config");

const merchantTransactionController = require('../../controllers/merchants/merchantTransactionController');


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


//Lookup Card number
router.get('/lookup-card-number/:cardNumber',
    authenticateToken('merchant'),
    merchantTransactionController.lookupCardNumber
)

//Reset Student PIN
router.post('/reset-student-pin',
    authenticateToken('merchant'),
    [
        body('cardNumber')
            .isLength({ min: 10, max: 10 })
            .withMessage('Recipient card number must be exactly 10 digits')
            .isNumeric()
            .withMessage('Card number must contain only numbers'),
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
            }),
    ],
    handleValidationErrors,
    merchantTransactionController.studentPinReset
)

//Transfer from student card to merchant wallet
router.post('/card-to-wallet-transfer',
    authenticateToken('merchant'),
    [
        body('cardNumber')
            .notEmpty()
            .withMessage('Card number is required'),

        body('amount')
            .isFloat({ min: config.business.minTransactionAmount })
            .withMessage(`Amount cannot be less than ${config.business.minTransactionAmount}`),

        body('senderPin')
            .isLength({ min: 4, max: 4 })
            .withMessage('PIN must be 4 digits')
            .isNumeric()
            .withMessage('PIN must be numeric'),

        body('description')
            .optional()
            .trim()
    ],
    handleValidationErrors,
    merchantTransactionController.cardToWalletTransfer
    )



//Transfer from merchant to student wallet
router.post('/wallet-to-card-transfer',
    authenticateToken('merchant'),
    [
        body('cardNumber')
            .notEmpty()
            .withMessage('Card number is required'),

        body('amount')
            .isFloat({ min: config.business.minTransactionAmount })
            .withMessage(`Amount cannot be less than ${config.business.minTransactionAmount}`),

        body('receiverPin')
            .isLength({ min: 4, max: 4 })
            .withMessage('PIN must be 4 digits')
            .isNumeric()
            .withMessage('PIN must be numeric'),

        body('description')
            .optional()
            .trim()
    ],
    handleValidationErrors,
    merchantTransactionController.walletToCardTransfer
)




//Transfer between two students
router.post('/card-to-card-transfer',
    authenticateToken('merchant'),
    [
        body('senderCardNumber')
            .notEmpty()
            .withMessage('Sender Card number is required'),

        body('receiverCardNumber')
            .notEmpty()
            .withMessage('Receiver Card number is required'),

        body('amount')
            .isFloat({ min: config.business.minTransactionAmount })
            .withMessage(`Amount cannot be less than ${config.business.minTransactionAmount}`),

        body('senderPin')
            .isLength({ min: 4, max: 4 })
            .withMessage('PIN must be 4 digits')
            .isNumeric()
            .withMessage('PIN must be numeric'),

        body('description')
            .optional()
            .trim()
    ],
    handleValidationErrors,
    merchantTransactionController.cardToCardTransfer
)

//Get Transaction History
router.get('/',
    authenticateToken('merchant'),
    merchantTransactionController.getHistory
    )

//Get Transaction Stats
router.get('/stats',
    authenticateToken('merchant'),
    merchantTransactionController.getStats
)


//Get Merchant data
router.get('/merchant-data',
    authenticateToken('merchant'),
    merchantTransactionController.getMerchantData
)

module.exports = router;