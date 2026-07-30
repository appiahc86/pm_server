const db = require("../config/db");

const FieldAgent = async () => {
    if (!await db.schema.hasTable('field_agents')){

        await db.schema.createTable('field_agents', table => {
            table.bigIncrements('id').unsigned().primary();
            table.string('name', 150).notNullable();
            table.string('phone').unique().notNullable();
            table.string('password_hash').notNullable().defaultTo('$2a$10$N9sVJn6Nwxtm.PUmbRXLzOFNZfRAjTjNK3EfFu2qRjpnNHQrCbd6i');
            table.string('agent_code').unique().notNullable(); // Unique identifier
            table.enum('status', ['active', 'inactive', 'suspended','pending']).defaultTo('active');
            table.bigInteger('institution_id').unsigned().notNullable();
            table.boolean('phone_verified').defaultTo(true);
            table.timestamp('phone_verified_at').nullable();

            // Permissions and limits
            table.boolean('can_register_students').defaultTo(true);
            table.integer('daily_registration_limit').defaultTo(500);
            table.integer('registrations_today').defaultTo(0);
            table.date('last_registration_date').nullable();

            // Tracking
            table.integer('total_registrations').defaultTo(0);
            table.datetime('last_login_at').nullable();
            table.string('last_login_ip', 45).nullable();

            // Security
            table.integer('failed_login_attempts').defaultTo(0);
            table.datetime('locked_until').nullable();

            table.timestamps(true, true);

            // Indexes
            table.index('name');
            table.index('phone');
            table.index('agent_id');
            table.index('status');
            table.index('institution_id');

            // Foreign key
            table.foreign('institution_id')
                .references('id')
                .inTable('institutions')
                .onDelete('RESTRICT');


            table.engine('InnoDB');

        });

    }

}


module.exports = FieldAgent;