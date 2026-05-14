import type { OrderLineProps } from "../entities/order.aggregate";

function roundToTwoDecimals(value: number): number {
  return Number(Math.round((value + Number.EPSILON) * 100) / 100);
}

/**
 * Merges order lines that share the same `inventoryItemId` for unified persistence
 * (single row per SKU before insert).
 */
export function clubOrderLinesForUnifiedPersistence(
  lines: OrderLineProps[],
): OrderLineProps[] {
  const byInventoryItemId = new Map<number, OrderLineProps[]>();

  for (const line of lines) {
    const bucket = byInventoryItemId.get(line.inventoryItemId);
    if (bucket) {
      bucket.push(line);
    } else {
      byInventoryItemId.set(line.inventoryItemId, [line]);
    }
  }

  const inventoryItemIds = [...byInventoryItemId.keys()].sort((a, b) => a - b);

  return inventoryItemIds.map((inventoryItemId) => {
    const group = byInventoryItemId.get(inventoryItemId)!;

    let quantity = 0;
    let reservedQty = 0;
    let backorderedQty = 0;
    let fulfilledQty = 0;
    let totalPrice = 0;

    for (const line of group) {
      quantity += line.quantity;
      reservedQty += line.reservedQty;
      backorderedQty += line.backorderedQty;
      fulfilledQty += line.fulfilledQty;
      totalPrice += line.totalPrice;
    }

    const unitPrice =
      quantity > 0 ? roundToTwoDecimals(totalPrice / quantity) : 0;

    return {
      inventoryItemId,
      quantity,
      unitPrice,
      totalPrice,
      studentId: null,
      instructorId: null,
      reservedQty,
      backorderedQty,
      fulfilledQty,
    };
  });
}
