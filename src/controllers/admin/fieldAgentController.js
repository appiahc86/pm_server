const db = require("../../../config/db");
const logger = require("../../../winston");
const bcrypt = require('bcryptjs');
const {normalizePhone} = require("../../../utils/phoneUtils");

const fieldAgentController = {

    //..................... Get all field agents with pagination and filters ...........................
    getAllFieldAgents: async (req, res) => {
        try {
            const {
                page = 1,
                limit = 10,
                status,
                institution_id,
                search,
            } = req.query;

            const offset = (page - 1) * limit;

            let query = db('field_agents')
                .select(
                    'field_agents.*',
                    'institutions.name as institution_name',
                    'regions.name as region_name'
                )
                .leftJoin('institutions', 'field_agents.institution_id', 'institutions.id')
                .leftJoin('regions', 'institutions.regionId', 'regions.id');

            // Apply filters
            if (status) {
                query = query.where('field_agents.status', status);
            }

            if (institution_id) {
                query = query.where('field_agents.institution_id', institution_id);
            }

            if (search) {
                query = query.where(function() {
                    this.where('field_agents.name', 'like', `%${search}%`)
                        .orWhere('field_agents.phone', 'like', `%${search}%`)
                        .orWhere('field_agents.agent_code', 'like', `%${search}%`);
                });
            }

            // Get total count
            const countQuery = query.clone();
            const [{ count }] = await countQuery.count('* as count');

            // Get paginated results
            const fieldAgents = await query
                .orderBy('field_agents.created_at', 'desc')
                .limit(limit)
                .offset(offset);

            res.json({
                data: {
                    success: true,
                    fieldAgents,
                    pagination: {
                        page: parseInt(page),
                        limit: parseInt(limit),
                        total: count,
                        pages: Math.ceil(count / limit)
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get all field agents');
            logger.error(error);
            return res.status(400).json({
                success: false,
                message: 'Failed to fetch field agents.'
            });
        }
    },

    //..................... Get field agent by ID ...........................
    getFieldAgentById: async (req, res) => {
        try {
            const agent = await db('field_agents')
                .select(
                    'field_agents.*',
                    'institutions.name as institution_name',
                    'regions.name as region_name'
                )
                .leftJoin('institutions', 'field_agents.institution_id', 'institutions.id')
                .leftJoin('regions', 'institutions.regionId', 'regions.id')
                .where('field_agents.id', req.params.id)
                .first();

            if (!agent) {
                return res.status(404).json({
                    success: false,
                    message: 'Field agent not found'
                });
            }

            // Get students registered by this agent
            const registeredStudents = await db('users')
                .join('face_verifications', 'users.id', 'face_verifications.user_id')
                .where('face_verifications.registered_by', agent.id)
                .count('* as count')
                .first();

            res.json({
                data: {
                    success: true,
                    agent: {
                        ...agent,
                        registeredStudentsCount: registeredStudents.count
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get field agent by ID');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch field agent details.'
            });
        }
    },

    //..................... Create new field agent ...........................
    createFieldAgent: async (req, res) => {
        try {
            const {
                name,
                phone,
                institution_id,
            } = req.body;

            const normalizedPhone = normalizePhone(phone);


            if (!normalizedPhone) {
                return res.status(400).json({
                    success: false,
                    message: 'Please enter a valid phone number'
                });
            }

            // Check if phone already exists
            const existingPhone = await db('field_agents').where('phone', normalizedPhone).first();
            if (existingPhone) {
                return res.status(400).json({
                    success: false,
                    message: 'Phone number already exists'
                });
            }

            // Check if agent code already exists
            let agentCode;
            let isUnique = false;
            let attempts = 0;

            while (!isUnique && attempts < 100) {
                agentCode = `A` + Math.floor(100000 + Math.random() * 900000).toString() + `${new Date().getFullYear()%100}`;
                const existing = await db('field_agents').where('agent_code', agentCode).first();
                isUnique = !existing;
                attempts++;
            }

            if (!isUnique) {
                return res.status(400).json({
                    success: false,
                    message: 'Unable to generate unique agent code. Please try again.'
                });
            }

            // Check if institution exists
            const institution = await db('institutions').where('id', institution_id).first();
            if (!institution) {
                return res.status(400).json({
                    success: false,
                    message: 'Institution not found'
                });
            }


             await db('field_agents').insert({
                name,
                phone,
                agent_code: agentCode,
                institution_id,
            });

            res.json({
                data: {
                    success: true,
                    message: 'Field agent created successfully',
                }
            });

        } catch (error) {
            logger.error('Admin - Create field agent');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to create field agent.'
            });
        }
    },

    //..................... Update field agent ...........................
    updateFieldAgent: async (req, res) => {
        try {
            const agentId = req.params.id;
            const {
                id,
                name,
                phone,
                institution_id,
                status
            } = req.body;

            const agent = await db('field_agents').where('id', id).first();

            if (!agent) {
                return res.status(400).json({
                    success: false,
                    message: 'Field agent not found'
                });
            }

            const normalizedPhone = normalizePhone(phone)
            if (!normalizedPhone){
                return res.status(400).json({
                    success: false,
                    message: 'Please check phone number'
                });
            }

            // Check if phone is being changed and if it already exists
            if (phone && phone !== agent.phone) {
                const existingPhone = await db('field_agents')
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

            // Check if institution exists if being updated
            if (institution_id) {
                const institution = await db('institutions').where('id', institution_id).first();
                if (!institution) {
                    return res.status(404).json({
                        success: false,
                        message: 'Institution not found'
                    });
                }
            }

            const updateData = {};
            if (name) updateData.name = name;
            if (phone) updateData.phone = normalizedPhone;
            if (institution_id) updateData.institution_id = institution_id;
            if (status) updateData.status = status;
            updateData.updated_at = db.fn.now();

            await db('field_agents')
                .where('id', id)
                .update(updateData);

            res.json({
                data: {
                    success: true,
                    message: 'Field agent updated successfully'
                }
            });

        } catch (error) {
            if (error.code === "ER_DUP_ENTRY"){
                return res.status(400).json({
                    success: false,
                    message: 'Sorry this phone number already exists.'
                });
            }
            logger.error('Admin - Update field agent');
            logger.error(error);
            return res.status(400).json({
                success: false,
                message: 'Failed to update field agent.'
            });
        }
    },

    //..................... Update field agent status ...........................
    updateFieldAgentStatus: async (req, res) => {
        try {
            const { status } = req.body;
            const agentId = req.params.id;

            const agent = await db('field_agents').where('id', agentId).first();

            if (!agent) {
                return res.status(404).json({
                    success: false,
                    message: 'Field agent not found'
                });
            }

            await db('field_agents')
                .where('id', agentId)
                .update({
                    status,
                    updated_at: db.fn.now()
                });

            res.json({
                data: {
                    success: true,
                    message: 'Field agent status updated successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Update field agent status');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to update field agent status.'
            });
        }
    },

    //..................... Reset field agent password ...........................
    resetFieldAgentPassword: async (req, res) => {
        try {
            const { newPassword } = req.body;
            const agentId = req.params.id;

            const agent = await db('field_agents').where('id', agentId).first();

            if (!agent) {
                return res.status(404).json({
                    success: false,
                    message: 'Field agent not found'
                });
            }

            const password_hash = await bcrypt.hash(newPassword, 10);

            await db('field_agents')
                .where('id', agentId)
                .update({
                    password_hash,
                    failed_login_attempts: 0,
                    locked_until: null,
                    updated_at: db.fn.now()
                });

            res.json({
                data: {
                    success: true,
                    message: 'Field agent password reset successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Reset field agent password');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to reset field agent password.'
            });
        }
    },

    //..................... Reset agent daily registration count ...........................
    resetDailyRegistrations: async (req, res) => {
        try {
            const agentId = req.params.id;

            const agent = await db('field_agents').where('id', agentId).first();

            if (!agent) {
                return res.status(404).json({
                    success: false,
                    message: 'Field agent not found'
                });
            }

            await db('field_agents')
                .where('id', agentId)
                .update({
                    registrations_today: 0,
                    updated_at: db.fn.now()
                });

            res.json({
                data: {
                    success: true,
                    message: 'Daily registrations reset successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Reset agent daily registrations');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to reset daily registrations.'
            });
        }
    },

    //..................... Get students registered by agent ...........................
    getAgentRegistrations: async (req, res) => {
        try {
            const agentId = req.params.id;
            const { page = 1, limit = 20, startDate, endDate } = req.query;
            const offset = (page - 1) * limit;

            let query = db('users')
                .select(
                    'users.*',
                    'face_verifications.created_at as registration_date',
                    'institutions.name as institution_name'
                )
                .join('face_verifications', 'users.id', 'face_verifications.user_id')
                .leftJoin('institutions', 'users.institution_id', 'institutions.id')
                .where('face_verifications.registered_by', agentId);

            if (startDate) {
                query = query.where('face_verifications.created_at', '>=', startDate);
            }

            if (endDate) {
                query = query.where('face_verifications.created_at', '<=', endDate);
            }

            const countQuery = query.clone();
            const [{ count }] = await countQuery.count('* as count');

            const registrations = await query
                .orderBy('face_verifications.created_at', 'desc')
                .limit(limit)
                .offset(offset);

            res.json({
                data: {
                    success: true,
                    registrations,
                    pagination: {
                        page: parseInt(page),
                        limit: parseInt(limit),
                        total: count,
                        pages: Math.ceil(count / limit)
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get agent registrations');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch agent registrations.'
            });
        }
    },

    //..................... Delete field agent ...........................
    deleteFieldAgent: async (req, res) => {
        try {
            const agentId = req.params.id;

            const agent = await db('field_agents').where('id', agentId).first();

            if (!agent) {
                return res.status(404).json({
                    success: false,
                    message: 'Field agent not found'
                });
            }

            // Check if agent has registrations
            const hasRegistrations = await db('face_verifications')
                .where('registered_by', agentId)
                .count('* as count')
                .first();

            if (hasRegistrations.count > 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Cannot delete field agent with existing registrations.'
                });
            }

            await db('field_agents').where('id', agentId).delete();

            res.json({
                data: {
                    success: true,
                    message: 'Field agent deleted successfully'
                }
            });

        } catch (error) {
            logger.error('Admin - Delete field agent');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to delete field agent.'
            });
        }
    },

    //..................... Get field agent statistics ...........................
    getFieldAgentStats: async (req, res) => {
        try {
            const totalAgents = await db('field_agents').count('* as count').first();
            const activeAgents = await db('field_agents').where('status', 'active').count('* as count').first();
            const inactiveAgents = await db('field_agents').where('status', 'inactive').count('* as count').first();
            const suspendedAgents = await db('field_agents').where('status', 'suspended').count('* as count').first();
            const totalRegistrations = await db('field_agents').sum('total_registrations as total').first();

            res.json({
                data: {
                    success: true,
                    stats: {
                        total: totalAgents.count,
                        active: activeAgents.count,
                        inactive: inactiveAgents.count,
                        suspended: suspendedAgents.count,
                        totalRegistrations: parseInt(totalRegistrations.total || 0)
                    }
                }
            });

        } catch (error) {
            logger.error('Admin - Get field agent stats');
            logger.error(error);
            return res.status(500).json({
                success: false,
                message: 'Failed to fetch field agent statistics.'
            });
        }
    }

};

module.exports = fieldAgentController;
