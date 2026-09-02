import { NestFactory } from "@nestjs/core";
import { AppModule } from "./src/app.module";
import { Franchisee } from "./src/modules/partner-identity/infrastructure/persistence/franchisee.model";
import * as bcrypt from "bcrypt";

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  try {
    const email = "vengaivasalipa08april26@gmail.com";
    const user = await Franchisee.findOne({ where: { email } });
    if (!user) {
      console.log(`Franchisee not found: ${email}`);
      return;
    }
    const hash = await bcrypt.hash("Franchisee123!", 10);
    await user.update({ password: hash, mustChangePassword: false });
    console.log(`Successfully reset password for franchisee ${email} to Franchisee123!`);
  } catch (err) {
    console.error("Error:", err);
  } finally {
    await app.close();
  }
}
bootstrap();
