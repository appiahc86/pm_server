const db = require("../config/db");

const FaceVerification = async () => {
    if (!await db.schema.hasTable('face_verifications')){

        await db.schema.createTable('face_verifications', table => {
            table.bigIncrements('id').unsigned().primary();
            table.bigInteger('user_id').unsigned().notNullable();
            table.bigInteger('registered_by').unsigned().notNullable(); // field agent id

            // Face data storage
            table.string('facial_id').unique().notNullable();

            table.enum('status', ['active', 'inactive', 'expired']).defaultTo('active');

            // Usage tracking
            table.integer('verification_count').defaultTo(0);
            table.datetime('expires_at').nullable(); // Optional expiry (e.g., when student graduates)

            table.timestamps(true, true);

            // Indexes
            table.index('user_id');
            table.index('registered_by');
            table.index('status');
            table.index('created_at');
            table.index('expires_at');
            table.index('facial_id');

            // Foreign keys
            table.foreign('user_id')
                .references('id')
                .inTable('users')
                .onDelete('CASCADE');

            table.foreign('registered_by')
                .references('id')
                .inTable('field_agents')
                .onDelete('SET NULL');

            // Unique constraint: one active face verification per user
            table.unique(['user_id', 'status'], {
                predicate: db.whereRaw("status = 'active'")
            });

            table.engine('InnoDB');

        });

    }

}


module.exports = FaceVerification;