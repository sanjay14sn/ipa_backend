import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { createE2eApp, unwrap } from '../helpers/app.helper';
import { adminCookie, franchiseeCookie } from '../helpers/auth.helper';
import {
  seedAdmin,
  seedFranchise,
  seedFranchisee,
  seedInventory,
  seedInventoryCategory,
  seedLevel,
  seedPayroll,
  seedProgram,
  seedStream,
} from '../helpers/seed.helper';
import {
  FranchiseStatus,
  OrderPaymentStatus,
  OrderType,
  PaymentType,
} from '@shared/enums/domain.enums';
import { Inventory } from '../../src/contexts/inventory-management/infrastructure/persistence/inventory.model';
import { StockMovement } from '../../src/contexts/inventory-management/infrastructure/persistence/stock-movement.model';
import { Shipment } from '../../src/contexts/fulfillment/infrastructure/persistence/shipment.model';
import { Student } from '../../src/contexts/students/infrastructure/persistence/student.model';

describe('Order lifecycle (e2e)', () => {
  let app: INestApplication | undefined;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('preview â†’ create order â†’ pay â†’ verify stock â†’ ship DC â†’ deliver', async () => {
    if (!app) throw new Error('App failed to bootstrap (check PostgreSQL / DB_NAME)');
    const admin = await seedAdmin({ name: 'ord-admin' });
    const fe = await seedFranchisee('ord1');
    const franchiseId = 'FR-E2E-ORD-001';
    await seedFranchise({
      id: franchiseId,
      franchiseeId: fe.id,
      status: FranchiseStatus.Active,
    });
    const program = await seedProgram('Ord Program');
    const stream = await seedStream('Ord Stream');
    const level1 = await seedLevel({
      streamId: stream.id,
      programId: program.id,
      name: 'L1',
      code: 'L1',
      displayOrder: 1,
    });
    await seedPayroll({
      franchiseId,
      franchiseeId: fe.id,
      programId: program.id,
      kitCost: 200,
    });
    const cat = await seedInventoryCategory();
    const inv = await seedInventory({
      name: 'Material X',
      sku: `SKU-ORD-${Date.now()}`,
      categoryId: cat.id,
      unitPrice: 50,
      stockQuantity: 100,
    });

    const student = await Student.create({
      franchiseId,
      programId: program.id,
      levelId: level1.id,
      name: 'Test Student',
      rollNo: `R-${Date.now()}`,
      sex: 'Male',
      dateOfBirth: '2010-01-01',
      createdBy: fe.id,
      dateOfJoining: new Date().toISOString().slice(0, 10),
    } as any);

    const fCookie = franchiseeCookie(app, fe.id, franchiseId);
    const aCookie = adminCookie(app, admin.id);

    const previewRes = await request(app.getHttpServer())
      .post('/order/preview-invoice')
      .set('Cookie', fCookie)
      .send({ studentIds: [student.id] })
      .expect(200);
    const preview = unwrap(previewRes.body);
    expect(preview.isFirstLevel).toBe(true);
    const kitLine = preview.lines.find((l: any) => l.code === 'KIT');
    expect(kitLine).toBeDefined();
    expect(kitLine.totalPrice).toBe(200);

    const qtyBefore = (await Inventory.findByPk(inv.id))!.stockQuantity;

    const ref = `ORD-REF-${Date.now()}`;
    const orderRes = await request(app.getHttpServer())
      .post('/order')
      .set('Cookie', fCookie)
      .send({
        referenceId: ref,
        orderType: OrderType.STUDENT_LEVEL_REQUEST,
        totalAmount: 500,
        paymentStatus: OrderPaymentStatus.PENDING,
        items: [
          {
            inventoryId: inv.id,
            quantity: 2,
            unitPrice: 50,
            totalPrice: 100,
            studentId: student.id,
          },
        ],
      })
      .expect(200);
    const order = unwrap(orderRes.body);
    expect(order.id).toBeDefined();

    const qtyAfterCreate = (await Inventory.findByPk(inv.id))!.stockQuantity;
    expect(qtyAfterCreate).toBe(qtyBefore);

    const initRes = await request(app.getHttpServer())
      .post('/billing/payment/initiate')
      .set('Cookie', fCookie)
      .send({
        type: PaymentType.ORDER_PAYMENT,
        amount: 500,
        franchiseId,
        orderId: order.id,
      })
      .expect(200);
    const init = unwrap(initRes.body);

    await request(app.getHttpServer())
      .post('/billing/payment/verify')
      .set('Cookie', fCookie)
      .send({
        razorpayOrderId: init.razorpayOrderId,
        razorpayPaymentId: 'pay_ord_1',
        signature: 'sig',
      })
      .expect(200);

    const qtyAfterPay = (await Inventory.findByPk(inv.id))!.stockQuantity;
    expect(qtyAfterPay).toBe(qtyBefore - 2);

    const moves = await StockMovement.count({
      where: { inventoryId: inv.id } as any,
    } as any);
    expect(moves).toBeGreaterThanOrEqual(1);

    await request(app.getHttpServer())
      .post(`/admin/fulfillment/order/${order.id}/verify`)
      .set('Cookie', aCookie)
      .expect(200);

    const shipRes = await request(app.getHttpServer())
      .post(`/admin/fulfillment/order/${order.id}/ship`)
      .set('Cookie', aCookie)
      .expect(200);
    const shipped = unwrap(shipRes.body);
    expect(shipped.status).toBe('SHIPPED');
    expect(shipped.dcPdfPath).toMatch(/\/uploads\/dc\//);

    const delRes = await request(app.getHttpServer())
      .post(`/admin/fulfillment/order/${order.id}/deliver`)
      .set('Cookie', aCookie)
      .expect(200);
    const delivered = unwrap(delRes.body);
    expect(delivered.status).toBe('DELIVERED');

    const sh = await Shipment.findOne({ where: { orderId: order.id } as any });
    expect(sh!.status).toBe('DELIVERED');
  });
});
