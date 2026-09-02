import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { CompetitionsService } from './src/modules/competitions/application/services/competitions.service';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const service = app.get(CompetitionsService);
  const sequelize = app.get('SEQUELIZE');
  
  try {
    const [regs] = await sequelize.query(`
      SELECT id, "studentId", "competitionId", "franchiseId" 
      FROM student_competition_registrations 
      WHERE "paymentStatus" = 'COMPLETED' 
      LIMIT 1 OFFSET 3;
    `);
    
    if (regs.length > 0) {
      const reg = regs[0];
      console.log('Testing with registration:', reg);
      const pureUuid = reg.franchiseId.replace('FR-REG-TA-001-', '');
      console.log('Using pure UUID for franchiseId:', pureUuid);
      
      const result = await service.submitCertificateRequest(
        reg.studentId,
        reg.competitionId,
        pureUuid,
        1
      );
      console.log('Success!', result.id);
    } else {
      console.log('No registration found');
    }
  } catch (err: any) {
    console.error('API Error:', err.message);
  } finally {
    await app.close();
  }
}
bootstrap();
