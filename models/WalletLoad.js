const db = require("../config/db");

const WalletLoad = async () => {
    if (!await db.schema.hasTable('wallet_loads')){

        await db.schema.createTable('wallet_loads', table => {
            table.bigIncrements('id').unsigned().primary();
            table.bigInteger('user_id').unsigned().nullable();
            table.bigInteger('merchant_id').unsigned().nullable();
            table.string('payment_reference').unique();
            table.decimal('amount', 15, 2).notNullable();
            table.enum('method', ['payment_api', 'merchant_cash_in', 'mobile_money']).defaultTo('payment_api');
            table.enum('status', ['pending', 'completed', 'failed']).defaultTo('pending');
            table.json('payment_data').nullable(); // Store API response data
            table.timestamps(true, true);

            // Foreign keys
            table.foreign('user_id').references('users.id').onDelete('CASCADE');
            table.foreign('merchant_id').references('merchants.id').onDelete('SET NULL');

            // Indexes
            table.index('user_id');
            table.index('merchant_id');
            table.index('payment_reference');
            table.index('created_at')
            table.index('status');

            table.engine('InnoDB');

        });

    }

}

module.exports = WalletLoad;