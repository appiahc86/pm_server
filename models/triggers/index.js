const db = require("../../config/db");

/**
 * Creates a trigger that updates merchant or user balance when a transaction is completed
 *
 * When a transaction:
 * - status is updated to 'completed'
 * - type = 'wallet_load'
 * - has merchant_id: adds amount to merchants.balance
 * - has recipient_user_id: adds amount to users.balance
 */
const createBalanceUpdateTrigger = async () => {
    try {
        // Drop trigger if it exists
        await db.raw('DROP TRIGGER IF EXISTS update_balance_on_transaction_complete');

        // Create the trigger
        await db.raw(`
            CREATE TRIGGER update_balance_on_transaction_complete
            AFTER UPDATE ON transactions
            FOR EACH ROW
            BEGIN
                -- Only proceed if status changed to 'completed' and type is 'wallet_load'
                IF NEW.status = 'completed'
                   AND OLD.status = 'pending'
                   AND NEW.type = 'wallet_load' THEN

                    -- Update merchant balance if merchant_id exists
                    IF NEW.merchant_id IS NOT NULL THEN
                        UPDATE merchants
                        SET balance = balance + NEW.amount,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE id = NEW.merchant_id;
                    END IF;

                    -- Update user balance if recipient_user_id exists
                    IF NEW.recipient_user_id IS NOT NULL THEN
                        UPDATE users
                        SET balance = balance + NEW.amount,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE id = NEW.recipient_user_id;
                    END IF;

                END IF;
            END
        `);

        console.log('Balance update trigger created successfully');
        return true;
    } catch (error) {
        console.error('Error creating balance update trigger:', error.message);
        throw error;
    }
};

module.exports = {
    createBalanceUpdateTrigger
};