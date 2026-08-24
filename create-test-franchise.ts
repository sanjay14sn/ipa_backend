import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import {
  seedFranchisee,
  seedFranchise,
  seedProgram,
  seedPayroll,
} from './test/helpers/seed.helper';
import { FranchiseStatus } from '@shared/enums/domain.enums';
import { Franchisee } from '@partner-identity/infrastructure/persistence/franchisee.model';
import { Franchise } from '@franchise-network/infrastructure/persistence/franchise.model';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const suffix = Date.now().toString().slice(-6);
    const email = `hidden-fr${suffix}@test.local`;
    const passwordPlain = 'HiddenFr123!';

    console.log('Creating hidden test franchisee...');
    const franchisee = await seedFranchisee(suffix, passwordPlain);
    await Franchisee.update(
      {
        email,
        credentialsIssuedAt: new Date(),
        mustChangePassword: false,
      } as any,
      { where: { id: franchisee.id } as any },
    );

    console.log('Creating franchise (hidden from admin list)...');
    const franchise = await seedFranchise({
      franchiseeId: franchisee.id,
      status: FranchiseStatus.Approved as any,
    });
    await Franchise.update(
      { hiddenFromAdminList: true } as any,
      { where: { id: franchise.id } as any },
    );

    console.log('Creating program...');
    const program = await seedProgram(`Hidden Test Program ${suffix}`);

    console.log('Creating active agreement...');
    await seedPayroll({
      franchiseId: franchise.id,
      franchiseeId: franchisee.id,
      programId: program.id,
    });

    console.log('\n=== HIDDEN TEST FRANCHISE CREDENTIALS ===');
    console.log(`Email:    ${email}`);
    console.log(`Password: ${passwordPlain}`);
    console.log(`Franchise ID: ${franchise.id}`);
    console.log('Login URL: http://localhost:3000/franchisee/login');
    console.log('(Hidden from super-admin franchise list)');
    console.log('==========================================\n');
  } catch (err) {
    console.error('Error seeding hidden test franchise:', err);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

bootstrap();
