const db = require("../config/db");

const Transaction = async () => {
    if (!await db.schema.hasTable('transactions')){

        await db.schema.createTable('transactions', table => {
            table.bigIncrements('id').unsigned().primary();
            table.string('transaction_id').unique().notNullable();
            table.enum('type', [
                'user_transfer',
                'wallet_to_card',
                'card_to_wallet',
                'wallet_load',
                'card_to_card'
            ]).notNullable();

            // Parties involved
            table.bigInteger('sender_user_id').unsigned().nullable();
            table.bigInteger('recipient_user_id').unsigned().nullable();
            table.bigInteger('merchant_id').unsigned().nullable();

            table.decimal('amount', 15, 2).notNullable();
            table.decimal('fee', 15, 2).defaultTo(0.00);
            table.decimal('total_amount', 15, 2).notNullable(); // amount + fee

            table.enum('status', ['pending', 'completed', 'failed', 'cancelled']).defaultTo('pending');
            table.text('description');
            table.text('failure_reason').nullable();

            // Balance snapshots
            table.decimal('sender_balance_before', 15, 2).nullable();
            table.decimal('sender_balance_after', 15, 2).nullable();
            table.decimal('recipient_balance_before', 15, 2).nullable();
            table.decimal('recipient_balance_after', 15, 2).nullable();

            table.timestamps(true, true);

            // Foreign keys
            table.foreign('sender_user_id').references('users.id').onDelete('SET NULL');
            table.foreign('recipient_user_id').references('users.id').onDelete('SET NULL');
            table.foreign('merchant_id').references('merchants.id').onDelete('SET NULL');

            // Indexes
            table.index('transaction_id');
            table.index('sender_user_id');
            table.index('recipient_user_id');
            table.index('merchant_id');
            table.index('type');
            table.index('status');
            table.index('created_at');

            table.engine('InnoDB');

        });

    }

}

module.exports = Transaction;