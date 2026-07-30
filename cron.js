const axios = require('axios');
const db = require('./config/db');
const config = require('./config/config');
const logger = require('./winston');

/**
 * Poll Paystack for pending Wallet Loads and update their status
 */
async function pollPendingLoads() {
    try {

        // Get all pending Loads from the last 24 hours
        const pendingLoads = await db('wallet_loads')
            .where('status', 'pending')
            .where('created_at', '>=', db.raw('DATE_SUB(NOW(), INTERVAL 24 HOUR)'))
            .select('payment_reference');



        // Verify each pending loads with Paystack
        for (const load of pendingLoads) {
            try {
                const referenceToCheck = load.payment_reference || "";

                // Verify with Paystack API
                const paystackResponse = await axios.get(
                    `https://api.paystack.co/transaction/verify/${referenceToCheck}`,
                    {
                        headers: {
                            Authorization: `Bearer ${config.PAYSTACK_SECRET_KEY}`
                        }
                    }
                );

                const { status, data } = paystackResponse.data;

                if (status && data) {
                    const currentStatus = data.status; // success, failed, abandoned, etc.

                    // Only update if status has changed to success
                    if (currentStatus === 'success') {

                        //Update Transactions table
                        await db('transactions')
                            .where({ id: data.metadata.transaction_id })
                            .update({
                                status: 'completed',
                                updated_at: db.fn.now()
                            });
                        //Update wallet_loads table
                        await db('wallet_loads')
                            .where({ id: data.metadata.wallet_loads_id })
                            .update({status: 'completed', updated_at: db.fn.now() });

                    }
                }

                // Add a small delay to avoid hitting rate limits
                await new Promise(resolve => setTimeout(resolve, 500));

            } catch (error) {
                // Log individual donation verification errors but continue with others
                logger.error(`Error verifying wallet load  ${load.payment_reference}:`, {
                    error: error.response?.data || error.message,
                });
            }
        }



    } catch (error) {
        logger.error('Error in Paystack polling service:', {
            error: error.message,
            stack: error.stack
        });
        throw error;
    }
}

module.exports = {
    pollPendingLoads
};