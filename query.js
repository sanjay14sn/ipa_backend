const { Sequelize, DataTypes } = require("@sequelize/core");
const { PostgresDialect } = require("@sequelize/postgres");

const sequelize = new Sequelize({
  dialect: PostgresDialect,
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: {
    require: true,
    rejectUnauthorized: false
  }
});

async function run() {
  try {
    await sequelize.authenticate();
    const [franchises] = await sequelize.query(`SELECT id, code, name FROM franchise LIMIT 5;`);
    console.log("Franchises:", franchises);

    const [competitions] = await sequelize.query(`SELECT id, title FROM competitions LIMIT 5;`);
    console.log("Competitions:", competitions);

    const [students] = await sequelize.query(`SELECT id, "franchiseId", name FROM students LIMIT 5;`);
    console.log("Students:", students);
  } catch (err) {
    console.error(err);
  } finally {
    await sequelize.close();
  }
}
run();
