const db = require("../config/db");

const SmsLog = async () => {
    if (!await db.schema.hasTable('sms_logs')){

        await db.schema.createTable('sms_logs', table => {
            table.bigIncrements('id').unsigned().primary();
            table.string('phone', 20).notNullable();
            table.text('message').notNullable();
            table.enum('status', ['sent', 'failed', 'pending']).notNullable();
            table.string('message_id', 100).nullable(); // SMS provider message ID
            table.json('response').nullable(); // SMS provider response
            table.text('error_message').nullable();
            table.datetime('sent_at').nullable();
            table.decimal('cost', 8, 4).nullable(); // SMS cost if available
            table.string('sender_id', 20).nullable();
            table.timestamps(true, true);
            table.engine('InnoDB');

            // Indexes
            table.index('phone');
            table.index('status');
            table.index('sent_at');
            table.index('created_at');

        });

    }

}

module.exports = SmsLog;