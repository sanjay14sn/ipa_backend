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
import { Franchise } from '@franchise-network/infrastructure/persistence/franchise.model';
import { InventoryItem } from '../../../inventory-management/infrastructure/persistence/inventory-item.model';
import { InventoryLevelTemplate } from '../../../inventory-management/infrastructure/persistence/inventory-level-template.model';
import { InventoryBalance } from '../../../inventory-management/infrastructure/persistence/inventory-balance.model';
import { ProgramKit } from '../../../inventory-management/infrastructure/persistence/program-kit.model';
import { ShipmentRecord } from '../../../fulfillment/infrastructure/persistence/shipment.model';
import { OrderLineRecord } from '../../infrastructure/persistence/order-line.model';
import { OrderRecord } from '../../infrastructure/persistence/order.model';
import { Student } from '@students/infrastructure/persistence/student.model';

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
  private isSuperAdmin(admin?: AdminJwtPayload): boolean {
    return admin?.adminRole === 'super';
  }

  private async getVisibleFranchiseIdsForAdmin(
    admin?: AdminJwtPayload,
  ): Promise<string[] | null> {
    if (!admin || this.isSuperAdmin(admin)) return null;

    const rows = (await Franchise.findAll({
      where: { assignedAdminId: admin.sub } as any,
      attributes: ['id'],
      order: [['id', 'ASC']],
    } as any)) as Array<{ id: string }>;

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
    const order = await OrderRecord.findByPk(orderId);
    if (!order) return;

    const allowed = await Franchise.findOne({
      where: {
        id: order.franchiseId,
        assignedAdminId: admin.sub,
      } as any,
    } as any);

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

    const rows = (await OrderRecord.findAll({
      where,
      order: [['createdAt', 'DESC']],
    } as any)) as any[];
    if (rows.length === 0) return [];

    const orderIds = rows.map((row) => row.id);
    const [lines, shipments, franchises] = await Promise.all([
      OrderLineRecord.findAll({
        where: { orderId: { [Op.in]: orderIds } } as any,
        order: [['orderId', 'ASC'], ['id', 'ASC']],
      } as any) as Promise<any[]>,
      ShipmentRecord.findAll({
        where: { orderId: { [Op.in]: orderIds } } as any,
      } as any) as Promise<any[]>,
      Franchise.findAll({
        where: { id: [...new Set(rows.map((row) => row.franchiseId))] } as any,
      } as any) as Promise<any[]>,
    ]);

    const inventoryItems = lines.length
      ? ((await InventoryItem.findAll({
          where: {
            id: [...new Set(lines.map((line) => line.inventoryItemId))],
          } as any,
        } as any)) as any[])
      : [];

    const studentIdsInLines = [
      ...new Set(
        lines
          .map((line: any) => line.studentId)
          .filter((id: any): id is number => id != null),
      ),
    ];
    const studentsInLines = studentIdsInLines.length
      ? ((await Student.findAll({
          where: { id: { [Op.in]: studentIdsInLines } } as any,
          attributes: ['id', 'name', 'rollNo'],
        } as any)) as any[])
      : [];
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
    const inventoryById = new Map(
      inventoryItems.map((item) => [item.id, item]),
    );

    let mapped = rows.map((row) => {
      const orderLines = linesByOrderId.get(row.id) ?? [];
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
        fulfillmentStatus: shipment?.status ?? row.fulfillmentStatus,
        readyToShipAt: row.readyToShipAt ?? null,
        backorderedAt: row.backorderedAt ?? null,
        createdAt: (row as any).createdAt,
        updatedAt: (row as any).updatedAt,
        dcPdfPath: shipment?.dcPdfPath ?? null,
        shipment: shipment
          ? {
              id: shipment.id,
              status: shipment.status,
              trackingNumber: shipment.trackingNumber ?? null,
              carrier: shipment.carrier ?? null,
              dcPdfPath: shipment.dcPdfPath ?? null,
            }
          : null,
        franchise: franchise
          ? {
              id: franchise.id,
              name: franchise.name,
              city: franchise.city,
            }
          : null,
        totalItems: orderLines.reduce((sum, line) => sum + line.quantity, 0),
        totalStudents: new Set(
          orderLines
            .map((line) => line.studentId)
            .filter((value): value is number => !!value),
        ).size,
        totalInstructors: new Set(
          orderLines
            .map((line) => line.instructorId)
            .filter((value): value is number => !!value),
        ).size,
        orderItems: orderLines.map((line) => {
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
                  id: inventoryById.get(line.inventoryItemId)!.id,
                  name: inventoryById.get(line.inventoryItemId)!.name,
                  sku: inventoryById.get(line.inventoryItemId)!.sku,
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
          // Only include cancelled orders that actually reached the shipping stage (have a shipment record)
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
      switch (shipment.status) {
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
    if (shipment?.status === ShipmentStatus.DELIVERED) return 'Delivered';
    if (shipment?.status === ShipmentStatus.SHIPPED) return 'Shipped';
    if (order.paymentStatus === OrderPaymentStatus.PENDING) return 'Pending';
    return 'Processing';
  }

  async findStudentOrderHistory(studentId: number, franchiseId: string) {
    // Get student's current level
    const student = (await Student.findByPk(studentId) as any) as (Student | null);
    if (!student || student.franchiseId !== franchiseId) {
      throw new ErrorException('NOT_FOUND', 'Student not found');
    }

    // Find all order lines for this student
    const lines = (await OrderLineRecord.findAll({
      where: { studentId } as any,
      order: [['orderId', 'ASC']],
    } as any)) as OrderLineRecord[];

    if (lines.length === 0) {
      return { studentId, currentLevelId: student.levelId, orders: [], hasActiveOrderForCurrentLevel: false };
    }

    const orderIds = [...new Set(lines.map(l => l.orderId))];

    // Fetch orders scoped to this franchise
    const orders = (await OrderRecord.findAll({
      where: {
        id: { [Op.in]: orderIds },
        franchiseId,
        orderType: OrderType.STUDENT_LEVEL_REQUEST,
      } as any,
      order: [['createdAt', 'DESC']],
    } as any)) as OrderRecord[];

    // For each order, get its inventory items and resolve levelIds via InventoryLevelTemplate
    const orderInventoryItemIds = lines.map(l => l.inventoryItemId);
    const levelTemplates = (await InventoryLevelTemplate.findAll({
      where: { inventoryItemId: { [Op.in]: orderInventoryItemIds } } as any,
    } as any)) as InventoryLevelTemplate[];

    const levelIdsByInventoryItemId = new Map<number, number[]>();
    for (const template of levelTemplates) {
      const bucket = levelIdsByInventoryItemId.get(template.inventoryItemId) ?? [];
      bucket.push(template.levelId);
      levelIdsByInventoryItemId.set(template.inventoryItemId, bucket);
    }

    // Group lines by orderId
    const linesByOrderId = new Map<number, OrderLineRecord[]>();
    for (const line of lines) {
      const bucket = linesByOrderId.get(line.orderId) ?? [];
      bucket.push(line);
      linesByOrderId.set(line.orderId, bucket);
    }

    const mapped = orders.map(order => {
      const orderLines = linesByOrderId.get(order.id) ?? [];
      const levelIds = [...new Set(
        orderLines.flatMap(l => levelIdsByInventoryItemId.get(l.inventoryItemId) ?? [])
      )];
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
      o =>
        o.lifecycleStatus === OrderLifecycleStatus.ACTIVE &&
        o.levelIds.includes(student.levelId),
    );

    return {
      studentId,
      currentLevelId: student.levelId,
      orders: mapped,
      hasActiveOrderForCurrentLevel,
    };
  }

  async listAvailableItemsForStudents(studentIds: number[], franchiseId: string) {
    if (!studentIds?.length) {
      throw new ErrorException('BAD_REQUEST', 'studentIds required');
    }

    const students = (await Student.findAll({
      where: { id: studentIds } as any,
      order: [['id', 'ASC']],
    } as any)) as Student[];

    if (students.length !== [...new Set(studentIds)].length) {
      throw new ErrorException('STUDENT_NOT_FOUND');
    }

    if (students.some(s => s.franchiseId !== franchiseId)) {
      throw new ErrorException('FORBIDDEN', 'Student not in franchise');
    }

    const levelIds = [...new Set(students.map(s => s.levelId))];
    const programIds = [...new Set(students.map(s => s.programId))];

    const [levelTemplates, programKits] = await Promise.all([
      InventoryLevelTemplate.findAll({
        where: { levelId: { [Op.in]: levelIds } } as any,
      } as any) as Promise<InventoryLevelTemplate[]>,
      ProgramKit.findAll({
        where: { programId: { [Op.in]: programIds }, isActive: true } as any,
      } as any) as Promise<ProgramKit[]>,
    ]);

    const allInventoryItemIds = [
      ...new Set([
        ...levelTemplates.map(t => t.inventoryItemId),
        ...programKits.map(k => k.inventoryItemId),
      ]),
    ];

    const inventoryItems = allInventoryItemIds.length
      ? ((await InventoryItem.findAll({
          where: { id: { [Op.in]: allInventoryItemIds }, isActive: true } as any,
          order: [['name', 'ASC']],
        } as any)) as InventoryItem[])
      : [];

    // Fetch stock balances
    const balances = allInventoryItemIds.length
      ? ((await InventoryBalance.findAll({
          where: { inventoryItemId: { [Op.in]: allInventoryItemIds } } as any,
        } as any)) as InventoryBalance[])
      : [];

    const stockByItemId = new Map<number, number>();
    for (const balance of balances) {
      const current = stockByItemId.get(balance.inventoryItemId) ?? 0;
      stockByItemId.set(balance.inventoryItemId, current + balance.onHandQty - balance.reservedQty);
    }

    // Build per-student result
    const templatesByLevelId = new Map<number, InventoryLevelTemplate[]>();
    for (const t of levelTemplates) {
      const bucket = templatesByLevelId.get(t.levelId) ?? [];
      bucket.push(t);
      templatesByLevelId.set(t.levelId, bucket);
    }

    const kitInventoryItemIds = new Set(programKits.map(k => k.inventoryItemId));
    const inventoryById = new Map(inventoryItems.map(item => [item.id, item]));

    return students.map(student => {
      const studentTemplates = templatesByLevelId.get(student.levelId) ?? [];
      const levelItemIds = new Set(studentTemplates.map(t => t.inventoryItemId));
      const studentInventoryItemIds = [
        ...new Set([...levelItemIds, ...kitInventoryItemIds]),
      ];

      const items = studentInventoryItemIds
        .map(id => inventoryById.get(id))
        .filter((item): item is InventoryItem => item != null)
        .map(item => ({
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
