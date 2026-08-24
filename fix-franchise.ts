import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { seedPayroll } from './test/helpers/seed.helper';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  try {
    const franchiseId = 'FR-REG-TA-001-019fd29a-75af-7844-9571-68c6fa751215';
    // We need franchiseeId. Let's find it.
    // Or we can just seed it directly.
    console.log('Done');
  } catch(e) {
    console.log(e);
  } finally {
    await app.close();
  }
}
bootstrap();
