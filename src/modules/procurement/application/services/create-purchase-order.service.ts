import { Injectable } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { PurchaseOrderStatus } from '@shared/enums/domain.enums';
import { CreatePurchaseOrderDto } from '../dto/create-purchase-order.dto';
import { PurchaseOrderAggregate } from '../../domain/entities/purchase-order.aggregate';
import {
  IPurchaseOrderRepository,
  PURCHASE_ORDER_REPOSITORY,
} from '../../domain/interfaces/i-purchase-order.repository';

@Injectable()
export class CreatePurchaseOrderService {
  constructor(
    @Inject(PURCHASE_ORDER_REPOSITORY)
    private readonly orders: IPurchaseOrderRepository,
  ) {}

  async execute(dto: CreatePurchaseOrderDto, adminId: number) {
    const totalCost = dto.lines.reduce(
      (sum, line) => sum + line.orderedQty * line.unitCost,
      0,
    );

    return this.orders.create(
      PurchaseOrderAggregate.create({
        supplierId: dto.supplierId,
        referenceNo: dto.referenceNo ?? null,
        status: PurchaseOrderStatus.CONFIRMED,
        totalCost,
        expectedDeliveryAt: dto.expectedDeliveryAt ?? null,
        notes: dto.notes ?? null,
        createdBy: adminId,
        lines: dto.lines.map((line) => ({
          inventoryItemId: line.inventoryItemId,
          orderedQty: line.orderedQty,
          receivedQty: 0,
          unitCost: line.unitCost,
        })),
      }),
    );
  }
}
