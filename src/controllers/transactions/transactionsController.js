const db = require("../../../config/db");
const config = require("../../../config/config");
const  logger = require("../../../winston");
const moment = require("moment");

const { validateGhanaPhone, normalizePhone } = require('../../../utils/phoneUtils');
const  smsService = require('../../../services/smsServices');
const {generateTransactionReference} = require("../../../functions");
const {compareTransactionalPin} = require("../../../middleware/auth");


// Custom phone validator for Joi
const phoneValidator = (value, helpers) => {
    const validation = validateGhanaPhone(value);
    if (!validation.isValid) {
        return helpers.error('phone.invalid', { errors: validation.errors });
    }
    return validation.formatted;
};



// Check if account is locked
const checkAccountLock = async (userType, phone) => {
    const table = userType === 'admin' ? 'admin_users' : userType === 'field_agent' ? 'field_agents' : userType === 'merchant' ? 'merchants' : 'users';
    const user = await db(table).where('phone', phone).first();

    if (user && user.locked_until && new Date() < new Date(user.locked_until)) {
        const remainingTime = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
        throw new Error(`Account is locked. Try again in ${remainingTime} minutes.`);
    }

    return user;
};


const transactionsController = {

    //......................Lookup Recipient card number ...........................
    lookupCardNumber: async (req, res) => {

        try {
            const { cardNumber } = req.params;

            if (!cardNumber || cardNumber.length !== 10) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid card number format'
                });
            }

            // Prevent self-transfer
            if (cardNumber === req.user.card_number) {
                return res.status(400).json({
                    success: false,
                    message: 'You cannot send money to yourself'
                });
            }

            // Find recipient
            const recipient = await db('users')
                .leftJoin('institutions', 'users.institution_id', '=', 'institutions.id')
                .where('users.card_number', cardNumber)
                .where('users.status', 'active')
                .select('users.name', 'users.phone', 'users.card_number',
                    'users.status', 'users.photo_url', 'institutions.name as institution')
                .first();

            if (!recipient) {
                return res.status(400).json({
                    success: false,
                    message: 'Recipient not found or account not active'
                });
            }

            res.json({
                success: true,
                message: 'Recipient found',
                data: {
                    user: recipient
                }
            });


        }catch (error) {
            logger.error('Transactions Controller lookup card number');
            logger.error(error)
            console.error('Lookup recipient error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to lookup recipient'
            });
        } // ./Catch block
    }, // ./Lookup card number

    // Transfer Money
    transfer: async (req, res) => {

        //Begin knex transaction
        const transaction = await db.transaction();

        try {
            const { recipientCardNumber, amount, description } = req.body;
            const senderId = req.user.id;
            const senderCardNumber = req.user.card_number;

            // Prevent self-transfer
            if (recipientCardNumber === senderCardNumber) {
                await transaction.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'You cannot send money to yourself'
                });
            }


            // Get sender's current balance with row lock
            const sender = await transaction('users')
                .where('id', senderId)
                .forUpdate()
                .first();

            if (!sender || sender?.status !== 'active') {
                await transaction.rollback();
                return res.status(401).json({
                    success: false,
                    message: 'Sender account not found or inactive'
                });
            }


            /////////////////////////////////////////

            if (sender.pin_failed_attempts >= config.business.maxFailedLoginAttempts) {
                await transaction.rollback();
                await db('users').where('id', senderId).update({
                    status: 'suspended',
                    updated_at: new Date()
                });
                return res.status(401).json({
                    success: false,
                    message: 'Account suspended due to too many incorrect PIN attempts. Please contact support.'
                });
            }

            // Verify sender PIN
            const isPinValid = await compareTransactionalPin(req.body.pin, sender.pin_hash);

            if (!isPinValid) {
                await transaction.rollback();
                await db('users').where('id', senderId).increment('pin_failed_attempts', 1);
                return res.status(400).json({
                    success: false,
                    message: 'Invalid PIN'
                });
            }/////////////////////



            // Get recipient with row lock
            const recipient = await transaction('users')
                .where('card_number', recipientCardNumber)
                .where('status', 'active')
                .forUpdate()
                .first();

            if (!recipient) {
                await transaction.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Recipient not found or account not active'
                });
            }


            // Calculate fee and total
            const transferAmount = parseFloat(amount);
            const fee = (transferAmount * config.business.transferFeePercentage) / 100;
            const totalAmount = transferAmount + fee;

            // Check sender's balance
            if (sender.balance < totalAmount) {
                await transaction.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Insufficient balance (including fees)',
                    data: {
                        required: totalAmount.toFixed(2),
                        available: sender.balance,
                        shortfall: (totalAmount - sender.balance).toFixed(2)
                    }
                });
            }

            // Generate unique transaction ID
            const transactionId = generateTransactionReference()

            // Create transaction record
            const [dbTransactionId] = await transaction('transactions').insert({
                transaction_id: transactionId,
                type: 'user_transfer',
                sender_user_id: senderId,
                recipient_user_id: recipient.id,
                amount: transferAmount,
                fee: fee,
                total_amount: totalAmount,
                description: description || `Money transfer to ${recipient.name}`,
                status: 'completed',
                sender_balance_before: sender.balance,
                sender_balance_after: sender.balance - totalAmount,
                recipient_balance_before: recipient.balance,
                recipient_balance_after: recipient.balance + transferAmount,
                created_at: moment().format("YYYY-MM-DD HH:mm:ss"),
                updated_at: moment().format("YYYY-MM-DD HH:mm:ss")
            });

            // Update sender's balance
            await transaction('users')
                .where('id', senderId)
                .update({
                    balance: sender.balance - totalAmount,
                    pin_failed_attempts: 0,
                    updated_at: new Date()
                });

            // Update recipient's balance
            await transaction('users')
                .where('id', recipient.id)
                .update({
                    balance: recipient.balance + transferAmount,
                    updated_at: new Date()
                });

            // Commit transaction
            await transaction.commit();


            // Send SMS notifications (async, don't wait)
            const promises = [];

            // Sender notification
            if (sender.user_type === "user") {
                promises.push(
                    smsService.sendTransactionAlert(sender.phone, {
                        amount: transferAmount.toFixed(2),
                        type: 'sent',
                        balance: (sender.balance - totalAmount).toFixed(2),
                        reference: transactionId
                    }).catch(error => console.error('Sender SMS error:', error))
                );
            }

            // Recipient notification
            if (recipient.user_type === "user") {
                promises.push(
                    smsService.sendTransactionAlert(recipient.phone, {
                        amount: transferAmount.toFixed(2),
                        type: 'received',
                        balance: (recipient.balance + transferAmount).toFixed(2),
                        reference: transactionId
                    }).catch(error => console.error('Recipient SMS error:', error))
                );
            }

            Promise.all(promises)
                .then(() => {
                    console.log('All SMS notifications sent');
                });


            res.status(200).json({
                success: true,
                message: 'Transfer completed successfully',
                data: {
                    transaction: {
                        id: dbTransactionId,
                        transaction_id: transactionId,
                        amount: transferAmount,
                        fee: fee,
                        total_amount: totalAmount,
                        recipient: {
                            name: recipient.name,
                            card_number: recipient.card_number
                        },
                        timestamp: new Date()
                    },
                    newBalance: sender.balance - totalAmount
                }
            });




        }catch (error) {
            await transaction.rollback();
            logger.error('Transactions Controller transfer');
            logger.error(error)
            console.error('Transfer error:', error);
            res.status(400).json({
                success: false,
                message: 'Transfer failed. Please try again.',
                error:  undefined
            });
        }
    }, // ./ Transfer Money


    //Transfer History
    history: async (req, res) => {
        try {
            const userId = req.user.id;
            const page = parseInt(req.query.page) || 1;
            const limit = parseInt(req.query.limit) || 10;
            const offset = (page - 1) * limit;
            const type = req.query.type;
            const status = req.query.status;

            // Build query
            let query = db('transactions')
                .where(function() {
                    this.where('sender_user_id', userId)
                        .orWhere('recipient_user_id', userId);
                });

            if (type) {
                query = query.where('transactions.type', type);
            }

            if (status) {
                query = query.where('transactions.status', status);
            }

            // Get total count
            const totalCountQuery = query.clone();
            const [{ count }] = await totalCountQuery.count('* as count');
            const totalTransactions = parseInt(count);

            // Get transactions with pagination
            const transactions = await query
                .leftJoin('users as sender', 'transactions.sender_user_id', 'sender.id')
                .leftJoin('users as recipient', 'transactions.recipient_user_id', 'recipient.id')
                .select(
                    'transactions.*',
                    'sender.name as sender_name',
                    'sender.card_number as sender_card_number',
                    'recipient.name as recipient_name',
                    'recipient.card_number as recipient_card_number'
                )
                .orderBy('transactions.created_at', 'desc')
                .limit(limit)
                .offset(offset);

            // Calculate pagination info
            const totalPages = Math.ceil(totalTransactions / limit);
            const hasNextPage = page < totalPages;
            const hasPrevPage = page > 1;

            res.json({
                success: true,
                data: {
                    transactions,
                    walletBalance: req.user.balance,
                    pagination: {
                        currentPage: page,
                        totalPages,
                        totalTransactions,
                        limit,
                        hasNextPage,
                        hasPrevPage
                    }
                }
            });

        }catch (error) {
            logger.error('Transactions Controller history');
            logger.error(error)
            console.error('Transfer error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch transaction history',
            });
        }
    }, // ./ History



    //Get Recent Recipients
    recentRecipients: async (req, res) => {
        try {
            const userId = req.user.id;
            const limit = parseInt(req.query.limit) || 5;

            const recentRecipients = await db('transactions')
                .join('users', 'transactions.recipient_user_id', 'users.id')
                .where('transactions.sender_user_id', userId)
                .where('transactions.type', 'user_transfer')
                .where('transactions.status', 'completed')
                .select(
                    'users.name',
                    'users.card_number as cardNumber',
                    db.raw('MAX(transactions.created_at) as last_transfer')
                )
                .groupBy('users.id', 'users.name', 'users.card_number')
                .orderBy('last_transfer', 'desc')
                .limit(limit);

            // Add initials for each recipient
            const recipientsWithInitials = recentRecipients.map(recipient => ({
                ...recipient,
                initials: recipient.name
                    .split(' ')
                    .map(word => word.charAt(0))
                    .join('')
                    .toUpperCase()
                    .substring(0, 2)
            }));

            res.json({
                success: true,
                data: {
                    recipients: recipientsWithInitials,
                    currentBalance: req.user.balance,
                }
            });
        }catch (error) {
            logger.error('Transactions Controller Get recent recipients');
            logger.error(error)
            console.error('Recent Recipients:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch recent recipients'
            });
        }
    }, // ./Recent recipients



    //Get Single Transaction
    single: async (req, res) => {
        try {
            const transactionId = req.params.id;
            const userId = req.user.id;

            const transaction = await db('transactions')
                .leftJoin('users as sender', 'transactions.sender_user_id', 'sender.id')
                .leftJoin('users as recipient', 'transactions.recipient_user_id', 'recipient.id')
                .leftJoin('merchants', 'transactions.merchant_id', 'merchants.id')
                .where('transactions.id', transactionId)
                .where(function() {
                    this.where('transactions.sender_user_id', userId)
                        .orWhere('transactions.recipient_user_id', userId);
                })
                .select(
                    'transactions.*',
                    'sender.name as sender_name',
                    'sender.card_number as sender_card_number',
                    'sender.phone as sender_phone',
                    'recipient.name as recipient_name',
                    'recipient.card_number as recipient_card_number',
                    'recipient.phone as recipient_phone',
                    'merchants.name as merchant_name',
                    'merchants.merchant_code'
                )
                .first();

            if (!transaction) {
                return res.status(404).json({
                    success: false,
                    message: 'Transaction not found'
                });
            }

            res.json({
                success: true,
                data: {
                    transaction
                }
            });
        }catch (error) {
            logger.error('Transactions Controller Get single transaction');
            logger.error(error)
            console.error('Get transaction details error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch transaction details'
            });
        }
    }, // ./Single Transaction


    // Generate transaction receipt
    generateReceipt: async (req, res) => {
        try {
            const transactionId = req.params.id;
            const userId = req.user.id;

            const transaction = await db('transactions')
                .leftJoin('users as sender', 'transactions.sender_user_id', 'sender.id')
                .leftJoin('users as recipient', 'transactions.recipient_user_id', 'recipient.id')
                .where('transactions.id', transactionId)
                .where(function() {
                    this.where('transactions.sender_user_id', userId)
                        .orWhere('transactions.recipient_user_id', userId);
                })
                .select(
                    'transactions.*',
                    'sender.name as sender_name',
                    'sender.card_number as sender_card_number',
                    'recipient.name as recipient_name',
                    'recipient.card_number as recipient_card_number'
                )
                .first();

            if (!transaction) {
                return res.status(404).json({
                    success: false,
                    message: 'Transaction not found'
                });
            }

            // Generate receipt data
            const receipt = {
                receiptNumber: `RCP${transaction.transaction_id}`,
                transactionId: transaction.transaction_id,
                timestamp: transaction.created_at,
                type: transaction.type,
                status: transaction.status,
                amount: transaction.amount,
                fee: transaction.fee,
                totalAmount: transaction.total_amount,
                description: transaction.description,
                sender: {
                    name: transaction.sender_name,
                    cardNumber: transaction.sender_card_number
                },
                recipient: {
                    name: transaction.recipient_name,
                    cardNumber: transaction.recipient_card_number
                }
            };

            res.json({
                success: true,
                data: {
                    receipt
                }
            });
        }catch (error) {
            logger.error('Transactions Controller Generate Receipt');
            logger.error(error)
            console.error('Generate receipt error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to generate receipt'
            });
        }
    }, // ./Generate Receipt


    // Get transaction statistics summary
    getSummary: async (req, res) => {
        try {
            const userId = req.user.id;
            const period = req.query.period || '30'; // days

            const startDate = new Date();
            startDate.setDate(startDate.getDate() - parseInt(period));
            const formattedDate = new Date(startDate).toISOString().split('T')[0] + " 00:00:00";


            // Get transaction statistics
            const stats = await db('transactions')
                .where(function() {
                    this.where('sender_user_id', userId)
                        .orWhere('recipient_user_id', userId);
                })
                .where('created_at', '>=', formattedDate)
                .select(
                    db.raw('COUNT(*) as total_transactions'),
                    db.raw('SUM(CASE WHEN sender_user_id = ? THEN amount ELSE 0 END) as total_sent', [userId]),
                    db.raw('SUM(CASE WHEN recipient_user_id = ? THEN amount ELSE 0 END) as total_received', [userId]),
                    db.raw('SUM(CASE WHEN sender_user_id = ? THEN fee ELSE 0 END) as total_fees', [userId])
                )
                .first();

            res.json({
                success: true,
                data: {
                    period: `${period} days`,
                    statistics: {
                        totalTransactions: parseInt(stats.total_transactions),
                        totalSent: parseFloat(stats.total_sent || 0),
                        totalReceived: parseFloat(stats.total_received || 0),
                        totalFees: parseFloat(stats.total_fees || 0)
                    }
                }
            });
        }catch (error) {
            logger.error('Transactions Controller Generate Receipt');
            logger.error(error)
            console.error('Get transaction stats error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch transaction statistics'
            });
        }
    }, // ./Get transaction statistics summary


}



module.exports = transactionsController;