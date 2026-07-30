const db = require("../../../../config/db");
const config = require("../../../../config/config");
const  logger = require("../../../../winston");
const moment = require("moment");

const { generateToken, hashPin, comparePin, hashPassword, comparePassword } = require('../../../../middleware/auth');
const { validateGhanaPhone, normalizePhone } = require('../../../../utils/phoneUtils');
const otpService = require('../../../../services/otpServices');
const  smsService = require('../../../../services/smsServices');




const walletController = {

    //......................Get user's current wallet balance ...........................
    balance: async (req, res) => {

        try {
            const userId = req.user.id;

            const user = await db('users')
                .where('id', userId)
                .select('balance', 'card_number', 'name')
                .first();

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            res.json({
                success: true,
                data: {
                    balance: parseFloat(user.balance),
                    cardNumber: user.card_number,
                    name: user.name
                }
            });
        }catch (error) {
            logger.error('Wallet Controller balance');
            logger.error(error)
            console.error('Get balance error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch balance'
            });
        } // ./Catch block
    }, // ./Balance


    //.............Load money into wallet (via payment API or merchant) .....................
    // load: async (req, res) => {
    //     const transaction = await db.transaction();
    //
    //     try {
    //         const { amount, method, paymentReference, paymentData } = req.body;
    //         const userId = req.user.id;
    //
    //
    //         // Get user with row lock
    //         const user = await transaction('users')
    //             .where('id', userId)
    //             .forUpdate()
    //             .first();
    //
    //         if (!user) {
    //             await transaction.rollback();
    //             return res.status(404).json({
    //                 success: false,
    //                 message: 'User not found'
    //             });
    //         }
    //
    //         const loadAmount = parseFloat(amount);
    //         const reference = paymentReference || `WL${Date.now()}${Math.random().toString(36).substr(2, 5).toUpperCase()}`;
    //
    //         // Create wallet load record
    //         const [walletLoadId] = await transaction('wallet_loads').insert({
    //             user_id: userId,
    //             payment_reference: reference,
    //             amount: loadAmount,
    //             method: method,
    //             status: 'completed', // In real implementation, this would be 'pending' until payment confirmed
    //             payment_data: paymentData ? JSON.stringify(paymentData) : null,
    //             created_at: moment().format("YYYY-MM-DD HH:mm:ss"),
    //             updated_at: moment().format("YYYY-MM-DD HH:mm:ss")
    //         });
    //
    //         // Generate transaction ID
    //         const transactionId = 'TXN' + Date.now() + Math.random().toString(36).substr(2, 5).toUpperCase();
    //
    //         // Create transaction record
    //         await transaction('transactions').insert({
    //             transaction_id: transactionId,
    //             type: 'wallet_load',
    //             recipient_user_id: userId,
    //             amount: loadAmount,
    //             fee: 0, // No fee for loading wallet
    //             total_amount: loadAmount,
    //             description: `Wallet load via ${method}`,
    //             status: 'completed',
    //             recipient_balance_before: user.balance,
    //             recipient_balance_after: user.balance + loadAmount,
    //             created_at: moment().format("YYYY-MM-DD HH:mm:ss"),
    //             updated_at: moment().format("YYYY-MM-DD HH:mm:ss")
    //         });
    //
    //         // Update user balance
    //         await transaction('users')
    //             .where('id', userId)
    //             .update({
    //                 balance: user.balance + loadAmount,
    //                 updated_at: new Date()
    //             });
    //
    //         // Commit transaction
    //         await transaction.commit();
    //
    //         // Send SMS notification (async, don't wait)
    //         smsService.sendTransactionAlert(user.phone, {
    //             amount: loadAmount.toFixed(2),
    //             type: 'credited',
    //             balance: (user.balance + loadAmount).toFixed(2),
    //             reference: transactionId
    //         }).catch(error => console.error('SMS notification error:', error));
    //
    //         res.status(200).json({
    //             success: true,
    //             message: 'Wallet loaded successfully',
    //             data: {
    //                 walletLoad: {
    //                     id: walletLoadId,
    //                     amount: loadAmount,
    //                     reference: reference,
    //                     method: method,
    //                     timestamp: new Date()
    //                 },
    //                 transaction: {
    //                     transaction_id: transactionId
    //                 },
    //                 newBalance: user.balance + loadAmount
    //             }
    //         });
    //     }catch (error) {
    //         await transaction.rollback();
    //         logger.error('Wallet Controller load');
    //         logger.error(error)
    //         console.error('Wallet load error:', error);
    //         res.status(500).json({
    //             success: false,
    //             message: 'Failed to load wallet. Please try again.',
    //             error:  undefined
    //         });
    //     } // ./Catch block
    // }, // ./Load


    //.............Get wallet load history.....................
    loads: async (req, res) => {

            try {
                const userId = req.user.id;
                const page = parseInt(req.query.page) || 1;
                const limit = parseInt(req.query.limit) || 10;
                const offset = (page - 1) * limit;

                // Get total count
                const [{ count }] = await db('wallet_loads')
                    .where('user_id', userId)
                    .count('* as count');

                const totalLoads = parseInt(count);

                // Get wallet loads with pagination
                const loads = await db('wallet_loads')
                    .where('user_id', userId)
                    .orderBy('created_at', 'desc')
                    .limit(limit)
                    .offset(offset);

                // Calculate pagination info
                const totalPages = Math.ceil(totalLoads / limit);
                const hasNextPage = page < totalPages;
                const hasPrevPage = page > 1;

                res.json({
                    success: true,
                    data: {
                        loads,
                        pagination: {
                            currentPage: page,
                            totalPages,
                            totalLoads,
                            limit,
                            hasNextPage,
                            hasPrevPage
                        }
                    }
                });

        }catch (error) {
            logger.error('Wallet Controller loads');
            logger.error(error)
            console.error('Get wallet loads error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch wallet load history'
            });
        } // ./Catch block
    }, // ./Loads



    //.............Verify payment from external payment API.....................
    verifyPayment: async (req, res) => {

        try {
            const { reference } = req.params;
            const userId = req.user.id;

            const load = await db('wallet_loads')
                .where('payment_reference', reference)
                .where('user_id', userId)
                .first();

            if (!load) {
                return res.status(404).json({
                    success: false,
                    message: 'Payment reference not found'
                });
            }

            res.json({
                success: true,
                message: load.status === 'completed'
                    ? 'Payment verified successfully'
                    : load.status === 'failed'
                        ? 'Payment failed'
                        : 'Payment not yet confirmed',
                data: {
                    verified: load.status === 'completed',
                    status: load.status,
                    amount: parseFloat(load.amount),
                    reference: load.payment_reference
                }
            });
        }catch (error) {
            logger.error('Wallet Controller verify payment');
            logger.error(error)
            console.error('Verify payment error:', error);
            res.status(500).json({
                success: false,
                message: 'Payment verification failed'
            });
        } // ./Catch block
    }, // ./Verify



    //.............Get available payment methods for loading wallet.....................
    paymentMethods: async (req, res) => {

        try {
            const paymentMethods = [
                {
                    id: 'mobile_money',
                    name: 'Mobile Money',
                    description: 'Pay with MTN, Telecel, or AirtelTigo',
                    icon: 'pi pi-mobile',
                    enabled: true,
                    providers: [
                        { code: 'mtn', name: 'MTN Mobile Money', icon: 'mtn', image: '/images/momo/mtn.png' },
                        { code: 'vod', name: 'Telecel Cash', icon: 'telecel', image: '/images/momo/telecel.png' },
                        { code: 'tgo', name: 'AirtelTigo Money', icon: 'airteltigo', image: '/images/momo/airteltigo.webp' }
                    ]
                },
                // {
                //     id: 'merchant_cash_in',
                //     name: 'Cash at Merchant',
                //     description: 'Visit any merchant location to load cash',
                //     icon: 'pi-building',
                //     enabled: true
                // },
                // {
                //     id: 'bank_transfer',
                //     name: 'Bank Transfer',
                //     description: 'Transfer from your bank account',
                //     icon: 'pi-building-columns',
                //     enabled: false,
                //     comingSoon: true
                // },
                // {
                //     id: 'card_payment',
                //     name: 'Debit/Credit Card',
                //     description: 'Pay with Visa or Mastercard',
                //     icon: 'pi-credit-card',
                //     enabled: false,
                //     comingSoon: true
                // }
            ];

            res.json({
                success: true,
                data: {
                    paymentMethods,
                    balance: req.user.balance || 0
                }
            });
        }catch (error) {
            logger.error('Wallet Controller loads');
            logger.error(error)
            console.error('Get payment methods error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch payment methods'
            });
        } // ./Catch block
    }, // ./Payment Methods

}



module.exports = walletController;