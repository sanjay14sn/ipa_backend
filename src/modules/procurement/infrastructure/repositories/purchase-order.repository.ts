import { Injectable } from '@nestjs/common';
import { Op, Transaction } from '@sequelize/core';
import { PurchaseOrderStatus } from '@shared/enums/domain.enums';
import {
  PurchaseOrderAggregate,
  PurchaseOrderLineProps,
} from '../../domain/entities/purchase-order.aggregate';
import { PurchaseReceiptEntity } from '../../domain/entities/purchase-receipt.entity';
import { IPurchaseOrderRepository } from '../../domain/interfaces/i-purchase-order.repository';
import { RepositoryCommandOptions } from '../../domain/interfaces/repository-options';
import { PurchaseOrderMapper } from '../mappers/purchase-order.mapper';
import { PurchaseOrderLine } from '../persistence/purchase-order-line.model';
import { PurchaseOrder } from '../persistence/purchase-order.model';
import { PurchaseReceiptLine } from '../persistence/purchase-receipt-line.model';
import { PurchaseReceipt } from '../persistence/purchase-receipt.model';

@Injectable()
export class PurchaseOrderRepository implements IPurchaseOrderRepository {
  constructor() {}

  async create(
    order: PurchaseOrderAggregate,
    options?: RepositoryCommandOptions,
  ) {
    const transaction = options?.transaction as Transaction | undefined;
    const props = order.toProps();
    const row = (await PurchaseOrder.create(
      PurchaseOrderMapper.toPersistence(order) as any,
      transaction ? ({ transaction } as any) : undefined,
    )) as PurchaseOrder;

    await this.syncLines(row.id, props.lines, transaction);

    return (await this.findById(row.id, options))!;
  }

  async findById(
    id: number,
    options?: RepositoryCommandOptions,
  ): Promise<PurchaseOrderAggregate | null> {
    const transaction = options?.transaction as Transaction | undefined;
    const row = (await PurchaseOrder.findByPk(
      id,
      transaction ? ({ transaction } as any) : undefined,
    )) as PurchaseOrder | null;
    if (!row) {
      return null;
    }

    const lines = (await PurchaseOrderLine.findAll({
      where: { purchaseOrderId: id } as any,
      order: [['id', 'ASC']],
      ...(transaction ? { transaction } : {}),
    } as any)) as PurchaseOrderLine[];

    return PurchaseOrderMapper.toDomain(
      row,
      lines.map((line) => ({
        inventoryItemId: line.inventoryItemId,
        orderedQty: line.orderedQty,
        receivedQty: line.receivedQty,
        unitCost: Number(line.unitCost ?? 0),
      })),
    );
  }

  async findOpenDraftBySupplierAndSignal(
    supplierId: number,
    inventoryItemId: number,
    options?: RepositoryCommandOptions,
  ): Promise<PurchaseOrderAggregate | null> {
    const transaction = options?.transaction as Transaction | undefined;
    const drafts = (await PurchaseOrder.findAll({
      where: {
        supplierId,
        status: PurchaseOrderStatus.DRAFT,
      } as any,
      order: [['updatedAt', 'DESC']],
      ...(transaction ? { transaction } : {}),
    } as any)) as PurchaseOrder[];

    if (drafts.length === 0) {
      return null;
    }

    const draftIds = drafts.map((draft) => draft.id);
    const lines = (await PurchaseOrderLine.findAll({
      where: {
        purchaseOrderId: { [Op.in]: draftIds },
        inventoryItemId,
      } as any,
      ...(transaction ? { transaction } : {}),
    } as any)) as PurchaseOrderLine[];
    const matchingOrderIds = new Set(lines.map((line) => line.purchaseOrderId));
    const matching = drafts.find((draft) => matchingOrderIds.has(draft.id));

    return matching ? this.findById(matching.id, options) : null;
  }

  async update(
    order: PurchaseOrderAggregate,
    options?: RepositoryCommandOptions,
  ) {
    const transaction = options?.transaction as Transaction | undefined;
    const props = order.toProps();
    const row = (await PurchaseOrder.findByPk(
      props.id!,
      transaction ? ({ transaction } as any) : undefined,
    )) as PurchaseOrder | null;
    if (!row) {
      return null;
    }
    await row.update(
      PurchaseOrderMapper.toPersistence(order) as any,
      transaction ? ({ transaction } as any) : undefined,
    );
    await this.syncLines(props.id!, props.lines, transaction);

    return (await this.findById(props.id!, options))!;
  }

  async createReceipt(
    receipt: PurchaseReceiptEntity,
    options?: RepositoryCommandOptions,
  ) {
    const transaction = options?.transaction as Transaction | undefined;
    const props = receipt.toProps();

    const row = await PurchaseReceipt.create(
      {
        purchaseOrderId: props.purchaseOrderId,
        supplierId: props.supplierId,
        receivedBy: props.receivedBy,
      } as any,
      transaction ? { transaction } : undefined,
    );

    if (props.lines.length) {
      await PurchaseReceiptLine.bulkCreate(
        props.lines.map((line) => ({
          purchaseReceiptId: row.id,
          inventoryItemId: line.inventoryItemId,
          receivedQty: line.receivedQty,
          rejectedQty: line.rejectedQty,
          unitCost: line.unitCost,
        })) as any,
        transaction ? { transaction } : undefined,
      );
    }

    return receipt.withId(row.id, (row as any).createdAt ?? null);
  }

  private async syncLines(
    purchaseOrderId: number,
    lines: PurchaseOrderLineProps[],
    transaction?: Transaction,
  ) {
    if (!lines.length) {
      return;
    }

    const existingRows = (await PurchaseOrderLine.findAll({
      where: { purchaseOrderId } as any,
      ...(transaction ? { transaction } : {}),
    } as any)) as PurchaseOrderLine[];

    for (const line of lines) {
      const existing = existingRows.find(
        (row) => row.inventoryItemId === line.inventoryItemId,
      );
      const payload = {
        purchaseOrderId,
        inventoryItemId: line.inventoryItemId,
        orderedQty: line.orderedQty,
        receivedQty: line.receivedQty,
        unitCost: line.unitCost,
      };

      if (existing) {
        await existing.update(
          payload as any,
          transaction ? { transaction } : undefined,
        );
      } else {
        await PurchaseOrderLine.create(
          payload as any,
          transaction ? { transaction } : undefined,
        );
      }
    }
  }
}
