const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const config = require('../config/config');

// Generate JWT token
const generateToken = (payload, expiresIn = config.jwt.expiresIn || '24h') => {
    return jwt.sign(payload, config.jwt.secret, { expiresIn });
};

// Verify JWT token
const verifyToken = (token) => {
    return jwt.verify(token, config.jwt.secret);
};

// Hash password
const hashPassword = async (password) => {
    const saltRounds = parseInt(config.security.bcryptRounds) || 12;
    return await bcrypt.hash(password, saltRounds);
};

// Compare password
const comparePassword = async (password, hash) => {
    return await bcrypt.compare(password, hash);
};

// Hash PIN (4-digit)
const hashPin = async (pin) => {
    const saltRounds = parseInt(config.security.bcryptRounds) || 12;
    return await bcrypt.hash(pin.toString(), saltRounds);
};

// Compare PIN
const comparePin = async (pin, hash) => {
    return await bcrypt.compare(pin.toString(), hash);
};

//For student pin comparison
const compareTransactionalPin = async (pin, hash) => {
    return await bcrypt.compare(pin.toString(), hash);
}

// Authentication middleware
const authenticateToken = (userType = null) => {

    return async (req, res, next) => {

        try {

            const authHeader = req.headers['authorization'];
            const token = authHeader && authHeader.split(' ')[1];


            if (!token) {
                return res.status(401).json({
                    success: false,
                    message: 'Access token is required'
                });
            }

            const decoded = verifyToken(token);


            // If userType is specified, check if user type matches
            if (userType && decoded.userType !== userType) {
                return res.status(403).json({
                    success: false,
                    message: 'Access denied. Insufficient permissions.'
                });
            }

            // Get fresh user data from database
            let user;
            switch (decoded.userType) {
                case 'user':
                    user = await db('users').where('id', decoded.userId).first();
                    break;
                case 'merchant':
                    user = await db('merchants').where('id', decoded.userId).first();
                    break;
                case 'admin':
                    user = await db('admin_users').where('id', decoded.userId).first();
                    break;
                case 'field_agent':
                    user = await db('field_agents').where('id', decoded.userId).first();
                    break;
                default:
                    return res.status(401).json({
                        success: false,
                        message: 'Invalid user type'
                    });
            }

            if (!user) {
                return res.status(401).json({
                    success: false,
                    message: 'User not found'
                });
            }

            if (user.status && user.status !== 'active') {
                return res.status(403).json({
                    success: false,
                    message: 'Account is not active'
                });
            }

            // Attach user info to request
            req.user = {
                id: user.id,
                userType: decoded.userType,
                ...user
            };

            next();
        } catch (error) {
            if (error.name === 'JsonWebTokenError') {
                return res.status(401).json({
                    success: false,
                    message: 'Invalid token'
                });
            }

            if (error.name === 'TokenExpiredError') {
                return res.status(401).json({
                    success: false,
                    message: 'Token has expired'
                });
            }

            console.error('Auth middleware error:', error);
            return res.status(500).json({
                success: false,
                message: 'Authentication error'
            });
        }
    };
};

// PIN verification middleware
const verifyPin = async (req, res, next) => {
    try {
        const { pin } = req.body;

        if (!pin) {
            return res.status(400).json({
                success: false,
                message: 'PIN is required'
            });
        }

        if (!/^\d{4}$/.test(pin)) {
            return res.status(400).json({
                success: false,
                message: 'PIN must be exactly 4 digits'
            });
        }

        const user = req.user;
        let pinHash;

        if (user.user_type === 'user') {
            const userData = await db('users').where('id', user.id).first();
            pinHash = userData.pin_hash;
        } else if (user.user_type === 'merchant') {
            // For merchants, we'll use password hash as PIN hash for simplicity
            // In production, you might want separate PIN storage for merchants
            const merchantData = await db('merchants').where('id', user.id).first();
            pinHash = merchantData.password_hash;
        }

        if (!pinHash) {
            return res.status(400).json({
                success: false,
                message: 'PIN not found for user'
            });
        }

        const isPinValid = await comparePin(pin, pinHash);

        if (!isPinValid) {
            return res.status(400).json({
                success: false,
                message: 'Invalid PIN'
            });
        }

        next();
    } catch (error) {
        console.error('PIN verification error:', error);
        return res.status(500).json({
            success: false,
            message: 'PIN verification failed'
        });
    }
};




// Reset failed login attempts
const resetFailedAttempts = async (userType, phone) => {
    const table = userType === 'admin' ? 'admin_users' : userType === 'field_agent' ? 'field_agents' : userType === 'merchant' ? 'merchants' : 'users';

    await db(table)
        .where('phone', phone)
        .update({
            failed_login_attempts: 0,
            locked_until: null,
            last_login_at: new Date(),
            updated_at: new Date()
        });
};



module.exports = {
    generateToken,
    verifyToken,
    hashPassword,
    comparePassword,
    hashPin,
    comparePin,
    authenticateToken,
    verifyPin,
    compareTransactionalPin,
    resetFailedAttempts
};