import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { Sequelize } from '@sequelize/core';
import { AppModule } from '@/app.module';
import { RazorpayGateway } from '@billing/infrastructure/gateways/razorpay.gateway';
import { RedisService } from '@infra/cache/redis.service';
import { MailService } from '@infra/mail/mail.service';
import { NotificationStreamService } from '@communications/application/services/notification-stream.service';

/** Response body from API (unwraps `{ success, data }` envelope). */
export function unwrap(body: any): any {
  if (body && body.success === true && 'data' in body) {
    return body.data;
  }
  return body;
}

let rzOrderSeq = 0;

export async function createE2eApp(): Promise<INestApplication> {
  rzOrderSeq = 0;
  const razorpayMock = {
    createOrder: jest.fn().mockImplementation(async () => ({
      id: `rzp_order_e2e_${++rzOrderSeq}_${Date.now()}`,
    })),
    fetchPayment: jest.fn().mockResolvedValue({ status: 'captured' }),
    verifySignature: jest.fn().mockReturnValue(true),
    getKeyId: jest.fn().mockReturnValue('rzp_test_e2e_key'),
    refundPayment: jest.fn().mockImplementation(async (paymentId: string, amount: number) => ({
      id: `rfnd_e2e_${paymentId}`,
      status: 'processed',
      amount,
    })),
  };

  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(RazorpayGateway)
    .useValue(razorpayMock)
    .overrideProvider(RedisService)
    .useValue({
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
    })
    .overrideProvider(MailService)
    .useValue({
      sendMail: jest.fn().mockResolvedValue(undefined),
    })
    .overrideProvider(NotificationStreamService)
    .useValue({
      emitToUser: jest.fn(),
    })
    .compile();

  const app = moduleFixture.createNestApplication();
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );
  await app.init();

  const sequelize = app.get<Sequelize>('SEQUELIZE');
  await sequelize.sync({ force: true });

  return app;
}
