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

const CertificateRequest = sequelize.define('CertificateRequest', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  studentId: { type: DataTypes.INTEGER, allowNull: false },
  competitionId: { type: DataTypes.INTEGER, allowNull: false },
  franchiseId: { type: DataTypes.STRING, allowNull: false },
  registrationId: { type: DataTypes.INTEGER, allowNull: false },
  status: { type: DataTypes.STRING, defaultValue: 'PENDING' },
  createdBy: { type: DataTypes.INTEGER, allowNull: false },
}, { tableName: 'certificate_requests', timestamps: true });

async function run() {
  try {
    await sequelize.authenticate();
    
    // Simulate what the query does
    const [results] = await sequelize.query(`
      SELECT "CertificateRequest"."id", "CertificateRequest"."status", 
      "student"."id" AS "student.id", "franchise"."id" AS "franchise.id"
      FROM "certificate_requests" AS "CertificateRequest"
      LEFT OUTER JOIN "students" AS "student" ON "CertificateRequest"."studentId" = "student"."id"
      LEFT OUTER JOIN "franchise" AS "franchise" ON "CertificateRequest"."franchiseId" = "franchise"."id"
      LEFT OUTER JOIN "competitions" AS "competition" ON "CertificateRequest"."competitionId" = "competition"."id"
      LEFT OUTER JOIN "student_competition_registrations" AS "registration" ON "CertificateRequest"."registrationId" = "registration"."id"
      ORDER BY "CertificateRequest"."createdAt" DESC LIMIT 20 OFFSET 0;
    `);
    
    console.log("List result:", results);

  } catch (err) {
    console.error('Sequelize Error:', err.message);
  } finally {
    await sequelize.close();
  }
}
run();
