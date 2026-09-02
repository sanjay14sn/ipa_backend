import { NestFactory } from "@nestjs/core";
import { AppModule } from "./src/app.module";
import { Sequelize } from "@sequelize/core";

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  try {
    const sequelize = app.get(Sequelize);
    const [results] = await sequelize.query(`
      SELECT conname, pg_get_constraintdef(c.oid)
      FROM pg_constraint c
      JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE conrelid = 'certificate_requests'::regclass;
    `);
    console.log("=== CONSTRAINTS ON certificate_requests ===");
    console.log(JSON.stringify(results, null, 2));
    console.log("==========================================");
  } catch (err) {
    console.error("Error:", err);
  } finally {
    await app.close();
  }
}
bootstrap();
