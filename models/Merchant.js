const db = require("../config/db");

const Merchant = async () => {
    if (!await db.schema.hasTable('merchants')){

        await db.schema.createTable('merchants', table => {
            table.bigIncrements('id').unsigned().primary();
            table.string('name', 100).notNullable();
            table.string('phone', 20).unique().notNullable();
            table.string('password_hash').notNullable().defaultTo('$2a$10$N9sVJn6Nwxtm.PUmbRXLzOFNZfRAjTjNK3EfFu2qRjpnNHQrCbd6i');
            table.string('merchant_code', 20).unique().notNullable();
            table.decimal('balance', 15, 2).defaultTo(0.00);
            table.decimal('total_transactions', 15, 2).defaultTo(0.00);
            table.enum('status', ['pending', 'active', 'inactive', 'suspended']).defaultTo('pending');
            table.boolean('phone_verified').defaultTo(true);
            table.timestamp('phone_verified_at').nullable();
            table.bigInteger('institutionId').unsigned();

            // Security fields
            table.integer('failed_login_attempts').defaultTo(0);
            table.timestamp('locked_until').nullable();
            table.timestamp('last_login_at').nullable();

            table.timestamps(true, true);

            // Indexes
            table.index('name');
            table.index('merchant_code');
            table.index('phone');
            table.index('status');
            table.engine('InnoDB');

            table.foreign('institutionId').references('id').inTable('institutions').onDelete('RESTRICT');
        });


    }



}

module.exports = Merchant;