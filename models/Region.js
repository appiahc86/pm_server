const db = require("../config/db");

const Region = async () => {
    if (!await db.schema.hasTable('regions')){

        await db.schema.createTable('regions', table => {
            table.bigIncrements('id').unsigned().primary();
            table.string('name').notNullable();
            table.engine('InnoDB');
        });

    }

}

module.exports = Region;