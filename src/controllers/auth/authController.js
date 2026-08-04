const db = require("../../../config/db");
const config = require("../../../config/config");
const  logger = require("../../../winston");

const { generateToken, hashPin, comparePin, hashPassword, comparePassword } = require('../../../middleware/auth');
const { validateGhanaPhone, normalizePhone } = require('../../../utils/phoneUtils');
const otpService = require('../../../services/otpServices');
const smsService = require('../../../services/smsServices');


// Custom phone validator for Joi
const phoneValidator = (value, helpers) => {
    const validation = validateGhanaPhone(value);
    if (!validation.isValid) {
        return helpers.error('phone.invalid', { errors: validation.errors });
    }
    return validation.formatted;
};


// Define custom error messages
const customMessages = {
    'phone.invalid': 'Invalid Ghana phone number: {{#errors}}',
    'string.empty': 'Field cannot be empty',
    'string.min': 'Field must be at least {{#limit}} characters long',
    'string.max': 'Field cannot exceed {{#limit}} characters',
    'string.pattern.base': 'Field format is invalid',
    'number.min': 'Value must be at least {{#limit}}',
    'number.max': 'Value cannot exceed {{#limit}}',
    'any.required': 'Field is required',
    'any.only': 'Field must be one of {{#valids}}'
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


// Lock account after failed attempts
const handleFailedLogin = async (userType, phone) => {
    const table = userType === 'admin' ? 'admin_users' : userType === 'field_agent' ? 'field_agents' : userType === 'merchant' ? 'merchants' : 'users';

    await db(table)
        .where('phone', phone)
        .increment('failed_login_attempts', 1)
        .update({ updated_at: new Date() });

    const user = await db(table).where('phone', phone).first();

    if (user && user.failed_login_attempts >= config.business.maxFailedLoginAttempts) {
        const lockUntil = new Date(Date.now() + config.business.loginLockoutDuration);
        await db(table)
            .where('phone', phone)
            .update({
                locked_until: lockUntil,
                updated_at: new Date()
            });
    }
};


// function generateAccountNumber() {
//     return  Math.floor(1000000000 + Math.random() * 9000000000).toString();
// }




const userAuthController = {

    //......................Request OTP...........................
    requestOtp: async (req, res) => {

        try {

            const { phone, purpose, user_type: userType } = req.body;

            // console.log(req.body)

            const normalizedPhone = normalizePhone(phone);
            if (!normalizedPhone){
                return res.status(400).json({
                    success: false,
                    message: 'Invalid phone number'
                });
            }

            // For login, check if user exists
            if (purpose === 'login' && userType) {
                const table = userType === 'admin' ? 'admin_users' : userType === 'field_agent' ? 'field_agents' : userType === 'merchant' ? 'merchants' : 'users';
                const user = await db(table).where('phone', normalizedPhone).first();

                if (!user) {
                    return res.status(404).json({
                        success: false,
                        message: 'Account not found with this phone number'
                    });
                }

                // Check if account is locked
                try {
                    await checkAccountLock(userType, normalizedPhone);
                } catch (lockError) {
                    return res.status(403).json({
                        success: false,
                        message: lockError.message
                    });
                }
            }

            // For registration, check if phone is already registered
            if (purpose === 'registration') {

                const existingUser = await db('users').where('phone', normalizedPhone).first();
                // const existingMerchant = await db('merchants').where('phone', normalizedPhone).first();
                // const existingAdmin = await db('admins').where('phone', normalizedPhone).first();

                if (existingUser) {
                    return res.status(409).json({
                        success: false,
                        message: 'Phone number is already registered'
                    });
                }
            }


            // For Password reset,, check if user exists
            if (purpose === 'password_reset' && userType) {
                const table = userType === 'admin' ? 'admin_users' : userType === 'field_agent' ? 'field_agents' : userType === 'merchant' ? 'merchants' : 'users';
                const user = await db(table).where('phone', normalizedPhone).first();

                if (!user) {
                    return res.status(404).json({
                        success: false,
                        message: 'Account not found with this phone number'
                    });
                }

                // Check if account is locked
                try {
                    await checkAccountLock(userType, normalizedPhone);
                } catch (lockError) {
                    return res.status(403).json({
                        success: false,
                        message: lockError.message
                    });
                }
            }





            // Send OTP
            const otpResult = await otpService.sendOTP(normalizedPhone, purpose, {
                userAgent: req.get('User-Agent'),
                ipAddress: req.ip
            });

            res.json({
                success: true,
                message: otpResult.message,
                expiresIn: otpResult.expiresIn,
                canResendAfter: config.otp.resendDelay
            });
        }catch (e) {
            logger.error('client, auth userAuthController request Otp');
            logger.error(e)
            res.status(400).json({
                success: false,
                message: 'Failed to send OTP. Please Try Again Later.'
            });
        } // ./Catch block
    }, // ./Request Otp





    //......................Verify OTP...........................
    verifyOtp: async (req, res) => {

        try {

            const { phone, otp, purpose } = req.body;

            const normalizedPhone = normalizePhone(phone);
            if (!normalizedPhone){
                return res.status(400).json({
                    success: false,
                    message: 'Invalid phone number'
                });
            }

            console.log(`Verifying OTP for phone: ${normalizedPhone}, code: ${otp}, purpose: ${purpose}`);

            const verificationResult = await otpService.verifyOTP(normalizedPhone, otp, purpose);

            console.log('OTP verification result:', verificationResult);

            if (!verificationResult.success) {
                return res.status(400).json({
                    success: false,
                    message: verificationResult.message,
                    error: verificationResult.error
                });
            }

            // Success response
            res.json({
                success: true,
                message: verificationResult.message,
                otpId: verificationResult.otpId
            });

        }catch (e) {
            logger.error('client, auth userAuthController Verify Otp');
            logger.error(e)
            // console.error('Request OTP error:', e);
            res.status(400).json({
                success: false,
                message: 'Failed to Verify OTP. Please Try Again Later.'
            });
        } // ./Catch block
    }, // ./Verify Otp



    //......................Register...........................
    register: async (req, res) => {

        try {

            const { name, phone, pin, otpId } = req.body;
            const normalizedPhone = normalizePhone(phone);

            if (!normalizedPhone){
                return res.status(400).json({
                    success: false,
                    message: 'Invalid phone number'
                });
            }

            // Verify that OTP was verified
            const otp = await db('otps')
                .where('id', otpId)
                .where('phone', normalizedPhone)
                .where('purpose', 'registration')
                .where('status', 'verified')
                .first();

            if (!otp) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid or expired OTP verification'
                });
            }

            // Check if phone is already registered (double check)
            const existingUser = await db('users').where('phone', normalizedPhone).first();
            if (existingUser) {
                return res.status(409).json({
                    success: false,
                    message: 'Phone number is already registered'
                });
            }

            // Generate unique 10-digit card number
            let cardNumber;
            let isUnique = false;
             let attempts = 0;

            while (!isUnique && attempts < 100) {
                 cardNumber = Math.floor(10000000 + Math.random() * 90000000).toString() + `${new Date().getFullYear()%100}`;
                const existing = await db('users').where('card_number', cardNumber).first();
                isUnique = !existing;
                attempts++;
            }

            if (!isUnique) {
                throw new Error('Unable to generate unique card number. Please try again.');
            }

            // Hash PIN
            const pinHash = await hashPin(pin);

            const created_at = new Date();
            const updated_at = new Date();

            // Create user
            const [userId] = await db('users').insert({
                name: name.trim(),
                phone: normalizedPhone,
                card_number: cardNumber,
                pin_hash: pinHash,
                status: 'active',
                phone_verified: true,
                created_at,
                updated_at
            });

            // Generate JWT token
            const token = generateToken({
                userId,
                userType: 'user',
                phone: normalizedPhone,
                cardNumber
            });

            // Send welcome SMS
            try {
                await smsService.sendWelcome(normalizedPhone, name);
            } catch (smsError) {
                console.error('Welcome SMS error:', smsError);
                // Don't fail registration if SMS fails
            }

            res.status(201).json({
                success: true,
                message: 'Registration successful',
                data: {
                    user: {
                        id: userId,
                        name,
                        phone: normalizedPhone,
                        cardNumber,
                        balance: '0.00',
                        status: 'active',
                        created_at,
                        phone_verified: true,
                        userType: 'user',

                    },
                    token
                }
            });

        }catch (e) {
            logger.error('client, auth userAuthController Register');
            logger.error(e)
            console.error('Registration error:', e);
            res.status(400).json({
                success: false,
                message: 'Registration failed. Please try again later'
            });

        } // ./Catch block
    }, // ./Register


    //......................Login...........................

    login: async (req, res) => {
        try {
            const { phone, credential } = req.body;
            let userType = req.body.user_type;
            const normalizedPhone = normalizePhone(phone);


            // Check account lock
            let user;
            try {
                user = await checkAccountLock(userType, normalizedPhone);
            } catch (lockError) {
                return res.status(403).json({
                    success: false,
                    message: lockError.message
                });
            }
            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'Account not found'
                });
            }


            // Check if account is active
            if (user.status !== 'active') {
                return res.status(403).json({
                    success: false,
                    message: 'Account is not active. Please contact support.'
                });
            }

            // Verify credential (PIN for users, password for merchants/admins)
            let isValidCredential = false;

            if (userType === 'user') {
                // Validate PIN format
                if (!/^\d{4}$/.test(credential)) {
                    return res.status(400).json({
                        success: false,
                        message: 'PIN must be exactly 4 digits'
                    });
                }
                isValidCredential = await comparePin(credential, user.pin_hash);
            } else {
                // For merchants and admins, use password
                isValidCredential = await comparePassword(credential, user.password_hash);
            }

            if (!isValidCredential) {
                await handleFailedLogin(userType, normalizedPhone);
                return res.status(400).json({
                    success: false,
                    message: userType === 'user' ? 'Invalid PIN' : 'Invalid Password'
                });
            }

            // Reset failed login attempts
            await resetFailedAttempts(userType, normalizedPhone);

            // Generate JWT token
            const tokenPayload = {
                userId: user.id,
                userType,
                phone: normalizedPhone
            };

            if (userType === 'user') {
                tokenPayload.cardNumber = user.card_number;
            } else if (userType === 'merchant') {
                tokenPayload.merchantCode = user.merchant_code;
            } else if (userType === 'field_agent') {
                tokenPayload.agentCode = user.agent_code;
            }else if (userType === 'admin') {
                tokenPayload.adminId = user.id ;
            }

            const token = generateToken(tokenPayload);

            // Prepare response data
            const responseData = {
                id: user.id,
                name: user.name,
                phone: normalizedPhone,
                status: user.status
            };

            if (userType === 'user') {
                responseData.cardNumber = user.card_number;
                responseData.balance = user.balance;
                responseData.created_at = user.created_at;
                responseData.last_login_at = new Date();
                responseData.phone_verified = user.phone_verified;
            } else if (userType === 'merchant') {
                responseData.merchantCode = user.merchant_code;
                responseData.balance = user.balance;
                responseData.last_login_at = new Date();
                responseData.created_at = user.created_at;
            } else if (userType === 'admin') {
                responseData.role = user.role;
            }else if (userType === 'field_agent') {
                responseData.last_login_at = new Date();
                responseData.created_at = user.created_at;
                responseData.agentCode = user.agent_code;
            }


            // Send login alert SMS (optional)
            try {
                const loginTime = new Date().toLocaleString('en-GB', { timeZone: 'GMT' });
                await smsService.sendLoginAlert(normalizedPhone, loginTime);
            } catch (smsError) {
                console.error('Login alert SMS error:', smsError);
                // Don't retry fail login if SMS fails
            }

            res.json({
                success: true,
                message: 'Login successful',
                data: {
                    [userType]: responseData,
                    token
                }
            });

            //update last_login_at
            const table = userType === 'admin' ? 'admin_users' : userType === 'field_agent' ? 'field_agents' : userType === 'merchant' ? 'merchants' : 'users';
            await db(table).where('id', user.id).update({
               last_login_at: new Date(),
                failed_login_attempts: 0
            })

        }catch (e) {
            logger.error('client, auth userAuthController Login');
            logger.error(e)
            console.error('Login error:', e);
            res.status(400).json({
                success: false,
                message: 'Login failed Please Try Again Later'
            });
        }
    }, // ./Login


    //......................Reset PIN...........................

    resetPin: async (req, res) => {
        try {
            const { phone, newPin, otpId } = req.body;
            const normalizedPhone = normalizePhone(phone);

            if (!normalizedPhone){
                return res.status(400).json({
                    success: false,
                    message: 'Invalid Phone Number'
                });
            }

            // Check if otpId is Valid
            const checkOtpId = await db('otps').where('id', otpId).first();
            if (!checkOtpId) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid OTP'
                });
            }
            if (checkOtpId?.status !== "verified"){
                return res.status(400).json({
                    success: false,
                    message: 'Otp was not verified'
                });
            }

            // Check account lock
            let user;
            try {
                user = await checkAccountLock('user', normalizedPhone);
            } catch (lockError) {
                return res.status(403).json({
                    success: false,
                    message: lockError.message
                });
            }
            if (!user) {
                return res.status(400).json({
                    success: false,
                    message: 'User not found'
                });
            }

            // Hash new PIN
            const newPinHash = await hashPin(newPin);

            // Update PIN
            await db('users')
                .where('id', user.id)
                .update({
                    pin_hash: newPinHash,
                    failed_login_attempts: 0,
                    locked_until: null,
                    updated_at: new Date()
                });

            res.json({
                success: true,
                message: 'PIN reset successfully'
            });

        }catch (e) {
            logger.error('client, auth userAuthController Reset PIN');
            logger.error(e)
            console.error('Reset PIN error:', e);
            res.status(400).json({
                success: false,
                message: 'PIN reset failed'
            });
        }
    }, // ./Reset Pin


    //......................Reset Password...........................

    resetPassword: async (req, res) => {
        try {
            const { phone, newPassword, otpId, userType } = req.body;

            //Password Validation
            const hasUppercase = /[A-Z]/.test(newPassword);
            const hasNumber = /\d/.test(newPassword);
            const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(newPassword);

            if (newPassword.length < 7) {
                return res.status(400).json({
                    success: false,
                    message: 'Password must be at least 7 characters long.'
                });
            }
            if (!hasUppercase) {
                return res.status(400).json({
                    success: false,
                    message: 'Password must contain at least one uppercase letter.'
                });
            }
            if (!hasNumber) {
                return res.status(400).json({
                    success: false,
                    message: 'Password must contain at least one number.'
                });
            }
            if (!hasSpecialChar) {
                return res.status(400).json({
                    success: false,
                    message: 'Password must contain at least one special character.'
                });
            }


            const normalizedPhone = normalizePhone(phone);

            const table = userType === 'admin' ? 'admin_users' : userType === 'field_agent' ? 'field_agents' : userType === 'merchant' ? 'merchants' : '';


            // Check account lock
            let user;
            try {
                user = await checkAccountLock(userType, normalizedPhone);
            } catch (lockError) {
                return res.status(403).json({
                    success: false,
                    message: lockError.message
                });
            }
            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: 'Account not found'
                });
            }

            // Check if account is active
            if (user.status !== 'active') {
                return res.status(403).json({
                    success: false,
                    message: 'Account is not active. Please contact support.'
                });
            }

            // Check if otpId is Valid
            const checkOtpId = await db('otps').where('id', otpId).first();
            if (!checkOtpId) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid OTP'
                });
            }
            if (checkOtpId?.status !== "verified"){
                return res.status(400).json({
                    success: false,
                    message: 'Otp was not verified'
                });
            }


            // Hash new Password
            const newPasswordHash = await hashPassword(newPassword);

            // Update Password
            await db(table)
                .where('id', user.id)
                .update({
                    password_hash: newPasswordHash,
                    failed_login_attempts: 0,
                    locked_until: null,
                    updated_at: new Date()
                });

            res.json({
                success: true,
                message: 'Password reset successfully'
            });

        }catch (e) {
            logger.error('auth userAuthController Reset password');
            logger.error(e)
            console.error('Reset Password error:', e);
            res.status(400).json({
                success: false,
                message: 'Password reset failed'
            });
        }
    }, // ./Reset Password




}



module.exports = userAuthController;