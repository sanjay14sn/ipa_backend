import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { JwtService } from '@nestjs/jwt';
const request = require('supertest');

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  await app.init();
  
  const jwt = app.get(JwtService);
  const sequelize = app.get('SEQUELIZE');
  
  try {
    const [regs] = await sequelize.query(`
      SELECT id, "studentId", "competitionId", "franchiseId" 
      FROM student_competition_registrations 
      WHERE "paymentStatus" = 'COMPLETED' 
      LIMIT 1 OFFSET 4;
    `);
    
    if (regs.length > 0) {
      const reg = regs[0];
      const pureUuid = reg.franchiseId.replace('FR-REG-TA-001-', '');
      
      const token = jwt.sign({
        sub: 1,
        franchiseId: pureUuid,
        type: 'FRANCHISEE',
      });
      
      const response = await request(app.getHttpServer())
        .post('/competitions/franchise/certificate-requests')
        .set('Authorization', `Bearer ${token}`)
        .send({
          studentId: String(reg.studentId),
          competitionId: String(reg.competitionId),
        });
        
      console.log('HTTP STATUS:', response.status);
      console.log('HTTP BODY:', response.body);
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
