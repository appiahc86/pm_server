const db = require("../config/db");

const User = async () => {
    if (!await db.schema.hasTable('users')){

        await db.schema.createTable('users', table => {
            table.bigIncrements('id').unsigned().primary();
            table.string('name', 150);
            table.string('phone').unique().notNullable(); // Primary identifier
            table.string('card_number').unique().notNullable();
            table.string('pin_hash').notNullable(); //Pin to authorize transaction
            table.decimal('balance', 15, 2).defaultTo(0.00);
            table.enum('status', ['pending', 'active', 'inactive', 'suspended']).defaultTo('pending');
            table.enu('user_type', ['user', 'student']).defaultTo('user')
            table.boolean('phone_verified').defaultTo(false);
            table.enum('gender', ['male', 'female']).defaultTo('male');
            table.timestamps(true, true);


            // Security fields
            table.integer('failed_login_attempts').defaultTo(0);
            // Separate from failed_login_attempts so a wrong transaction PIN
            // during a transfer doesn't feed into (and trip) the login lockout.
            table.integer('pin_failed_attempts').defaultTo(0);
            table.datetime('locked_until').nullable();
            table.datetime('last_login_at').nullable();

            // Extended data from field agents
            table.bigInteger('institution_id').unsigned().nullable().defaultTo(null);
            table.string('photo_url').nullable().defaultTo(null);
            table.string('level', 50);
            table.date('year_of_completion').nullable().defaultTo(null); // Used as card expiry

            //Indices
            table.index('card_number');
            table.index('phone');
            table.index('name');
            table.index('institution_id');
            table.index('user_type');
            table.index('status');
            table.index('year_of_completion');

            table.engine('InnoDB');


            table.foreign('institution_id').references('id').inTable('institutions').onDelete('SET NULL');
        });


    } else if (!await db.schema.hasColumn('users', 'pin_failed_attempts')) {
        await db.schema.alterTable('users', table => {
            table.integer('pin_failed_attempts').defaultTo(0);
        });
    }

}

module.exports = User;