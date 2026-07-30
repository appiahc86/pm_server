const db = require("../../../config/db");
const logger = require("../../../winston");

const transactionController = {

    //..................... Get all transactions with pagination and filters ...........................
    getAllTransactions: async (req, res) => {
        try {
            const {
                page = 1,
                limit = 10,
                type,
                status,
                merchant_id,
                user_id,
                startDate,
                endDate,
                search
            } = req.query;

            const offset = (page - 1) * limit;

            let query = db('transactions')
                .select(
                    'transactions.*',
                    'sender.card_number as sender_card',
                    'sender.name as sender_name',
                    'sender.phone as sender_phone',
                    'receiver.card_number as receiver_card',
                    'receiver.name as receiver_name',
                    'receiver.phone as receiver_phone',
                    'merchants.name as merchant_name',
                    'merchants.merchant_code as merchant_code'
                )
                .leftJoin('users as sender', 'transactions.sender_user_id', 'sender.id')
                .leftJoin('users as receiver', 'transactions.recipient_user_id', 'receiver.id')
                .leftJoin('merchants', 'transactions.merchant_id', 'merchants.id');

            // Apply filters
            if (type) {
                query = query.where('transactions.type', type);
            }

            if (status) {
                query = query.where('transactions.status', status);
            }

            if (merchant_id) {
                query = query.where('transactions.merchant_id', merchant_id);
            }

            if (user_id) {
                query = query.where(function() {
                    this.where('transactions.sender_user_id', user_id)
                        .orWhere('transactions.recipient_user_id', user_id);
                });
            }

            if (search) {
                query = query.where(function() {
                    this.where('transactions.transaction_id', 'like', `%${search}%`)
                        .orWhere('sender.name', 'like', `%${search}%`)
                        .orWhere('receiver.name', 'like', `%${search}%`)
                        .orWhere('sender.card_number', 'like', `%${search}%`)
                        .orWhere('receiver.card_number', 'like', `%${search}%`);
                });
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
            logger.error('Admin - Get all transactions');
            logger.error(error);
            return res.status(400).json({
                success: false,
                message: 'Failed to fetch transactions.'
            });
        }
    },

    //..................... Get transaction by ID ...........................
    getTransactionById: async (req, res) => {
        try {
            const transaction = await db('transactions')
                .select(
                    'transactions.*',
                    'sender.card_number as sender_card',
                    'sender.name as sender_name',
                    'sender.phone as sender_phone',
                    'sender.status as sender_status',
                    'receiver.card_number as receiver_card',
                    'receiver.name as receiver_name',
                    'receiver.phone as receiver_phone',
                    'receiver.status as receiver_status',
                    'merchants.name as merchant_name',
                    'merchants.merchant_code as merchant_code',
                    'merchants.phone as merchant_phone'
                )
                .leftJoin('users as sender', 'transactions.sender_user_id', 'sender.id')
                .leftJoin('users as receiver', 'transactions.recipient_user_id', 'receiver.id')
                .leftJoin('merchants', 'transactions.merchant_id', 'merchants.id')
                .where('transactions.id', req.params.id)
                .first();

            if (!transaction) {
                return res.status(404).json({
                    success: false,
                    message: 'Transaction not found'
                });
            }

            res.json({
                data: {
                    success: true,
                    transaction
                }
            });

        } catch (error) {
            logger.error('Admin - Get transaction by ID');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch transaction details.'
            });
        }
    },

    //..................... Get transaction statistics ...........................
    getTransactionStats: async (req, res) => {
        try {
            const { startDate, endDate } = req.query;

            let query = db('transactions');

            if (startDate) {
                query = query.where('created_at', '>=', startDate);
            }

            if (endDate) {
                query = query.where('created_at', '<=', endDate);
            }

            const stats = await query
                .select(
                    db.raw('COUNT(*) as total_transactions'),
                    db.raw('SUM(amount) as total_amount'),
                    db.raw('SUM(fee) as total_fees'),
                    db.raw('COUNT(CASE WHEN status = "completed" THEN 1 END) as completed_count'),
                    db.raw('COUNT(CASE WHEN status = "pending" THEN 1 END) as pending_count'),
                    db.raw('COUNT(CASE WHEN status = "failed" THEN 1 END) as failed_count'),
                    db.raw('COUNT(CASE WHEN type = "user_transfer" THEN 1 END) as user_transfers'),
                    db.raw('COUNT(CASE WHEN type = "wallet_to_card" THEN 1 END) as wallet_to_card'),
                    db.raw('COUNT(CASE WHEN type = "card_to_wallet" THEN 1 END) as card_to_wallet'),
                    db.raw('COUNT(CASE WHEN type = "wallet_load" THEN 1 END) as wallet_loads'),
                    db.raw('COUNT(CASE WHEN type = "card_to_card" THEN 1 END) as card_to_card'),
                    db.raw('SUM(CASE WHEN type = "card_to_wallet" THEN amount ELSE 0 END) as total_cashout'),
                    db.raw('SUM(CASE WHEN type = "wallet_to_card" THEN amount ELSE 0 END) as total_cashin')
                )
                .first();

            // Get today's stats
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const todayStats = await db('transactions')
                .where('created_at', '>=', today.toISOString())
                .where('status', 'completed')
                .select(
                    db.raw('COUNT(*) as count'),
                    db.raw('SUM(amount) as total_amount')
                )
                .first();

            // Get this week's stats
            const weekStart = new Date();
            weekStart.setDate(weekStart.getDate() - weekStart.getDay());
            weekStart.setHours(0, 0, 0, 0);

            const weekStats = await db('transactions')
                .where('created_at', '>=', weekStart.toISOString())
                .where('status', 'completed')
                .select(
                    db.raw('COUNT(*) as count'),
                    db.raw('SUM(amount) as total_amount')
                )
                .first();

            // Get this month's stats
            const monthStart = new Date();
            monthStart.setDate(1);
            monthStart.setHours(0, 0, 0, 0);

            const monthStats = await db('transactions')
                .where('created_at', '>=', monthStart.toISOString())
                .where('status', 'completed')
                .select(
                    db.raw('COUNT(*) as count'),
                    db.raw('SUM(amount) as total_amount')
                )
                .first();

            res.json({
                data: {
                    success: true,
                    stats: {
                        total_transactions: parseInt(stats.total_transactions || 0),
                        total_amount: parseFloat(stats.total_amount || 0),
                        total_fees: parseFloat(stats.total_fees || 0),
                        completed_count: parseInt(stats.completed_count || 0),
                        pending_count: parseInt(stats.pending_count || 0),
                        failed_count: parseInt(stats.failed_count || 0),
                        by_type: {
                            user_transfers: parseInt(stats.user_transfers || 0),
                            wallet_to_card: parseInt(stats.wallet_to_card || 0),
                            card_to_wallet: parseInt(stats.card_to_wallet || 0),
                            wallet_loads: parseInt(stats.wallet_loads || 0),
                            card_to_card: parseInt(stats.card_to_card || 0)
                        },
                        cashflow: {
                            total_cashout: parseFloat(stats.total_cashout || 0),
                            total_cashin: parseFloat(stats.total_cashin || 0)
                        },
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
                        }
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get transaction stats');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch transaction statistics.'
            });
        }
    },

    //..................... Get transaction volume by date ...........................
    getTransactionVolumeByDate: async (req, res) => {
        try {
            const { startDate, endDate, groupBy = 'day' } = req.query; // groupBy: 'day', 'week', 'month'

            let dateFormat;
            switch (groupBy) {
                case 'week':
                    dateFormat = '%Y-%U'; // Year-Week
                    break;
                case 'month':
                    dateFormat = '%Y-%m'; // Year-Month
                    break;
                default:
                    dateFormat = '%Y-%m-%d'; // Year-Month-Day
            }

            let query = db('transactions')
                .select(
                    db.raw(`DATE_FORMAT(created_at, '${dateFormat}') as date`),
                    db.raw('COUNT(*) as transaction_count'),
                    db.raw('SUM(amount) as total_amount'),
                    db.raw('SUM(fee) as total_fees')
                )
                .where('status', 'completed')
                .groupBy(db.raw(`DATE_FORMAT(created_at, '${dateFormat}')`))
                .orderBy('date', 'desc');

            if (startDate) {
                query = query.where('created_at', '>=', startDate);
            }

            if (endDate) {
                query = query.where('created_at', '<=', endDate);
            }

            const volumeData = await query;

            res.json({
                data: {
                    success: true,
                    volumeData: volumeData.map(item => ({
                        ...item,
                        transaction_count: parseInt(item.transaction_count),
                        total_amount: parseFloat(item.total_amount || 0),
                        total_fees: parseFloat(item.total_fees || 0)
                    }))
                }
            });

        } catch (error) {
            logger.error('Admin - Get transaction volume by date');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch transaction volume data.'
            });
        }
    },

    //..................... Get failed transactions ...........................
    getFailedTransactions: async (req, res) => {
        try {
            const { page = 1, limit = 20, startDate, endDate } = req.query;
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
                .where('transactions.status', 'failed');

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
            logger.error('Admin - Get failed transactions');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch failed transactions.'
            });
        }
    },

    //..................... Get wallet loads ...........................
    getWalletLoads: async (req, res) => {
        try {
            const {
                page = 1,
                limit = 20,
                status,
                method,
                user_id,
                merchant_id,
                startDate,
                endDate
            } = req.query;

            const offset = (page - 1) * limit;

            let query = db('wallet_loads')
                .select(
                    'wallet_loads.*',
                    'users.card_number as user_card',
                    'users.name as user_name',
                    'users.phone as user_phone',
                    'merchants.name as merchant_name',
                    'merchants.merchant_code as merchant_code'
                )
                .leftJoin('users', 'wallet_loads.user_id', 'users.id')
                .leftJoin('merchants', 'wallet_loads.merchant_id', 'merchants.id');

            if (status) {
                query = query.where('wallet_loads.status', status);
            }

            if (method) {
                query = query.where('wallet_loads.method', method);
            }

            if (user_id) {
                query = query.where('wallet_loads.user_id', user_id);
            }

            if (merchant_id) {
                query = query.where('wallet_loads.merchant_id', merchant_id);
            }

            if (startDate) {
                query = query.where('wallet_loads.created_at', '>=', startDate);
            }

            if (endDate) {
                query = query.where('wallet_loads.created_at', '<=', endDate);
            }

            const countQuery = query.clone();
            const [{ count }] = await countQuery.count('* as count');

            const walletLoads = await query
                .orderBy('wallet_loads.created_at', 'desc')
                .limit(limit)
                .offset(offset);

            res.json({
                data: {
                    success: true,
                    walletLoads,
                    pagination: {
                        page: parseInt(page),
                        limit: parseInt(limit),
                        total: count,
                        pages: Math.ceil(count / limit)
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get wallet loads');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch wallet loads.'
            });
        }
    }

};

module.exports = transactionController;
