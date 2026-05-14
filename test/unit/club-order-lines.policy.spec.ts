import { clubOrderLinesForUnifiedPersistence } from "@order-management/domain/policies/club-order-lines.policy";
import type { OrderLineProps } from "@order-management/domain/entities/order.aggregate";

describe("clubOrderLinesForUnifiedPersistence", () => {
  it("clubs two lines with the same inventoryItemId: sums qty and totalPrice, derives unitPrice", () => {
    const lines: OrderLineProps[] = [
      {
        id: 1,
        inventoryItemId: 10,
        quantity: 1,
        unitPrice: 10,
        totalPrice: 10,
        studentId: 99,
        instructorId: 88,
        reservedQty: 0,
        backorderedQty: 0,
        fulfilledQty: 0,
      },
      {
        id: 2,
        inventoryItemId: 10,
        quantity: 2,
        unitPrice: 2.5,
        totalPrice: 5,
        studentId: 77,
        instructorId: 66,
        reservedQty: 1,
        backorderedQty: 0,
        fulfilledQty: 0,
      },
    ];

    const result = clubOrderLinesForUnifiedPersistence(lines);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      inventoryItemId: 10,
      quantity: 3,
      unitPrice: 5,
      totalPrice: 15,
      studentId: null,
      instructorId: null,
      reservedQty: 1,
      backorderedQty: 0,
      fulfilledQty: 0,
    });
    expect(result[0]).not.toHaveProperty("id");
  });

  it("clubs multiple lines for the same SKU (93,93,93) with different quantities into one row", () => {
    const lines: OrderLineProps[] = [
      {
        id: 100,
        inventoryItemId: 93,
        quantity: 1,
        unitPrice: 10,
        totalPrice: 10,
        studentId: 1,
        instructorId: 2,
        reservedQty: 0,
        backorderedQty: 0,
        fulfilledQty: 0,
      },
      {
        id: 101,
        inventoryItemId: 93,
        quantity: 4,
        unitPrice: 10,
        totalPrice: 40,
        studentId: 3,
        instructorId: 4,
        reservedQty: 2,
        backorderedQty: 1,
        fulfilledQty: 1,
      },
      {
        id: 102,
        inventoryItemId: 93,
        quantity: 2,
        unitPrice: 10,
        totalPrice: 20,
        studentId: 5,
        instructorId: 6,
        reservedQty: 0,
        backorderedQty: 0,
        fulfilledQty: 0,
      },
    ];

    const result = clubOrderLinesForUnifiedPersistence(lines);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      inventoryItemId: 93,
      quantity: 7,
      unitPrice: 10,
      totalPrice: 70,
      studentId: null,
      instructorId: null,
      reservedQty: 2,
      backorderedQty: 1,
      fulfilledQty: 1,
    });
    expect(result[0]).not.toHaveProperty("id");
  });
});
