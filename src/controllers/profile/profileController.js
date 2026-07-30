const db = require("../../../config/db");
const config = require("../../../config/config");
const  logger = require("../../../winston");

const { authenticateToken, comparePin, hashPin } = require('../../../middleware/auth');
const { validateGhanaPhone, normalizePhone } = require('../../../utils/phoneUtils');
const otpService = require('../../../services/otpServices');
const  smsService = require('../../../services/smsServices');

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




const profileController = {

    //......................Get user profile ...........................
    getProfile: async (req, res) => {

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
                            balance: user.balance || 0,
                            accountType: 'User',
                            cardNumber: user.card_number,
                        }
                    }
                }
            });



        } catch (error) {
            logger.error('Profile Controller profile');
            logger.error(error)
            console.error('Get profile error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to fetch profile'
            });
        } // ./Catch block
    }, // ./Get user profile


//......................Update user profile ...........................
    updateProfile: async (req, res) => {

        try {
            const { name } = req.body;

            if (!name || typeof name !== 'string' || !name.trim()) {
                return res.status(400).json({
                    success: false,
                    message: 'Name is required'
                });
            }

            await db('users')
                .where('id', req.user.id)
                .update({
                    name: name.trim(),
                    updated_at: new Date()
                });

            const user = await db('users').where('id', req.user.id).first();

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
                            balance: user.balance || 0,
                            accountType: 'User',
                            cardNumber: user.card_number,
                        }
                    }
                }
            });

        } catch (error) {
            logger.error('Profile Controller profile update');
            logger.error(error)
            console.error('update user profile error:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to update profile'
            });
        } // ./Catch block
    }, // ./update user profile

}

module.exports = profileController;