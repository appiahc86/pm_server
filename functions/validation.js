const Joi = require('joi');
const { validateGhanaPhone } = require('../utils/phoneUtils');

// Custom phone validator for Joi
const phoneValidator = (value, helpers) => {
  //  console.log(`Validating phone: ${value}`); // Debug log

    const validation = validateGhanaPhone(value);
   // console.log('Validation result:', validation); // Debug log

    if (!validation.isValid) {
        return helpers.error('phone.invalid', {
            errors: validation.errors.join(', ')
        });
    }
    return validation.formatted;
};

// Define custom error messages
const customMessages = {
    'phone.invalid': '{{#errors}}',
    'string.empty': 'Field cannot be empty',
    'string.min': 'Field must be at least {{#limit}} characters long',
    'string.max': 'Field cannot exceed {{#limit}} characters',
    'string.pattern.base': 'Field format is invalid',
    'number.min': 'Value must be at least {{#limit}}',
    'number.max': 'Value cannot exceed {{#limit}}',
    'any.required': 'Field is required',
    'any.only': 'Field must be one of {{#valids}}'
};

// Request OTP schema
const requestOTPSchema = Joi.object({
    phone: Joi.string()
        .required()
        .custom(phoneValidator, 'Ghana phone validation')
        .messages(customMessages),

    purpose: Joi.string()
        .valid('registration', 'login', 'password_reset')
        .required()
        .messages(customMessages),

    userType: Joi.string()
        .valid('user', 'merchant', 'admin')
        .optional()
        .messages(customMessages)
});

// Verify OTP schema
const verifyOTPSchema = Joi.object({
    phone: Joi.string()
        .required()
        .custom(phoneValidator, 'Ghana phone validation')
        .messages(customMessages),

    otp: Joi.string()
        .length(6)
        .pattern(/^\d{6}$/)
        .required()
        .messages({
            ...customMessages,
            'string.length': 'OTP must be exactly 6 digits',
            'string.pattern.base': 'OTP must contain only numbers'
        }),

    purpose: Joi.string()
        .valid('registration', 'login', 'password_reset')
        .required()
        .messages(customMessages)
});

// User registration schema
const userRegistrationSchema = Joi.object({
    name: Joi.string()
        .trim()
        .min(2)
        .max(100)
        .required()
        .pattern(/^[a-zA-Z\s'-]+$/)
        .messages({
            ...customMessages,
            'string.pattern.base': 'Name can only contain letters, spaces, hyphens, and apostrophes'
        }),

    phone: Joi.string()
        .required()
        .custom(phoneValidator, 'Ghana phone validation')
        .messages(customMessages),

    pin: Joi.string()
        .length(4)
        .pattern(/^\d{4}$/)
        .required()
        .messages({
            ...customMessages,
            'string.length': 'PIN must be exactly 4 digits',
            'string.pattern.base': 'PIN must contain only numbers'
        }),
    //
    // confirmPin: Joi.string()
    //     .valid(Joi.ref('pin'))
    //     .required()
    //     .messages({
    //         ...customMessages,
    //         'any.only': 'PIN confirmation does not match'
    //     }),

    otpId: Joi.number()
        .integer()
        .positive()
        .required()
        .messages({
            ...customMessages,
            'number.integer': 'Invalid OTP ID format',
            'number.positive': 'Invalid OTP ID'
        })
});

// Login schema
const loginSchema = Joi.object({
    phone: Joi.string()
        .required()
        .custom(phoneValidator, 'Ghana phone validation')
        .messages(customMessages),

    userType: Joi.string()
        .valid('user', 'merchant', 'admin')
        .required()
        .messages(customMessages),

    credential: Joi.string()
        .required()
        .min(4)
        .max(128)
        .messages({
            ...customMessages,
            'string.min': 'Credential must be at least 4 characters',
            'string.max': 'Credential is too long'
        })
});

// Reset PIN schema
const resetPinSchema = Joi.object({
    phone: Joi.string()
        .required()
        .custom(phoneValidator, 'Ghana phone validation')
        .messages(customMessages),

    newPin: Joi.string()
        .length(4)
        .pattern(/^\d{4}$/)
        .required()
        .messages({
            ...customMessages,
            'string.length': 'New PIN must be exactly 4 digits',
            'string.pattern.base': 'New PIN must contain only numbers'
        }),

    confirmNewPin: Joi.string()
        .valid(Joi.ref('newPin'))
        .required()
        .messages({
            ...customMessages,
            'any.only': 'New PIN confirmation does not match'
        }),

    otp: Joi.string()
        .length(6)
        .pattern(/^\d{6}$/)
        .required()
        .messages({
            ...customMessages,
            'string.length': 'OTP must be exactly 6 digits',
            'string.pattern.base': 'OTP must contain only numbers'
        }),

    otpId: Joi.number()
        .integer()
        .positive()
        .required()
        .messages(customMessages)
});

// Change PIN schema (for authenticated users)
const changePinSchema = Joi.object({
    currentPin: Joi.string()
        .length(4)
        .pattern(/^\d{4}$/)
        .required()
        .messages({
            ...customMessages,
            'string.length': 'Current PIN must be exactly 4 digits',
            'string.pattern.base': 'Current PIN must contain only numbers'
        }),

    newPin: Joi.string()
        .length(4)
        .pattern(/^\d{4}$/)
        .required()
        .invalid(Joi.ref('currentPin'))
        .messages({
            ...customMessages,
            'string.length': 'New PIN must be exactly 4 digits',
            'string.pattern.base': 'New PIN must contain only numbers',
            'any.invalid': 'New PIN must be different from current PIN'
        }),

    confirmNewPin: Joi.string()
        .valid(Joi.ref('newPin'))
        .required()
        .messages({
            ...customMessages,
            'any.only': 'New PIN confirmation does not match'
        })
});

// Merchant registration schema
const merchantRegistrationSchema = Joi.object({
    name: Joi.string()
        .trim()
        .min(2)
        .max(100)
        .required()
        .messages(customMessages),

    phone: Joi.string()
        .required()
        .custom(phoneValidator, 'Ghana phone validation')
        .messages(customMessages),

    password: Joi.string()
        .min(8)
        .max(128)
        .required()
        .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
        .messages({
            ...customMessages,
            'string.min': 'Password must be at least 8 characters',
            'string.pattern.base': 'Password must contain at least one uppercase letter, lowercase letter, number, and special character'
        }),

    confirmPassword: Joi.string()
        .valid(Joi.ref('password'))
        .required()
        .messages({
            ...customMessages,
            'any.only': 'Password confirmation does not match'
        }),

    location: Joi.string()
        .trim()
        .min(2)
        .max(100)
        .optional()
        .messages(customMessages),

    otpId: Joi.number()
        .integer()
        .positive()
        .required()
        .messages(customMessages)
});

// Admin registration schema
const adminRegistrationSchema = Joi.object({
    name: Joi.string()
        .trim()
        .min(2)
        .max(100)
        .required()
        .messages(customMessages),

    phone: Joi.string()
        .required()
        .custom(phoneValidator, 'Ghana phone validation')
        .messages(customMessages),

    password: Joi.string()
        .min(12)
        .max(128)
        .required()
        .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
        .messages({
            ...customMessages,
            'string.min': 'Admin password must be at least 12 characters',
            'string.pattern.base': 'Password must contain at least one uppercase letter, lowercase letter, number, and special character'
        }),

    confirmPassword: Joi.string()
        .valid(Joi.ref('password'))
        .required()
        .messages({
            ...customMessages,
            'any.only': 'Password confirmation does not match'
        }),

    role: Joi.string()
        .valid('admin', 'operator')
        .default('admin')
        .messages(customMessages)
});

// Check phone schema
const checkPhoneSchema = Joi.object({
    phone: Joi.string()
        .required()
        .custom(phoneValidator, 'Ghana phone validation')
        .messages(customMessages)
});

// Validation middleware factory
const validate = (schema) => {
    return (req, res, next) => {
        const { error, value } = schema.validate(req.body, {
            abortEarly: false,
            stripUnknown: true,
            convert: true
        });

        if (error) {
            const errors = error.details.map(detail => ({
                field: detail.context.key,
                message: detail.message,
                value: detail.context.value
            }));

            return res.status(400).json({
                success: false,
                message: 'Validation failed',
                errors: errors
            });
        }


        req.body = value;
        next();
    };
};

module.exports = {
    requestOTPSchema,
    verifyOTPSchema,
    userRegistrationSchema,
    loginSchema,
    resetPinSchema,
    changePinSchema,
    merchantRegistrationSchema,
    adminRegistrationSchema,
    checkPhoneSchema,
    validate
};