import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { JwtService } from '@nestjs/jwt';
const request = require('supertest');

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  await app.init();
  
  const jwt = app.get(JwtService);
  
  try {
    const token = jwt.sign({
      sub: 1,
      type: 'ADMIN',
      role: 'SUPER_ADMIN'
    });
    
    const response = await request(app.getHttpServer())
      .get('/competitions/admin/certificate-requests?page=1&limit=15')
      .set('Authorization', `Bearer ${token}`);
      
    console.log('HTTP STATUS:', response.status);
    console.log('HTTP BODY ITEMS COUNT:', response.body?.items?.length);
  } catch (err: any) {
    console.error('API Error:', err.message);
  } finally {
    await app.close();
  }
}
bootstrap();
