import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { createE2eApp, unwrap } from '../helpers/app.helper';
import { franchiseeCookie } from '../helpers/auth.helper';
import {
  seedFranchise,
  seedFranchisee,
  seedInventory,
  seedInventoryCategory,
  seedLevel,
  seedPayroll,
  seedProgram,
  seedStream,
} from '../helpers/seed.helper';
import { FranchiseStatus } from '@shared/enums/domain.enums';
import { Student } from '@students/infrastructure/persistence/student.model';
import { InventoryLevelTemplate } from '@inventory-management/infrastructure/persistence/inventory-level-template.model';
import { ProgramKit } from '@inventory-management/infrastructure/persistence/program-kit.model';
import { FranchiseProgramKit } from '@inventory-management/infrastructure/persistence/franchise-program-kit.model';

describe('Order lifecycle (e2e)', () => {
  let app: INestApplication | undefined;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('includes level items and selected first-level kit items in preview and created order', async () => {
    if (!app) throw new Error('App failed to bootstrap (check PostgreSQL / DB_NAME)');

    const fe = await seedFranchisee('ord1');
    const franchiseId = 'FR-E2E-ORD-001';
    await seedFranchise({
      id: franchiseId,
      franchiseeId: fe.id,
      status: FranchiseStatus.Approved,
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
    const level2 = await seedLevel({
      streamId: stream.id,
      programId: program.id,
      name: 'L2',
      code: 'L2',
      displayOrder: 2,
    });

    await seedPayroll({
      franchiseId,
      franchiseeId: fe.id,
      programId: program.id,
      kitCost: 200,
    });

    const cat = await seedInventoryCategory();
    const level1Item = await seedInventory({
      name: 'Level 1 Material',
      sku: `SKU-L1-${Date.now()}`,
      categoryId: cat.id,
      unitPrice: 50,
      stockQuantity: 100,
    });
    const level2Item = await seedInventory({
      name: 'Level 2 Material',
      sku: `SKU-L2-${Date.now()}`,
      categoryId: cat.id,
      unitPrice: 60,
      stockQuantity: 100,
    });
    const kitItem = await seedInventory({
      name: 'Starter Kit',
      sku: `SKU-KIT-${Date.now()}`,
      categoryId: cat.id,
      unitPrice: 75,
      stockQuantity: 100,
    });

    await InventoryLevelTemplate.create({
      levelId: level1.id,
      inventoryItemId: level1Item.id,
      defaultQuantity: 2,
    } as any);
    await InventoryLevelTemplate.create({
      levelId: level2.id,
      inventoryItemId: level2Item.id,
      defaultQuantity: 3,
    } as any);

    const programKit = await ProgramKit.create({
      programId: program.id,
      inventoryItemId: kitItem.id,
      defaultQuantity: 1,
      isActive: true,
    } as any);
    await FranchiseProgramKit.create({
      franchiseId,
      agreementId: null,
      programKitId: programKit.id,
      quantity: 2,
      assignedAt: new Date(),
      status: 'Assigned',
      dispatchedAt: null,
    } as any);

    const firstLevelStudent = await Student.create({
      franchiseId,
      programId: program.id,
      levelId: level1.id,
      name: 'First Level Student',
      rollNo: `R1-${Date.now()}`,
      sex: 'Male',
      dateOfBirth: '2010-01-01',
      createdBy: fe.id,
      dateOfJoining: new Date().toISOString().slice(0, 10),
    } as any);

    const secondLevelStudent = await Student.create({
      franchiseId,
      programId: program.id,
      levelId: level2.id,
      name: 'Second Level Student',
      rollNo: `R2-${Date.now()}`,
      sex: 'Female',
      dateOfBirth: '2011-01-01',
      createdBy: fe.id,
      dateOfJoining: new Date().toISOString().slice(0, 10),
    } as any);

    const fCookie = franchiseeCookie(app, fe.id, franchiseId);

    const previewFirstLevelRes = await request(app.getHttpServer())
      .post('/order/preview-invoice')
      .set('Cookie', fCookie)
      .send({ studentIds: [firstLevelStudent.id] })
      .expect(200);
    const previewFirstLevel = unwrap(previewFirstLevelRes.body);

    expect(previewFirstLevel.lines).toEqual([]);
    const firstGroup = (previewFirstLevel.studentGroups ?? []).find(
      (g: any) => g.studentId === firstLevelStudent.id,
    );
    expect(firstGroup).toBeDefined();
    expect(firstGroup.isFirstLevel).toBe(true);
    const firstLevelItem = (firstGroup.items ?? []).find(
      (it: any) => it.itemType === 'LEVEL' && it.inventoryItemId === level1Item.id,
    );
    const firstKitItem = (firstGroup.items ?? []).find(
      (it: any) => it.itemType === 'KIT' && it.inventoryItemId === kitItem.id,
    );
    expect(firstLevelItem).toBeDefined();
    expect(firstLevelItem.quantity).toBe(2);
    expect(firstKitItem).toBeDefined();
    expect(firstKitItem.quantity).toBe(2);

    const createFirstLevelOrderRes = await request(app.getHttpServer())
      .post('/order')
      .set('Cookie', fCookie)
      .send({
        studentIds: [firstLevelStudent.id],
      })
      .expect(200);
    const createdFirstLevelOrder = unwrap(createFirstLevelOrderRes.body);
    expect(createdFirstLevelOrder.id).toBeDefined();

    const firstOrderDetailRes = await request(app.getHttpServer())
      .get(`/order/${createdFirstLevelOrder.id}`)
      .set('Cookie', fCookie)
      .expect(200);
    const firstOrderDetail = unwrap(firstOrderDetailRes.body);
    const firstOrderItems: any[] = firstOrderDetail.orderItems ?? [];
    expect(firstOrderDetail.totalItems).toBe(4);
    expect(firstOrderDetail.invoicePreview).toBeDefined();
    const invGroup = (firstOrderDetail.invoicePreview.studentGroups ?? []).find(
      (g: any) => g.studentId === firstLevelStudent.id,
    );
    expect(invGroup).toBeDefined();
    expect(
      firstOrderItems.find(
        (line) =>
          line.studentId == null &&
          line.inventoryItemId === level1Item.id &&
          line.quantity === 2,
      ),
    ).toBeDefined();
    expect(
      firstOrderItems.find(
        (line) =>
          line.studentId == null &&
          line.inventoryItemId === kitItem.id &&
          line.quantity === 2,
      ),
    ).toBeDefined();

    await request(app.getHttpServer())
      .post('/order')
      .set('Cookie', fCookie)
      .send({
        studentIds: [firstLevelStudent.id],
      })
      .expect(409);

    const previewSecondLevelRes = await request(app.getHttpServer())
      .post('/order/preview-invoice')
      .set('Cookie', fCookie)
      .send({ studentIds: [secondLevelStudent.id] })
      .expect(200);
    const previewSecondLevel = unwrap(previewSecondLevelRes.body);
    expect(previewSecondLevel.lines).toEqual([]);
    const secondGroup = (previewSecondLevel.studentGroups ?? []).find(
      (g: any) => g.studentId === secondLevelStudent.id,
    );
    expect(secondGroup).toBeDefined();
    expect((secondGroup.items ?? []).some((it: any) => it.itemType === 'KIT')).toBe(false);
    expect(
      (secondGroup.items ?? []).some(
        (it: any) =>
          it.itemType === 'LEVEL' &&
          it.inventoryItemId === level2Item.id &&
          it.quantity === 3,
      ),
    ).toBe(true);

    const createSecondLevelOrderRes = await request(app.getHttpServer())
      .post('/order')
      .set('Cookie', fCookie)
      .send({
        studentIds: [secondLevelStudent.id],
      })
      .expect(200);
    const createdSecondLevelOrder = unwrap(createSecondLevelOrderRes.body);

    const secondOrderDetailRes = await request(app.getHttpServer())
      .get(`/order/${createdSecondLevelOrder.id}`)
      .set('Cookie', fCookie)
      .expect(200);
    const secondOrderDetail = unwrap(secondOrderDetailRes.body);
    const secondOrderItems: any[] = secondOrderDetail.orderItems ?? [];
    expect(secondOrderDetail.totalItems).toBe(3);
    expect(secondOrderItems.every((line) => line.inventoryItemId !== kitItem.id)).toBe(
      true,
    );
    expect(
      secondOrderItems.find(
        (line) =>
          line.studentId == null &&
          line.inventoryItemId === level2Item.id &&
          line.quantity === 3,
      ),
    ).toBeDefined();
  });

  it('clubs duplicate SKUs when unified order includes students and startingKitItems', async () => {
    if (!app) throw new Error('App failed to bootstrap (check PostgreSQL / DB_NAME)');

    const fe = await seedFranchisee('ordkit');
    const franchiseId = 'FR-E2E-ORD-KIT-001';
    await seedFranchise({
      id: franchiseId,
      franchiseeId: fe.id,
      status: FranchiseStatus.Approved,
    });

    const program = await seedProgram('Kit Overlap Program');
    const stream = await seedStream('Kit Overlap Stream');
    const level1 = await seedLevel({
      streamId: stream.id,
      programId: program.id,
      name: 'L1K',
      code: 'L1K',
      displayOrder: 1,
    });

    await seedPayroll({
      franchiseId,
      franchiseeId: fe.id,
      programId: program.id,
      kitCost: 200,
    });

    const cat = await seedInventoryCategory();
    const level1Item = await seedInventory({
      name: 'Kit Overlap Level Item',
      sku: `SKU-L1K-${Date.now()}`,
      categoryId: cat.id,
      unitPrice: 50,
      stockQuantity: 100,
    });
    const kitItem = await seedInventory({
      name: 'Kit Overlap Kit Piece',
      sku: `SKU-KK-${Date.now()}`,
      categoryId: cat.id,
      unitPrice: 75,
      stockQuantity: 100,
    });

    await InventoryLevelTemplate.create({
      levelId: level1.id,
      inventoryItemId: level1Item.id,
      defaultQuantity: 2,
    } as any);

    const programKit = await ProgramKit.create({
      programId: program.id,
      inventoryItemId: kitItem.id,
      defaultQuantity: 1,
      isActive: true,
    } as any);
    await FranchiseProgramKit.create({
      franchiseId,
      agreementId: null,
      programKitId: programKit.id,
      quantity: 2,
      assignedAt: new Date(),
      status: 'Assigned',
      dispatchedAt: null,
    } as any);

    const student = await Student.create({
      franchiseId,
      programId: program.id,
      levelId: level1.id,
      name: 'Kit Overlap Student',
      rollNo: `RK-${Date.now()}`,
      sex: 'Male',
      dateOfBirth: '2010-01-01',
      createdBy: fe.id,
      dateOfJoining: new Date().toISOString().slice(0, 10),
    } as any);

    const fCookie = franchiseeCookie(app, fe.id, franchiseId);

    const createRes = await request(app.getHttpServer())
      .post('/order')
      .set('Cookie', fCookie)
      .send({
        studentIds: [student.id],
        startingKitItems: [{ streamId: stream.id, quantity: 1 }],
      })
      .expect(200);
    const created = unwrap(createRes.body);
    expect(created.id).toBeDefined();

    const detailRes = await request(app.getHttpServer())
      .get(`/order/${created.id}`)
      .set('Cookie', fCookie)
      .expect(200);
    const detail = unwrap(detailRes.body);
    const orderItems: any[] = detail.orderItems ?? [];

    const levelRows = orderItems.filter((l) => l.inventoryItemId === level1Item.id);
    const kitRows = orderItems.filter((l) => l.inventoryItemId === kitItem.id);
    expect(levelRows.length).toBe(1);
    expect(kitRows.length).toBe(1);
    expect(levelRows[0].quantity).toBe(4);
    expect(kitRows[0].quantity).toBe(4);
    expect(levelRows[0].studentId).toBeNull();
    expect(kitRows[0].studentId).toBeNull();
  });
});
