/**
 * Field Agent Authentication Middleware
 * File: src/middleware/agent-auth.js
 */

const jwt = require('jsonwebtoken');
const db = require('../../config/db');

/**
 * Authenticate field agent
 */
const authenticateAgent = async (req, res, next) => {
    try {
        // Get token from header
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({
                success: false,
                message: 'Access denied. No token provided.'
            });
        }

        const token = authHeader.substring(7); // Remove 'Bearer ' prefix

        // Verify token
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Check if token is for field agent
        if (decoded.role !== 'field_agent') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Invalid role.'
            });
        }

        // Get agent from database
        const agent = await db('field_agents')
            .select('id', 'name', 'email', 'status', 'institution_id', 'can_register_students')
            .where('id', decoded.id)
            .first();

        if (!agent) {
            return res.status(401).json({
                success: false,
                message: 'Access denied. Agent not found.'
            });
        }

        // Check if agent is active
        if (agent.status !== 'active') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Account is not active.'
            });
        }

        // Attach agent info to request
        req.user = {
            id: agent.id,
            name: agent.name,
            email: agent.email,
            role: 'field_agent',
            institutionId: agent.institution_id,
            canRegisterStudents: agent.can_register_students
        };

        next();
    } catch (error) {
        if (error.name === 'JsonWebTokenError') {
            return res.status(401).json({
                success: false,
                message: 'Access denied. Invalid token.'
            });
        }

        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({
                success: false,
                message: 'Access denied. Token expired.'
            });
        }

        console.error('Auth middleware error:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error'
        });
    }
};

/**
 * Check if agent has permission to register students
 */
const canRegisterStudents = (req, res, next) => {
    if (!req.user.canRegisterStudents) {
        return res.status(403).json({
            success: false,
            message: 'You do not have permission to register students'
        });
    }
    next();
};

module.exports = {
    authenticateAgent,
    canRegisterStudents
};