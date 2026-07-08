import {
  OrderAggregate,
  OrderLineCategory,
} from "../../domain/entities/order.aggregate";
import { OrderLineRecord } from "../persistence/order-line.model";
import { OrderRecord } from "../persistence/order.model";

const ORDER_LINE_CATEGORIES = new Set<OrderLineCategory>([
  "ROYALTY",
  "MATERIAL",
  "KIT",
  "FEE",
]);

function normaliseLineCategory(
  value: string | null | undefined,
): OrderLineCategory | null {
  if (!value) return null;
  return ORDER_LINE_CATEGORIES.has(value as OrderLineCategory)
    ? (value as OrderLineCategory)
    : null;
}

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
      subtotalAmount:
        record.subtotalAmount != null
          ? Number(record.subtotalAmount)
          : Number(record.totalAmount ?? 0),
      gstAmount: record.gstAmount != null ? Number(record.gstAmount) : 0,
      isGstInclusive:
        record.isGstInclusive != null ? Boolean(record.isGstInclusive) : true,
      notes: record.notes ?? null,
      invoicePreview:
        record.invoicePreview != null &&
        typeof record.invoicePreview === "object"
          ? (record.invoicePreview as Record<string, unknown>)
          : null,
      createdBy: record.createdBy,
      allocationLocationId: record.allocationLocationId ?? null,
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
        unitNetPrice:
          line.unitNetPrice != null ? Number(line.unitNetPrice) : null,
        unitGstAmount:
          line.unitGstAmount != null ? Number(line.unitGstAmount) : 0,
        lineGstAmount:
          line.lineGstAmount != null ? Number(line.lineGstAmount) : 0,
        lineCategory: normaliseLineCategory(line.lineCategory),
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
