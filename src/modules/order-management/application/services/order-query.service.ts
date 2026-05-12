import { Injectable } from '@nestjs/common';
import { Op } from '@sequelize/core';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { ErrorException } from '@shared/errors/error-exception';
import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
  ShipmentStatus,
} from '@shared/enums/domain.enums';
import { FranchiseRepository } from '@franchise-network/infrastructure/repositories/franchise.repository';
import { InventoryItemRepository } from '@inventory-management/infrastructure/repositories/inventory-item.repository';
import { InventoryBalanceRepository } from '@inventory-management/infrastructure/repositories/inventory-balance.repository';
import { InventoryLevelTemplateRepository } from '@inventory-management/infrastructure/repositories/inventory-level-template.repository';
import { ProgramKitRepository } from '@inventory-management/infrastructure/repositories/program-kit.repository';
import { StudentRepository } from '@students/infrastructure/repositories/student.repository';
import { OrderRepository } from '../../infrastructure/repositories/order.repository';
import { OrderLineRepository } from '../../infrastructure/repositories/order-line.repository';
import { ShipmentReadRepository } from '../../infrastructure/repositories/shipment-read.repository';

type OrderListParams = {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  phase?: 'orders' | 'shipping';
  franchiseId?: string;
};

@Injectable()
export class OrderQueryService {
  constructor(
    private readonly franchises: FranchiseRepository,
    private readonly orders: OrderRepository,
    private readonly orderLines: OrderLineRepository,
    private readonly shipmentRead: ShipmentReadRepository,
    private readonly inventoryItems: InventoryItemRepository,
    private readonly inventoryBalances: InventoryBalanceRepository,
    private readonly levelTemplates: InventoryLevelTemplateRepository,
    private readonly programKits: ProgramKitRepository,
    private readonly students: StudentRepository,
  ) {}

  private isSuperAdmin(admin?: AdminJwtPayload): boolean {
    return admin?.adminRole === 'super';
  }

  private async getVisibleFranchiseIdsForAdmin(
    admin?: AdminJwtPayload,
  ): Promise<string[] | null> {
    if (!admin || this.isSuperAdmin(admin)) return null;

    const rows = await this.franchises.findByAssignedAdmin(admin.sub);
    return rows.map((row) => row.id);
  }

  async listForFranchise(franchiseId: string, params: OrderListParams = {}) {
    const all = await this.listInternal({
      ...params,
      franchiseId,
      audience: 'franchisee',
    });
    return this.paginate(all, params.page, params.limit ?? 10_000);
  }

  async listForAdmin(params: OrderListParams = {}, admin?: AdminJwtPayload) {
    const visibleFranchiseIds = await this.getVisibleFranchiseIdsForAdmin(admin);
    const all = await this.listInternal({
      ...params,
      audience: 'admin',
      franchiseId: params.franchiseId,
      franchiseIds: visibleFranchiseIds ?? undefined,
    });
    return this.paginate(all, params.page, params.limit ?? 20);
  }

  async findForFranchise(orderId: number, franchiseId: string) {
    const [row] = await this.listInternal({
      audience: 'franchisee',
      franchiseId,
      orderId,
    });
    return row ?? null;
  }

  async findForAdmin(orderId: number, admin?: AdminJwtPayload) {
    const visibleFranchiseIds = await this.getVisibleFranchiseIdsForAdmin(admin);
    const [row] = await this.listInternal({
      audience: 'admin',
      orderId,
      franchiseIds: visibleFranchiseIds ?? undefined,
    });
    return row ?? null;
  }

  async assertAdminCanAccessOrder(
    orderId: number,
    admin?: AdminJwtPayload,
  ): Promise<void> {
    if (!admin || this.isSuperAdmin(admin)) return;
    const order = await this.orders.findById(orderId);
    if (!order) return;

    const allowed = await this.franchises.findByIdAndAdmin((order as any).franchiseId, admin.sub);
    if (!allowed) {
      throw new ErrorException('FORBIDDEN');
    }
  }

  private async listInternal(params: {
    audience: 'admin' | 'franchisee';
    franchiseId?: string;
    franchiseIds?: string[];
    orderId?: number;
    search?: string;
    status?: string;
    phase?: 'orders' | 'shipping';
  }) {
    const where: Record<string, unknown> = {};
    if (params.franchiseIds) {
      if (params.franchiseIds.length === 0) return [];
      where.franchiseId = { [Op.in]: params.franchiseIds };
    }
    if (params.franchiseId) where.franchiseId = params.franchiseId;
    if (params.orderId) where.id = params.orderId;

    const rows = await this.orders.findFiltered(where);
    if (rows.length === 0) return [];

    const orderIds = rows.map((row) => row.id);
    const [lines, shipments, franchises] = await Promise.all([
      this.orderLines.findByOrderIds(orderIds),
      this.shipmentRead.findByOrderIds(orderIds),
      this.franchises.findByIds([...new Set(rows.map((row) => row.franchiseId))]),
    ]);

    const inventoryItemIds = [...new Set(lines.map((l: any) => l.inventoryItemId))];
    const inventoryItems = await this.inventoryItems.findByIds(inventoryItemIds);

    const studentIdsInLines = [
      ...new Set(
        lines
          .map((line: any) => line.studentId)
          .filter((id: any): id is number => id != null),
      ),
    ];
    const studentsInLines = await this.students.findByIds(studentIdsInLines);
    const studentById = new Map<number, any>(
      studentsInLines.map((s: any) => [s.id, s]),
    );

    const linesByOrderId = new Map<number, any[]>();
    for (const line of lines) {
      const bucket = linesByOrderId.get(line.orderId) ?? [];
      bucket.push(line);
      linesByOrderId.set(line.orderId, bucket);
    }
    const shipmentByOrderId = new Map(
      shipments.map((shipment) => [shipment.orderId, shipment]),
    );
    const franchiseById = new Map(franchises.map((franchise) => [franchise.id, franchise]));
    const inventoryById = new Map(inventoryItems.map((item) => [item.id, item]));

    let mapped = rows.map((row) => {
      const orderLineRows = linesByOrderId.get(row.id) ?? [];
      const shipment = shipmentByOrderId.get(row.id) ?? null;
      const franchise = franchiseById.get(row.franchiseId) ?? null;
      const adminStatus = this.toAdminStatus(row, shipment);
      const franchiseeStatus = this.toFranchiseeStatus(row, shipment);

      return {
        id: row.id,
        referenceId: row.referenceId,
        franchiseId: row.franchiseId,
        franchiseeId: row.franchiseeId,
        totalAmount: Number(row.totalAmount ?? 0),
        status: params.audience === 'admin' ? adminStatus : franchiseeStatus,
        adminStatus,
        franchiseeStatus,
        orderType: row.orderType,
        notes: row.notes ?? null,
        paymentStatus: row.paymentStatus,
        allocationStatus: row.allocationStatus,
        fulfillmentStatus: (shipment as any)?.status ?? row.fulfillmentStatus,
        readyToShipAt: row.readyToShipAt ?? null,
        backorderedAt: row.backorderedAt ?? null,
        createdAt: (row as any).createdAt,
        updatedAt: (row as any).updatedAt,
        dcPdfPath: (shipment as any)?.dcPdfPath ?? null,
        shipment: shipment
          ? {
              id: (shipment as any).id,
              status: (shipment as any).status,
              trackingNumber: (shipment as any).trackingNumber ?? null,
              carrier: (shipment as any).carrier ?? null,
              dcPdfPath: (shipment as any).dcPdfPath ?? null,
            }
          : null,
        franchise: franchise
          ? {
              id: franchise.id,
              name: franchise.name,
              city: franchise.city,
            }
          : null,
        totalItems: orderLineRows.reduce((sum, line) => sum + line.quantity, 0),
        totalStudents: new Set(
          orderLineRows
            .map((line) => line.studentId)
            .filter((value): value is number => !!value),
        ).size,
        totalInstructors: new Set(
          orderLineRows
            .map((line) => line.instructorId)
            .filter((value): value is number => !!value),
        ).size,
        orderItems: orderLineRows.map((line) => {
          const student = line.studentId != null ? studentById.get(line.studentId) : null;
          return {
            id: line.id,
            inventoryItemId: line.inventoryItemId,
            quantity: line.quantity,
            unitPrice: Number(line.unitPrice ?? 0),
            totalPrice: Number(line.totalPrice ?? 0),
            reservedQty: line.reservedQty,
            backorderedQty: line.backorderedQty,
            fulfilledQty: line.fulfilledQty,
            studentId: line.studentId ?? null,
            instructorId: line.instructorId ?? null,
            inventory: inventoryById.get(line.inventoryItemId)
              ? {
                  id: (inventoryById.get(line.inventoryItemId) as any)!.id,
                  name: (inventoryById.get(line.inventoryItemId) as any)!.name,
                  sku: (inventoryById.get(line.inventoryItemId) as any)!.sku,
                }
              : null,
            student: student
              ? { id: student.id, name: student.name, rollNo: student.rollNo ?? null }
              : null,
          };
        }),
      };
    });

    if (params.phase === 'orders') {
      mapped = mapped.filter((row) =>
        [
          'Pending allocation',
          'Backordered',
          'Allocated',
          'Ready to ship',
          'Verified',
          'Shipped',
          'Delivered',
          'Cancelled',
          'Pending payment',
        ].includes(row.adminStatus),
      );
    }

    if (params.phase === 'shipping') {
      mapped = mapped.filter((row) => {
        if (row.adminStatus === 'Cancelled') {
          return row.shipment !== null;
        }
        return ['Ready to ship', 'Verified', 'Shipped', 'Delivered'].includes(row.adminStatus);
      });
    }

    if (params.search?.trim()) {
      const needle = params.search.trim().toLowerCase();
      mapped = mapped.filter((row) =>
        [
          row.id,
          row.referenceId,
          row.franchise?.name,
          row.adminStatus,
          row.franchiseeStatus,
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(needle)),
      );
    }

    if (params.status?.trim() && params.status !== 'all') {
      const needle = params.status.trim().toLowerCase();
      mapped = mapped.filter((row) => {
        const candidates =
          params.audience === 'admin'
            ? [row.adminStatus, row.allocationStatus, row.fulfillmentStatus]
            : [row.franchiseeStatus];
        return candidates.some(
          (value) => String(value).toLowerCase() === needle,
        );
      });
    }

    return mapped;
  }

  private paginate<T>(rows: T[], page = 1, limit = 20) {
    const safePage = Math.max(1, Number(page ?? 1));
    const safeLimit = Math.max(1, Number(limit ?? 20));
    const start = (safePage - 1) * safeLimit;
    return {
      rows: rows.slice(start, start + safeLimit),
      total: rows.length,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(1, Math.ceil(rows.length / safeLimit)),
    };
  }

  private toAdminStatus(order: any, shipment: any | null) {
    if (order.status === OrderLifecycleStatus.CANCELLED) return 'Cancelled';
    if (shipment) {
      switch ((shipment as any).status) {
        case ShipmentStatus.VERIFIED:
          return 'Verified';
        case ShipmentStatus.SHIPPED:
          return 'Shipped';
        case ShipmentStatus.DELIVERED:
          return 'Delivered';
        case ShipmentStatus.CANCELLED:
          return 'Cancelled';
        default:
          return 'Ready to ship';
      }
    }
    if (order.paymentStatus !== OrderPaymentStatus.PAID) return 'Pending payment';
    if (order.allocationStatus === OrderAllocationStatus.BACKORDERED) {
      return 'Backordered';
    }
    if (order.fulfillmentStatus === OrderFulfillmentStatus.READY_TO_SHIP) {
      return 'Ready to ship';
    }
    if (order.allocationStatus === OrderAllocationStatus.ALLOCATED) {
      return 'Allocated';
    }
    return 'Pending allocation';
  }

  private toFranchiseeStatus(order: any, shipment: any | null) {
    if (order.status === OrderLifecycleStatus.CANCELLED) return 'Cancelled';
    if ((shipment as any)?.status === ShipmentStatus.DELIVERED) return 'Delivered';
    if ((shipment as any)?.status === ShipmentStatus.SHIPPED) return 'Shipped';
    if (order.paymentStatus === OrderPaymentStatus.PENDING) return 'Pending';
    return 'Processing';
  }

  async findStudentOrderHistory(studentId: number, franchiseId: string) {
    const student = await this.students.findById(studentId);
    if (!student || (student as any).franchiseId !== franchiseId) {
      throw new ErrorException('NOT_FOUND', 'Student not found');
    }

    const lines = await this.orderLines.findByStudentId(studentId);
    if (lines.length === 0) {
      return {
        studentId,
        currentLevelId: (student as any).levelId,
        orders: [],
        hasActiveOrderForCurrentLevel: false,
      };
    }

    const orderIds = [...new Set(lines.map((l) => l.orderId))];
    const studentOrders = await this.orders.findByIdsAndFranchise(
      orderIds,
      franchiseId,
      OrderType.STUDENT_LEVEL_REQUEST,
    );

    const orderInventoryItemIds = lines.map((l) => l.inventoryItemId);
    const levelTemplates = await this.levelTemplates.findByInventoryItemIds(orderInventoryItemIds);

    const levelIdsByInventoryItemId = new Map<number, number[]>();
    for (const template of levelTemplates) {
      const bucket = levelIdsByInventoryItemId.get(template.inventoryItemId) ?? [];
      bucket.push(template.levelId);
      levelIdsByInventoryItemId.set(template.inventoryItemId, bucket);
    }

    const linesByOrderId = new Map<number, any[]>();
    for (const line of lines) {
      const bucket = linesByOrderId.get(line.orderId) ?? [];
      bucket.push(line);
      linesByOrderId.set(line.orderId, bucket);
    }

    const mapped = studentOrders.map((order) => {
      const orderLineRows = linesByOrderId.get(order.id) ?? [];
      const levelIds = [
        ...new Set(
          orderLineRows.flatMap((l) => levelIdsByInventoryItemId.get(l.inventoryItemId) ?? []),
        ),
      ];
      return {
        orderId: order.id,
        referenceId: order.referenceId,
        orderType: order.orderType,
        paymentStatus: order.paymentStatus,
        lifecycleStatus: order.status,
        totalAmount: Number(order.totalAmount ?? 0),
        levelIds,
        createdAt: (order as any).createdAt,
      };
    });

    const hasActiveOrderForCurrentLevel = mapped.some(
      (o) =>
        o.lifecycleStatus === OrderLifecycleStatus.ACTIVE &&
        o.levelIds.includes((student as any).levelId),
    );

    return {
      studentId,
      currentLevelId: (student as any).levelId,
      orders: mapped,
      hasActiveOrderForCurrentLevel,
    };
  }

  async listAvailableItemsForStudents(studentIds: number[], franchiseId: string) {
    if (!studentIds?.length) {
      throw new ErrorException('BAD_REQUEST', 'studentIds required');
    }

    const studentRows = await this.students.findByIds(studentIds);

    if (studentRows.length !== [...new Set(studentIds)].length) {
      throw new ErrorException('STUDENT_NOT_FOUND');
    }

    if (studentRows.some((s: any) => s.franchiseId !== franchiseId)) {
      throw new ErrorException('FORBIDDEN', 'Student not in franchise');
    }

    const levelIds = [...new Set(studentRows.map((s: any) => s.levelId))];
    const programIds = [...new Set(studentRows.map((s: any) => s.programId))];

    const [levelTemplateRows, programKitRows] = await Promise.all([
      this.levelTemplates.findByLevelIds(levelIds),
      this.programKits.findByProgramIdsActive(programIds),
    ]);

    const allInventoryItemIds = [
      ...new Set([
        ...levelTemplateRows.map((t) => t.inventoryItemId),
        ...programKitRows.map((k) => k.inventoryItemId),
      ]),
    ];

    const [inventoryItemRows, balances] = await Promise.all([
      this.inventoryItems.findByIds(allInventoryItemIds),
      this.inventoryBalances.findByItemIds(allInventoryItemIds),
    ]);

    const activeInventoryItems = inventoryItemRows.filter((i) => i.isActive);

    const stockByItemId = new Map<number, number>();
    for (const balance of balances) {
      const current = stockByItemId.get(balance.inventoryItemId) ?? 0;
      stockByItemId.set(
        balance.inventoryItemId,
        current + balance.onHandQty - balance.reservedQty,
      );
    }

    const templatesByLevelId = new Map<number, any[]>();
    for (const t of levelTemplateRows) {
      const bucket = templatesByLevelId.get(t.levelId) ?? [];
      bucket.push(t);
      templatesByLevelId.set(t.levelId, bucket);
    }

    const kitInventoryItemIds = new Set(programKitRows.map((k) => k.inventoryItemId));
    const inventoryById = new Map(activeInventoryItems.map((item) => [item.id, item]));

    return studentRows.map((student: any) => {
      const studentTemplates = templatesByLevelId.get(student.levelId) ?? [];
      const levelItemIds = new Set(studentTemplates.map((t: any) => t.inventoryItemId));
      const studentInventoryItemIds = [...new Set([...levelItemIds, ...kitInventoryItemIds])];

      const items = studentInventoryItemIds
        .map((id) => inventoryById.get(id))
        .filter((item): item is NonNullable<typeof item> => item != null)
        .map((item: any) => ({
          inventoryItemId: item.id,
          name: item.name,
          sku: item.sku,
          unitPrice: Number(item.unitPrice ?? 0),
          availableStock: stockByItemId.get(item.id) ?? 0,
          isKitItem: kitInventoryItemIds.has(item.id),
          isLevelItem: levelItemIds.has(item.id),
        }));

      return {
        studentId: student.id,
        studentName: student.name,
        levelId: student.levelId,
        items,
      };
    });
  }
}
