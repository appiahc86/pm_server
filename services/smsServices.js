const axios = require('axios');
const config = require('../config/config');
const db = require('../config/db');

class SMSService {
    constructor() {
        this.apiUrl = config.sms.apiUrl;
        this.apiKey = config.sms.apiKey;
        this.senderId = config.sms.senderId;
        this.retryAttempts = config.sms.retryAttempts;
        this.timeout = config.sms.timeout;
    }

    /**
     * Send SMS via SMS Online API
     * @param {string} phone - Phone number in international format
     * @param {string} message - SMS message content
     * @param {object} options - Additional options
     */
    async sendSMS(phone, message, options = {}) {

        // Return success in development mode. Do not send sms
        if (process.env.NODE_ENV !== 'production'){
            console.log("SMS: ", message)
            return {
                success: true,
                messageId: 34,
                response: 'message sent'
            };
        }


        const payload = {
            sender: this.senderId,
            type: 0, // 0 for text, 1 for flash
            text: message,
            destinations: [phone]
        };

        let lastError;

        for (let attempt = 1; attempt <= this.retryAttempts; attempt++) {
            try {
                console.log(`SMS attempt ${attempt} to ${phone}`);

                const response = await axios.post(this.apiUrl, payload, {
                    timeout: this.timeout,
                    headers: {
                        'Host': `api.smsonlinegh.com`,
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'Authorization': this.apiKey
                    }
                });

                // SMS Online typically returns status codes
                if (response?.status === 200) {
                    console.log(`SMS sent successfully to ${phone}:`, response.data);

                    // Log successful SMS
                    await this.logSMS(phone, message, 'sent', response.data, null);

                    return {
                        success: true,
                        messageId: response.data.message_id || response.data.id,
                        response: response.data
                    };
                } else {
                    throw new Error(response.data?.message || 'SMS sending failed');
                }

            } catch (error) {
                lastError = error;
                console.error(`SMS attempt ${attempt} failed:`, error.message);

                // Don't retry on certain errors
                if (error.response?.status === 401 || error.response?.status === 403) {
                    break;
                }

                if (attempt < this.retryAttempts) {
                    await this.delay(1000 * attempt); // Exponential backoff
                }
            }
        }

        // Log failed SMS
        await this.logSMS(phone, message, 'failed', null, lastError.message);

        throw new Error(`Failed to send SMS after ${this.retryAttempts} attempts: ${lastError.message}`);
    }

    /**
     * Send OTP SMS
     * @param {string} phone - Phone number
     * @param {string} otpCode - OTP code
     * @param {string} purpose - OTP purpose
     */
    async sendOTP(phone, otpCode, purpose = 'verification') {
        const template = config.sms.templates.verification;
        const message = template
            .replace('{appName}', 'SmartServe Pay')
            .replace('{code}', otpCode)
            .replace('{minutes}', config.otp.expiryMinutes);

        return await this.sendSMS(phone, message, { type: 1 }); // Flash SMS for OTP
    }

    /**
     * Send welcome SMS
     * @param {string} phone - Phone number
     * @param {string} userName - User's name
     */
    async sendWelcome(phone, userName) {
        const template = config.sms.templates.welcome;
        const message = template
            .replace('{appName}', 'SmartServe Pay')
            .replace('{userName}', userName);

        return await this.sendSMS(phone, message);
    }

    /**
     * Send transaction alert SMS
     * @param {string} phone - Phone number
     * @param {object} transactionData - Transaction details
     */
    async sendTransactionAlert(phone, transactionData) {
        const template = config.sms.templates.transaction;
        const message = template
            .replace('{amount}', transactionData.amount)
            .replace('{type}', transactionData.type)
            .replace('{balance}', transactionData.balance)
            .replace('{reference}', transactionData.reference);

        return await this.sendSMS(phone, message);
    }

    /**
     * Send login alert SMS
     * @param {string} phone - Phone number
     * @param {string} loginTime - Login timestamp
     */
    async sendLoginAlert(phone, loginTime) {
        const template = config.sms.templates.loginAlert;
        const message = template
            .replace('{appName}', 'SmartServe Pay')
            .replace('{time}', loginTime);

        return await this.sendSMS(phone, message);
    }

    /**
     * Log SMS in database
     * @param {string} phone - Phone number
     * @param {string} message - SMS content
     * @param {string} status - sent/failed
     * @param {object} response - API response
     * @param {string} error - Error message if failed
     */
    async logSMS(phone, message, status, response = null, error = null) {
        try {
            await db('sms_logs').insert({
                phone,
                message: message.substring(0, 500), // Limit message length
                status,
                response: response ? JSON.stringify(response) : null,
                error_message: error,
                sent_at: status === 'sent' ? new Date() : null,
                created_at: new Date()
            });
        } catch (logError) {
            console.error('Failed to log SMS:', logError);
        }
    }

    /**
     * Get SMS delivery status (if supported by provider)
     * @param {string} messageId - Message ID from SMS provider
     */
    async getDeliveryStatus(messageId) {
        try {
            const response = await axios.get(`${this.apiUrl}/status/${messageId}`, {
                headers: {
                    'Authorization': `Bearer ${this.apiKey}`
                }
            });

            return response.data;
        } catch (error) {
            console.error('Failed to get delivery status:', error);
            return null;
        }
    }

    /**
     * Check account balance (if supported by provider)
     */
    async checkBalance() {
        try {
            const response = await axios.get(`${this.apiUrl}/balance`, {
                params: { key: this.apiKey }
            });

            return response.data;
        } catch (error) {
            console.error('Failed to check SMS balance:', error);
            return null;
        }
    }

    /**
     * Delay utility for retries
     * @param {number} ms - Milliseconds to delay
     */
    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Validate SMS configuration
     */
    validateConfig() {
        const errors = [];

        if (!this.apiKey) errors.push('SMS API key is required');
        if (!this.apiUrl) errors.push('SMS API URL is required');
        if (!this.senderId) errors.push('SMS sender ID is required');

        return {
            isValid: errors.length === 0,
            errors
        };
    }
}

// Export singleton instance
module.exports = new SMSService();