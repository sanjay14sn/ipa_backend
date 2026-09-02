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
    const [regs] = await sequelize.query(`SELECT id, "studentId", "competitionId", "franchiseId" FROM student_competition_registrations WHERE "paymentStatus" = 'COMPLETED' LIMIT 1;`);
    
    if (regs.length > 0) {
      const reg = regs[0];
      console.log('Testing with registration:', reg);
      
      // manually insert into certificate_requests like sequelize would
      try {
        await sequelize.query(`
          INSERT INTO certificate_requests ("studentId", "competitionId", "franchiseId", "registrationId", "status", "createdBy", "createdAt", "updatedAt")
          VALUES (${reg.studentId}, ${reg.competitionId}, '${reg.franchiseId}', ${reg.id}, 'PENDING', 1, NOW(), NOW())
        `);
        console.log('Success inserted certificate_request!');
      } catch (e) {
        console.error('Insert error:', e.message);
        console.error('Detail:', e.cause?.detail || e.detail);
        console.error('Constraint:', e.cause?.constraint || e.constraint);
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
