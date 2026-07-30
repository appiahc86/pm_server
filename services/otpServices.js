const crypto = require('crypto');
const db = require('../config/db');
const config = require('../config/config');
const smsService = require('../services/smsServices');
const { normalizePhone } = require('../utils/phoneUtils');

class OTPService {
    constructor() {
        this.otpLength = config.otp.length;
        this.expiryMinutes = config.otp.expiryMinutes;
        this.maxAttempts = config.otp.maxAttempts;
        this.resendDelay = config.otp.resendDelay;

        // Start cleanup interval
        this.startCleanupInterval();
    }

    /**
     * Generate OTP code
     * @param {number} length - Length of OTP
     * @returns {string} Generated OTP
     */
    generateOTP(length = this.otpLength) {
        if (process.env.NODE_ENV !== 'production'){
            return '123456'
        }
        const digits = '0123456789';
        let otp = '';

        for (let i = 0; i < length; i++) {
            otp += digits[crypto.randomInt(0, digits.length)];
        }

        return otp;
    }

    /**
     * Send OTP to phone number
     * @param {string} phone - Phone number
     * @param {string} purpose - OTP purpose
     * @param {object} metadata - Additional data
     * @returns {Promise<object>} Result object
     */
    async sendOTP(phone, purpose = 'verification', metadata = {}) {
        try {
            const normalizedPhone = normalizePhone(phone);
            if (!normalizedPhone) {
                throw new Error('Invalid phone number format');
            }

            // Check if user can request new OTP (rate limiting)
            const canRequest = await this.canRequestOTP(normalizedPhone, purpose);
            if (!canRequest.allowed) {
                throw new Error(canRequest.message);
            }

            // Generate OTP
            const otpCode = this.generateOTP();
            const expiresAt = new Date(Date.now() + (this.expiryMinutes * 60 * 1000));

            // Save OTP to database
            const [otpId] = await db('otps').insert({
                phone: normalizedPhone,
                otp_code: otpCode,
                purpose,
                expires_at: expiresAt,
                user_agent: metadata.userAgent || null,
                ip_address: metadata.ipAddress || null,
                created_at: new Date()
            });

            // Send SMS
            await smsService.sendOTP(normalizedPhone, otpCode, purpose);

            // Mark previous OTPs as expired for same phone/purpose
            await db('otps')
                .where('phone', normalizedPhone)
                .where('purpose', purpose)
                .where('id', '!=', otpId)
                .where('status', 'pending')
                .update({
                    status: 'expired',
                    updated_at: new Date()
                });

            return {
                success: true,
                otpId,
                expiresAt,
                expiresIn: this.expiryMinutes * 60, // seconds
                message: `OTP sent to ${this.maskPhone(normalizedPhone)}`
            };

        } catch (error) {
            console.error('Send OTP error:', error);
            throw error;
        }
    }

    /**
     * Verify OTP code
     * @param {string} phone - Phone number
     * @param {string} otpCode - OTP code to verify
     * @param {string} purpose - OTP purpose
     * @returns {Promise<object>} Verification result
     */
    async verifyOTP(phone, otpCode, purpose = 'verification') {
        try {
            const normalizedPhone = normalizePhone(phone);
            if (!normalizedPhone) {
                throw new Error('Invalid phone number format');
            }

            // Find the OTP
            const otp = await db('otps')
                .where('phone', normalizedPhone)
                .where('purpose', purpose)
                .where('status', 'pending')
                .orderBy('created_at', 'desc')
                .first();

            if (!otp) {
                return {
                    success: false,
                    error: 'OTP_NOT_FOUND',
                    message: 'No valid OTP found. Please request a new one.'
                };
            }

            // Check if OTP has expired
            if (new Date() > new Date(otp.expires_at)) {
                await db('otps')
                    .where('id', otp.id)
                    .update({
                        status: 'expired',
                        updated_at: new Date()
                    });

                return {
                    success: false,
                    error: 'OTP_EXPIRED',
                    message: 'OTP has expired. Please request a new one.'
                };
            }

            // Check attempts limit
            if (otp.attempts >= this.maxAttempts) {
                await db('otps')
                    .where('id', otp.id)
                    .update({
                        status: 'failed',
                        updated_at: new Date()
                    });

                return {
                    success: false,
                    error: 'MAX_ATTEMPTS_EXCEEDED',
                    message: 'Maximum verification attempts exceeded. Please request a new OTP.'
                };
            }

            // Increment attempts ONLY (don't mark as expired yet)
            await db('otps')
                .where('id', otp.id)
                .increment('attempts', 1)
                .update({ updated_at: new Date() });

            // Verify the code
            if (otp.otp_code !== otpCode) {
                const remainingAttempts = this.maxAttempts - (otp.attempts + 1);

                // Only mark as failed if no attempts remaining
                if (remainingAttempts <= 0) {
                    await db('otps')
                        .where('id', otp.id)
                        .update({
                            status: 'failed',
                            updated_at: new Date()
                        });
                }

                return {
                    success: false,
                    error: 'INVALID_OTP',
                    message: `Invalid OTP code. ${remainingAttempts > 0 ? `${remainingAttempts} attempts remaining.` : 'Please request a new OTP.'}`
                };
            }

            // OTP is CORRECT - mark as verified
            await db('otps')
                .where('id', otp.id)
                .update({
                    status: 'verified',
                    verified_at: new Date(),
                    updated_at: new Date()
                });

            // Mark OTHER pending OTPs for same phone/purpose as expired (not the current one)
            await db('otps')
                .where('phone', normalizedPhone)
                .where('purpose', purpose)
                .where('id', '!=', otp.id)
                .where('status', 'pending')
                .update({
                    status: 'expired',
                    updated_at: new Date()
                });

            return {
                success: true,
                otpId: otp.id,
                message: 'OTP verified successfully'
            };

        } catch (error) {
            console.error('Verify OTP error:', error);
            throw error;
        }
    }

    /**
     * Check if user can request a new OTP (rate limiting)
     * @param {string} phone - Phone number
     * @param {string} purpose - OTP purpose
     * @returns {Promise<object>} Rate limit check result
     */
    async canRequestOTP(phone, purpose) {
        try {
            // Check for recent OTP requests
            const recentOTP = await db('otps')
                .where('phone', phone)
                .where('purpose', purpose)
                .where('created_at', '>', new Date(Date.now() - (this.resendDelay * 1000)))
                .orderBy('created_at', 'desc')
                .first();

            if (recentOTP) {
                const waitTime = this.resendDelay - Math.floor((Date.now() - new Date(recentOTP.created_at)) / 1000);
                return {
                    allowed: false,
                    message: `Please wait ${waitTime} seconds before requesting a new OTP`
                };
            }

            return { allowed: true };
        } catch (error) {
            console.error('Rate limit check error:', error);
            return { allowed: true }; // Allow on error to not block users
        }
    }

    /**
     * Resend OTP
     * @param {string} phone - Phone number
     * @param {string} purpose - OTP purpose
     * @param {object} metadata - Additional data
     * @returns {Promise<object>} Resend result
     */
    async resendOTP(phone, purpose = 'verification', metadata = {}) {
        return await this.sendOTP(phone, purpose, metadata);
    }

    /**
     * Clean up expired OTPs
     * @returns {Promise<number>} Number of cleaned up records
     */
    async cleanupExpiredOTPs() {
        try {
            const result = await db('otps')
                .where('expires_at', '<', new Date())
                .where('status', 'pending')
                .update({
                    status: 'expired',
                    updated_at: new Date()
                });

            if (result > 0) {
                console.log(`Cleaned up ${result} expired OTPs`);
            }

            return result;
        } catch (error) {
            console.error('OTP cleanup error:', error);
            return 0;
        }
    }

    /**
     * Delete old OTP records (older than 30 days)
     * @returns {Promise<number>} Number of deleted records
     */
    async deleteOldOTPs() {
        try {
            const thirtyDaysAgo = new Date(Date.now() - (30 * 24 * 60 * 60 * 1000));

            const result = await db('otps')
                .where('created_at', '<', thirtyDaysAgo)
                .del();

            if (result > 0) {
                console.log(`Deleted ${result} old OTP records`);
            }

            return result;
        } catch (error) {
            console.error('Delete old OTPs error:', error);
            return 0;
        }
    }

    /**
     * Start automatic cleanup interval
     */
    startCleanupInterval() {
        // Cleanup expired OTPs every 30 minutes
        setInterval(async () => {
            await this.cleanupExpiredOTPs();
        }, config.otp.cleanupInterval);

        // Delete old OTPs daily
        setInterval(async () => {
            await this.deleteOldOTPs();
        }, 24 * 60 * 60 * 1000);

        console.log('OTP cleanup intervals started');
    }

    /**
     * Get OTP statistics for a phone number
     * @param {string} phone - Phone number
     * @param {string} purpose - OTP purpose
     * @returns {Promise<object>} OTP statistics
     */
    async getOTPStats(phone, purpose = null) {
        try {
            const normalizedPhone = normalizePhone(phone);
            let query = db('otps').where('phone', normalizedPhone);

            if (purpose) {
                query = query.where('purpose', purpose);
            }

            const stats = await query
                .select(
                    db.raw('COUNT(*) as total'),
                    db.raw('COUNT(CASE WHEN status = "verified" THEN 1 END) as verified'),
                    db.raw('COUNT(CASE WHEN status = "failed" THEN 1 END) as failed'),
                    db.raw('COUNT(CASE WHEN status = "expired" THEN 1 END) as expired'),
                    db.raw('COUNT(CASE WHEN status = "pending" THEN 1 END) as pending')
                )
                .first();

            return {
                total: parseInt(stats.total),
                verified: parseInt(stats.verified),
                failed: parseInt(stats.failed),
                expired: parseInt(stats.expired),
                pending: parseInt(stats.pending)
            };
        } catch (error) {
            console.error('Get OTP stats error:', error);
            return {
                total: 0,
                verified: 0,
                failed: 0,
                expired: 0,
                pending: 0
            };
        }
    }

    /**
     * Mask phone number for display
     * @param {string} phone - Phone number
     * @returns {string} Masked phone number
     */
    maskPhone(phone) {
        if (phone.length <= 7) return phone;
        return phone.substring(0, 4) + '***' + phone.substring(phone.length - 3);
    }
}

// Export singleton instance
module.exports = new OTPService();