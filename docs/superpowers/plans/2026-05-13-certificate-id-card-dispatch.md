# Certificate & ID Card Dispatch — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Introduce CERTIFICATE_DISPATCH and ID_CARD_DISPATCH order types so that approving a certificate or issuing an ID card automatically creates a dispatch order (bypassing inventory allocation), allows an admin to attach multiple items to one shipment, and exposes bulk-dispatch UI on the certificate and ID-card admin pages.

**Architecture:** Event-driven — the existing `CERTIFICATION_CERTIFICATE_ISSUED` event and a new `ID_CARD_ISSUED` event are each consumed by a listener in `OrderManagementModule` that calls `CreateDispatchOrderService`, which writes an order pre-set to `READY_TO_SHIP` and publishes `ORDER_MANAGEMENT_ORDER_READY_TO_SHIP` via the outbox so the existing `OrderReadyToShipListener` creates the shipment. A separate `DispatchOrderItemRecord` table (no `inventoryItemId`) carries student + cert/ID-card-specific fields. Admin can re-attach any item to any un-shipped order in the same franchise. The frontend adds a `BulkDispatchPickerModal` to both the certificate and ID-card expanded detail sections.

**Tech Stack:** NestJS 10, Sequelize v7 (decorator models, `@sequelize/core`), EventEmitter2, Jest (unit tests at `test/unit/`), Next.js 14 (App Router), TanStack Query v5, TypeScript, shadcn/ui.

---

## File Map

**New backend files:**
| Path | Responsibility |
|---|---|
| `src/modules/order-management/infrastructure/persistence/dispatch-order-item.model.ts` | Sequelize model for `dispatch_order_items` |
| `src/modules/order-management/infrastructure/repositories/dispatch-order-item.repository.ts` | CRUD for dispatch items |
| `src/modules/order-management/application/services/create-dispatch-order.service.ts` | Creates orders pre-set to READY_TO_SHIP |
| `src/modules/order-management/application/services/attach-dispatch-item-to-order.service.ts` | Moves a dispatch item to a different order |
| `src/modules/order-management/application/listeners/certificate-dispatch.listener.ts` | Reacts to CERTIFICATION_CERTIFICATE_ISSUED |
| `src/modules/order-management/application/listeners/id-card-dispatch.listener.ts` | Reacts to ID_CARD_ISSUED |

**Modified backend files:**
| Path | Change |
|---|---|
| `src/shared-kernel/enums/domain.enums.ts` | +2 `OrderType` values |
| `src/shared-kernel/events/domain-events.enum.ts` | +`ID_CARD_ISSUED` |
| `src/shared-kernel/events/domain-events.classes.ts` | +`IdCardIssuedEvent`, +`targetOrderId?` on both cert and ID card events |
| `src/modules/students/infrastructure/persistence/student.model.ts` | +`idRequestedAt` column |
| `src/modules/students/domain/entities/student.entity.ts` | +`idRequestedAt` in `StudentProps`, set in `requestIdCard()` |
| `src/modules/students/infrastructure/repositories/student.repository.ts` | `updateIdStatus()` writes `idRequestedAt` when status → `Requested` |
| `src/modules/students/application/services/student-id-card.service.ts` | emit `ID_CARD_ISSUED` + add `bulkDispatchIdCards()` |
| `src/modules/certification/application/services/certificate-issuance.service.ts` | +`bulkDispatchCertificates()` |
| `src/modules/certification/controllers/admin-auth.controller.ts` | +`POST /certificates/bulk-dispatch` |
| `src/modules/students/controllers/admin-auth.controller.ts` | +`POST /id-card/bulk-dispatch` |
| `src/modules/order-management/application/services/order-query.service.ts` | +`listDispatchEligible()` |
| `src/modules/order-management/controllers/admin-auth.controller.ts` | +`PATCH dispatch-items/:id/attach`, +`GET dispatch-eligible` |
| `src/modules/fulfillment/application/services/generate-delivery-challan.service.ts` | handle `CERTIFICATE_DISPATCH` / `ID_CARD_DISPATCH` item rows |
| `src/modules/order-management/infrastructure/persistence/order.model.ts` | +`@HasMany(DispatchOrderItemRecord)` |
| `src/modules/order-management/infrastructure/persistence/index.ts` | export new model + add to `orderManagementModels[]` |
| `src/modules/order-management/order-management.module.ts` | register 6 new providers, export 3 |

**New frontend files:**
| Path | Responsibility |
|---|---|
| `IPA-frontend/components/shared/BulkDispatchPickerModal.tsx` | 3-section modal: selection chips, searchable list, order assignment |

**Modified frontend files:**
| Path | Change |
|---|---|
| `IPA-frontend/app/admin/certificate-requests/components/FranchiseCertificateDetails.tsx` | +date filter + Dispatch Certificates button |
| `IPA-frontend/app/admin/id-requests/components/FranchiseIdDetails.tsx` | +date filter + Dispatch ID Cards button |
| `IPA-frontend/services/student.service.ts` | +`bulkDispatchCertificates`, +`bulkDispatchIdCards`, +`getDispatchEligibleOrders` |
| `IPA-frontend/hooks/api/student.hooks.ts` | +2 mutation hooks + `useDispatchEligibleOrders` |

---

## Task 1: Shared Kernel — Enums + Events

**Files:**
- Modify: `src/shared-kernel/enums/domain.enums.ts`
- Modify: `src/shared-kernel/events/domain-events.enum.ts`
- Modify: `src/shared-kernel/events/domain-events.classes.ts`
- Test: `test/unit/shared-kernel-events.spec.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// test/unit/shared-kernel-events.spec.ts
import { OrderType } from '../../src/shared-kernel/enums/domain.enums';
import { DomainEvent } from '../../src/shared-kernel/events/domain-events.enum';
import {
  CertificateIssuedEvent,
  IdCardIssuedEvent,
} from '../../src/shared-kernel/events/domain-events.classes';

describe('Shared kernel dispatch additions', () => {
  it('OrderType has CERTIFICATE_DISPATCH and ID_CARD_DISPATCH', () => {
    expect(OrderType.CERTIFICATE_DISPATCH).toBe('CERTIFICATE_DISPATCH');
    expect(OrderType.ID_CARD_DISPATCH).toBe('ID_CARD_DISPATCH');
  });

  it('DomainEvent has ID_CARD_ISSUED', () => {
    expect(DomainEvent.ID_CARD_ISSUED).toBe('student.id-card-issued');
  });

  it('IdCardIssuedEvent holds all required fields', () => {
    const ev = new IdCardIssuedEvent(1, 'Alice', 'R-001', '2010-01-01', 'F-1', 10, 3);
    expect(ev.studentId).toBe(1);
    expect(ev.studentName).toBe('Alice');
    expect(ev.franchiseId).toBe('F-1');
    expect(ev.targetOrderId).toBeUndefined();
  });

  it('CertificateIssuedEvent accepts optional targetOrderId', () => {
    const ev = new CertificateIssuedEvent(
      5, 1, 'Alice', null, 'F-1', 10, 3, 2, '2026-01-01', null, 42,
    );
    expect(ev.targetOrderId).toBe(42);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx jest test/unit/shared-kernel-events.spec.ts --no-coverage
```
Expected: FAIL — `OrderType.CERTIFICATE_DISPATCH` is undefined.

- [ ] **Step 3: Add two new values to `OrderType` in `src/shared-kernel/enums/domain.enums.ts`**

```typescript
export enum OrderType {
  STUDENT_LEVEL_REQUEST = 'STUDENT_LEVEL_REQUEST',
  STUDENT_CUSTOM_ORDER = 'STUDENT_CUSTOM_ORDER',
  CI_TRAINING = 'CI_TRAINING',
  CERTIFICATE_DISPATCH = 'CERTIFICATE_DISPATCH',
  ID_CARD_DISPATCH = 'ID_CARD_DISPATCH',
}
```

- [ ] **Step 4: Add `ID_CARD_ISSUED` to `src/shared-kernel/events/domain-events.enum.ts`**

Append after the last existing entry:
```typescript
  ID_CARD_ISSUED = 'student.id-card-issued',
```

- [ ] **Step 5: Add `IdCardIssuedEvent` and extend both events with `targetOrderId?` in `src/shared-kernel/events/domain-events.classes.ts`**

At the end of the file, add:
```typescript
export class IdCardIssuedEvent {
  constructor(
    readonly studentId: number,
    readonly studentName: string,
    readonly rollNo: string,
    readonly dateOfBirth: string,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly programId: number,
    readonly targetOrderId?: number,
  ) {}
}
```

Edit the existing `CertificateIssuedEvent` constructor to add an optional last parameter:
```typescript
export class CertificateIssuedEvent {
  constructor(
    readonly certificateId: number,
    readonly studentId: number,
    readonly studentName: string,
    readonly studentEmail: string | null,
    readonly franchiseId: string,
    readonly franchiseeId: number,
    readonly programId: number,
    readonly levelId: number,
    readonly issueDate: string,
    readonly pdfBuffer: Buffer | null,
    readonly targetOrderId?: number,     // ← new optional field
  ) {}
}
```

- [ ] **Step 6: Run test to verify it passes**

```bash
npx jest test/unit/shared-kernel-events.spec.ts --no-coverage
```
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/shared-kernel/enums/domain.enums.ts \
        src/shared-kernel/events/domain-events.enum.ts \
        src/shared-kernel/events/domain-events.classes.ts \
        test/unit/shared-kernel-events.spec.ts
git commit -m "feat(shared-kernel): add CERTIFICATE_DISPATCH/ID_CARD_DISPATCH OrderType, ID_CARD_ISSUED event, IdCardIssuedEvent"
```

---

## Task 2: DispatchOrderItem Persistence Model

**Files:**
- Create: `src/modules/order-management/infrastructure/persistence/dispatch-order-item.model.ts`
- Modify: `src/modules/order-management/infrastructure/persistence/order.model.ts`
- Modify: `src/modules/order-management/infrastructure/persistence/index.ts`

- [ ] **Step 1: Create `dispatch-order-item.model.ts`**

```typescript
// src/modules/order-management/infrastructure/persistence/dispatch-order-item.model.ts
import {
  DataTypes,
  InferAttributes,
  InferCreationAttributes,
  Model,
  NonAttribute,
} from '@sequelize/core';
import {
  Attribute,
  AutoIncrement,
  BelongsTo,
  NotNull,
  PrimaryKey,
  Table,
} from '@sequelize/core/decorators-legacy';
import { OrderRecord } from './order.model';

@Table({ tableName: 'dispatch_order_items', timestamps: true })
export class DispatchOrderItemRecord extends Model<
  InferAttributes<DispatchOrderItemRecord>,
  InferCreationAttributes<DispatchOrderItemRecord>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare orderId: number;

  @BelongsTo(() => OrderRecord, { foreignKey: 'orderId' })
  declare order?: NonAttribute<OrderRecord | null>;

  /** 'CERTIFICATE' | 'ID_CARD' */
  @Attribute(DataTypes.STRING)
  @NotNull
  declare itemType: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare studentId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare studentName: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare rollNo: string;

  /** Used by ID_CARD items. */
  @Attribute(DataTypes.DATEONLY)
  declare dateOfBirth: string | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  /** NULL for ID_CARD items. */
  @Attribute(DataTypes.INTEGER)
  declare levelId: number | null;

  /** FK to student_level_progressions.id — for CERTIFICATE items. */
  @Attribute(DataTypes.INTEGER)
  declare progressionId: number | null;

  /** Decimal marks — for CERTIFICATE items. */
  @Attribute(DataTypes.DECIMAL(6, 2))
  declare marksObtained: number | null;

  /** Used to scope attach-validation: item can only move to orders in same franchise. */
  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;
}
```

- [ ] **Step 2: Add `@HasMany(DispatchOrderItemRecord)` association to `order.model.ts`**

Add the import at the top of `order.model.ts` (after the existing imports):
```typescript
import { DispatchOrderItemRecord } from './dispatch-order-item.model';
```

Add before the closing `}` of the class:
```typescript
  @HasMany(() => DispatchOrderItemRecord, { foreignKey: 'orderId' })
  declare dispatchItems?: NonAttribute<DispatchOrderItemRecord[]>;
```

- [ ] **Step 3: Export the new model in `index.ts`**

Replace the entire file:
```typescript
export { OrderLineRecord } from './order-line.model';
export { OrderRecord } from './order.model';
export { DispatchOrderItemRecord } from './dispatch-order-item.model';

import { OrderLineRecord } from './order-line.model';
import { OrderRecord } from './order.model';
import { DispatchOrderItemRecord } from './dispatch-order-item.model';

export const orderManagementModels = [OrderRecord, OrderLineRecord, DispatchOrderItemRecord];
```

- [ ] **Step 4: Commit**

```bash
git add src/modules/order-management/infrastructure/persistence/dispatch-order-item.model.ts \
        src/modules/order-management/infrastructure/persistence/order.model.ts \
        src/modules/order-management/infrastructure/persistence/index.ts
git commit -m "feat(order-management): add DispatchOrderItemRecord model and update persistence index"
```

> **Note on migrations:** Add a Sequelize migration to create `dispatch_order_items` table and a column migration for `students.idRequestedAt` (Task 7). If the project uses `sync({ force: false, alter: false })` for dev, no migration file is needed — Sequelize v7 will auto-create the table via `sync({ alter: true })` in development. Check `src/infrastructure/database/database.module.ts` for the sync config.

---

## Task 3: DispatchOrderItemRepository

**Files:**
- Create: `src/modules/order-management/infrastructure/repositories/dispatch-order-item.repository.ts`
- Test: `test/unit/dispatch-order-item.repository.spec.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// test/unit/dispatch-order-item.repository.spec.ts
jest.mock(
  '../../src/modules/order-management/infrastructure/persistence/dispatch-order-item.model',
  () => ({
    DispatchOrderItemRecord: class {
      static create = jest.fn();
      static findOne = jest.fn();
      static findAll = jest.fn();
      static update = jest.fn();
    },
  }),
);

import { DispatchOrderItemRepository } from '../../src/modules/order-management/infrastructure/repositories/dispatch-order-item.repository';
import { DispatchOrderItemRecord } from '../../src/modules/order-management/infrastructure/persistence/dispatch-order-item.model';

describe('DispatchOrderItemRepository', () => {
  let repo: DispatchOrderItemRepository;

  beforeEach(() => {
    repo = new DispatchOrderItemRepository({} as any);
  });

  it('create() calls DispatchOrderItemRecord.create with data', async () => {
    const data = { orderId: 1, itemType: 'CERTIFICATE', studentId: 5, studentName: 'Alice',
      rollNo: 'R1', dateOfBirth: null, programId: 3, levelId: 2, progressionId: 10,
      marksObtained: 85, franchiseId: 'F-1' };
    (DispatchOrderItemRecord as any).create.mockResolvedValue({ id: 99, ...data });
    const result = await repo.create(data);
    expect((DispatchOrderItemRecord as any).create).toHaveBeenCalledWith(data);
    expect(result.id).toBe(99);
  });

  it('findById() returns null when not found', async () => {
    (DispatchOrderItemRecord as any).findOne.mockResolvedValue(null);
    const result = await repo.findById(99);
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx jest test/unit/dispatch-order-item.repository.spec.ts --no-coverage
```
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the repository**

```typescript
// src/modules/order-management/infrastructure/repositories/dispatch-order-item.repository.ts
import { Inject, Injectable } from '@nestjs/common';
import { Sequelize } from '@sequelize/core';
import { DispatchOrderItemRecord } from '../persistence/dispatch-order-item.model';

export interface CreateDispatchItemData {
  orderId: number;
  itemType: 'CERTIFICATE' | 'ID_CARD';
  studentId: number;
  studentName: string;
  rollNo: string;
  dateOfBirth: string | null;
  programId: number;
  levelId: number | null;
  progressionId: number | null;
  marksObtained: number | null;
  franchiseId: string;
}

@Injectable()
export class DispatchOrderItemRepository {
  constructor(@Inject('SEQUELIZE') private readonly sequelize: Sequelize) {}

  create(data: CreateDispatchItemData): Promise<DispatchOrderItemRecord> {
    return DispatchOrderItemRecord.create(data as any);
  }

  findById(id: number): Promise<DispatchOrderItemRecord | null> {
    return DispatchOrderItemRecord.findOne({ where: { id } as any } as any);
  }

  findByOrderId(orderId: number): Promise<DispatchOrderItemRecord[]> {
    return DispatchOrderItemRecord.findAll({ where: { orderId } as any } as any);
  }

  async updateOrderId(itemId: number, newOrderId: number): Promise<void> {
    await DispatchOrderItemRecord.update(
      { orderId: newOrderId } as any,
      { where: { id: itemId } as any } as any,
    );
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
npx jest test/unit/dispatch-order-item.repository.spec.ts --no-coverage
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/order-management/infrastructure/repositories/dispatch-order-item.repository.ts \
        test/unit/dispatch-order-item.repository.spec.ts
git commit -m "feat(order-management): add DispatchOrderItemRepository"
```

---

## Task 4: CreateDispatchOrderService

**Files:**
- Create: `src/modules/order-management/application/services/create-dispatch-order.service.ts`
- Test: `test/unit/create-dispatch-order.service.spec.ts`

This service creates a dispatch order pre-set to `ALLOCATED` / `READY_TO_SHIP` (no inventory step) and publishes `ORDER_MANAGEMENT_ORDER_READY_TO_SHIP` via the outbox.

- [ ] **Step 1: Write the failing test**

```typescript
// test/unit/create-dispatch-order.service.spec.ts
jest.mock('../../src/modules/order-management/infrastructure/repositories/order.repository',
  () => ({ OrderRepository: class {} }));
jest.mock('../../src/modules/order-management/infrastructure/repositories/dispatch-order-item.repository',
  () => ({ DispatchOrderItemRepository: class {} }));
jest.mock('../../src/shared-kernel/events/outbox-publisher.service',
  () => ({ OutboxPublisherService: class {} }), { virtual: true });

import { CreateDispatchOrderService } from '../../src/modules/order-management/application/services/create-dispatch-order.service';
import { DomainEvent } from '../../src/shared-kernel/events/domain-events.enum';
import { CertificateIssuedEvent } from '../../src/shared-kernel/events/domain-events.classes';

describe('CreateDispatchOrderService', () => {
  let svc: CreateDispatchOrderService;
  let orders: any;
  let dispatchItems: any;
  let outbox: any;

  beforeEach(() => {
    orders = {
      create: jest.fn().mockResolvedValue({ id: 10, referenceId: 'D-0001' }),
    };
    dispatchItems = { create: jest.fn().mockResolvedValue({ id: 20 }) };
    outbox = { publish: jest.fn().mockResolvedValue(undefined) };
    svc = new CreateDispatchOrderService(orders, dispatchItems, outbox);
  });

  it('executeForCertificate creates order, dispatch item, and publishes ready-to-ship', async () => {
    const event = new CertificateIssuedEvent(
      101, 5, 'Alice', null, 'F-1', 10, 3, 2, '2026-01-01', null,
    );
    const extra = { rollNo: 'R1', dateOfBirth: '2010-01-01', progressionId: 88, marksObtained: 90 };
    await svc.executeForCertificate(event, extra);

    expect(orders.create).toHaveBeenCalledWith(
      expect.objectContaining({
        orderType: 'CERTIFICATE_DISPATCH',
        paymentStatus: 'FREE',
        allocationStatus: 'ALLOCATED',
        fulfillmentStatus: 'READY_TO_SHIP',
        franchiseId: 'F-1',
        franchiseeId: 10,
      }),
    );
    expect(dispatchItems.create).toHaveBeenCalledWith(
      expect.objectContaining({
        itemType: 'CERTIFICATE',
        studentId: 5,
        progressionId: 88,
      }),
    );
    expect(outbox.publish).toHaveBeenCalledWith(
      expect.objectContaining({ eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_READY_TO_SHIP }),
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx jest test/unit/create-dispatch-order.service.spec.ts --no-coverage
```
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the service**

```typescript
// src/modules/order-management/application/services/create-dispatch-order.service.ts
import { Injectable } from '@nestjs/common';
import { nanoid } from 'nanoid';
import { DomainEvent } from '@shared/events/domain-events.enum';
import {
  CertificateIssuedEvent,
  IdCardIssuedEvent,
  OrderManagementOrderReadyToShipEvent,
} from '@shared/events/domain-events.classes';
import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
} from '@shared/enums/domain.enums';
import { OutboxPublisherService } from '@shared/events/outbox-publisher.service';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import { DispatchOrderItemRepository } from '../../infrastructure/repositories/dispatch-order-item.repository';

interface CertExtra {
  rollNo: string;
  dateOfBirth: string;
  progressionId: number;
  marksObtained: number | null;
}

@Injectable()
export class CreateDispatchOrderService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly dispatchItems: DispatchOrderItemRepository,
    private readonly outbox: OutboxPublisherService,
  ) {}

  async executeForCertificate(
    event: CertificateIssuedEvent,
    extra: CertExtra,
    targetOrderId?: number,
  ): Promise<void> {
    const orderId = targetOrderId ?? await this.createOrder(
      OrderType.CERTIFICATE_DISPATCH,
      event.franchiseId,
      event.franchiseeId,
    );

    await this.dispatchItems.create({
      orderId,
      itemType: 'CERTIFICATE',
      studentId: event.studentId,
      studentName: event.studentName,
      rollNo: extra.rollNo,
      dateOfBirth: extra.dateOfBirth,
      programId: event.programId,
      levelId: event.levelId,
      progressionId: extra.progressionId,
      marksObtained: extra.marksObtained ?? null,
      franchiseId: event.franchiseId,
    });

    if (!targetOrderId) {
      await this.publishReadyToShip(orderId, event.franchiseId, event.franchiseeId);
    }
  }

  async executeForIdCard(
    event: IdCardIssuedEvent,
    targetOrderId?: number,
  ): Promise<void> {
    const orderId = targetOrderId ?? await this.createOrder(
      OrderType.ID_CARD_DISPATCH,
      event.franchiseId,
      event.franchiseeId,
    );

    await this.dispatchItems.create({
      orderId,
      itemType: 'ID_CARD',
      studentId: event.studentId,
      studentName: event.studentName,
      rollNo: event.rollNo,
      dateOfBirth: event.dateOfBirth,
      programId: event.programId,
      levelId: null,
      progressionId: null,
      marksObtained: null,
      franchiseId: event.franchiseId,
    });

    if (!targetOrderId) {
      await this.publishReadyToShip(orderId, event.franchiseId, event.franchiseeId);
    }
  }

  private async createOrder(
    orderType: OrderType,
    franchiseId: string,
    franchiseeId: number,
  ): Promise<number> {
    const row = await this.orders.create({
      referenceId: `D-${nanoid(8).toUpperCase()}`,
      franchiseId,
      franchiseeId,
      orderType,
      paymentStatus: OrderPaymentStatus.FREE,
      status: OrderLifecycleStatus.ACTIVE,
      allocationStatus: OrderAllocationStatus.ALLOCATED,
      fulfillmentStatus: OrderFulfillmentStatus.READY_TO_SHIP,
      totalAmount: 0,
      createdBy: 0,
      notes: null,
      paidAt: null,
      readyToShipAt: new Date(),
      backorderedAt: null,
      cancelledAt: null,
    } as any);
    return (row as any).id as number;
  }

  private async publishReadyToShip(
    orderId: number,
    franchiseId: string,
    franchiseeId: number,
  ): Promise<void> {
    await this.outbox.publish({
      eventName: DomainEvent.ORDER_MANAGEMENT_ORDER_READY_TO_SHIP,
      aggregateName: 'order',
      aggregateId: orderId,
      payload: new OrderManagementOrderReadyToShipEvent(orderId, franchiseId, franchiseeId) as any,
    });
  }
}
```

> **Note:** `OrderRepository.create()` wraps `super.create()` from `BaseRepository`. If it doesn't expose a plain `create()` method (only `createAggregate`), call `(this.orders as any).create(data)` or add a plain `createRaw(data)` method to `OrderRepository`. Check the class; if only `createAggregate` exists, add `async createRaw(data) { return super.create(data as any); }`.

- [ ] **Step 4: Run test to verify it passes**

```bash
npx jest test/unit/create-dispatch-order.service.spec.ts --no-coverage
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/order-management/application/services/create-dispatch-order.service.ts \
        test/unit/create-dispatch-order.service.spec.ts
git commit -m "feat(order-management): add CreateDispatchOrderService"
```

---

## Task 5: AttachDispatchItemToOrderService

**Files:**
- Create: `src/modules/order-management/application/services/attach-dispatch-item-to-order.service.ts`
- Test: `test/unit/attach-dispatch-item.service.spec.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// test/unit/attach-dispatch-item.service.spec.ts
jest.mock('../../src/modules/order-management/infrastructure/repositories/dispatch-order-item.repository',
  () => ({ DispatchOrderItemRepository: class {} }));
jest.mock('../../src/modules/order-management/infrastructure/repositories/order.repository',
  () => ({ OrderRepository: class {} }));
jest.mock('../../src/modules/fulfillment/infrastructure/repositories/shipment-read.repository',
  () => ({ ShipmentReadRepository: class {} }), { virtual: true });

import { AttachDispatchItemToOrderService } from '../../src/modules/order-management/application/services/attach-dispatch-item-to-order.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';

describe('AttachDispatchItemToOrderService', () => {
  let svc: AttachDispatchItemToOrderService;
  let dispatchItems: any;
  let orders: any;
  let shipmentReads: any;

  beforeEach(() => {
    dispatchItems = {
      findById: jest.fn(),
      updateOrderId: jest.fn().mockResolvedValue(undefined),
    };
    orders = { findById: jest.fn() };
    shipmentReads = { findByOrderId: jest.fn() };
    svc = new AttachDispatchItemToOrderService(dispatchItems, orders, shipmentReads);
  });

  it('throws NotFoundException when item not found', async () => {
    dispatchItems.findById.mockResolvedValue(null);
    await expect(svc.execute(1, 2)).rejects.toThrow(NotFoundException);
  });

  it('throws BadRequestException when franchiseId mismatch', async () => {
    dispatchItems.findById.mockResolvedValue({ id: 1, franchiseId: 'F-1' });
    orders.findById.mockResolvedValue({ id: 2, franchiseId: 'F-2' });
    shipmentReads.findByOrderId.mockResolvedValue(null);
    await expect(svc.execute(1, 2)).rejects.toThrow(BadRequestException);
  });

  it('throws BadRequestException when shipment is SHIPPED', async () => {
    dispatchItems.findById.mockResolvedValue({ id: 1, franchiseId: 'F-1' });
    orders.findById.mockResolvedValue({ id: 2, franchiseId: 'F-1' });
    shipmentReads.findByOrderId.mockResolvedValue({ status: 'SHIPPED' });
    await expect(svc.execute(1, 2)).rejects.toThrow(BadRequestException);
  });

  it('updates orderId on the dispatch item when valid', async () => {
    dispatchItems.findById.mockResolvedValue({ id: 1, franchiseId: 'F-1' });
    orders.findById.mockResolvedValue({ id: 2, franchiseId: 'F-1' });
    shipmentReads.findByOrderId.mockResolvedValue({ status: 'PENDING' });
    await svc.execute(1, 2);
    expect(dispatchItems.updateOrderId).toHaveBeenCalledWith(1, 2);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx jest test/unit/attach-dispatch-item.service.spec.ts --no-coverage
```
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the service**

```typescript
// src/modules/order-management/application/services/attach-dispatch-item-to-order.service.ts
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ShipmentReadRepository } from '../../infrastructure/repositories/shipment-read.repository';
import { DispatchOrderItemRepository } from '../../infrastructure/repositories/dispatch-order-item.repository';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';

const BLOCKED_SHIPMENT_STATUSES = ['SHIPPED', 'DELIVERED', 'CANCELLED'];

@Injectable()
export class AttachDispatchItemToOrderService {
  constructor(
    private readonly dispatchItems: DispatchOrderItemRepository,
    private readonly orders: OrderRepository,
    private readonly shipmentReads: ShipmentReadRepository,
  ) {}

  async execute(itemId: number, targetOrderId: number): Promise<void> {
    const item = await this.dispatchItems.findById(itemId);
    if (!item) throw new NotFoundException(`Dispatch item ${itemId} not found`);

    const targetOrder = await this.orders.findById(targetOrderId);
    if (!targetOrder) throw new NotFoundException(`Order ${targetOrderId} not found`);

    if ((item as any).franchiseId !== (targetOrder as any).franchiseId) {
      throw new BadRequestException('Item and target order belong to different franchises');
    }

    const shipment = await this.shipmentReads.findByOrderId(targetOrderId);
    if (shipment && BLOCKED_SHIPMENT_STATUSES.includes((shipment as any).status)) {
      throw new BadRequestException(
        `Cannot attach to order whose shipment is ${(shipment as any).status}`,
      );
    }

    await this.dispatchItems.updateOrderId(itemId, targetOrderId);
  }
}
```

> **Note on `ShipmentReadRepository`:** Check `src/modules/order-management/infrastructure/repositories/shipment-read.repository.ts` for the exact method name that retrieves a shipment by order ID. If the method is named differently (e.g. `findOneByOrderId`), adjust the call above. If `OrderRepository` doesn't expose `findById` directly, use `findAggregateById(id)` or add `findById(id)`.

- [ ] **Step 4: Run test to verify it passes**

```bash
npx jest test/unit/attach-dispatch-item.service.spec.ts --no-coverage
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/modules/order-management/application/services/attach-dispatch-item-to-order.service.ts \
        test/unit/attach-dispatch-item.service.spec.ts
git commit -m "feat(order-management): add AttachDispatchItemToOrderService"
```

---

## Task 6: Event Listeners (CertificateDispatch + IdCardDispatch)

**Files:**
- Create: `src/modules/order-management/application/listeners/certificate-dispatch.listener.ts`
- Create: `src/modules/order-management/application/listeners/id-card-dispatch.listener.ts`
- Test: `test/unit/dispatch-listeners.spec.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// test/unit/dispatch-listeners.spec.ts
jest.mock('../../src/modules/order-management/application/services/create-dispatch-order.service',
  () => ({ CreateDispatchOrderService: class {} }));
jest.mock('../../src/modules/students/infrastructure/repositories/student.repository',
  () => ({ StudentRepository: class {} }));

import { CertificateDispatchListener } from '../../src/modules/order-management/application/listeners/certificate-dispatch.listener';
import { IdCardDispatchListener } from '../../src/modules/order-management/application/listeners/id-card-dispatch.listener';
import { CertificateIssuedEvent, IdCardIssuedEvent } from '../../src/shared-kernel/events/domain-events.classes';

describe('CertificateDispatchListener', () => {
  it('calls executeForCertificate with event and student extra data', async () => {
    const createSvc = { executeForCertificate: jest.fn().mockResolvedValue(undefined) };
    const studentRepo = {
      findById: jest.fn().mockResolvedValue({
        rollNo: 'R1', dateOfBirth: '2010-01-01',
      }),
    };
    const listener = new CertificateDispatchListener(createSvc as any, studentRepo as any);
    const event = new CertificateIssuedEvent(
      101, 5, 'Alice', null, 'F-1', 10, 3, 2, '2026-01-01', null,
    );
    await listener.handle(event);
    expect(studentRepo.findById).toHaveBeenCalledWith(5);
    expect(createSvc.executeForCertificate).toHaveBeenCalledWith(
      event,
      expect.objectContaining({ rollNo: 'R1' }),
      undefined,
    );
  });
});

describe('IdCardDispatchListener', () => {
  it('calls executeForIdCard with event', async () => {
    const createSvc = { executeForIdCard: jest.fn().mockResolvedValue(undefined) };
    const listener = new IdCardDispatchListener(createSvc as any);
    const event = new IdCardIssuedEvent(5, 'Alice', 'R1', '2010-01-01', 'F-1', 10, 3);
    await listener.handle(event);
    expect(createSvc.executeForIdCard).toHaveBeenCalledWith(event, undefined);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx jest test/unit/dispatch-listeners.spec.ts --no-coverage
```
Expected: FAIL — modules not found.

- [ ] **Step 3: Create `certificate-dispatch.listener.ts`**

```typescript
// src/modules/order-management/application/listeners/certificate-dispatch.listener.ts
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { CertificateIssuedEvent } from '@shared/events/domain-events.classes';
import { CreateDispatchOrderService } from '../services/create-dispatch-order.service';
import { StudentRepository } from '@students/infrastructure/repositories/student.repository';

@Injectable()
export class CertificateDispatchListener {
  private readonly log = new Logger(CertificateDispatchListener.name);

  constructor(
    private readonly createDispatch: CreateDispatchOrderService,
    private readonly students: StudentRepository,
  ) {}

  @OnEvent(DomainEvent.CERTIFICATION_CERTIFICATE_ISSUED, { async: true })
  async handle(event: CertificateIssuedEvent): Promise<void> {
    try {
      const student = await this.students.findById(event.studentId);
      if (!student) {
        this.log.warn(`Student ${event.studentId} not found — skipping dispatch`);
        return;
      }

      await this.createDispatch.executeForCertificate(
        event,
        {
          rollNo: (student as any).rollNo,
          dateOfBirth: (student as any).dateOfBirth,
          progressionId: 0, // Will be set from the event's certificateId context or progression lookup
          marksObtained: null,
        },
        event.targetOrderId,
      );
    } catch (err) {
      this.log.error(`Certificate dispatch failed for cert ${event.certificateId}: ${err}`);
    }
  }
}
```

> **Note on `progressionId`:** The `CertificateIssuedEvent` contains `certificateId` (the `student_level_progressions.id`). Update the listener to use `event.certificateId` as the `progressionId` (if the `approveCertificate` path emits the progression id in `certificateId`). Alternatively, add a `progressionId` field to `CertificateIssuedEvent` in `domain-events.classes.ts` and populate it in the progression service when emitting. Verify by reading `src/modules/certification/application/services/student-level-progression.service.ts` around `approveCertificate`.

- [ ] **Step 4: Create `id-card-dispatch.listener.ts`**

```typescript
// src/modules/order-management/application/listeners/id-card-dispatch.listener.ts
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DomainEvent } from '@shared/events/domain-events.enum';
import { IdCardIssuedEvent } from '@shared/events/domain-events.classes';
import { CreateDispatchOrderService } from '../services/create-dispatch-order.service';

@Injectable()
export class IdCardDispatchListener {
  private readonly log = new Logger(IdCardDispatchListener.name);

  constructor(private readonly createDispatch: CreateDispatchOrderService) {}

  @OnEvent(DomainEvent.ID_CARD_ISSUED, { async: true })
  async handle(event: IdCardIssuedEvent): Promise<void> {
    try {
      await this.createDispatch.executeForIdCard(event, event.targetOrderId);
    } catch (err) {
      this.log.error(`ID card dispatch failed for student ${event.studentId}: ${err}`);
    }
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

```bash
npx jest test/unit/dispatch-listeners.spec.ts --no-coverage
```
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/modules/order-management/application/listeners/certificate-dispatch.listener.ts \
        src/modules/order-management/application/listeners/id-card-dispatch.listener.ts \
        test/unit/dispatch-listeners.spec.ts
git commit -m "feat(order-management): add CertificateDispatchListener and IdCardDispatchListener"
```

---

## Task 7: idRequestedAt Column + Student ID Card Event Emission

**Files:**
- Modify: `src/modules/students/infrastructure/persistence/student.model.ts`
- Modify: `src/modules/students/domain/entities/student.entity.ts`
- Modify: `src/modules/students/infrastructure/repositories/student.repository.ts`
- Modify: `src/modules/students/application/services/student-id-card.service.ts`
- Test: `test/unit/student-id-card.service.spec.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// test/unit/student-id-card.service.spec.ts
jest.mock('../../src/modules/students/infrastructure/repositories/student.repository',
  () => ({ StudentRepository: class {} }));
jest.mock('../../src/modules/students/infrastructure/mappers/student.mapper',
  () => ({
    StudentMapper: {
      toDomain: (row: any) => ({
        issueIdCard: (date: string) => ({
          toIdUpdate: () => ({ idIssued: 'Issued', idIssueDate: date }),
          toProps: () => ({ ...row, idIssued: 'Issued', idIssueDate: date,
            name: row.name, rollNo: row.rollNo, dateOfBirth: row.dateOfBirth,
            franchiseId: row.franchiseId, franchiseeId: row.franchiseeId, programId: row.programId }),
        }),
      }),
    },
  }));
jest.mock('@nestjs/event-emitter', () => ({
  EventEmitter2: class {
    emit = jest.fn();
  },
}), { virtual: true });

import { StudentIdCardService } from '../../src/modules/students/application/services/student-id-card.service';
import { DomainEvent } from '../../src/shared-kernel/events/domain-events.enum';

describe('StudentIdCardService.issueIdCard', () => {
  let svc: StudentIdCardService;
  let repo: any;
  let events: any;

  beforeEach(() => {
    repo = {
      findById: jest.fn().mockResolvedValue({
        id: 5, name: 'Alice', rollNo: 'R1', dateOfBirth: '2010-01-01',
        franchiseId: 'F-1', franchiseeId: 10, programId: 3,
      }),
      updateIdStatus: jest.fn().mockResolvedValue(undefined),
    };
    events = { emit: jest.fn() };
    svc = new StudentIdCardService(repo, events);
  });

  it('emits ID_CARD_ISSUED after issuing', async () => {
    await svc.issueIdCard(5);
    expect(events.emit).toHaveBeenCalledWith(
      DomainEvent.ID_CARD_ISSUED,
      expect.objectContaining({ studentId: 5, studentName: 'Alice', franchiseId: 'F-1' }),
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx jest test/unit/student-id-card.service.spec.ts --no-coverage
```
Expected: FAIL — `events.emit` not called.

- [ ] **Step 3: Add `idRequestedAt` to `student.model.ts`**

After the existing `idIssueDate` attribute, add:
```typescript
  @Attribute(DataTypes.DATE)
  declare idRequestedAt: Date | null;
```

- [ ] **Step 4: Add `idRequestedAt` to `StudentProps` in `student.entity.ts` and set it in `requestIdCard()`**

In the `StudentProps` interface, add:
```typescript
  idRequestedAt: Date | null;
```

Update `requestIdCard()`:
```typescript
  requestIdCard(): StudentEntity {
    if (this.props.idIssued === 'Requested') throw new StudentIdAlreadyRequestedError();
    if (this.props.idIssued === 'Issued') throw new StudentIdAlreadyIssuedError();
    return new StudentEntity({ ...this.props, idIssued: 'Requested', idRequestedAt: new Date() });
  }
```

Add `idRequestedAt` to `toIdUpdate()`:
```typescript
  toIdUpdate(): { idIssued: IdCardStatus; idIssueDate: string | null; idRequestedAt?: Date | null } {
    return {
      idIssued: this.props.idIssued,
      idIssueDate: this.props.idIssueDate,
      idRequestedAt: this.props.idRequestedAt,
    };
  }
```

- [ ] **Step 5: Update `updateIdStatus()` in `student.repository.ts` to write `idRequestedAt`**

```typescript
  async updateIdStatus(
    studentId: number,
    status: IdCardStatus,
    issuedAt: string | null,
    requestedAt?: Date | null,
  ): Promise<void> {
    const patch: Record<string, unknown> = { idIssued: status, idIssueDate: issuedAt };
    if (requestedAt !== undefined) patch.idRequestedAt = requestedAt;
    await this.update({ id: studentId } as any, patch as any);
  }
```

- [ ] **Step 6: Update `student-id-card.service.ts` to inject `EventEmitter2` and emit `ID_CARD_ISSUED`**

Replace the entire file:
```typescript
// src/modules/students/application/services/student-id-card.service.ts
import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { StudentRepository } from '../../infrastructure/repositories/student.repository';
import { StudentMapper } from '../../infrastructure/mappers/student.mapper';
import { StudentNotFoundError } from '../../students.errors';
import { ErrorException } from '../../../../shared-kernel/errors/error-exception';
import { ListQueryDto } from '../../../../shared-kernel/pagination/pagination.dto';
import { DomainEvent } from '../../../../shared-kernel/events/domain-events.enum';
import { IdCardIssuedEvent } from '../../../../shared-kernel/events/domain-events.classes';

@Injectable()
export class StudentIdCardService {
  constructor(
    private readonly repo: StudentRepository,
    private readonly events: EventEmitter2,
  ) {}

  async requestIdCard(studentId: number, franchiseId: string) {
    const row = await this.repo.findById(studentId);
    if (!row) throw new StudentNotFoundError();
    if ((row as any).franchiseId !== franchiseId) throw new ErrorException('FORBIDDEN');
    const entity = StudentMapper.toDomain(row);
    const updated = entity.requestIdCard();
    const patch = updated.toIdUpdate();
    await this.repo.updateIdStatus(studentId, patch.idIssued, patch.idIssueDate, patch.idRequestedAt);
    return this.repo.findById(studentId);
  }

  async issueIdCard(studentId: number, targetOrderId?: number) {
    const row = await this.repo.findById(studentId);
    if (!row) throw new StudentNotFoundError();
    const entity = StudentMapper.toDomain(row);
    const today = new Date().toISOString().slice(0, 10);
    const updated = entity.issueIdCard(today);
    const patch = updated.toIdUpdate();
    await this.repo.updateIdStatus(studentId, patch.idIssued, patch.idIssueDate);

    const props = updated.toProps();
    this.events.emit(
      DomainEvent.ID_CARD_ISSUED,
      new IdCardIssuedEvent(
        studentId,
        (row as any).name,
        (row as any).rollNo,
        (row as any).dateOfBirth,
        (row as any).franchiseId,
        (row as any).franchiseeId ?? 0,
        (row as any).programId,
        targetOrderId,
      ),
    );

    return this.repo.findById(studentId);
  }

  async bulkDispatchIdCards(
    studentIds: number[],
    orderId?: number,
  ): Promise<{ succeeded: number[]; failed: number[] }> {
    const succeeded: number[] = [];
    const failed: number[] = [];
    for (const id of studentIds) {
      try {
        await this.issueIdCard(id, orderId);
        succeeded.push(id);
      } catch {
        failed.push(id);
      }
    }
    return { succeeded, failed };
  }

  listByIdStatus(status: 'Requested' | 'Issued', query: ListQueryDto = {}) {
    return this.repo.listByIdStatus(status, query);
  }

  listByIdStatusesForAdmin(statuses: Array<'Requested' | 'Issued'>, query: ListQueryDto = {}) {
    return this.repo.listByIdStatusesForAdmin(statuses, query);
  }

  listIdCardSummaries(query: ListQueryDto = {}) {
    return this.repo.listIdCardSummariesForAdmin(query);
  }
}
```

> **Note on `franchiseeId`:** The `Student` model does not currently have `franchiseeId`. The `IdCardIssuedEvent` needs it to create the order correctly. Two options: (a) look it up from `FranchiseRepository.findById(student.franchiseId)` to get `franchiseeId`, or (b) query the orders table for a recent order from this franchise. The simplest is to inject `FranchiseRepository` and call `findById(row.franchiseId)` — add it as a constructor dependency. Until this is wired, the service can set `franchiseeId: 0` as a placeholder and fix in the next commit.

- [ ] **Step 7: Run test to verify it passes**

```bash
npx jest test/unit/student-id-card.service.spec.ts --no-coverage
```
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add src/modules/students/infrastructure/persistence/student.model.ts \
        src/modules/students/domain/entities/student.entity.ts \
        src/modules/students/infrastructure/repositories/student.repository.ts \
        src/modules/students/application/services/student-id-card.service.ts \
        test/unit/student-id-card.service.spec.ts
git commit -m "feat(students): add idRequestedAt column, emit ID_CARD_ISSUED on issueIdCard, add bulkDispatchIdCards"
```

---

## Task 8: Bulk Dispatch Backend Endpoints

**Files:**
- Modify: `src/modules/certification/application/services/certificate-issuance.service.ts`
- Modify: `src/modules/certification/controllers/admin-auth.controller.ts`
- Modify: `src/modules/students/controllers/admin-auth.controller.ts`

- [ ] **Step 1: Add `bulkDispatchCertificates()` to `CertificateIssuanceService`**

Append to `src/modules/certification/application/services/certificate-issuance.service.ts`:
```typescript
  async bulkDispatchCertificates(
    ids: number[],
    adminId: number,
    orderId?: number,
  ): Promise<{ succeeded: number[]; failed: number[] }> {
    const succeeded: number[] = [];
    const failed: number[] = [];
    for (const id of ids) {
      try {
        await this.approveCertificate(id, adminId, orderId);
        succeeded.push(id);
      } catch {
        failed.push(id);
      }
    }
    return { succeeded, failed };
  }
```

Update `approveCertificate` signature to accept optional `targetOrderId`:
```typescript
  approveCertificate(id: number, adminId: number, targetOrderId?: number) {
    return this.progression.approveCertificate(id, adminId, targetOrderId);
  }
```

> **Note:** You must also update `StudentLevelProgressionService.approveCertificate` to accept and forward `targetOrderId` to the event emitter. Look for the `EventEmitter2.emit(DomainEvent.CERTIFICATION_CERTIFICATE_ISSUED, ...)` call in that service and add `targetOrderId` as the last constructor argument to `CertificateIssuedEvent`.

- [ ] **Step 2: Add `POST /certificates/bulk-dispatch` endpoint to `src/modules/certification/controllers/admin-auth.controller.ts`**

Read the file first to locate the class. Add import at the top:
```typescript
import { Body, Post } from '@nestjs/common';
// (already imported — verify)
```

Add the new method inside `CertificationAdminController`:
```typescript
  @Post('certificates/bulk-dispatch')
  bulkDispatch(
    @Body() dto: { ids: number[]; orderId?: number },
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.issuance.bulkDispatchCertificates(dto.ids, admin.sub, dto.orderId);
  }
```

- [ ] **Step 3: Add `POST /id-card/bulk-dispatch` endpoint to `src/modules/students/controllers/admin-auth.controller.ts`**

Add inside `IdCardAdminController`:
```typescript
  @Post('bulk-dispatch')
  bulkDispatch(@Body() dto: { studentIds: number[]; orderId?: number }) {
    return this.idCard.bulkDispatchIdCards(dto.studentIds, dto.orderId);
  }
```

- [ ] **Step 4: Commit**

```bash
git add src/modules/certification/application/services/certificate-issuance.service.ts \
        src/modules/certification/controllers/admin-auth.controller.ts \
        src/modules/students/controllers/admin-auth.controller.ts
git commit -m "feat: add bulkDispatchCertificates and bulkDispatchIdCards endpoints"
```

---

## Task 9: Order Query Service + Dispatch-Eligible Endpoint

**Files:**
- Modify: `src/modules/order-management/application/services/order-query.service.ts`
- Modify: `src/modules/order-management/controllers/admin-auth.controller.ts`
- Test: `test/unit/order-query-dispatch-eligible.spec.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// test/unit/order-query-dispatch-eligible.spec.ts
jest.mock('../../src/modules/order-management/infrastructure/repositories/order.repository',
  () => ({ OrderRepository: class {} }));
jest.mock('../../src/modules/order-management/infrastructure/repositories/order-line.repository',
  () => ({ OrderLineRepository: class {} }));
jest.mock('../../src/modules/order-management/infrastructure/repositories/shipment-read.repository',
  () => ({ ShipmentReadRepository: class {} }));

import { OrderQueryService } from '../../src/modules/order-management/application/services/order-query.service';

describe('OrderQueryService.listDispatchEligible', () => {
  let svc: OrderQueryService;
  let orders: any;

  beforeEach(() => {
    orders = { findFiltered: jest.fn() };
    svc = new OrderQueryService(orders, {} as any, {} as any);
  });

  it('queries by franchiseId and excludes CANCELLED status', async () => {
    orders.findFiltered.mockResolvedValue([
      { id: 1, referenceId: 'D-001', orderType: 'CERTIFICATE_DISPATCH',
        status: 'ACTIVE', createdAt: new Date(), shipment: null,
        dispatchItems: [{}] },
    ]);
    const result = await svc.listDispatchEligible('F-1');
    expect(orders.findFiltered).toHaveBeenCalledWith(
      expect.objectContaining({ franchiseId: 'F-1' }),
    );
    expect(result[0].referenceId).toBe('D-001');
    expect(result[0].itemCount).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx jest test/unit/order-query-dispatch-eligible.spec.ts --no-coverage
```
Expected: FAIL.

- [ ] **Step 3: Add `listDispatchEligible()` to `OrderQueryService`**

Read `src/modules/order-management/application/services/order-query.service.ts` to find the constructor signature and imports. Then append:

```typescript
  async listDispatchEligible(franchiseId: string): Promise<DispatchEligibleOrderView[]> {
    const rows = await this.orders.findFiltered({
      franchiseId,
      status: { [Op.ne]: 'CANCELLED' },
      orderType: { [Op.in]: ['CERTIFICATE_DISPATCH', 'ID_CARD_DISPATCH'] },
    } as any);

    return rows
      .filter((r: any) => {
        const shipment = r.shipment;
        if (!shipment) return true;
        return !['SHIPPED', 'DELIVERED', 'CANCELLED'].includes(shipment.status);
      })
      .map((r: any) => ({
        id: r.id,
        referenceId: r.referenceId,
        orderType: r.orderType,
        createdAt: r.createdAt,
        shipment: r.shipment ? { status: r.shipment.status } : null,
        itemCount: r.dispatchItems?.length ?? 0,
      }));
  }
```

Add the view type near the top of the service file (or a separate types file):
```typescript
export interface DispatchEligibleOrderView {
  id: number;
  referenceId: string;
  orderType: string;
  createdAt: Date;
  shipment: { status: string } | null;
  itemCount: number;
}
```

> **Note:** `OrderRepository.findFiltered` already exists. You may need to import `Op` from `@sequelize/core`. Check the existing imports at the top of `order-query.service.ts` and add `Op` if missing. Also ensure `findFiltered` includes the `shipment` and `dispatchItems` associations by passing `include` options — update the call to:
```typescript
    const rows = await (this.orders as any).findAll({
      where: {
        franchiseId,
        status: { [Op.ne]: 'CANCELLED' },
        orderType: { [Op.in]: ['CERTIFICATE_DISPATCH', 'ID_CARD_DISPATCH'] },
      },
      include: [
        { association: 'shipment', required: false },
        { association: 'dispatchItems', required: false },
      ],
      order: [['createdAt', 'DESC']],
    });
```

- [ ] **Step 4: Add the endpoint to admin controller**

In `src/modules/order-management/controllers/admin-auth.controller.ts`, add:

```typescript
  @Patch('dispatch-items/:itemId/attach')
  attachDispatchItem(
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body('orderId', ParseIntPipe) orderId: number,
  ) {
    return this.attachDispatchItem.execute(itemId, orderId);
  }

  @Get('dispatch-eligible')
  listDispatchEligible(@Query('franchiseId') franchiseId: string) {
    return this.queries.listDispatchEligible(franchiseId);
  }
```

Also add `AttachDispatchItemToOrderService` to the controller constructor and inject it. Read the existing constructor signature first.

- [ ] **Step 5: Run test to verify it passes**

```bash
npx jest test/unit/order-query-dispatch-eligible.spec.ts --no-coverage
```
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/modules/order-management/application/services/order-query.service.ts \
        src/modules/order-management/controllers/admin-auth.controller.ts \
        test/unit/order-query-dispatch-eligible.spec.ts
git commit -m "feat(order-management): add listDispatchEligible query and admin endpoints for dispatch"
```

---

## Task 10: GenerateDeliveryChallanService — Dispatch Order Types

**Files:**
- Modify: `src/modules/fulfillment/application/services/generate-delivery-challan.service.ts`

- [ ] **Step 1: Read the existing `execute()` method**

Open `src/modules/fulfillment/application/services/generate-delivery-challan.service.ts` lines 22–214 (already known from GitNexus). Locate the `execute()` method and the section that builds line items from `order.items`.

- [ ] **Step 2: Add dispatch-order type branch inside `execute()`**

Find the block that iterates `order.items` to build challan rows and add a conditional before it:

```typescript
    // Dispatch orders carry items in dispatchItems, not order_items
    if (
      order.orderType === 'CERTIFICATE_DISPATCH' ||
      order.orderType === 'ID_CARD_DISPATCH'
    ) {
      const dispatchItems: any[] = order.dispatchItems ?? [];
      const challanRows = dispatchItems.map((item: any) => ({
        itemName:
          item.itemType === 'CERTIFICATE'
            ? `Certificate – ${item.studentName} (Level ${item.levelId})`
            : `ID Card – ${item.studentName}`,
        itemCode:
          item.itemType === 'CERTIFICATE'
            ? `CERT/${item.progressionId}`
            : `IDCARD/${item.studentId}`,
        orderFor: `${item.studentName} | ${item.rollNo}`,
        orderQty: 1,
        unitPrice: 0,
      }));
      return this.buildHtml(order, challanRows);
    }
```

This block must be placed before the normal `order.items` branch. Ensure `order` is loaded with `include: [{ association: 'dispatchItems' }]` in the calling code (the `create-shipment` or `verify-shipment` service that invokes the challan generator).

- [ ] **Step 3: Commit**

```bash
git add src/modules/fulfillment/application/services/generate-delivery-challan.service.ts
git commit -m "feat(fulfillment): render CERTIFICATE_DISPATCH and ID_CARD_DISPATCH items in delivery challan"
```

---

## Task 11: Module Wiring

**Files:**
- Modify: `src/modules/order-management/order-management.module.ts`
- Modify: `src/modules/students/students.module.ts` (if EventEmitter2 is not already globally available)

- [ ] **Step 1: Register all new providers in `order-management.module.ts`**

Replace the providers and exports arrays:
```typescript
import { DispatchOrderItemRepository } from './infrastructure/repositories/dispatch-order-item.repository';
import { CreateDispatchOrderService } from './application/services/create-dispatch-order.service';
import { AttachDispatchItemToOrderService } from './application/services/attach-dispatch-item-to-order.service';
import { CertificateDispatchListener } from './application/listeners/certificate-dispatch.listener';
import { IdCardDispatchListener } from './application/listeners/id-card-dispatch.listener';
```

In the `providers` array, add after `ShipmentCancelledListener`:
```typescript
    DispatchOrderItemRepository,
    CreateDispatchOrderService,
    AttachDispatchItemToOrderService,
    CertificateDispatchListener,
    IdCardDispatchListener,
```

In the `exports` array, add:
```typescript
    CreateDispatchOrderService,
    AttachDispatchItemToOrderService,
    DispatchOrderItemRepository,
```

- [ ] **Step 2: Ensure `EventEmitter2` is injectable in `StudentIdCardService`**

`EventEmitter2` is registered globally by `EventEmitterModule.forRoot()` in `AppModule`. It is injected by type — no import needed in `StudentsModule`. If `StudentIdCardService` constructor now takes `EventEmitter2`, NestJS will resolve it automatically.

Verify `StudentsModule` providers list includes `StudentIdCardService` (it should already). No change needed unless you see a "Cannot find provider" error.

- [ ] **Step 3: Commit**

```bash
git add src/modules/order-management/order-management.module.ts
git commit -m "feat(order-management): register new dispatch providers in module"
```

---

## Task 12: Frontend — BulkDispatchPickerModal Component

**Files:**
- Create: `IPA-frontend/components/shared/BulkDispatchPickerModal.tsx`

- [ ] **Step 1: Create the component**

```typescript
// IPA-frontend/components/shared/BulkDispatchPickerModal.tsx
"use client";

import React, { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DispatchItem {
  id: number;
  label: string;
  sublabel?: string;
  requestDate: string;
}

export interface DispatchEligibleOrder {
  id: number;
  referenceId: string;
  orderType: string;
  createdAt: string;
  shipment: { status: string } | null;
}

interface BulkDispatchPickerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  items: DispatchItem[];
  eligibleOrders: DispatchEligibleOrder[];
  isLoadingOrders: boolean;
  onConfirm: (selectedIds: number[], orderId: number | null) => Promise<void>;
}

export function BulkDispatchPickerModal({
  open,
  onOpenChange,
  title,
  items,
  eligibleOrders,
  isLoadingOrders,
  onConfirm,
}: BulkDispatchPickerModalProps) {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [search, setSearch] = useState("");
  const [orderMode, setOrderMode] = useState<"new" | "existing">("new");
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const filtered = useMemo(
    () =>
      items.filter(
        (i) =>
          i.label.toLowerCase().includes(search.toLowerCase()) ||
          (i.sublabel ?? "").toLowerCase().includes(search.toLowerCase()),
      ),
    [items, search],
  );

  function toggle(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function deselect(id: number) {
    setSelectedIds((prev) => prev.filter((x) => x !== id));
  }

  const isConfirmDisabled =
    selectedIds.length === 0 ||
    isSubmitting ||
    (orderMode === "existing" && selectedOrderId === null);

  async function handleConfirm() {
    setIsSubmitting(true);
    try {
      await onConfirm(selectedIds, orderMode === "existing" ? selectedOrderId : null);
      setSelectedIds([]);
      setSearch("");
      setOrderMode("new");
      setSelectedOrderId(null);
      onOpenChange(false);
    } finally {
      setIsSubmitting(false);
    }
  }

  const selectedItems = items.filter((i) => selectedIds.includes(i.id));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {/* Section 1 — Temporarily selected */}
          {selectedItems.length > 0 && (
            <div className="rounded-md bg-emerald-50 border border-emerald-200 p-3">
              <p className="text-xs text-emerald-700 mb-2 font-medium">
                {selectedItems.length} selected — not yet dispatched
              </p>
              <div className="flex flex-wrap gap-2">
                {selectedItems.map((item) => (
                  <Badge
                    key={item.id}
                    variant="secondary"
                    className="bg-emerald-100 text-emerald-800 flex items-center gap-1"
                  >
                    {item.label}
                    {item.sublabel && (
                      <span className="text-emerald-600">{item.sublabel}</span>
                    )}
                    <button
                      onClick={() => deselect(item.id)}
                      className="ml-1 hover:text-red-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {/* Section 2 — Searchable student list */}
          <div>
            <Input
              placeholder="Search by name or roll no..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="mb-2"
            />
            <div className="border rounded-md max-h-52 overflow-y-auto">
              {filtered.length === 0 ? (
                <p className="text-sm text-muted-foreground p-4 text-center">
                  No items match your search.
                </p>
              ) : (
                filtered.map((item) => {
                  const checked = selectedIds.includes(item.id);
                  return (
                    <label
                      key={item.id}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-muted/50 border-b last:border-0",
                        checked && "bg-emerald-50",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(item.id)}
                        className="h-4 w-4"
                      />
                      <span className="flex-1 text-sm font-medium">{item.label}</span>
                      {item.sublabel && (
                        <span className="text-xs text-muted-foreground">{item.sublabel}</span>
                      )}
                      <span className="text-xs text-muted-foreground">{item.requestDate}</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {/* Section 3 — Order assignment */}
          <div className="space-y-2">
            <p className="text-sm font-medium">Dispatch as</p>
            <div className="space-y-1">
              <label className="flex items-center gap-2 cursor-pointer text-sm">
                <input
                  type="radio"
                  name="orderMode"
                  checked={orderMode === "new"}
                  onChange={() => { setOrderMode("new"); setSelectedOrderId(null); }}
                  className="h-4 w-4"
                />
                Create as new dispatch order
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-sm">
                <input
                  type="radio"
                  name="orderMode"
                  checked={orderMode === "existing"}
                  onChange={() => setOrderMode("existing")}
                  className="h-4 w-4"
                />
                Add to existing order
              </label>
            </div>

            {orderMode === "existing" && (
              <div className="border rounded-md max-h-40 overflow-y-auto mt-2">
                {isLoadingOrders ? (
                  <p className="text-sm text-muted-foreground p-3">Loading orders…</p>
                ) : eligibleOrders.length === 0 ? (
                  <p className="text-sm text-muted-foreground p-3">
                    No eligible orders found for this franchise.
                  </p>
                ) : (
                  eligibleOrders.map((order) => (
                    <label
                      key={order.id}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-muted/50 border-b last:border-0 text-sm",
                        selectedOrderId === order.id && "bg-blue-50",
                      )}
                    >
                      <input
                        type="radio"
                        name="selectedOrder"
                        checked={selectedOrderId === order.id}
                        onChange={() => setSelectedOrderId(order.id)}
                        className="h-4 w-4"
                      />
                      <span className="font-medium">{order.referenceId}</span>
                      <span className="text-muted-foreground">{order.orderType}</span>
                      <span className="text-muted-foreground">
                        {order.shipment?.status ?? "Awaiting shipment"}
                      </span>
                      <span className="ml-auto text-muted-foreground text-xs">
                        {new Date(order.createdAt).toLocaleDateString()}
                      </span>
                    </label>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={isConfirmDisabled}
            className="bg-emerald-600 hover:bg-emerald-700"
          >
            {isSubmitting
              ? "Dispatching…"
              : `Dispatch ${selectedIds.length > 0 ? selectedIds.length + " " : ""}${title}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 2: Export from the shared components index (if one exists)**

Check `IPA-frontend/components/shared/index.ts` or `index.tsx`. If it exists, add:
```typescript
export { BulkDispatchPickerModal } from './BulkDispatchPickerModal';
export type { DispatchItem, DispatchEligibleOrder } from './BulkDispatchPickerModal';
```

- [ ] **Step 3: Commit**

```bash
git add IPA-frontend/components/shared/BulkDispatchPickerModal.tsx
# include index.ts if modified
git commit -m "feat(frontend): add BulkDispatchPickerModal shared component"
```

---

## Task 13: Frontend Services + Hooks

**Files:**
- Modify: `IPA-frontend/services/student.service.ts`
- Modify: `IPA-frontend/hooks/api/student.hooks.ts`

- [ ] **Step 1: Add service functions to `student.service.ts`**

Open the file and append three new exported functions after the existing exports:

```typescript
// ---- Dispatch endpoints ----

export interface BulkDispatchResult {
  succeeded: number[];
  failed: number[];
}

export interface DispatchEligibleOrder {
  id: number;
  referenceId: string;
  orderType: string;
  createdAt: string;
  shipment: { status: string } | null;
  itemCount: number;
}

export async function bulkDispatchCertificates(dto: {
  ids: number[];
  orderId?: number;
}): Promise<BulkDispatchResult> {
  const res = await apiClient.post("/admin/certification/certificates/bulk-dispatch", dto);
  return res.data;
}

export async function bulkDispatchIdCards(dto: {
  studentIds: number[];
  orderId?: number;
}): Promise<BulkDispatchResult> {
  const res = await apiClient.post("/admin/id-card/bulk-dispatch", dto);
  return res.data;
}

export async function getDispatchEligibleOrders(
  franchiseId: string,
): Promise<DispatchEligibleOrder[]> {
  const res = await apiClient.get(`/admin/orders/dispatch-eligible`, {
    params: { franchiseId },
  });
  return res.data;
}
```

> **Note:** Replace `apiClient` with whatever the existing HTTP client is called in this file (check the top of the file — it may be `axios`, a custom `api` instance, or `fetch`).

- [ ] **Step 2: Add hooks to `student.hooks.ts`**

Add three new exports after the existing hooks:

```typescript
// ---- Dispatch mutations + queries ----

export function useBulkDispatchCertificates() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: bulkDispatchCertificates,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.studentAdmin.adminCertSummaries() });
      qc.invalidateQueries({ queryKey: ["adminCertificates"] });
    },
  });
}

export function useBulkDispatchIdCards() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: bulkDispatchIdCards,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.studentAdmin.requestedIds });
      qc.invalidateQueries({ queryKey: queryKeys.studentAdmin.issuedIds });
    },
  });
}

export function useDispatchEligibleOrders(franchiseId: string, enabled = false) {
  return useQuery({
    queryKey: ["dispatchEligibleOrders", franchiseId],
    queryFn: () => getDispatchEligibleOrders(franchiseId),
    enabled: enabled && !!franchiseId,
  });
}
```

Add these to the import block at the top:
```typescript
import {
  // ...existing imports...
  bulkDispatchCertificates,
  bulkDispatchIdCards,
  getDispatchEligibleOrders,
} from "@/services/student.service";
```

> **Note on query keys:** Look at `hooks/api/query-keys.ts` and use the correct key functions. The `queryKeys.studentAdmin.adminCertSummaries()` may not exist — use the correct key for certificate summary invalidation. Run a search for `adminCert` in the file to find the right key name.

- [ ] **Step 3: Commit**

```bash
git add IPA-frontend/services/student.service.ts \
        IPA-frontend/hooks/api/student.hooks.ts
git commit -m "feat(frontend): add bulkDispatch service functions and hooks"
```

---

## Task 14: Frontend — FranchiseCertificateDetails Update

**Files:**
- Modify: `IPA-frontend/app/admin/certificate-requests/components/FranchiseCertificateDetails.tsx`

- [ ] **Step 1: Add state + imports**

At the top of the file, add imports:
```typescript
import { BulkDispatchPickerModal, type DispatchItem } from "@/components/shared/BulkDispatchPickerModal";
import {
  useBulkDispatchCertificates,
  useDispatchEligibleOrders,
} from "@/hooks/api/student.hooks";
```

Inside the component, add state:
```typescript
  const [dateFilter, setDateFilter] = useState<string>("");
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false);

  const bulkDispatch = useBulkDispatchCertificates();
  const { data: eligibleOrders = [], isLoading: isLoadingOrders } = useDispatchEligibleOrders(
    franchiseId,
    dispatchModalOpen,
  );
```

- [ ] **Step 2: Build `pendingDispatchItems` for the modal from the fetched `data`**

Inside the component (after the `useAdminCertificateDetails` hook call):
```typescript
  const pendingDispatchItems: DispatchItem[] = useMemo(() => {
    const rows = (data?.rows ?? []) as AdminCertificateRequest[];
    return rows
      .filter((r) => {
        if (r.status !== "Pending") return false;
        if (!dateFilter) return true;
        return r.requestDate?.slice(0, 10) === dateFilter;
      })
      .map((r) => ({
        id: r.id,
        label: r.studentName ?? String(r.studentId),
        sublabel: r.rollNo,
        requestDate: r.requestDate?.slice(0, 10) ?? "",
      }));
  }, [data, dateFilter]);
```

- [ ] **Step 3: Add date filter input and Dispatch Certificates button to the filter row**

Find the JSX section that renders the status filter buttons (search for `statusFilter` in the JSX). Add the date input and button alongside it:

```tsx
  {/* Date filter */}
  <input
    type="date"
    value={dateFilter}
    onChange={(e) => setDateFilter(e.target.value)}
    className="h-9 rounded-md border border-input bg-background px-3 text-sm"
  />
  <Button
    size="sm"
    variant="outline"
    className="border-emerald-500 text-emerald-700 hover:bg-emerald-50"
    onClick={() => setDispatchModalOpen(true)}
    disabled={pendingDispatchItems.length === 0}
  >
    Dispatch Certificates
  </Button>
```

- [ ] **Step 4: Render the modal**

At the bottom of the component's return JSX (before the closing fragment/div), add:
```tsx
  <BulkDispatchPickerModal
    open={dispatchModalOpen}
    onOpenChange={setDispatchModalOpen}
    title="Certificates"
    items={pendingDispatchItems}
    eligibleOrders={eligibleOrders}
    isLoadingOrders={isLoadingOrders}
    onConfirm={async (selectedIds, orderId) => {
      await bulkDispatch.mutateAsync({ ids: selectedIds, orderId: orderId ?? undefined });
      detailsQuery.refetch();
    }}
  />
```

> **Note:** `detailsQuery` is the return value of `useAdminCertificateDetails(...)`. Verify the variable name used in the component (it may be named differently — look for the `useQuery` return that provides `data`). If the hook returns `query`, use `query.refetch()`.

- [ ] **Step 5: Commit**

```bash
git add IPA-frontend/app/admin/certificate-requests/components/FranchiseCertificateDetails.tsx
git commit -m "feat(frontend): add date filter and Dispatch Certificates button to FranchiseCertificateDetails"
```

---

## Task 15: Frontend — FranchiseIdDetails Update

**Files:**
- Modify: `IPA-frontend/app/admin/id-requests/components/FranchiseIdDetails.tsx`

The changes mirror Task 14 exactly — replace "Certificates" with "ID Cards" and wire to `useBulkDispatchIdCards`.

- [ ] **Step 1: Read the file first**

```bash
# Confirm path
ls IPA-frontend/app/admin/id-requests/components/
```

- [ ] **Step 2: Add imports**

```typescript
import { BulkDispatchPickerModal, type DispatchItem } from "@/components/shared/BulkDispatchPickerModal";
import {
  useBulkDispatchIdCards,
  useDispatchEligibleOrders,
} from "@/hooks/api/student.hooks";
```

- [ ] **Step 3: Add state and hooks**

```typescript
  const [dateFilter, setDateFilter] = useState<string>("");
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false);

  const bulkDispatch = useBulkDispatchIdCards();
  const { data: eligibleOrders = [], isLoading: isLoadingOrders } = useDispatchEligibleOrders(
    franchiseId,
    dispatchModalOpen,
  );
```

- [ ] **Step 4: Build `pendingDispatchItems` from `Requested` students**

```typescript
  const pendingDispatchItems: DispatchItem[] = useMemo(() => {
    const rows = (data?.rows ?? []) as any[];
    return rows
      .filter((r) => {
        if (r.idIssued !== "Requested") return false;
        if (!dateFilter) return true;
        const reqDate = r.idRequestedAt
          ? new Date(r.idRequestedAt).toISOString().slice(0, 10)
          : "";
        return reqDate === dateFilter;
      })
      .map((r) => ({
        id: r.id,
        label: r.name,
        sublabel: r.rollNo,
        requestDate: r.idRequestedAt
          ? new Date(r.idRequestedAt).toISOString().slice(0, 10)
          : "",
      }));
  }, [data, dateFilter]);
```

- [ ] **Step 5: Add date filter input and button to filter row**

```tsx
  <input
    type="date"
    value={dateFilter}
    onChange={(e) => setDateFilter(e.target.value)}
    className="h-9 rounded-md border border-input bg-background px-3 text-sm"
  />
  <Button
    size="sm"
    variant="outline"
    className="border-blue-500 text-blue-700 hover:bg-blue-50"
    onClick={() => setDispatchModalOpen(true)}
    disabled={pendingDispatchItems.length === 0}
  >
    Dispatch ID Cards
  </Button>
```

- [ ] **Step 6: Render the modal**

```tsx
  <BulkDispatchPickerModal
    open={dispatchModalOpen}
    onOpenChange={setDispatchModalOpen}
    title="ID Cards"
    items={pendingDispatchItems}
    eligibleOrders={eligibleOrders}
    isLoadingOrders={isLoadingOrders}
    onConfirm={async (selectedIds, orderId) => {
      await bulkDispatch.mutateAsync({
        studentIds: selectedIds,
        orderId: orderId ?? undefined,
      });
      detailsQuery.refetch();
    }}
  />
```

- [ ] **Step 7: Commit**

```bash
git add IPA-frontend/app/admin/id-requests/components/FranchiseIdDetails.tsx
git commit -m "feat(frontend): add date filter and Dispatch ID Cards button to FranchiseIdDetails"
```

---

## Self-Review Checklist

**Spec coverage:**
| Requirement | Task |
|---|---|
| CERTIFICATE_DISPATCH / ID_CARD_DISPATCH OrderType | Task 1 |
| ID_CARD_ISSUED event + IdCardIssuedEvent | Task 1 |
| dispatch_order_items table | Task 2 |
| DispatchOrderItemRepository | Task 3 |
| CreateDispatchOrderService (cert + ID card entry points) | Task 4 |
| AttachDispatchItemToOrderService | Task 5 |
| CertificateDispatchListener | Task 6 |
| IdCardDispatchListener | Task 6 |
| idRequestedAt column | Task 7 |
| StudentIdCardService emits ID_CARD_ISSUED | Task 7 |
| bulkDispatchCertificates service + endpoint | Task 8 |
| bulkDispatchIdCards service + endpoint | Task 7 + 8 |
| listDispatchEligible query + endpoint | Task 9 |
| attach dispatch item endpoint | Task 9 |
| Delivery challan for dispatch order types | Task 10 |
| Module wiring | Task 11 |
| BulkDispatchPickerModal | Task 12 |
| Frontend services + hooks | Task 13 |
| FranchiseCertificateDetails updates | Task 14 |
| FranchiseIdDetails updates | Task 15 |

**Known gaps to resolve during implementation:**
1. `progressionId` on `CertificateDispatchListener` — verify that `CertificateIssuedEvent.certificateId` is the progression id, or add a `progressionId` field to the event payload.
2. `franchiseeId` in `StudentIdCardService.issueIdCard` — students don't have `franchiseeId`; inject `FranchiseRepository` to look it up by `franchiseId`.
3. `OrderRepository.create()` — verify the method exists on `OrderRepository` as a plain insert (not `createAggregate`). If only `createAggregate` exists, add a `createRaw()` bypass.
4. `ShipmentReadRepository.findByOrderId()` — verify the exact method name in `src/modules/order-management/infrastructure/repositories/shipment-read.repository.ts`.
5. `students.module.ts` — confirm `EventEmitter2` is globally available (it is if `EventEmitterModule.forRoot()` is called in `AppModule` with `global: true`).
6. Query keys for cache invalidation in `student.hooks.ts` — verify `queryKeys.studentAdmin.adminCertSummaries()` exists; search `hooks/api/query-keys.ts` for the correct name.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-05-13-certificate-id-card-dispatch.md`.

**Two execution options:**

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration.

**2. Inline Execution** — Execute tasks in this session using `executing-plans`, batch execution with checkpoints.

**Which approach?**
