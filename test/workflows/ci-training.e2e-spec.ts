import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { createE2eApp, unwrap } from '../helpers/app.helper';
import { adminCookie, franchiseeCookie } from '../helpers/auth.helper';
import {
  seedAdmin,
  seedFranchise,
  seedFranchisee,
  seedProgram,
  seedTrainingLevels,
} from '../helpers/seed.helper';
import { FranchiseStatus } from '@shared/enums/domain.enums';
import { PaymentType } from '@shared/enums/domain.enums';
import { CITraining } from '../../src/contexts/course-instructor/infrastructure/persistence/ci-training.model';
import { CITrainingFee } from '../../src/contexts/course-instructor/infrastructure/persistence/ci-training-fee.model';
import { CourseInstructor } from '../../src/contexts/course-instructor/infrastructure/persistence/course-instructor.model';
import { CiStatus } from '@shared/enums/domain.enums';
import { Op } from '@sequelize/core';

describe('CI training workflow (e2e)', () => {
  let app: INestApplication | undefined;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('apply â†’ approve â†’ schedule â†’ pay â†’ fee rows â†’ complete â†’ Active', async () => {
    if (!app) throw new Error('App failed to bootstrap (check PostgreSQL / DB_NAME)');
    const admin = await seedAdmin({ name: 'ci-admin' });
    const fe = await seedFranchisee('ci1');
    const franchiseId = 'FR-E2E-CI-001';
    await seedFranchise({
      id: franchiseId,
      franchiseeId: fe.id,
      status: FranchiseStatus.Approved,
    });
    const program = await seedProgram('CI Program');
    await seedTrainingLevels(program.id, 2);

    const fCookie = franchiseeCookie(app, fe.id, franchiseId);
    const aCookie = adminCookie(app, admin.id);

    const applyRes = await request(app.getHttpServer())
      .post('/course-instructor')
      .set('Cookie', fCookie)
      .send({
        name: 'Instructor One',
        dob: '1985-03-15',
        programId: program.id,
        phone: '5550100',
        email: 'ci@test.local',
      })
      .expect(200);
    const ciRow = unwrap(applyRes.body);
    expect(ciRow.status).toBe(CiStatus.Pending);

    await request(app.getHttpServer())
      .patch(`/admin/course-instructor/${ciRow.id}/approve`)
      .set('Cookie', aCookie)
      .expect(200);

    const afterApprove = await CourseInstructor.findByPk(ciRow.id);
    expect(afterApprove!.status).toBe(CiStatus.Approved);

    await request(app.getHttpServer())
      .post(`/admin/course-instructor/${ciRow.id}/schedule-training`)
      .set('Cookie', aCookie)
      .expect(200);

    const afterSched = await CourseInstructor.findByPk(ciRow.id);
    expect(afterSched!.status).toBe(CiStatus.Payment);

    const trainings = await CITraining.findAll({
      where: { instructorId: ciRow.id } as any,
      order: [['displayOrder', 'ASC']],
    } as any);
    expect(trainings.length).toBe(2);
    const t1 = trainings[0];
    const t2 = trainings[1];

    const initRes = await request(app.getHttpServer())
      .post('/billing/payment/initiate')
      .set('Cookie', fCookie)
      .send({
        type: PaymentType.CI_TRAINING_FEE,
        amount: Number(t1.amount) + Number(t2.amount),
        franchiseId,
        acquirerData: { ciTrainingIds: [t1.id, t2.id] },
      })
      .expect(200);
    const init = unwrap(initRes.body);

    await request(app.getHttpServer())
      .post('/billing/payment/verify')
      .set('Cookie', fCookie)
      .send({
        razorpayOrderId: init.razorpayOrderId,
        razorpayPaymentId: 'pay_ci_1',
        signature: 'sig',
      })
      .expect(200);

    const fees = await CITrainingFee.count({
      where: { ciTrainingId: { [Op.in]: [t1.id, t2.id] } } as any,
    } as any);
    expect(fees).toBe(2);

    const t1After = await CITraining.findByPk(t1.id);
    expect(t1After!.paid).toBe(true);

    const instAfterPay = await CourseInstructor.findByPk(ciRow.id);
    expect(instAfterPay!.status).toBe(CiStatus.Training);

    await request(app.getHttpServer())
      .patch(`/admin/course-instructor/training/${t1.id}/complete`)
      .set('Cookie', aCookie)
      .send({ marks: 75 })
      .expect(200);

    const t2AfterFirst = await CITraining.findByPk(t2.id);
    expect(t2AfterFirst!.isActive).toBe(true);

    await request(app.getHttpServer())
      .patch(`/admin/course-instructor/training/${t2.id}/complete`)
      .set('Cookie', aCookie)
      .send({ marks: 80 })
      .expect(200);

    // Training completion no longer flips the CI status to Active — operational
    // standing (valid/expired/void) derives from the CI agreement now. The
    // review status remains Approved after admin approval.
    const final = await CourseInstructor.findByPk(ciRow.id);
    expect(final!.status).toBe(CiStatus.Approved);
  });
});
