const db = require("../../../config/db");
const config = require("../../../config/config");
const  logger = require("../../../winston");




const agentIndexController = {


    //.....................Get Dashboard ...........................
    dashboard: async (req, res) => {

        try {

            const agentId = req.user.id;

            // Get agent data
            const agent = await db('field_agents')
                .where('id', agentId)
                .first();

            if (!agent) {
                return res.status(404).json({
                    success: false,
                    message: 'Agent not found'
                });
            }

            // Get today's registrations
            const today = new Date().toISOString().split('T')[0];
            const todayCount = new Date(agent.last_registration_date).toISOString().split('T')[0] === today
                ? agent.registrations_today
                : 0;

            // Get this week's registrations
            const weekStart = new Date();
            weekStart.setDate(weekStart.getDate() - weekStart.getDay());
            weekStart.setHours(0, 0, 0, 0);

            const weekResult = await db('face_verifications')
                .where('registered_by', agentId)
                .where('created_at', '>=', weekStart.toISOString())
                .count('* as count')
                .first();

            const weekCount = parseInt(weekResult?.count || 0);

            // Get this month's registrations
            const monthStart = new Date();
            monthStart.setDate(1);
            monthStart.setHours(0, 0, 0, 0);

            const monthResult = await db('face_verifications')
                .where('registered_by', agentId)
                .where('created_at', '>=', monthStart.toISOString())
                .count('* as count')
                .first();

            const monthCount = parseInt(monthResult?.count || 0);

            // Calculate remaining
            const remaining = Math.max(0, agent.daily_registration_limit - todayCount);

            res.json({
                success: true,
                data: {
                    stats: {
                        today: todayCount,
                        week: weekCount,
                        month: monthCount,
                        total: agent.total_registrations || 0,
                        dailyLimit: agent.daily_registration_limit || 500,
                        remaining: remaining
                    }
                }
            });

        }catch (error) {
            logger.error('Agent dashboard');
            logger.error(error)
            console.error('Get stats error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch statistics'
            });
        } // ./Catch block
    }, // ./ Dashboard


    //.....................Get Agent Data...........................
    getAgentData: async (req, res) => {

        try {

            const user = req.user;

            res.json({
                data: {
                    success: true,
                    data: {
                        user: {
                            name: user.name,
                            phone: user.phone,
                            status: user.status,
                            createdAt: user.created_at,
                            lastLoginAt: user.last_login_at,
                            failedLoginAttempts: user.failed_login_attempts,
                        }
                    }
                }
            });


        }catch (error) {

            logger.error('Field Agent index Controller get agent data');
            logger.error(error)
            return res.status(400).json({
                success: false,
                message: 'Failed to load data, please try again later.'
            });
        } // ./Catch block
    }, // ./Get Agent data

}



module.exports = agentIndexController;