const db = require("../../../config/db");
const logger = require("../../../winston");
const bcrypt = require('bcryptjs');
const {normalizePhone} = require("../../../utils/phoneUtils");

const merchantController = {

    //..................... Get all merchants with pagination and filters ...........................
    getAllMerchants: async (req, res) => {
        try {
            const {
                page = 1,
                limit = 20,
                status,
                institution_id,
                phone_verified,
                search,
            } = req.query;

            const offset = (page - 1) * limit;

            let query = db('merchants')
                .select(
                    'merchants.*',
                    'institutions.name as institution_name',
                    'regions.name as region_name'
                )
                .leftJoin('institutions', 'merchants.institutionId', 'institutions.id')
                .leftJoin('regions', 'institutions.regionId', 'regions.id');

            // Apply filters
            if (status) {
                query = query.where('merchants.status', status);
            }

            if (institution_id) {
                query = query.where('merchants.institutionId', institution_id);
            }

            if (phone_verified !== undefined) {
                query = query.where('merchants.phone_verified', phone_verified === 'true');
            }

            if (search) {
                query = query.where(function() {
                    this.where('merchants.name', 'like', `%${search}%`)
                        .orWhere('merchants.phone', 'like', `%${search}%`)
                        .orWhere('merchants.merchant_code', 'like', `%${search}%`);
                });
            }

            // if (startDate) {
            //     query = query.where('merchants.created_at', '>=', startDate);
            // }
            //
            // if (endDate) {
            //     query = query.where('merchants.created_at', '<=', endDate);
            // }

            // Get total count
            const countQuery = query.clone();
            const [{ count }] = await countQuery.count('* as count');

            // Get paginated results
            const merchants = await query
                .orderBy('merchants.created_at', 'desc')
                .limit(limit)
                .offset(offset);

            res.json({
                data: {
                    success: true,
                    merchants,
                    pagination: {
                        page: parseInt(page),
                        limit: parseInt(limit),
                        total: count,
                        pages: Math.ceil(count / limit)
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get all merchants');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch merchants.'
            });
        }
    },

    //..................... Get merchant by ID ...........................
    getMerchantById: async (req, res) => {
        try {
            const merchant = await db('merchants')
                .select(
                    'merchants.*',
                    'institutions.name as institution_name',
                    'regions.name as region_name'
                )
                .leftJoin('institutions', 'merchants.institutionId', 'institutions.id')
                .leftJoin('regions', 'institutions.regionId', 'regions.id')
                .where('merchants.id', req.params.id)
                .first();

            if (!merchant) {
                return res.status(404).json({
                    success: false,
                    message: 'Merchant not found'
                });
            }

            // Get merchant's transaction stats
            const stats = await db('transactions')
                .where('merchant_id', merchant.id)
                .select(
                    db.raw('COUNT(*) as total_transactions'),
                    db.raw('SUM(amount) as total_amount'),
                    db.raw('COUNT(CASE WHEN type = "card_to_wallet" THEN 1 END) as cashout_count'),
                    db.raw('COUNT(CASE WHEN type = "wallet_to_card" THEN 1 END) as cashin_count'),
                    db.raw('SUM(CASE WHEN type = "card_to_wallet" THEN amount ELSE 0 END) as total_cashout'),
                    db.raw('SUM(CASE WHEN type = "wallet_to_card" THEN amount ELSE 0 END) as total_cashin')
                )
                .first();

            res.json({
                data: {
                    success: true,
                    merchant: {
                        ...merchant,
                        stats
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get merchant by ID');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch merchant details.'
            });
        }
    },

    //..................... Create new merchant ...........................
    createMerchant: async (req, res) => {
        try {
            const {
                name,
                phone,
                institutionId,
            } = req.body;


            const normalizedPhone = normalizePhone(phone);


           if (!normalizedPhone) {
               return res.status(400).json({
                   success: false,
                   message: 'Please enter a valid phone number'
               });
           }

            // Check if phone already exists
            const existingPhone = await db('merchants').where('phone', normalizedPhone).first();
            if (existingPhone) {
                return res.status(400).json({
                    success: false,
                    message: 'Phone number already exists'
                });
            }


            // Check if merchant code already exists
            let merchantCode;
            let isUnique = false;
            let attempts = 0;

            while (!isUnique && attempts < 100) {
                merchantCode = `M` + Math.floor(100000 + Math.random() * 900000).toString() + `${new Date().getFullYear()%100}`;
                const existing = await db('merchants').where('merchant_code', merchantCode).first();
                isUnique = !existing;
                attempts++;
            }

            if (!isUnique) {
                return res.status(400).json({
                    success: false,
                    message: 'Unable to generate unique merchant code. Please try again.'
                });
            }


            // Check if institution exists
            const institution = await db('institutions').where('id', institutionId).first();
            if (!institution) {
                return res.status(400).json({
                    success: false,
                    message: 'Institution not found'
                });
            }


           await db('merchants').insert({
                name,
                phone: normalizedPhone,
                merchant_code: merchantCode,
                institutionId,
                status: 'active',
                phone_verified: true,
            });

            res.json({
                data: {
                    success: true,
                    message: 'Merchant created successfully',
                }
            });

        } catch (error) {
            logger.error('Admin - Create merchant');
            logger.error(error);
            return res.status(400).json({
                success: false,
                message: 'Failed to create merchant.'
            });
        }
    },

    //..................... Update merchant ...........................
    updateMerchant: async (req, res) => {
        try {

            const {
                id,
                name,
                phone,
                institutionId,
                status
            } = req.body;


            const merchant = await db('merchants').where('id', id).first();

            if (!merchant) {
                return res.status(400).json({
                    success: false,
                    message: 'Merchant not found'
                });
            }

            const normalizedPhone = normalizePhone(phone);
            if (!normalizedPhone){
                return res.status(400).json({
                    success: false,
                    message: 'Please check phone number'
                });
            }


            // Check if phone is being changed and if it already exists
            if (normalizedPhone !== merchant.phone) {
                const existingPhone = await db('merchants')
                    .where('phone', normalizedPhone)
                    .whereNot('id', id)
                    .first();
                if (existingPhone) {
                    return res.status(400).json({
                        success: false,
                        message: 'Phone number already exists'
                    });
                }
            }


            const updateData = {};
            if (name) updateData.name = name;
            if (phone) updateData.phone = normalizedPhone;
            if (institutionId) updateData.institutionId = institutionId;
            if (status) updateData.status = status;
            updateData.updated_at = db.fn.now();

            await db('merchants')
                .where('id', merchant.id)
                .update(updateData);

            res.json({
                data: {
                    success: true,
                    message: 'Merchant updated successfully'
                }
            });

        } catch (error) {
            if (error.code === "ER_DUP_ENTRY"){
                return res.status(400).json({
                    success: false,
                    message: 'Sorry this phone number already exists.'
                });
            }
            logger.error('Admin - Update merchant');
            logger.error(error.message);
            return res.status(400).json({
                success: false,
                message: 'Failed to update merchant.'
            });
        }
    },

    //..................... Update merchant status ...........................
    updateMerchantStatus: async (req, res) => {
        try {
            const { status } = req.body;
            const merchantId = req.params.id;

            const merchant = await db('merchants').where('id', merchantId).first();

            if (!merchant) {
                return res.status(404).json({
                    success: false,
                    message: 'Merchant not found'
                });
            }

            await db('merchants')
                .where('id', merchantId)
                .update({
                    status,
                    updated_at: db.fn.now()
                });

            res.json({
                data: {
                    success: true,
                    message: 'Merchant status updated successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Update merchant status');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to update merchant status.'
            });
        }
    },

    //..................... Update merchant balance ...........................
    updateMerchantBalance: async (req, res) => {
        const trx = await db.transaction();

        try {
            const { amount, description, action } = req.body; // action: 'add' or 'deduct'
            const merchantId = req.params.id;

            const merchant = await trx('merchants')
                .where('id', merchantId)
                .forUpdate()
                .first();

            if (!merchant) {
                await trx.rollback();
                return res.status(404).json({
                    success: false,
                    message: 'Merchant not found'
                });
            }

            const currentBalance = parseFloat(merchant.balance);
            let newBalance;

            if (action === 'add') {
                newBalance = currentBalance + parseFloat(amount);
            } else if (action === 'deduct') {
                if (currentBalance < parseFloat(amount)) {
                    await trx.rollback();
                    return res.status(400).json({
                        success: false,
                        message: 'Insufficient balance'
                    });
                }
                newBalance = currentBalance - parseFloat(amount);
            } else {
                await trx.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Invalid action. Use "add" or "deduct"'
                });
            }

            await trx('merchants')
                .where('id', merchantId)
                .update({
                    balance: newBalance,
                    updated_at: trx.fn.now()
                });

            // Log the transaction
            await trx('transactions').insert({
                transaction_id: `ADM-MERCH-${Date.now()}-${merchantId}`,
                type: 'wallet_load',
                merchant_id: merchantId,
                amount: parseFloat(amount),
                fee: 0,
                total_amount: parseFloat(amount),
                status: 'completed',
                description: description || `Admin merchant balance ${action}`,
                sender_balance_before: action === 'deduct' ? currentBalance : null,
                sender_balance_after: action === 'deduct' ? newBalance : null,
                recipient_balance_before: action === 'add' ? currentBalance : null,
                recipient_balance_after: action === 'add' ? newBalance : null,
                created_at: new Date(),
                updated_at: new Date()
            });

            await trx.commit();

            res.json({
                data: {
                    success: true,
                    message: 'Merchant balance updated successfully',
                    newBalance
                }
            });

        } catch (error) {
            await trx.rollback();
            logger.error('Admin - Update merchant balance');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to update merchant balance.'
            });
        }
    },

    //..................... Reset merchant password ...........................
    resetMerchantPassword: async (req, res) => {
        try {
            const { newPassword } = req.body;
            const merchantId = req.params.id;

            const merchant = await db('merchants').where('id', merchantId).first();

            if (!merchant) {
                return res.status(404).json({
                    success: false,
                    message: 'Merchant not found'
                });
            }

            const password_hash = await bcrypt.hash(newPassword, 10);

            await db('merchants')
                .where('id', merchantId)
                .update({
                    password_hash,
                    failed_login_attempts: 0,
                    locked_until: null,
                    updated_at: db.fn.now()
                });

            res.json({
                data: {
                    success: true,
                    message: 'Merchant password reset successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Reset merchant password');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to reset merchant password.'
            });
        }
    },

    //..................... Get merchant transactions ...........................
    getMerchantTransactions: async (req, res) => {
        try {
            const merchantId = req.params.id;
            const { page = 1, limit = 20, type, status, startDate, endDate } = req.query;
            const offset = (page - 1) * limit;

            let query = db('transactions')
                .select(
                    'transactions.*',
                    'sender.card_number as sender_card',
                    'sender.name as sender_name',
                    'receiver.card_number as receiver_card',
                    'receiver.name as receiver_name'
                )
                .leftJoin('users as sender', 'transactions.sender_user_id', 'sender.id')
                .leftJoin('users as receiver', 'transactions.recipient_user_id', 'receiver.id')
                .where('transactions.merchant_id', merchantId);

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

            const countQuery = query.clone();
            const [{ count }] = await countQuery.count('* as count');

            const transactions = await query
                .orderBy('transactions.created_at', 'desc')
                .limit(limit)
                .offset(offset);

            res.json({
                data: {
                    success: true,
                    transactions,
                    pagination: {
                        page: parseInt(page),
                        limit: parseInt(limit),
                        total: count,
                        pages: Math.ceil(count / limit)
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get merchant transactions');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch merchant transactions.'
            });
        }
    },

    //..................... Delete merchant ...........................
    deleteMerchant: async (req, res) => {
        try {
            const merchantId = req.params.id;

            const merchant = await db('merchants').where('id', merchantId).first();

            if (!merchant) {
                return res.status(404).json({
                    success: false,
                    message: 'Merchant not found'
                });
            }

            // Check if merchant has balance
            if (parseFloat(merchant.balance) > 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Cannot delete merchant with balance. Please clear balance first.'
                });
            }

            await db('merchants').where('id', merchantId).delete();

            res.json({
                data: {
                    success: true,
                    message: 'Merchant deleted successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Delete merchant');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to delete merchant.'
            });
        }
    },

    //..................... Get merchant statistics ...........................
    getMerchantStats: async (req, res) => {
        try {
            const totalMerchants = await db('merchants').count('* as count').first();
            const activeMerchants = await db('merchants').where('status', 'active').count('* as count').first();
            const pendingMerchants = await db('merchants').where('status', 'pending').count('* as count').first();
            const suspendedMerchants = await db('merchants').where('status', 'suspended').count('* as count').first();
            const totalBalance = await db('merchants').sum('balance as total').first();
            const totalTransactions = await db('merchants').sum('total_transactions as total').first();

            res.json({
                data: {
                    success: true,
                    stats: {
                        total: totalMerchants.count,
                        active: activeMerchants.count,
                        pending: pendingMerchants.count,
                        suspended: suspendedMerchants.count,
                        totalBalance: parseFloat(totalBalance.total || 0),
                        totalTransactions: parseFloat(totalTransactions.total || 0)
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get merchant stats');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch merchant statistics.'
            });
        }
    }

};

module.exports = merchantController;
