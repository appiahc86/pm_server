const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');


const db = require('../../../../config/db');
const config = require('../../../../config/config');
const { authenticateToken, verifyPin } = require('../../../../middleware/auth');
const smsService = require('../../../../services/smsServices');

const walletController = require('../../../controllers/transactions/wallet/walletController');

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




// Get user's current wallet balance
router.get('/balance',
    authenticateToken('user'),
    walletController.balance
);



// Load money into wallet (via payment API or merchant)
// router.post('/load',
//     authenticateToken('user'),
//     [
//         body('amount')
//             .isFloat({ min: config.business.minTransactionAmount })
//             .withMessage(`Amount must be at least ${config.business.minTransactionAmount}`)
//             .custom((value) => {
//                 if (value > config.business.maxTransactionAmount) {
//                     throw new Error(`Amount cannot exceed ${config.business.maxTransactionAmount}`);
//                 }
//                 return true;
//             }),
//
//         body('method')
//             .isIn(['payment_api', 'merchant_cash_in', 'mobile_money'])
//             .withMessage('Invalid payment method'),
//
//         body('paymentReference')
//             .optional()
//             .isString()
//             .withMessage('Payment reference must be a string'),
//
//         body('paymentData')
//             .optional()
//             .isObject()
//             .withMessage('Payment data must be an object')
//     ],
//     handleValidationErrors,
//     walletController.load
// );


// Get wallet load history
router.get('/loads',
    authenticateToken('user'),
    walletController.loads
);

// Verify payment from external payment API
router.get('/verify-payment/:reference',
    authenticateToken('user'),
    walletController.verifyPayment
);


// Get available payment methods for loading wallet
router.get('/payment-methods',
    authenticateToken('user'),
    walletController.paymentMethods
);


module.exports = router;