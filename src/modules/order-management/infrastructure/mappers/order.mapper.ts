import { OrderAggregate } from '../../domain/entities/order.aggregate';
import { OrderLineRecord } from '../persistence/order-line.model';
import { OrderRecord } from '../persistence/order.model';

export class OrderMapper {
  static toDomain(record: OrderRecord, lines: OrderLineRecord[]) {
    return new OrderAggregate({
      id: record.id,
      referenceId: record.referenceId,
      franchiseId: record.franchiseId,
      franchiseeId: record.franchiseeId,
      programId: record.programId ?? null,
      orderType: record.orderType,
      paymentStatus: record.paymentStatus,
      status: record.status,
      allocationStatus: record.allocationStatus,
      fulfillmentStatus: record.fulfillmentStatus,
      totalAmount: Number(record.totalAmount ?? 0),
      notes: record.notes ?? null,
      invoicePreview:
        record.invoicePreview != null && typeof record.invoicePreview === 'object'
          ? (record.invoicePreview as Record<string, unknown>)
          : null,
      createdBy: record.createdBy,
      paidAt: record.paidAt,
      readyToShipAt: record.readyToShipAt,
      backorderedAt: record.backorderedAt,
      cancelledAt: record.cancelledAt,
      lines: lines.map((line) => ({
        id: line.id,
        inventoryItemId: line.inventoryItemId,
        quantity: line.quantity,
        unitPrice: Number(line.unitPrice ?? 0),
        totalPrice: Number(line.totalPrice ?? 0),
        studentId: line.studentId,
        instructorId: line.instructorId,
        reservedQty: line.reservedQty,
        backorderedQty: line.backorderedQty,
        fulfilledQty: line.fulfilledQty,
      })),
    });
  }

  static toPersistence(order: OrderAggregate) {
    const { lines, ...rest } = order.toProps();
    return rest;
  }
}
