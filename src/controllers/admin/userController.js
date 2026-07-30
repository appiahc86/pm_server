const db = require("../../../config/db");
const logger = require("../../../winston");
const { hashPin } = require('../../../middleware/auth');

const userController = {

    //..................... Get all users with pagination and filters ...........................
    getAllUsers: async (req, res) => {
        try {
            const {
                page = 1,
                limit = 10,
                status,
                user_type,
                institution_id,
                search
            } = req.query;

            const offset = (page - 1) * limit;

            let query = db('users')
                .select(
                    'users.*',
                    'institutions.name as institution_name'
                )
                .leftJoin('institutions', 'users.institution_id', 'institutions.id');

            // Apply filters
            if (status) {
                query = query.where('users.status', status);
            }

            if (user_type) {
                query = query.where('users.user_type', user_type);
            }


            if (institution_id) {
                query = query.where('users.institution_id', institution_id);
            }

            if (search) {
                query = query.where(function() {
                    this.where('users.name', 'like', `%${search}%`)
                        .orWhere('users.phone', 'like', `%${search}%`)
                        .orWhere('users.card_number', 'like', `%${search}%`);
                });
            }

            // Get total count
            const countQuery = query.clone();
            const [{ count }] = await countQuery.count('* as count');

            // Get paginated results
            const users = await query
                .orderBy('users.created_at', 'desc')
                .limit(limit)
                .offset(offset);

            res.json({
                data: {
                    success: true,
                    users,
                    pagination: {
                        page: parseInt(page),
                        limit: parseInt(limit),
                        total: count,
                        pages: Math.ceil(count / limit)
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get all users');
            logger.error(error);
            return res.status(400).json({
                success: false,
                message: 'Failed to fetch users.'
            });
        }
    },



    //..................... Edit User ...........................
    editUser: async (req, res) => {
        try {

            const { id, name, status, gender, institution_id  } = req.body;


            const user = await db('users').where('id', id).first();

            if (!user) {
                return res.status(400).json({
                    success: false,
                    message: 'User not found'
                });
            }


            await db('users')
                .where('id', id)
                .first()
                .update({
                    name,
                    gender,
                    status,
                    institution_id,
                    updated_at: db.fn.now(),
                    failed_login_attempts: status === 'active' ? 0 : user.failed_login_attempts
                });

            res.json({
                data: {
                    success: true,
                    message: 'User status updated successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Update edit user');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to update user status.'
            });
        }
    },



    //..................... Get user by ID ...........................
    getUserById: async (req, res) => {
        try {
            const user = await db('users')
                .select(
                    'users.*',
                    'institutions.name as institution_name',
                    'institutions.regionId as region_id'
                )
                .leftJoin('institutions', 'users.institution_id', 'institutions.id')
                .where('users.id', req.params.id)
                .first();

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            // Get user's transaction stats
            const stats = await db('transactions')
                .where(function() {
                    this.where('sender_user_id', user.id)
                        .orWhere('recipient_user_id', user.id);
                })
                .select(
                    db.raw('COUNT(*) as total_transactions'),
                    db.raw('SUM(CASE WHEN sender_user_id = ? THEN amount ELSE 0 END) as total_sent', [user.id]),
                    db.raw('SUM(CASE WHEN recipient_user_id = ? THEN amount ELSE 0 END) as total_received', [user.id])
                )
                .first();

            res.json({
                data: {
                    success: true,
                    user: {
                        ...user,
                        stats
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get user by ID');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch user details.'
            });
        }
    },

    //..................... Update user status ...........................
    updateUserStatus: async (req, res) => {
        try {
            const { status } = req.body;
            const userId = req.params.id;

            const user = await db('users').where('id', userId).first();

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            await db('users')
                .where('id', userId)
                .update({
                    status,
                    updated_at: db.fn.now()
                });

            res.json({
                data: {
                    success: true,
                    message: 'User status updated successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Update user status');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to update user status.'
            });
        }
    },

    //..................... Update user balance (manual adjustment) ...........................
    updateUserBalance: async (req, res) => {
        const trx = await db.transaction();

        try {
            const { amount, description, action } = req.body; // action: 'add' or 'deduct'
            const userId = req.params.id;

            const user = await trx('users')
                .where('id', userId)
                .forUpdate()
                .first();

            if (!user) {
                await trx.rollback();
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            const currentBalance = parseFloat(user.balance);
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

            await trx('users')
                .where('id', userId)
                .update({
                    balance: newBalance,
                    updated_at: trx.fn.now()
                });

            // Log the transaction
            await trx('transactions').insert({
                transaction_id: `ADM-${Date.now()}-${userId}`,
                type: 'wallet_load',
                recipient_user_id: action === 'add' ? userId : null,
                sender_user_id: action === 'deduct' ? userId : null,
                amount: parseFloat(amount),
                fee: 0,
                total_amount: parseFloat(amount),
                status: 'completed',
                description: description || `Admin balance ${action}`,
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
                    message: 'Balance updated successfully',
                    newBalance
                }
            });

        } catch (error) {
            await trx.rollback();
            logger.error('Admin - Update user balance');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to update user balance.'
            });
        }
    },

    //..................... Reset user PIN ...........................
    resetUserPin: async (req, res) => {
        try {
            const { newPin } = req.body;
            const userId = req.params.id;

            const user = await db('users').where('id', userId).first();

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            const pinHash = await hashPin(newPin);

            await db('users')
                .where('id', userId)
                .update({
                    pin_hash: pinHash,
                    failed_login_attempts: 0,
                    locked_until: null,
                    updated_at: db.fn.now()
                });

            res.json({
                data: {
                    success: true,
                    message: 'User PIN reset successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Reset user PIN');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to reset user PIN.'
            });
        }
    },

    //..................... Get user transactions ...........................
    getUserTransactions: async (req, res) => {
        try {
            const userId = req.params.id;
            const { page = 1, limit = 20, type, status, startDate, endDate } = req.query;
            const offset = (page - 1) * limit;

            let query = db('transactions')
                .select(
                    'transactions.*',
                    'sender.card_number as sender_card',
                    'sender.name as sender_name',
                    'receiver.card_number as receiver_card',
                    'receiver.name as receiver_name',
                    'merchants.name as merchant_name'
                )
                .leftJoin('users as sender', 'transactions.sender_user_id', 'sender.id')
                .leftJoin('users as receiver', 'transactions.recipient_user_id', 'receiver.id')
                .leftJoin('merchants', 'transactions.merchant_id', 'merchants.id')
                .where(function() {
                    this.where('transactions.sender_user_id', userId)
                        .orWhere('transactions.recipient_user_id', userId);
                });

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
            logger.error('Admin - Get user transactions');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch user transactions.'
            });
        }
    },

    //..................... Delete user ...........................
    deleteUser: async (req, res) => {
        try {
            const userId = req.params.id;

            const user = await db('users').where('id', userId).first();

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'User not found'
                });
            }

            // Check if user has balance
            if (parseFloat(user.balance) > 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Cannot delete user with balance. Please clear balance first.'
                });
            }

            await db('users').where('id', userId).delete();

            res.json({
                data: {
                    success: true,
                    message: 'User deleted successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Delete user');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to delete user.'
            });
        }
    },

    //..................... Get user statistics summary ...........................
    getUserStats: async (req, res) => {
        try {
            const totalUsers = await db('users').count('* as count').first();
            const activeUsers = await db('users').where('status', 'active').count('* as count').first();
            const pendingUsers = await db('users').where('status', 'pending').count('* as count').first();
            const suspendedUsers = await db('users').where('status', 'suspended').count('* as count').first();
            const students = await db('users').where('user_type', 'student').count('* as count').first();
            const totalBalance = await db('users').sum('balance as total').first();

            res.json({
                data: {
                    success: true,
                    stats: {
                        total: totalUsers.count,
                        active: activeUsers.count,
                        pending: pendingUsers.count,
                        suspended: suspendedUsers.count,
                        students: students.count,
                        totalBalance: parseFloat(totalBalance.total || 0)
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get user stats');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch user statistics.'
            });
        }
    }

};

module.exports = userController;
