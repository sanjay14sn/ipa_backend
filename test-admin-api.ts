import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { CompetitionsService } from './src/modules/competitions/application/services/competitions.service';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const service = app.get(CompetitionsService);
  
  try {
    const result = await service.listAdminCertificateRequests(1, 20);
    const json = JSON.stringify(result);
    console.log('JSON Length:', json.length);
  } catch (err) {
    console.error('API Error:');
    console.error(err);
  } finally {
    await app.close();
  }
}
bootstrap();
