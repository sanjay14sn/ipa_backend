import { PurchaseOrderAggregate } from '../entities/purchase-order.aggregate';
import { PurchaseReceiptEntity } from '../entities/purchase-receipt.entity';
import { RepositoryCommandOptions } from './repository-options';

export const PURCHASE_ORDER_REPOSITORY = Symbol('IPurchaseOrderRepository');

export interface IPurchaseOrderRepository {
  findById(
    id: number,
    options?: RepositoryCommandOptions,
  ): Promise<PurchaseOrderAggregate | null>;
  findOpenDraftBySupplierAndSignal(
    supplierId: number,
    inventoryItemId: number,
    options?: RepositoryCommandOptions,
  ): Promise<PurchaseOrderAggregate | null>;
  create(
    order: PurchaseOrderAggregate,
    options?: RepositoryCommandOptions,
  ): Promise<PurchaseOrderAggregate>;
  update(
    order: PurchaseOrderAggregate,
    options?: RepositoryCommandOptions,
  ): Promise<PurchaseOrderAggregate>;
  createReceipt(
    receipt: PurchaseReceiptEntity,
    options?: RepositoryCommandOptions,
  ): Promise<PurchaseReceiptEntity>;
}
