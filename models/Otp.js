const db = require("../config/db");

const Otp = async () => {
    if (!await db.schema.hasTable('otps')){

        await db.schema.createTable('otps', table => {
            table.bigIncrements('id').primary();
            table.string('phone', 20).notNullable();
            table.string('otp_code', 10).notNullable();
            table.enum('purpose', ['registration', 'login', 'password_reset', 'transaction', 'phone_change']).notNullable();
            table.enum('status', ['pending', 'verified', 'expired', 'failed']).defaultTo('pending');
            table.integer('attempts').defaultTo(0);
            table.datetime('expires_at').notNullable();
            table.datetime('verified_at').nullable();
            table.string('user_agent').nullable();
            table.string('ip_address', 45).nullable();
            table.timestamps(true, true);

            // Indexes
            table.index('phone');
            table.index('otp_code');
            table.index('purpose');
            table.index('status');
            table.index('expires_at');
            table.index(['phone', 'purpose', 'status']);

            table.engine('InnoDB');
        });
    }



}

module.exports = Otp;