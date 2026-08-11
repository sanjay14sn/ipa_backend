import { Injectable } from "@nestjs/common";
import { Op } from "@sequelize/core";
import { ProcurementListQueryDto } from "../../application/dto/procurement-list-query.dto";
import { PurchaseOrderStatus } from "@shared/enums/domain.enums";
import type {
  ReceiptDisplayReader,
  ReceiptDisplayRef,
} from "../../index-contracts";
import { PurchaseOrder } from "../persistence/purchase-order.model";
import { PurchaseOrderLine } from "../persistence/purchase-order-line.model";
import { PurchaseReceipt } from "../persistence/purchase-receipt.model";
import { PurchaseReceiptLine } from "../persistence/purchase-receipt-line.model";
import { SupplierItemTerm } from "../persistence/supplier-item-term.model";
import { ProcurementSupplier } from "../persistence/supplier.model";

export type ProcurementSupplierView = {
  id: number;
  code: string;
  name: string;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  gstin: string | null;
  isActive: boolean;
};

export type ProcurementSupplierLiteView = {
  id: number;
  code: string;
  name: string;
};

export type SupplierItemTermView = {
  id: number;
  supplierId: number;
  inventoryItemId: number;
  supplierSku: string | null;
  isPreferred: boolean;
  currentUnitCost: number;
  leadTimeDays: number;
  moq: number;
  casePack: number;
  lastReceivedAt: Date | null;
  supplier: ProcurementSupplierLiteView | null;
};

export type PurchaseOrderLineView = {
  id: number;
  inventoryItemId: number;
  orderedQty: number;
  receivedQty: number;
  unitCost: number;
};

export type PurchaseReceiptLineView = {
  id: number;
  inventoryItemId: number;
  receivedQty: number;
  rejectedQty: number;
  unitCost: number;
};

export type PurchaseReceiptView = {
  id: number;
  purchaseOrderId: number;
  supplierId: number;
  receivedBy: number;
  createdAt: Date | null;
  supplier: ProcurementSupplierLiteView | null;
  lines: PurchaseReceiptLineView[];
};

export type PurchaseOrderView = {
  id: number;
  supplierId: number;
  referenceNo: string | null;
  status: PurchaseOrderStatus;
  totalCost: number;
  expectedDeliveryAt: string | null;
  notes: string | null;
  createdBy: number | null;
  locationId: number;
  supplier: ProcurementSupplierLiteView | null;
  lines: PurchaseOrderLineView[];
  receipts: PurchaseReceiptView[];
};

export type PreferredSupplierTermView = {
  supplierId: number;
  supplierName: string;
  currentUnitCost: number;
  leadTimeDays: number;
  moq: number;
  casePack: number;
};

@Injectable()
export class ProcurementReadRepository implements ReceiptDisplayReader {
  /** RECEIPT_DISPLAY_READER: receipt id → PO reference + supplier name. */
  async getReceiptDisplayRefs(
    receiptIds: number[],
  ): Promise<ReceiptDisplayRef[]> {
    const uniqueIds = [...new Set(receiptIds)].filter((id) =>
      Number.isInteger(id),
    );
    if (!uniqueIds.length) return [];
    const rows = (await PurchaseReceipt.findAll({
      where: { id: { [Op.in]: uniqueIds } } as any,
      attributes: ["id", "purchaseOrderId"],
      include: [
        {
          association: "purchaseOrder",
          attributes: ["referenceNo"],
          required: false,
        },
        { association: "supplier", attributes: ["name"], required: false },
      ],
      limit: uniqueIds.length,
    } as any)) as PurchaseReceipt[];
    return rows.map((row) => ({
      receiptId: row.id,
      purchaseOrderId: row.purchaseOrderId,
      poReferenceNo: row.purchaseOrder?.referenceNo ?? null,
      supplierName: row.supplier?.name ?? null,
    }));
  }

  async listSuppliers(): Promise<ProcurementSupplierView[]> {
    const rows = (await ProcurementSupplier.findAll({
      order: [["name", "ASC"]],
    } as any)) as ProcurementSupplier[];

    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      contactPerson: row.contactPerson ?? null,
      email: row.email ?? null,
      phone: row.phone ?? null,
      address: row.address ?? null,
      city: row.city ?? null,
      state: row.state ?? null,
      gstin: row.gstin ?? null,
      isActive: row.isActive,
    }));
  }

  async listSupplierTerms(
    query: ProcurementListQueryDto,
  ): Promise<SupplierItemTermView[]> {
    const where: Record<string, unknown> = {};
    if (query.supplierId) {
      where.supplierId = query.supplierId;
    }
    if (query.inventoryItemId) {
      where.inventoryItemId = query.inventoryItemId;
    }
    if (query.preferred !== undefined) {
      where.isPreferred = query.preferred;
    }

    const terms = (await SupplierItemTerm.findAll({
      where,
      order: [
        ["isPreferred", "DESC"],
        ["updatedAt", "DESC"],
      ],
    } as any)) as SupplierItemTerm[];

    const supplierIds = [...new Set(terms.map((term) => term.supplierId))];
    const suppliers = supplierIds.length
      ? ((await ProcurementSupplier.findAll({
          where: { id: { [Op.in]: supplierIds } } as any,
        } as any)) as ProcurementSupplier[])
      : [];
    const supplierById = new Map(
      suppliers.map((supplier) => [
        supplier.id,
        {
          id: supplier.id,
          code: supplier.code,
          name: supplier.name,
        },
      ]),
    );

    return terms.map((term) => ({
      id: term.id,
      supplierId: term.supplierId,
      inventoryItemId: term.inventoryItemId,
      supplierSku: term.supplierSku ?? null,
      isPreferred: term.isPreferred,
      currentUnitCost: Number(term.currentUnitCost ?? 0),
      leadTimeDays: term.leadTimeDays ?? 0,
      moq: term.moq ?? 0,
      casePack: term.casePack ?? 0,
      lastReceivedAt: term.lastReceivedAt ?? null,
      supplier: supplierById.get(term.supplierId) ?? null,
    }));
  }

  async listPurchaseOrders(
    query: ProcurementListQueryDto,
    options?: {
      draftOnly?: boolean;
      includeReceipts?: boolean;
      locationId?: number;
    },
  ): Promise<PurchaseOrderView[]> {
    const where: Record<string, unknown> = {};
    const status = query.status?.trim();
    if (status && status.toLowerCase() !== "all") {
      where.status = status.toUpperCase();
    }
    if (query.supplierId) {
      where.supplierId = query.supplierId;
    }
    if (options?.locationId != null) {
      where.locationId = options.locationId;
    }
    if (query.fromDate || query.toDate) {
      const dateWhere: Record<symbol, string> = {} as Record<symbol, string>;
      if (query.fromDate) {
        dateWhere[Op.gte] = query.fromDate;
      }
      if (query.toDate) {
        dateWhere[Op.lte] = query.toDate;
      }
      where.expectedDeliveryAt = dateWhere;
    }
    if (options?.draftOnly) {
      where.status = PurchaseOrderStatus.DRAFT;
    }

    const orders = (await PurchaseOrder.findAll({
      where,
      order: [["updatedAt", "DESC"]],
    } as any)) as PurchaseOrder[];

    if (orders.length === 0) {
      return [];
    }

    return this.buildPurchaseOrderViews(
      orders,
      options?.includeReceipts ?? false,
    );
  }

  async findPurchaseOrderById(id: number): Promise<PurchaseOrderView | null> {
    const order = await PurchaseOrder.findByPk(id);
    if (!order) {
      return null;
    }

    const [view] = await this.buildPurchaseOrderViews([order], true);
    return view ?? null;
  }

  async listPurchaseReceipts(
    query: ProcurementListQueryDto,
    options?: { locationId?: number },
  ): Promise<PurchaseReceiptView[]> {
    const where: Record<string, unknown> = {};
    if (query.supplierId) {
      where.supplierId = query.supplierId;
    }
    if (options?.locationId != null) {
      // Receipts have no location column; scope by the PO's destination warehouse.
      const poRows = (await PurchaseOrder.findAll({
        where: { locationId: options.locationId } as any,
        attributes: ["id"],
      } as any)) as PurchaseOrder[];
      where.purchaseOrderId = { [Op.in]: poRows.map((row) => row.id) };
    }

    const receipts = (await PurchaseReceipt.findAll({
      where,
      order: [["createdAt", "DESC"]],
    } as any)) as PurchaseReceipt[];

    if (receipts.length === 0) {
      return [];
    }

    const supplierIds = [
      ...new Set(receipts.map((receipt) => receipt.supplierId)),
    ];
    const suppliers = supplierIds.length
      ? ((await ProcurementSupplier.findAll({
          where: { id: { [Op.in]: supplierIds } } as any,
        } as any)) as ProcurementSupplier[])
      : [];
    const supplierById = new Map(
      suppliers.map((supplier) => [
        supplier.id,
        {
          id: supplier.id,
          code: supplier.code,
          name: supplier.name,
        },
      ]),
    );

    const receiptIds = receipts.map((receipt) => receipt.id);
    const lines = (await PurchaseReceiptLine.findAll({
      where: { purchaseReceiptId: { [Op.in]: receiptIds } } as any,
      order: [
        ["purchaseReceiptId", "ASC"],
        ["id", "ASC"],
      ],
    } as any)) as PurchaseReceiptLine[];
    const linesByReceiptId = new Map<number, PurchaseReceiptLineView[]>();
    for (const line of lines) {
      const bucket = linesByReceiptId.get(line.purchaseReceiptId) ?? [];
      bucket.push({
        id: line.id,
        inventoryItemId: line.inventoryItemId,
        receivedQty: line.receivedQty,
        rejectedQty: line.rejectedQty,
        unitCost: Number(line.unitCost ?? 0),
      });
      linesByReceiptId.set(line.purchaseReceiptId, bucket);
    }

    return receipts.map((receipt) => ({
      id: receipt.id,
      purchaseOrderId: receipt.purchaseOrderId,
      supplierId: receipt.supplierId,
      receivedBy: receipt.receivedBy,
      createdAt: (receipt as any).createdAt ?? null,
      supplier: supplierById.get(receipt.supplierId) ?? null,
      lines: linesByReceiptId.get(receipt.id) ?? [],
    }));
  }

  async findPreferredSupplierTerm(
    inventoryItemId: number,
  ): Promise<PreferredSupplierTermView | null> {
    const row = (await SupplierItemTerm.findOne({
      where: { inventoryItemId } as any,
      order: [
        ["isPreferred", "DESC"],
        ["updatedAt", "DESC"],
        ["id", "ASC"],
      ],
    } as any)) as SupplierItemTerm | null;

    if (!row) {
      return null;
    }

    const supplier = await ProcurementSupplier.findByPk(row.supplierId);
    return {
      supplierId: row.supplierId,
      supplierName: supplier?.name ?? "Unassigned Supplier",
      currentUnitCost: Number(row.currentUnitCost ?? 0),
      leadTimeDays: row.leadTimeDays ?? 0,
      moq: row.moq ?? 0,
      casePack: row.casePack ?? 0,
    };
  }

  private async buildPurchaseOrderViews(
    orders: PurchaseOrder[],
    includeReceipts: boolean,
  ): Promise<PurchaseOrderView[]> {
    const supplierIds = [...new Set(orders.map((order) => order.supplierId))];
    const suppliers = supplierIds.length
      ? ((await ProcurementSupplier.findAll({
          where: { id: { [Op.in]: supplierIds } } as any,
        } as any)) as ProcurementSupplier[])
      : [];
    const supplierById = new Map(
      suppliers.map((supplier) => [
        supplier.id,
        {
          id: supplier.id,
          code: supplier.code,
          name: supplier.name,
        },
      ]),
    );

    const orderIds = orders.map((order) => order.id);
    const lines = (await PurchaseOrderLine.findAll({
      where: { purchaseOrderId: { [Op.in]: orderIds } } as any,
      order: [
        ["purchaseOrderId", "ASC"],
        ["id", "ASC"],
      ],
    } as any)) as PurchaseOrderLine[];
    const linesByOrderId = new Map<number, PurchaseOrderLineView[]>();
    for (const line of lines) {
      const bucket = linesByOrderId.get(line.purchaseOrderId) ?? [];
      bucket.push({
        id: line.id,
        inventoryItemId: line.inventoryItemId,
        orderedQty: line.orderedQty,
        receivedQty: line.receivedQty,
        unitCost: Number(line.unitCost ?? 0),
      });
      linesByOrderId.set(line.purchaseOrderId, bucket);
    }

    const receiptsByOrderId = new Map<number, PurchaseReceiptView[]>();
    if (includeReceipts) {
      const receipts = (await PurchaseReceipt.findAll({
        where: { purchaseOrderId: { [Op.in]: orderIds } } as any,
        order: [["createdAt", "DESC"]],
      } as any)) as PurchaseReceipt[];
      const receiptIds = receipts.map((receipt) => receipt.id);
      const receiptLines = receiptIds.length
        ? ((await PurchaseReceiptLine.findAll({
            where: { purchaseReceiptId: { [Op.in]: receiptIds } } as any,
            order: [
              ["purchaseReceiptId", "ASC"],
              ["id", "ASC"],
            ],
          } as any)) as PurchaseReceiptLine[])
        : [];
      const receiptLinesByReceiptId = new Map<
        number,
        PurchaseReceiptLineView[]
      >();
      for (const line of receiptLines) {
        const bucket =
          receiptLinesByReceiptId.get(line.purchaseReceiptId) ?? [];
        bucket.push({
          id: line.id,
          inventoryItemId: line.inventoryItemId,
          receivedQty: line.receivedQty,
          rejectedQty: line.rejectedQty,
          unitCost: Number(line.unitCost ?? 0),
        });
        receiptLinesByReceiptId.set(line.purchaseReceiptId, bucket);
      }

      for (const receipt of receipts) {
        const bucket = receiptsByOrderId.get(receipt.purchaseOrderId) ?? [];
        bucket.push({
          id: receipt.id,
          purchaseOrderId: receipt.purchaseOrderId,
          supplierId: receipt.supplierId,
          receivedBy: receipt.receivedBy,
          createdAt: (receipt as any).createdAt ?? null,
          supplier: supplierById.get(receipt.supplierId) ?? null,
          lines: receiptLinesByReceiptId.get(receipt.id) ?? [],
        });
        receiptsByOrderId.set(receipt.purchaseOrderId, bucket);
      }
    }

    return orders.map((order) => ({
      id: order.id,
      supplierId: order.supplierId,
      referenceNo: order.referenceNo ?? null,
      status: order.status,
      totalCost: Number(order.totalCost ?? 0),
      expectedDeliveryAt: order.expectedDeliveryAt ?? null,
      notes: order.notes ?? null,
      createdBy: order.createdBy ?? null,
      locationId: order.locationId ?? 1,
      supplier: supplierById.get(order.supplierId) ?? null,
      lines: linesByOrderId.get(order.id) ?? [],
      receipts: receiptsByOrderId.get(order.id) ?? [],
    }));
  }
}
