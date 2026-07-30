const db = require("../../../config/db");
const config = require("../../../config/config");
const  logger = require("../../../winston");
const moment = require("moment");

const { compareTransactionalPin, resetFailedAttempts, hashPin } = require('../../../middleware/auth');
const  smsService = require('../../../services/smsServices');
const {generateTransactionReference} = require("../../../functions");




const merchantTransactionController = {

    //.....................Lookup student card number ...........................
    lookupCardNumber: async (req, res) => {

        try {

            const student = await db('users')
                .select('name','photo_url', 'status', 'balance')
                .where({card_number: req.params.cardNumber})
                .first();

            if (!student) {
                return res.status(400).json({
                    success: false,
                    message: 'Sorry, we couldn\'t find any student with this card'
                });
            }
            if (student.status !== 'active') {
                return res.status(400).json({
                    success: false,
                    message: 'Sorry, this card is not active. Contact support'
                });
            }


            res.json({
                data:{
                    success: true,
                    student: {
                        cardNumber: req.params.cardNumber,
                        name: student.name,
                        balance: student.balance,
                        photo_url: student.photo_url,
                    }
                }

            });

        }catch (error) {
            logger.error('Lookup student card number');
            logger.error(error)
            return res.status(400).json({
                success: false,
                message: 'Error occurred. Please try again later.'
            });
        } // ./Catch block
    }, // ./Lookup student card number




    //.....................Reset student pin ...........................
    studentPinReset: async (req, res) => {

        const {cardNumber, faceioFacialId, newPin} = req.body;


        try {

            const student = await db('users')
                .select('id', 'status')
                .where({card_number: cardNumber}).first();
            if (!student) {
                return res.status(400).json({
                    success: false,
                    message: 'Sorry, student not found.'
                });
            }

            //Check if account is active
            if (student.status !== 'active') {
                return res.status(400).json({
                    success: false,
                    message: 'Sorry, this account is suspended. Contact support'
                });
            }

            //Verify Face
            const verifyFace = await db('face_verifications')
                .select('id', 'facial_id')
                .where('facial_id', faceioFacialId).first();
            if (!verifyFace) {
                return res.status(400).json({
                    success: false,
                    message: 'Sorry, face ID not found.'
                });
            }

            if (verifyFace.facial_id !== faceioFacialId) {
                return res.status(400).json({
                    success: false,
                    message: 'Sorry, face ID did not match.'
                });
            }


            const hash = await hashPin(newPin);

            await db('users').where('id', student.id)
                .first()
                .update({pin_hash: hash, failed_login_attempts: 0});

            res.json({
                data:{
                    success: true
                }
            });

            await db('face_verifications')
                .where('id', verifyFace.id)
                .increment('verification_count', 1)

        }catch (error) {
            logger.error('Merchant reset student pin');
            logger.error(error)
            return res.status(400).json({
                success: false,
                message: 'Error occurred. Please try again later.'
            });
        } // ./Catch block
    }, // ./Reset student pin



    //.....................Student to merchant transfer (Cashout)...........................
    cardToWalletTransfer: async (req, res) => {
        const trx = await db.transaction();

        try {

            const { cardNumber, amount, senderPin, description } = req.body;


            // Get recipient with row lock
            const merchant = await trx('merchants')
                .where('id', req.user.id)
                .forUpdate()
                .first();

            const merchantId = merchant.id;

            // Get sender
            const sender = await trx('users')
                .where('card_number', cardNumber)
                .forUpdate()
                .first();

            if (!sender) {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Card not found'
                });
            }
            if (sender.status !== 'active') {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Card is not active. Please contact support'
                });
            }

            if (sender.failed_login_attempts > 2) {
                await trx.rollback();
                await db('users').where('id', sender.id).first().update({
                    status: 'suspended',
                });
                return res.status(400).json({
                    success: false,
                    message: 'Card suspended. Please contact support'
                });
            }

            // Verify sender PIN
            const isPinValid = await compareTransactionalPin(senderPin, sender.pin_hash);

            if (!isPinValid) {
                await trx.rollback();
                await db('users').where('id', sender.id).increment('failed_login_attempts', 1);
                return res.status(400).json({
                    success: false,
                    message: 'Invalid PIN'
                });
            }

            //Calculate Fee
            const fee = (config.business.transferFeePercentage / 100) * parseFloat(amount)
            const amountWithFee = parseFloat(amount) + fee;


            // Check sender balance
            const senderBalance = parseFloat(sender.balance);
            if (senderBalance < amountWithFee) {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Insufficient balance'
                });
            }

            // Get merchant wallet balance
            const merchantBalance = parseFloat(merchant.balance);

            // Generate transaction reference
            const transactionRef = generateTransactionReference() + "C2W";

            // Create transaction record
            const [transactionId] = await trx('transactions').insert({
                transaction_id: transactionRef,
                type: 'card_to_wallet',
                sender_user_id: sender.id,
                merchant_id: merchantId,
                amount: parseFloat(amount),
                fee: fee,
                total_amount: parseFloat(amount) + fee,
                description: description || 'Card to wallet transfer',
                status: 'completed',
                sender_balance_before: senderBalance,
                sender_balance_after: parseFloat(sender.balance) - amountWithFee,
                recipient_balance_before: merchant.balance,
                recipient_balance_after: parseFloat(merchantBalance) + amount,
                created_at: moment().format("YYYY-MM-DD HH:mm:ss"),
                updated_at: moment().format("YYYY-MM-DD HH:mm:ss")
            });

            // Update sender balance
            await trx('users')
                .where('id', sender.id)
                .update({
                    updated_at: trx.fn.now(), failed_login_attempts: 0,
                    balance: senderBalance - amountWithFee
                });

            // Update merchant wallet
            await trx('merchants')
                .where('id', merchantId)
                .increment({total_transactions: amount})
                .update({ 
                    balance: parseFloat(merchantBalance) + amount,
                    updated_at: moment().format("YYYY-MM-DD HH:mm:ss")
                });


            await trx.commit();

            res.json(
                {
                 data: {
                        success: true,
                        message: 'Payment received successfully',
                        transaction:{
                            merchantBalance: parseFloat(merchantBalance) + amount,
                            reference: transactionRef,
                        }

                      }
                }
            );

        }catch (error) {
            await trx.rollback();
            logger.error('Card to wallet transfer');
            logger.error(error)
            return res.status(400).json({
                success: false,
                message: 'Error occurred. Please try again later.'
            });
        } // ./Catch block
    }, // ./Student to merchant transfer



    //.....................Merchant to student transfer (Wallet load)...........................
    walletToCardTransfer: async (req, res) => {
        const trx = await db.transaction();

        try {


            const { cardNumber, amount, receiverPin, description } = req.body;


            // Get recipient with row lock
            const merchant = await trx('merchants')
                .where('id', req.user.id)
                .forUpdate()
                .first();

            const merchantId = merchant.id;

            // Get Receiver
            const receiver = await trx('users')
                .where('card_number', cardNumber)
                .forUpdate()
                .first();

            if (!receiver) {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Receiver Card not found'
                });
            }
            if (receiver.status !== 'active') {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Receiver card is not active. Please contact support'
                });
            }

            if (receiver.failed_login_attempts > 2) {
                await trx.rollback();
                await db('users').where('id', receiver.id).first().update({
                    status: 'suspended',
                });
                return res.status(400).json({
                    success: false,
                    message: 'Receiver card suspended. Please contact support'
                });
            }

            // Verify sender PIN
            const isPinValid = await compareTransactionalPin(receiverPin, receiver.pin_hash);

            if (!isPinValid) {
                await trx.rollback();
                await db('users').where('id', receiver.id).increment('failed_login_attempts', 1);
                return res.status(400).json({
                    success: false,
                    message: 'Invalid PIN'
                });
            }


            // Get merchant wallet balance
            const merchantBalance = parseFloat(merchant.balance);


            // Validate Merchant balance
            if (merchantBalance < amount) {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Your Balance is not sufficient'
                });
            }


            // Generate transaction reference
            const transactionRef = generateTransactionReference() + "W2C";

            // Create transaction record
            const [transactionId] = await trx('transactions').insert({
                transaction_id: transactionRef,
                type: 'wallet_to_card',
                merchant_id: merchantId,
                recipient_user_id: receiver.id,
                amount: parseFloat(amount),
                fee: 0.00,
                total_amount: parseFloat(amount),
                description: description || 'Wallet to card transfer',
                status: 'completed',
                sender_balance_before: merchantBalance,
                sender_balance_after: parseFloat(merchantBalance) - amount,
                recipient_balance_before: receiver.balance,
                recipient_balance_after: parseFloat(receiver.balance) + amount,
                created_at: moment().format("YYYY-MM-DD HH:mm:ss"),
                updated_at: moment().format("YYYY-MM-DD HH:mm:ss")
            });

            // Update merchant balance
            await trx('merchants')
                .where('id', merchantId)
                .increment({total_transactions: amount})
                .update({
                    updated_at: moment().format("YYYY-MM-DD HH:mm:ss"),
                    balance: merchantBalance - amount
                });

            // Update receiver wallet
            await trx('users')
                .where('id', receiver.id)
                .update({
                    failed_login_attempts: 0,
                    balance: parseFloat(receiver.balance) + amount,
                    updated_at: moment().format("YYYY-MM-DD HH:mm:ss")
                });


            await trx.commit();

            res.json(
                {
                    data: {
                        success: true,
                        message: 'Card loaded successfully',
                        transaction:{
                            merchantBalance: parseFloat(merchantBalance) - amount,
                            reference: transactionRef,
                        }

                    }
                }
            );

        }catch (error) {
            await trx.rollback();
            logger.error('Card to wallet transfer');
            logger.error(error)
            return res.status(400).json({
                success: false,
                message: 'Error occurred. Please try again later.'
            });
        } // ./Catch block
    }, // ./Student to merchant transfer




    //.....................Student to student transfer...........................
    cardToCardTransfer: async (req, res) => {
        const trx = await db.transaction();

        try {

            const { senderCardNumber, receiverCardNumber, amount, senderPin, description } = req.body;


            // Get recipient with row lock
            const receiver = await trx('users')
                .where('card_number', receiverCardNumber)
                .forUpdate()
                .first();

            const merchantId = req.user.id;

            // Get sender
            const sender = await trx('users')
                .where('card_number', senderCardNumber)
                .forUpdate()
                .first();

            //validate Sender
            if (!sender) {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Sender Card not found'
                });
            }
            if (sender.status !== 'active') {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Sender Card is not active. Please contact support'
                });
            }

            if (sender.failed_login_attempts > 2) {
                await trx.rollback();
                await db('users').where('id', sender.id).first().update({
                    status: 'suspended',
                });
                return res.status(400).json({
                    success: false,
                    message: ' Sender Card suspended. Please contact support'
                });
            }

            //Validate Receiver
            if (!receiver) {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Receiver Card not found'
                });
            }
            if (receiver.status !== 'active') {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Receiver Card is not active. Please contact support'
                });
            }

            // Verify sender PIN
            const isPinValid = await compareTransactionalPin(senderPin, sender.pin_hash);

            if (!isPinValid) {
                await trx.rollback();
                await db('users').where('id', sender.id).increment('failed_login_attempts', 1);
                return res.status(400).json({
                    success: false,
                    message: 'Invalid PIN'
                });
            }

            //Calculate Fee
            const fee = (config.business.transferFeePercentage / 100) * parseFloat(amount)
            const amountWithFee = parseFloat(amount) + fee;


            // Check sender balance
            const senderBalance = parseFloat(sender.balance);
            if (senderBalance < amountWithFee) {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Insufficient balance'
                });
            }

            // Generate transaction reference
            const transactionRef = generateTransactionReference();

            // Create transaction record
            const [transactionId] = await trx('transactions').insert({
                transaction_id: transactionRef,
                type: 'card_to_card',
                sender_user_id: sender.id,
                recipient_user_id: receiver.id,
                merchant_id: merchantId,
                amount: parseFloat(amount),
                fee: fee,
                total_amount: parseFloat(amount) + fee,
                description: description || 'Card to card transfer',
                status: 'completed',
                sender_balance_before: senderBalance,
                sender_balance_after: parseFloat(senderBalance) - amountWithFee,
                recipient_balance_before: receiver.balance,
                recipient_balance_after: parseFloat(receiver.balance) + amount,
                created_at: moment().format("YYYY-MM-DD HH:mm:ss"),
                updated_at: moment().format("YYYY-MM-DD HH:mm:ss")
            });

            // Update sender balance
            await trx('users')
                .where('id', sender.id)
                .update({
                    updated_at: moment().format("YYYY-MM-DD HH:mm:ss"),
                    failed_login_attempts: 0,
                    balance: senderBalance - amountWithFee
                });

            // Update receiver balance
            await trx('users')
                .where('id', receiver.id)
                .update({
                    balance: parseFloat(receiver.balance) + amount,
                    updated_at: moment().format("YYYY-MM-DD HH:mm:ss")
                });

            // Update merchant
            await trx('merchants')
                .where('id', req.user.id)
                .increment({total_transactions: amount})


            await trx.commit();

            res.json(
                {
                    data: {
                        success: true,
                        message: 'Transaction Completed successfully',
                        transaction:{
                            reference: transactionRef,
                        }

                    }
                }
            );

        }catch (error) {
            await trx.rollback();
            logger.error('Card to wallet transfer');
            logger.error(error)
            return res.status(400).json({
                success: false,
                message: 'Error occurred. Please try again later.'
            });
        } // ./Catch block
    }, // ./Student to student transfer



    //.....................Get transactions history ...........................
    getHistory: async (req, res) => {

        try {

            const merchantId = req.user.id;
            const { page = 1, limit = 10, type, status, startDate, endDate } = req.query;

            const offset = (page - 1) * limit;

            let query = db('transactions')
                .select(
                    'transactions.id', 'transactions.transaction_id as reference',
                    'transactions.type', 'transactions.status', 'transactions.created_at',
                    'transactions.merchant_id', 'transactions.fee',
                    'sender.card_number as sender_card', 'transactions.amount',
                    'receiver.card_number as receiver_card'
                )
                .leftJoin('users as sender', 'transactions.sender_user_id', 'sender.id')
                .leftJoin('users as receiver', 'transactions.recipient_user_id', 'receiver.id')
                .where('transactions.merchant_id', merchantId)


            // Apply filters
            if (type) {
                query = query.where('transactions.type', type);
            }

            if (status) {
                query = query.where('transactions.status', status);
            }

            if (startDate) {
                query = query.where('transactions.created_at', '>=', startDate);
            }

            if (endDate) {
                query = query.where('transactions.created_at', '<=', endDate);
            }

            // Get total count
            const countQuery = query.clone();
            const [{ count }] = await countQuery.count('* as count');

            // Get paginated results
            const transactions = await query
                .orderBy('transactions.created_at', 'desc')
                .limit(limit)
                .offset(offset);

            res.json({ data: {
                    success: true,
                    data: {
                        transactions,
                        pagination: {
                            page: parseInt(page),
                            limit: parseInt(limit),
                            total: count,
                            pages: Math.ceil(count / limit)
                        }
                    }
                }

            });

        }catch (error) {
            logger.error('Merchant transaction history');
            logger.error(error)
            return res.status(400).json({
                success: false,
                message: 'Failed to get transaction history.'
            });
        } // ./Catch block
    }, // ./Get transactions history




    //.....................Get Merchant Stats...........................
    getStats: async (req, res) => {

        try {

            const merchantId = req.user.id;

            // Today's transactions
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const todayStats = await db('transactions')
                .where('merchant_id', merchantId)
                .where('status', 'completed')
                .where('type', '!=', 'wallet_load')
                .where('created_at', '>=', today.toISOString())
                .select(
                    db.raw('COUNT(*) as count'),
                    db.raw('SUM(amount) as total_amount')
                )
                .first();

            // This week's transactions
            const weekStart = new Date();
            weekStart.setDate(weekStart.getDate() - weekStart.getDay());
            weekStart.setHours(0, 0, 0, 0);

            const weekStats = await db('transactions')
                .where('merchant_id', merchantId)
                .where('status', 'completed')
                .where('type', '!=', 'wallet_load')
                .where('created_at', '>=', weekStart.toISOString())
                .select(
                    db.raw('COUNT(*) as count'),
                    db.raw('SUM(amount) as total_amount')
                )
                .first();

            // This month's transactions
            const monthStart = new Date();
            monthStart.setDate(1);
            monthStart.setHours(0, 0, 0, 0);

            const monthStats = await db('transactions')
                .where('merchant_id', merchantId)
                .where('status', 'completed')
                .where('type', '!=', 'wallet_load')
                .where('created_at', '>=', monthStart.toISOString())
                .select(
                    db.raw('COUNT(*) as count'),
                    db.raw('SUM(amount) as total_amount')
                )
                .first();

            // Total transactions
            const totalStats = await db('transactions')
                .where('merchant_id', merchantId)
                .where('status', 'completed')
                .where('type', '!=', 'wallet_load')
                .select(
                    db.raw('COUNT(*) as count'),
                    db.raw('SUM(amount) as total_amount')
                )
                .first();

            res.json({
                data: {
                    success: true,
                    data: {
                        stats: {
                            walletBalance: parseFloat(req.user.balance),
                            totalTransactions: req.user.total_transactions,
                            today: {
                                count: parseInt(todayStats.count || 0),
                                amount: parseFloat(todayStats.total_amount || 0)
                            },
                            week: {
                                count: parseInt(weekStats.count || 0),
                                amount: parseFloat(weekStats.total_amount || 0)
                            },
                            month: {
                                count: parseInt(monthStats.count || 0),
                                amount: parseFloat(monthStats.total_amount || 0)
                            },
                            total: {
                                count: parseInt(totalStats.count || 0),
                                amount: parseFloat(totalStats.total_amount || 0)
                            }
                        }
                    }
                }
            });


        }catch (error) {

            logger.error('merchant get stats');
            logger.error(error)
            return res.status(400).json({
                success: false,
                message: 'Error occurred. Please try again later.'
            });
        } // ./Catch block
    }, // ./Get Merchant Stat


    //.....................Get Merchant Data...........................
    getMerchantData: async (req, res) => {

        try {

            const user = req.user;

            res.json({
                data: {
                    success: true,
                    data: {
                        user: {
                            name: user.name,
                            phone: user.phone,
                            merchantCode: user.merchant_code,
                            status: user.status,
                            fcreatedAt: user.created_at,
                            lastLoginAt: user.last_login_at,
                            failedLoginAttempts: user.failed_login_attempts,
                            balance: user.balance || 0,
                            accountType: 'Merchant',
                        }
                    }
                }
            });


        }catch (error) {

            logger.error('merchant Transactions Controller get merchant data');
            logger.error(error)
            return res.status(400).json({
                success: false,
                message: 'Failed to load data, please try again later.'
            });
        } // ./Catch block
    }, // ./Get Merchant data


}



module.exports = merchantTransactionController;