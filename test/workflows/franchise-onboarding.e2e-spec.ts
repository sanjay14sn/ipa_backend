import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { createE2eApp, unwrap } from '../helpers/app.helper';
import { adminCookie, franchiseeCookie } from '../helpers/auth.helper';
import {
  seedAdmin,
  seedFranchise,
  seedFranchisee,
  seedProgram,
} from '../helpers/seed.helper';
import { Agreement } from '@contracting/infrastructure/persistence/agreement.model';
import { AgreementStatus, FranchiseStatus } from '@shared/enums/domain.enums';
import { ReceivablePlan } from '@receivables/infrastructure/persistence/receivable-plan.model';
import { ReceivableItem } from '@receivables/infrastructure/persistence/receivable-item.model';

async function waitForReceivablePlan(agreementId: number) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const plan = await ReceivablePlan.findOne({
      where: { agreementId } as any,
    });
    if (plan) return plan;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
}

// Operational standing is derived from agreements now: a franchise is
// "activated" when its main agreement reaches Valid (the franchise row itself
// stays Approved). Poll the agreement instead of the franchise status.
async function waitForAgreementValid(agreementId: number) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const agreement = await Agreement.findByPk(agreementId);
    if (agreement?.status === AgreementStatus.Valid) return agreement;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return Agreement.findByPk(agreementId);
}

describe('Franchise onboarding (e2e)', () => {
  let app: INestApplication | undefined;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('approves installment terms, collects the initial payable on the agreement page, and activates the franchise', async () => {
    if (!app)
      throw new Error('App failed to bootstrap (check PostgreSQL / DB_NAME)');

    const admin = await seedAdmin({ name: 'receivables-admin' });
    const franchisee = await seedFranchisee('receivables-franchisee');
    const program = await seedProgram('Receivables E2E Program');
    const franchiseId = 'FR-E2E-REC-001';

    await seedFranchise({
      id: franchiseId,
      franchiseeId: franchisee.id,
      status: FranchiseStatus.Pending,
    });

    const adminSession = adminCookie(app, admin.id);
    const franchiseeSession = franchiseeCookie(app, franchisee.id, franchiseId);

    await request(app.getHttpServer())
      .post(`/admin/franchise/${franchiseId}/set-terms`)
      .set('Cookie', adminSession)
      .send({
        programId: program.id,
        franchiseFee: 1000,
        monthlyFee: 100,
        royalty: 50,
        materialCost: 0,
        kitCost: 0,
        ciShare: 0,
        franchiseShare: 0,
        gstFranchiseFee: false,
        gstRoyalty: false,
        gstMaterialCost: false,
        installment: true,
        installmentMonths: 3,
        downPaymentAmount: 100,
        tenure: 12,
      })
      .expect(201);

    const approveRes = await request(app.getHttpServer())
      .post(`/admin/franchise/${franchiseId}/approve`)
      .set('Cookie', adminSession)
      .send({ programId: program.id })
      .expect(201);
    const approved = unwrap(approveRes.body);
    expect(approved.status).toBe(FranchiseStatus.Approved);

    const agreement = await Agreement.findOne({
      where: { franchiseId } as any,
    });
    expect(agreement).toBeTruthy();
    expect(agreement!.status).toBe('PendingSignature');

    const plan = await waitForReceivablePlan(agreement!.id);
    expect(plan).toBeTruthy();
    expect(plan!.standing).toBe('awaiting-initial-payment');

    const items = await ReceivableItem.findAll({
      where: { planId: plan!.id } as any,
      order: [['sortOrder', 'ASC']],
    });
    expect(items).toHaveLength(4);
    expect(items[0].kind).toBe('down-payment');
    expect(Number(items[0].amount)).toBe(100);
    expect(items[0].isInitialPayable).toBe(true);
    expect(plan!.initialPayableItemId).toBe(items[0].id);
    expect(items[1].kind).toBe('installment');

    const summaryBeforeSignRes = await request(app.getHttpServer())
      .get(`/receivables/agreement/${agreement!.id}/summary`)
      .set('Cookie', franchiseeSession)
      .expect(200);
    const summaryBeforeSign = unwrap(summaryBeforeSignRes.body);
    expect(summaryBeforeSign.initialPayableItem.kind).toBe('down-payment');
    expect(Number(summaryBeforeSign.initialPayableItem.amount)).toBe(100);
    expect(summaryBeforeSign.standing).toBe('awaiting-initial-payment');
    expect(summaryBeforeSign.items).toBeUndefined();
    expect(summaryBeforeSign.installments).toBeUndefined();
    expect(summaryBeforeSign.outstandingAmount).toBe(1000);

    const franchiseePlanRes = await request(app.getHttpServer())
      .get(`/receivables/agreement/${agreement!.id}/plan`)
      .set('Cookie', franchiseeSession)
      .expect(200);
    const franchiseePlan = unwrap(franchiseePlanRes.body);
    expect(franchiseePlan.principal).toBe(1000);
    expect(franchiseePlan.downPayment.amount).toBe(100);
    expect(franchiseePlan.installments).toHaveLength(3);
    expect(franchiseePlan.totals.installmentPrincipal).toBe(900);

    const adminAgreementDetailRes = await request(app.getHttpServer())
      .get(`/admin/agreement/${agreement!.id}`)
      .set('Cookie', adminSession)
      .expect(200);
    const adminAgreementDetail = unwrap(adminAgreementDetailRes.body);
    expect(
      adminAgreementDetail.receivables.installmentSummary.initialPayableItem
        .label,
    ).toBe('Down payment');
    expect(
      adminAgreementDetail.receivables.installmentSummary.installments,
    ).toHaveLength(3);
    expect(
      adminAgreementDetail.receivables.installmentSummary.totals
        .outstandingAmount,
    ).toBe(1000);

    const franchiseeAgreementListRes = await request(app.getHttpServer())
      .get('/agreement')
      .set('Cookie', franchiseeSession)
      .expect(200);
    const franchiseeAgreementList = unwrap(franchiseeAgreementListRes.body);
    expect(franchiseeAgreementList.rows[0].receivables.installmentSummary).toMatchObject({
      hasPlan: true,
      initialPayableLabel: 'Down payment',
      outstandingAmount: 1000,
    });

    const adminFranchiseDetailRes = await request(app.getHttpServer())
      .get(`/admin/franchise/${franchiseId}`)
      .set('Cookie', adminSession)
      .expect(200);
    const adminFranchiseDetail = unwrap(adminFranchiseDetailRes.body);
    expect(
      adminFranchiseDetail.agreements[0].receivables.installmentSummary
        .initialPayableItem.label,
    ).toBe('Down payment');

    await request(app.getHttpServer())
      .get('/notification')
      .set('Cookie', franchiseeSession)
      .expect(403);

    const signRes = await request(app.getHttpServer())
      .post(`/agreement/${agreement!.id}/sign`)
      .set('Cookie', franchiseeSession)
      .send({ signaturePath: '/uploads/sig/test.png' })
      .expect(201);
    const signed = unwrap(signRes.body);
    expect(signed.status).toBe('Signed');

    const initRes = await request(app.getHttpServer())
      .post('/billing/payment/initiate-agreement')
      .set('Cookie', franchiseeSession)
      .send({ agreementId: agreement!.id })
      .expect(201);
    const init = unwrap(initRes.body);
    expect(init.razorpayOrderId).toBeDefined();

    await request(app.getHttpServer())
      .post('/billing/payment/verify')
      .set('Cookie', franchiseeSession)
      .send({
        razorpayOrderId: init.razorpayOrderId,
        razorpayPaymentId: 'pay_receivable_initial',
        signature: 'sig_receivable_initial',
      })
      .expect(201);

    const activatedAgreement = await waitForAgreementValid(agreement!.id);
    expect(activatedAgreement!.status).toBe(AgreementStatus.Valid);

    const summaryAfterPaymentRes = await request(app.getHttpServer())
      .get(`/receivables/agreement/${agreement!.id}/summary`)
      .set('Cookie', franchiseeSession)
      .expect(200);
    const summaryAfterPayment = unwrap(summaryAfterPaymentRes.body);
    expect(summaryAfterPayment.anchorPaidAt).toBeUndefined();
    expect(summaryAfterPayment.items).toBeUndefined();
    expect(summaryAfterPayment.nextDueItem).toBeTruthy();

    const planAfterPaymentRes = await request(app.getHttpServer())
      .get(`/receivables/agreement/${agreement!.id}/plan`)
      .set('Cookie', franchiseeSession)
      .expect(200);
    const planAfterPayment = unwrap(planAfterPaymentRes.body);
    expect(planAfterPayment.anchorPaidAt).toBeTruthy();
    expect(planAfterPayment.items).toBeTruthy();

    const nextInstallmentInitRes = await request(app.getHttpServer())
      .post('/billing/payment/initiate-receivable-item')
      .set('Cookie', franchiseeSession)
      .send({ agreementId: agreement!.id })
      .expect(201);
    const nextInstallmentInit = unwrap(nextInstallmentInitRes.body);
    expect(nextInstallmentInit.razorpayOrderId).toBeDefined();

    await request(app.getHttpServer())
      .get('/notification')
      .set('Cookie', franchiseeSession)
      .expect(200);
  });
});
