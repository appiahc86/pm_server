
    module.exports = {
        DB_HOST: "127.0.0.1",
        DB_USER: "root",
        DB_PASS: "",
        DB_NAME: "pmoney",
        SMS_API_KEY: "key 22f4413bc0662cadefe829c49f7976854fff66d33bdaf988acc91786adce2a52",
        SMS_SENDER: "Nanty",
        SMS_NUMBER: "233242740320",
        PAYSTACK_SECRET_KEY: "sk_test_a0763ec0345c4c759bff26d5fe12f8bec6b323a4",
        PAYMENT_EMAIL: "wsappiah@gmail.com",

        // JWT Configuration
        jwt: {
            secret: 'your_super_secret_jwt_key_here_development',
            expiresIn: '24h'
        },

        // Security
        security: {
            bcryptRounds: 12,
            rateLimiting: {
                windowMs: 15 * 60 * 1000, // 15 minutes
                maxRequests: 100
            },
            faceIdAPIKey: '9ca68f85c8441046101bcc5ce0a871be'
        },



        // Cloudinary Configuration
        cloudinary: {
            cloudName: 'your_cloud_name',
            apiKey: 'your_api_key',
            apiSecret: 'your_api_secret',
            uploadPresets: {
                passportPhotos: 'passport_photos_preset',
                documents: 'documents_preset'
            },
            folders: {
                passportPhotos: 'digital_wallet/passport_photos',
                documents: 'digital_wallet/documents'
            }
        },

        // File Upload Configuration
        upload: {
            maxFileSize: 5 * 1024 * 1024, // 5MB
            allowedImageTypes: ['image/jpeg', 'image/png', 'image/webp'],
            allowedDocumentTypes: ['application/pdf', 'image/jpeg', 'image/png']
        },

        // Business Rules
        business: {
            transferFeePercentage: 1, // 1% fee on transfers
            cardNumberLength: 10,
            pinLength: 4,
            maxTransactionAmount: 10000.00,
            minTransactionAmount: 1.00,
            maxDailyTransactionLimit: 50000.00,
            merchantCashOutLimit: 100000.00,
            maxFailedLoginAttempts: 5,
            loginLockoutDuration: 15 * 60 * 1000, // 15 minutes
            pinChangeDelay: 24 * 60 * 60 * 1000, // 24 hours
            sessionTimeout: 30 * 60 * 1000 // 30 minutes
        },

        // Frontend URLs (for CORS)
        frontend: {
            userAppUrl: 'http://localhost:8080',
            merchantAppUrl: 'http://localhost:8081',
            adminAppUrl: 'http://localhost:8082'
        },

        //SMS
        sms: {
            provider: 'smsonline',
            apiUrl: 'https://api.smsonlinegh.com/v5/message/sms/send',
            apiKey: 'key 22f4413bc0662cadefe829c49f7976854fff66d33bdaf988acc91786adce2a52',
            senderId: 'SmartServe', // Your registered sender ID
            retryAttempts: 2,
            timeout: 30000,
            templates: {
                verification: 'Your {appName} verification code is: {code}. Valid for {minutes} minutes. Do not share this code.',
                welcome: 'Welcome to {appName}! Your account has been created successfully.',
                transaction: 'Transaction Alert: GHS {amount} {type}. New balance: GHS {balance}. Ref: {reference}',
                loginAlert: 'Security Alert: New login to your {appName} account at {time}. If this wasn\'t you, contact support.'
            }
        }
        ,
        //OTP
        otp: {
            length: 6,
            expiryMinutes: 30,
            maxAttempts: 3,
            resendDelay: 50
        }


    };
