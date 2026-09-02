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
    const compId = 15; // Independence Day Championship 2026

    // 1. Approve competition for all franchises
    await sequelize.query(`
      INSERT INTO franchise_competitions ("franchiseId", "competitionId", "isApproved", "franchiseClosingDate", "markupFee", "markupBreakdown", "createdAt", "updatedAt", "createdBy")
      SELECT id, ${compId}, true, '2026-12-31', 0, '[]', NOW(), NOW(), 1 FROM franchise
      ON CONFLICT DO NOTHING;
    `);

    // 2. Register all students for this competition
    await sequelize.query(`
      INSERT INTO student_competition_registrations ("studentId", "franchiseId", "competitionId", "paymentStatus", "typeSelected", "createdAt", "updatedAt", "registrationDate", "totalFeePaid", "createdBy")
      SELECT id, "franchiseId", ${compId}, 'COMPLETED', 'BOTH', NOW(), NOW(), NOW(), 100, 1 FROM students
      ON CONFLICT DO NOTHING;
    `);

    console.log("Successfully fed data for competition and registrations");
  } catch (err) {
    console.error(err);
  } finally {
    await sequelize.close();
  }
}
run();
