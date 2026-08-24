import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { CompetitionsService } from './src/modules/competitions/application/services/competitions.service';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const competitionsService = app.get(CompetitionsService);
  
  console.log('Running autoCloseCompetitions manually...');
  await competitionsService.autoCloseCompetitions();
  console.log('Done.');
  
  await app.close();
}
bootstrap();
