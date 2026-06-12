import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { createE2eApp, unwrap } from '../helpers/app.helper';
import { adminCookie, ciCookie, franchiseeCookie } from '../helpers/auth.helper';
import {
  seedAdmin,
  seedFranchise,
  seedFranchisee,
  seedProgram,
  seedTrainingLevels,
} from '../helpers/seed.helper';
import { FranchiseStatus } from '@shared/enums/domain.enums';
import { AgreementStatus, AgreementType } from '@shared/enums/domain.enums';
import { CITraining } from '../../src/modules/ci-training/infrastructure/persistence/ci-training.model';
import { CITrainingReceivable } from '../../src/modules/ci-training/infrastructure/persistence/ci-training-installment.model';
import { CourseInstructor } from '../../src/modules/course-instructor/infrastructure/persistence/course-instructor.model';
import { Agreement } from '../../src/modules/contracting/infrastructure/persistence/agreement.model';
import { CiStatus } from '@shared/enums/domain.enums';

describe('CI training workflow (e2e)', () => {
  let app: INestApplication | undefined;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('apply → approve → create receivable plan → pay receivable → assert paid', async () => {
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
    const trainingLevels = await seedTrainingLevels(program.id, 2);
    expect(trainingLevels.length).toBe(2);

    const fCookie = franchiseeCookie(app, fe.id, franchiseId);
    const aCookie = adminCookie(app, admin.id);

    // Step 1: Apply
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

    // Step 2: Approve
    await request(app.getHttpServer())
      .patch(`/admin/course-instructor/${ciRow.id}/approve`)
      .set('Cookie', aCookie)
      .expect(200);

    const afterApprove = await CourseInstructor.findByPk(ciRow.id);
    expect(afterApprove!.status).toBe(CiStatus.Approved);

    // Seed a valid CI agreement so initiateReceivablePayment passes ensureInstructorValid.
    // Must use the Agreement model (agreements table) — that's what findLatestSignedCiAgreementByInstructor queries.
    await Agreement.create({
      type: AgreementType.CI_AGREEMENT,
      status: AgreementStatus.Valid,
      courseInstructorId: ciRow.id,
      franchiseId,
      franchiseeId: fe.id,
      programId: program.id,
      title: 'E2E CI Agreement',
      notes: null,
      tenure: 12,
      expiresAt: new Date(Date.now() + 86400000 * 365),
      franchiseFee: 0,
      monthlyFee: 0,
      materialCost: 0,
      kitCost: 0,
      royalty: 0,
      ciShare: 0,
      franchiseShare: 0,
      gstFranchiseFee: false,
      gstRoyalty: false,
      gstMaterialCost: false,
      installment: false,
      metadata: null,
      paymentId: null,
      franchiseeSignature: 'e2e',
      franchiseeSignedAt: new Date(),
      dateOfSigning: new Date(),
      createdBy: null,
      updatedBy: null,
    } as any);

    // Step 3: Admin creates receivable plan covering all training levels (displayOrder 1–2)
    const planRes = await request(app.getHttpServer())
      .post(`/admin/ci-training/instructors/${ciRow.id}/receivables`)
      .set('Cookie', aCookie)
      .send({
        receivables: [{ levelFrom: 1, levelTo: 2, fee: 300 }],
      })
      .expect(200);
    const plan = unwrap(planRes.body);
    expect(plan).toHaveLength(1);
    const receivable = plan[0];
    expect(receivable.status).toBe('pending');
    expect(Number(receivable.fee)).toBe(300);

    // Step 4: CI initiates payment (requires CourseInstructorJwtGuard)
    const instructorCookie = ciCookie(app, fe.id, ciRow.id, franchiseId, program.id);
    const payRes = await request(app.getHttpServer())
      .post(`/ci/training/receivables/${receivable.id}/pay`)
      .set('Cookie', instructorCookie)
      .expect(200);
    const payData = unwrap(payRes.body);
    expect(payData.razorpayOrderId).toBeDefined();

    // Step 5: Verify payment (CI auth route)
    await request(app.getHttpServer())
      .post('/ci/billing/payment/verify')
      .set('Cookie', instructorCookie)
      .send({
        razorpayOrderId: payData.razorpayOrderId,
        razorpayPaymentId: 'pay_ci_e2e_1',
        signature: 'sig',
      })
      .expect(200);

    // Step 6: Assert receivable is now paid
    const paidReceivable = await CITrainingReceivable.findByPk(receivable.id);
    expect(paidReceivable!.status).toBe('paid');

    // Step 7: Assert CITraining rows were unlocked (paid=true) for each training level
    const trainings = await CITraining.findAll({
      where: { instructorId: ciRow.id } as any,
      order: [['displayOrder', 'ASC']],
    } as any);
    expect(trainings.length).toBe(trainingLevels.length);
    for (const training of trainings) {
      expect(training.paid).toBe(true);
    }
  });
});
