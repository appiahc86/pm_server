const db = require("../../../config/db");
const logger = require("../../../winston");

const dashboardController = {

    //..................... Get comprehensive dashboard statistics ...........................
    getDashboardStats: async (req, res) => {
        try {
            // Users statistics
            const userStats = await db('users')
                .select(
                    db.raw('COUNT(*) as total'),
                    db.raw('COUNT(CASE WHEN status = "active" THEN 1 END) as active'),
                    db.raw('COUNT(CASE WHEN status = "pending" THEN 1 END) as pending'),
                    db.raw('COUNT(CASE WHEN status = "suspended" THEN 1 END) as suspended'),
                    db.raw('COUNT(CASE WHEN user_type = "student" THEN 1 END) as students'),
                    db.raw('SUM(balance) as total_balance')
                )
                .first();

            // Merchants statistics
            const merchantStats = await db('merchants')
                .select(
                    db.raw('COUNT(*) as total'),
                    db.raw('COUNT(CASE WHEN status = "active" THEN 1 END) as active'),
                    db.raw('COUNT(CASE WHEN status = "pending" THEN 1 END) as pending'),
                    db.raw('SUM(balance) as total_balance'),
                    db.raw('SUM(total_transactions) as total_transactions')
                )
                .first();

            // Field agents statistics
            const agentStats = await db('field_agents')
                .select(
                    db.raw('COUNT(*) as total'),
                    db.raw('COUNT(CASE WHEN status = "active" THEN 1 END) as active'),
                    db.raw('SUM(total_registrations) as total_registrations')
                )
                .first();

            // Transaction statistics
            const transactionStats = await db('transactions')
                .select(
                    db.raw('COUNT(*) as total'),
                    db.raw('COUNT(CASE WHEN status = "completed" THEN 1 END) as completed'),
                    db.raw('COUNT(CASE WHEN status = "pending" THEN 1 END) as pending'),
                    db.raw('COUNT(CASE WHEN status = "failed" THEN 1 END) as failed'),
                    db.raw('SUM(CASE WHEN status = "completed" THEN amount ELSE 0 END) as total_amount'),
                    db.raw('SUM(CASE WHEN status = "completed" THEN fee ELSE 0 END) as total_fees')
                )
                .first();

            // Today's transactions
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

            // This week's transactions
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

            // This month's transactions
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

            // Institution and region counts
            const institutionCount = await db('institutions').count('* as count').first();
            const regionCount = await db('regions').count('* as count').first();

            // Recent transactions (last 10)
            const recentTransactions = await db('transactions')
                .select(
                    'transactions.id',
                    'transactions.transaction_id',
                    'transactions.type',
                    'transactions.amount',
                    'transactions.status',
                    'transactions.created_at',
                    'sender.name as sender_name',
                    'receiver.name as receiver_name',
                    'merchants.name as merchant_name'
                )
                .leftJoin('users as sender', 'transactions.sender_user_id', 'sender.id')
                .leftJoin('users as receiver', 'transactions.recipient_user_id', 'receiver.id')
                .leftJoin('merchants', 'transactions.merchant_id', 'merchants.id')
                .orderBy('transactions.created_at', 'desc')
                .limit(10);

            // System balance (total user balance + total merchant balance)
            const systemBalance = parseFloat(userStats.total_balance || 0) + parseFloat(merchantStats.total_balance || 0);

            res.json({
                data: {
                    success: true,
                    dashboard: {
                        overview: {
                            systemBalance,
                            totalUsers: parseInt(userStats.total || 0),
                            totalMerchants: parseInt(merchantStats.total || 0),
                            totalAgents: parseInt(agentStats.total || 0),
                            totalTransactions: parseInt(transactionStats.total || 0),
                            totalInstitutions: institutionCount.count,
                            totalRegions: regionCount.count
                        },
                        users: {
                            total: parseInt(userStats.total || 0),
                            active: parseInt(userStats.active || 0),
                            pending: parseInt(userStats.pending || 0),
                            suspended: parseInt(userStats.suspended || 0),
                            students: parseInt(userStats.students || 0),
                            totalBalance: parseFloat(userStats.total_balance || 0)
                        },
                        merchants: {
                            total: parseInt(merchantStats.total || 0),
                            active: parseInt(merchantStats.active || 0),
                            pending: parseInt(merchantStats.pending || 0),
                            totalBalance: parseFloat(merchantStats.total_balance || 0),
                            totalTransactions: parseFloat(merchantStats.total_transactions || 0)
                        },
                        agents: {
                            total: parseInt(agentStats.total || 0),
                            active: parseInt(agentStats.active || 0),
                            totalRegistrations: parseInt(agentStats.total_registrations || 0)
                        },
                        transactions: {
                            total: parseInt(transactionStats.total || 0),
                            completed: parseInt(transactionStats.completed || 0),
                            pending: parseInt(transactionStats.pending || 0),
                            failed: parseInt(transactionStats.failed || 0),
                            totalAmount: parseFloat(transactionStats.total_amount || 0),
                            totalFees: parseFloat(transactionStats.total_fees || 0),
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
                        },
                        recentTransactions
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get dashboard stats');
            logger.error(error);
            return res.status(400).json({
                success: false,
                message: 'Failed to fetch dashboard statistics.'
            });
        }
    },

    //..................... Get transaction analytics ...........................
    getTransactionAnalytics: async (req, res) => {
        try {
            const { days = 30 } = req.query;

            const startDate = new Date();
            startDate.setDate(startDate.getDate() - parseInt(days));
            startDate.setHours(0, 0, 0, 0);

            // Daily transaction volume
            const dailyVolume = await db('transactions')
                .select(
                    db.raw('DATE(created_at) as date'),
                    db.raw('COUNT(*) as transaction_count'),
                    db.raw('SUM(CASE WHEN status = "completed" THEN amount ELSE 0 END) as total_amount'),
                    db.raw('COUNT(CASE WHEN status = "completed" THEN 1 END) as completed'),
                    db.raw('COUNT(CASE WHEN status = "failed" THEN 1 END) as failed')
                )
                .where('created_at', '>=', startDate.toISOString())
                .groupBy(db.raw('DATE(created_at)'))
                .orderBy('date', 'asc');

            // Transaction type distribution
            const typeDistribution = await db('transactions')
                .select(
                    'type',
                    db.raw('COUNT(*) as count'),
                    db.raw('SUM(CASE WHEN status = "completed" THEN amount ELSE 0 END) as total_amount')
                )
                .where('created_at', '>=', startDate.toISOString())
                .groupBy('type');

            // Top performing merchants
            const topMerchants = await db('transactions')
                .select(
                    'merchants.id',
                    'merchants.name',
                    'merchants.merchant_code',
                    db.raw('COUNT(*) as transaction_count'),
                    db.raw('SUM(transactions.amount) as total_amount')
                )
                .join('merchants', 'transactions.merchant_id', 'merchants.id')
                .where('transactions.created_at', '>=', startDate.toISOString())
                .where('transactions.status', 'completed')
                .groupBy('merchants.id', 'merchants.name', 'merchants.merchant_code')
                .orderBy('total_amount', 'desc')
                .limit(10);

            // Top institutions by transaction volume
            const topInstitutions = await db('transactions')
                .select(
                    'institutions.id',
                    'institutions.name',
                    'regions.name as region_name',
                    db.raw('COUNT(*) as transaction_count'),
                    db.raw('SUM(transactions.amount) as total_amount')
                )
                .join('merchants', 'transactions.merchant_id', 'merchants.id')
                .join('institutions', 'merchants.institutionId', 'institutions.id')
                .join('regions', 'institutions.regionId', 'regions.id')
                .where('transactions.created_at', '>=', startDate.toISOString())
                .where('transactions.status', 'completed')
                .groupBy('institutions.id', 'institutions.name', 'regions.name')
                .orderBy('total_amount', 'desc')
                .limit(10);

            res.json({
                data: {
                    success: true,
                    analytics: {
                        dailyVolume: dailyVolume.map(item => ({
                            date: item.date,
                            transaction_count: parseInt(item.transaction_count),
                            total_amount: parseFloat(item.total_amount || 0),
                            completed: parseInt(item.completed || 0),
                            failed: parseInt(item.failed || 0)
                        })),
                        typeDistribution: typeDistribution.map(item => ({
                            type: item.type,
                            count: parseInt(item.count),
                            total_amount: parseFloat(item.total_amount || 0)
                        })),
                        topMerchants: topMerchants.map(item => ({
                            ...item,
                            transaction_count: parseInt(item.transaction_count),
                            total_amount: parseFloat(item.total_amount || 0)
                        })),
                        topInstitutions: topInstitutions.map(item => ({
                            ...item,
                            transaction_count: parseInt(item.transaction_count),
                            total_amount: parseFloat(item.total_amount || 0)
                        }))
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get transaction analytics');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch transaction analytics.'
            });
        }
    },

    //..................... Get user growth analytics ...........................
    getUserGrowth: async (req, res) => {
        try {
            const { days = 30 } = req.query;

            const startDate = new Date();
            startDate.setDate(startDate.getDate() - parseInt(days));
            startDate.setHours(0, 0, 0, 0);

            // Daily user registrations
            const dailyRegistrations = await db('users')
                .select(
                    db.raw('DATE(created_at) as date'),
                    db.raw('COUNT(*) as new_users'),
                    db.raw('COUNT(CASE WHEN user_type = "student" THEN 1 END) as new_students')
                )
                .where('created_at', '>=', startDate.toISOString())
                .groupBy(db.raw('DATE(created_at)'))
                .orderBy('date', 'asc');

            // Daily merchant registrations
            const dailyMerchants = await db('merchants')
                .select(
                    db.raw('DATE(created_at) as date'),
                    db.raw('COUNT(*) as new_merchants')
                )
                .where('created_at', '>=', startDate.toISOString())
                .groupBy(db.raw('DATE(created_at)'))
                .orderBy('date', 'asc');

            // User status breakdown over time
            const userStatusTrend = await db('users')
                .select(
                    'status',
                    db.raw('COUNT(*) as count')
                )
                .groupBy('status');

            res.json({
                data: {
                    success: true,
                    growth: {
                        dailyRegistrations: dailyRegistrations.map(item => ({
                            date: item.date,
                            new_users: parseInt(item.new_users),
                            new_students: parseInt(item.new_students)
                        })),
                        dailyMerchants: dailyMerchants.map(item => ({
                            date: item.date,
                            new_merchants: parseInt(item.new_merchants)
                        })),
                        userStatusTrend: userStatusTrend.map(item => ({
                            status: item.status,
                            count: parseInt(item.count)
                        }))
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get user growth');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch user growth data.'
            });
        }
    },

    //..................... Get system health metrics ...........................
    getSystemHealth: async (req, res) => {
        try {
            // Failed login attempts
            const failedLogins = await db('users')
                .select(
                    db.raw('COUNT(CASE WHEN failed_login_attempts > 0 THEN 1 END) as users_with_failed_attempts'),
                    db.raw('COUNT(CASE WHEN locked_until IS NOT NULL AND locked_until > NOW() THEN 1 END) as locked_users')
                )
                .first();

            const merchantFailedLogins = await db('merchants')
                .select(
                    db.raw('COUNT(CASE WHEN failed_login_attempts > 0 THEN 1 END) as merchants_with_failed_attempts'),
                    db.raw('COUNT(CASE WHEN locked_until IS NOT NULL AND locked_until > NOW() THEN 1 END) as locked_merchants')
                )
                .first();

            // Recent failed transactions
            const failedTransactionsToday = await db('transactions')
                .where('status', 'failed')
                .where('created_at', '>=', new Date(new Date().setHours(0, 0, 0, 0)).toISOString())
                .count('* as count')
                .first();

            // Pending transactions
            const pendingTransactions = await db('transactions')
                .where('status', 'pending')
                .count('* as count')
                .first();

            // Users with low balance (less than 10)
            const lowBalanceUsers = await db('users')
                .where('balance', '<', 10)
                .where('status', 'active')
                .count('* as count')
                .first();

            // Face verification stats
            const faceVerifications = await db('face_verifications')
                .select(
                    db.raw('COUNT(*) as total'),
                    db.raw('COUNT(CASE WHEN status = "active" THEN 1 END) as active'),
                    db.raw('COUNT(CASE WHEN status = "expired" THEN 1 END) as expired')
                )
                .first();

            res.json({
                data: {
                    success: true,
                    health: {
                        security: {
                            users_with_failed_attempts: parseInt(failedLogins.users_with_failed_attempts || 0),
                            locked_users: parseInt(failedLogins.locked_users || 0),
                            merchants_with_failed_attempts: parseInt(merchantFailedLogins.merchants_with_failed_attempts || 0),
                            locked_merchants: parseInt(merchantFailedLogins.locked_merchants || 0)
                        },
                        transactions: {
                            failed_today: parseInt(failedTransactionsToday.count || 0),
                            pending: parseInt(pendingTransactions.count || 0)
                        },
                        users: {
                            low_balance_count: parseInt(lowBalanceUsers.count || 0)
                        },
                        faceVerifications: {
                            total: parseInt(faceVerifications.total || 0),
                            active: parseInt(faceVerifications.active || 0),
                            expired: parseInt(faceVerifications.expired || 0)
                        }
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get system health');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch system health metrics.'
            });
        }
    }

};

module.exports = dashboardController;
