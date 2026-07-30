const db = require("../config/db");

const Institution = async () => {
    if (!await db.schema.hasTable('institutions')){

        await db.schema.createTable('institutions', table => {
            table.bigIncrements('id').unsigned().primary();
            table.string('name', 40).notNullable();
            table.bigInteger('regionId').unsigned();
            table.engine('InnoDB');


            table.foreign('regionId').references('id').inTable('regions').onDelete('RESTRICT');

        });
    }



}

module.exports = Institution;