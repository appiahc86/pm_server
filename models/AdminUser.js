const db = require("../config/db");

const AdminUser = async () => {
    if (!await db.schema.hasTable('admin_users')){

        await db.schema.createTable('admin_users', table => {
            table.bigIncrements('id').unsigned().primary();
            table.string('name', 100).notNullable();
            table.string('phone', 20).unique().notNullable();
            table.string('password_hash').notNullable();
            table.enum('role', ['super_admin', 'admin', 'operator']).defaultTo('admin');
            table.enum('status', ['active', 'inactive']).defaultTo('active');
            table.boolean('phone_verified').defaultTo(true); // Admins are verified by default

            // Security fields
            table.integer('failed_login_attempts').defaultTo(0);
            table.datetime('locked_until').nullable();
            table.datetime('last_login_at').nullable();

            table.timestamps(true, true);

            table.index('phone');
            table.index('role');
            table.engine('InnoDB');
        });

    }



}

module.exports = AdminUser;
