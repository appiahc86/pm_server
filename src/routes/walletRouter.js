const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { authenticateToken } = require('../../middleware/auth');
const  logger = require("../../winston");
const db = require('../../config/db');
const config = require("../../config/config");
const axios = require("axios");
const crypto = require('crypto');
const {generateTransactionReference} = require("../../functions");
const {normalizePhone} = require("../../utils/phoneUtils");
const moment = require("moment");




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

//..........................FOR MERCHANT.......................................
//Load Wallet From API
router.post('/merchant/initialize',
    authenticateToken('merchant'),
    [
        body('amount')
            .isFloat({ min: config.business.minTransactionAmount })
            .withMessage(`Amount must be at least ${config.business.minTransactionAmount}`)
            .custom((value) => {
                if (value > config.business.maxTransactionAmount) {
                    throw new Error(`Amount cannot exceed ${config.business.maxTransactionAmount}`);
                }
                return true;
            }),
        body('phone')
            .notEmpty().withMessage('phone number is required')
            .isLength({ min: 10, max: 10}).withMessage('Phone must be 10 digits'),
        body('provider')
            .notEmpty().withMessage('Provider is required')
            .isIn(['mtn', 'vod', 'tgo']).withMessage('Invalid Provider')
    ],
    handleValidationErrors,
    async (req, res) => {


        const trx = await db.transaction();
        try {

            let { phone, amount, provider} = req.body;

            const normalizedPhone = normalizePhone(phone);
            if (!normalizedPhone) {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Please enter a valid phone number.'
                });
            }

        // Generate unique reference
        // const reference = 'IOC-' + crypto.randomBytes(8).toString('hex').toUpperCase();
        const reference = 'IOC-' + Date.now().toString(36).toUpperCase() + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();

        //save to wallet_loads table
        const [wl_Id] = await trx('wallet_loads')
            .insert({
                merchant_id: req.user.id,
                amount: amount,
                payment_reference: generateTransactionReference(), //Will be updated with paystack reference
            })

        //Insert to transactions table
        const [transaction_id] = await trx('transactions')
            .insert({
                type: 'wallet_load',
                transaction_id: reference,
                merchant_id: req.user.id,
                amount: parseFloat(amount),
                total_amount: parseFloat(amount),
                description: 'Wallet Load',
                recipient_balance_before: req.user.balance,
                recipient_balance_after: parseFloat(req.user.balance) + parseFloat(amount),
                created_at: moment().format("YYYY-MM-DD HH:mm:ss"),
                updated_at: moment().format("YYYY-MM-DD HH:mm:ss")
            });



        // Initialize Paystack payment
        const paystackResponse = await axios.post(
            'https://api.paystack.co/charge',
            {
                email: config.PAYMENT_EMAIL,
                amount: amount * 100, // Convert to pesewas
                currency: 'GHS',
                mobile_money: {
                    phone: process.env.NODE_ENV !== 'production'? '0551234987' : phone,
                    provider
                },
                metadata: {
                    userTable: 'merchants',
                    userId: `${req.user.id}`,
                    wallet_loads_id: wl_Id,
                    transaction_id: transaction_id
                }
            },
            {
                headers: {
                    Authorization: `Bearer ${config.PAYSTACK_SECRET_KEY}`,
                    'Content-Type': 'application/json'
                }
            }
        );


        // Update wallet_loads table with paystack reference
            await trx('wallet_loads').where('id', wl_Id).first()
                .update({
                    payment_reference: paystackResponse.data.data.reference,
                });


        //Commit Transaction
            await trx.commit();

             res.status(200).json({
                data: {
                    success: true,
                    data: {
                        reference
                    }
                }

            });

    }catch (e) {
        await trx.rollback();
        logger.error('wallet Load Error (Merchant)');
        logger.error(e);
        return res.status(400).json({
            success: false,
            message: 'Operation failed. Try again later',
        });
    }

    }
)


//Check Payment status

router.get('/merchant/payment-status/:reference',
    authenticateToken('merchant'),
    async (req, res) => {

        try {

            const payment = await db('transactions')
                .select('status', 'amount')
                .where('transaction_id', req.params.reference)
                .first();

            if (!payment) {
                return res.status(400).json({
                    success: false,
                    message: 'Payment Reference not found',
                });
            }


            return res.status(200).json({
                data: {
                    success: true,
                    data: {
                        status: payment.status,
                        balance: parseFloat(req.user.balance)
                    }
                }

            });

        }catch (e) {
            logger.error('Verify Payment (Merchant)');
            logger.error(e);
            return res.status(400).json({
                success: false,
                message: 'Operation failed. Try again later',
            });
        }

    }
)



//...................................FOR USERS.........................................

router.post('/users/initialize',
    authenticateToken('user'),
    [
        body('amount')
            .isFloat({ min: config.business.minTransactionAmount })
            .withMessage(`Amount must be at least ${config.business.minTransactionAmount}`)
            .custom((value) => {
                if (value > config.business.maxTransactionAmount) {
                    throw new Error(`Amount cannot exceed ${config.business.maxTransactionAmount}`);
                }
                return true;
            }),
        body('phone')
            .notEmpty().withMessage('phone number is required')
            .isLength({ min: 10, max: 10}).withMessage('Phone must be 10 digits'),
        body('provider')
            .notEmpty().withMessage('Provider is required')
            .isIn(['mtn', 'vod', 'tgo']).withMessage('Invalid Provider')
    ],
    handleValidationErrors,
    async (req, res) => {


        const trx = await db.transaction();
        try {

            let { phone, amount, provider} = req.body;

            const normalizedPhone = normalizePhone(phone);
            if (!normalizedPhone) {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Please enter a valid phone number.'
                });
            }

            // Generate unique reference
            // const reference = 'IOC-' + crypto.randomBytes(8).toString('hex').toUpperCase();
            const reference = 'IOC-' + Date.now().toString(36).toUpperCase() + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();

            //save to wallet_loads table
            const [wl_Id] = await trx('wallet_loads')
                .insert({
                    user_id: req.user.id,
                    amount: amount,
                    payment_reference: generateTransactionReference(), //Will be updated with paystack reference
                })

            //Insert to transactions table
            const [transaction_id] = await trx('transactions')
                .insert({
                    type: 'wallet_load',
                    transaction_id: reference,
                    recipient_user_id: req.user.id,
                    amount: parseFloat(amount),
                    total_amount: parseFloat(amount),
                    description: 'Wallet Load',
                    recipient_balance_before: req.user.balance,
                    recipient_balance_after: parseFloat(req.user.balance) + parseFloat(amount),
                    created_at: moment().format("YYYY-MM-DD HH:mm:ss"),
                    updated_at: moment().format("YYYY-MM-DD HH:mm:ss"),
                });



            // Initialize Paystack payment
            const paystackResponse = await axios.post(
                'https://api.paystack.co/charge',
                {
                    email: config.PAYMENT_EMAIL,
                    amount: amount * 100, // Convert to pesewas
                    currency: 'GHS',
                    mobile_money: {
                        phone: process.env.NODE_ENV !== 'production'? '0551234987' : phone,
                        provider
                    },
                    metadata: {
                        userTable: 'users',
                        userId: `${req.user.id}`,
                        wallet_loads_id: wl_Id,
                        transaction_id: transaction_id
                    }
                },
                {
                    headers: {
                        Authorization: `Bearer ${config.PAYSTACK_SECRET_KEY}`,
                        'Content-Type': 'application/json'
                    }
                }
            );


            // Update wallet_loads table with paystack reference
            await trx('wallet_loads').where('id', wl_Id).first()
                .update({
                    payment_reference: paystackResponse.data.data.reference,
                });


            //Commit Transaction
            await trx.commit();

            res.status(200).json({
                data: {
                    success: true,
                    data: {
                        reference
                    }
                }

            });

        }catch (e) {
            await trx.rollback();
            logger.error('wallet Load Error (User)');
            logger.error(e);
            return res.status(400).json({
                success: false,
                message: 'Operation failed. Try again later',
            });
        }

    }
)




router.get('/users/payment-status/:reference',
    authenticateToken('user'),
    async (req, res) => {

        try {

            const payment = await db('transactions')
                .select('status', 'amount')
                .where('transaction_id', req.params.reference)
                .first();

            if (!payment) {
                return res.status(400).json({
                    success: false,
                    message: 'Payment Reference not found',
                });
            }


            return res.status(200).json({
                data: {
                    success: true,
                    data: {
                        status: payment.status,
                        balance: parseFloat(req.user.balance)
                    }
                }

            });

        }catch (e) {
            logger.error('Verify Payment (User)');
            logger.error(e);
            return res.status(400).json({
                success: false,
                message: 'Operation failed. Try again later',
            });
        }

    }
)




















//PAYSTACK WEBHOOK
router.post('/paystack/webhook', async (req, res) => {
    try {
        //validate event
        const hash = crypto.createHmac('sha512', config.PAYSTACK_SECRET_KEY).update(JSON.stringify(req.body)).digest('hex');
        if (hash === req.headers['x-paystack-signature']) {
            // Retrieve the request's body
            const event = req.body;

            res.status(200).end();

            //SUCCESSFUL TRANSACTION
            if (event.event === 'charge.success') {
                const metadata = event.data.metadata;
                //Update wallet_loads Table
                await db('wallet_loads')
                    .where('id', metadata.wallet_loads_id)
                    .update({
                    status: 'completed',
                })
                //update transactions table
                await db('transactions')
                    .where('id', metadata.transaction_id)
                    .update({
                        status: 'completed',
                    })
            }

            //FAILED TRANSACTION
            if (event.event === 'charge.failed') {
                const metadata = event.data.metadata;
                //Update wallet_loads Table
                await db('wallet_loads')
                    .where('id', metadata.wallet_loads_id)
                    .update({
                        status: 'failed',
                    })
                //update transactions table
                await db('transactions')
                    .where('id', metadata.transaction_id)
                    .update({
                        status: 'failed',
                    })
            }

            //Bad guys trying their thing
        } else {
            res.status(400).end();
        }

    }catch (e) {

    }
})

module.exports = router;