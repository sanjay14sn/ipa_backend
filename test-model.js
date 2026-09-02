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
    const [regs] = await sequelize.query(`SELECT id, "studentId", "competitionId", "franchiseId" FROM student_competition_registrations WHERE "paymentStatus" = 'COMPLETED' LIMIT 1 OFFSET 1;`);
    
    if (regs.length > 0) {
      const reg = regs[0];
      console.log('Testing with registration:', reg);
      
      try {
        await CertificateRequest.create({
          studentId: reg.studentId,
          competitionId: reg.competitionId,
          franchiseId: reg.franchiseId,
          registrationId: reg.id,
          status: "PENDING",
          createdBy: 1,
        });
        console.log('Success inserted certificate_request via Model!');
      } catch (e) {
        console.error('Insert error:', e.message);
        console.error('Stack:', e.stack);
      }
    } else {
      console.log('No registration found.');
    }
  } catch (err) {
    console.error(err);
  } finally {
    await sequelize.close();
  }
}
run();
