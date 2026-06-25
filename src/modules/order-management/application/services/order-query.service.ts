import { Inject, Injectable, forwardRef } from "@nestjs/common";
import { Op, literal } from "@sequelize/core";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ErrorException } from "@shared/errors/error-exception";
import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
  ShipmentStatus,
} from "@shared/enums/domain.enums";
import { FranchiseRepository } from "@franchise-network/infrastructure/repositories/franchise.repository";
import { FranchiseNetworkReadFacade } from "@franchise-network/application/services/franchise-network-read.facade";
import { InventoryItemRepository } from "@inventory-management/infrastructure/repositories/inventory-item.repository";
import { InventoryBalanceRepository } from "@inventory-management/infrastructure/repositories/inventory-balance.repository";
import { InventoryLevelTemplateRepository } from "@inventory-management/infrastructure/repositories/inventory-level-template.repository";
import { ProgramKitRepository } from "@inventory-management/infrastructure/repositories/program-kit.repository";
import { FranchiseProgramKitRepository } from "@inventory-management/infrastructure/repositories/franchise-program-kit.repository";
import { StudentRepository } from "@students/infrastructure/repositories/student.repository";
import { StudentLevelProgressionRepository } from "@students/infrastructure/repositories/student-level-progression.repository";
import { LevelRepository } from "@academic-catalog/infrastructure/repositories/level.repository";
import { BillingReadFacade } from "@billing/application/services/billing-read.facade";
import { ContractingReadFacade } from "@contracting/application/services/contracting-read.facade";
import { OrderRepository } from "../../infrastructure/repositories/order.repository";
import { OrderLineRepository } from "../../infrastructure/repositories/order-line.repository";
import { ShipmentReadRepository } from "../../infrastructure/repositories/shipment-read.repository";
import { DispatchOrderItemRepository } from "../../infrastructure/repositories/dispatch-order-item.repository";
import { OrderRecord } from "../../infrastructure/persistence/order.model";
import { evaluateOrderCancellationEligibility } from "../../domain/policies/order-cancellation.policy";
import {
  instructorIdsFromInvoicePreview,
  studentIdsFromInvoicePreview,
} from "../utils/invoice-preview-participants";
import { DispatchOrderItemAdminDto } from "../dto/dispatch-order-item-admin.dto";

type OrderListParams = {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  phase?: "orders" | "shipping";
  franchiseId?: string;
  /** Direct program scope from the frontend store (preferred). */
  programId?: number;
  /** Legacy: active agreement scope from the switcher; resolved to programId. */
  agreementId?: number;
  /** Super-admin region override: scope to this admin's franchises (ignored for staff). */
  regionAdminId?: number;
};

export type DispatchEligibleOrderRow = {
  id: number;
  referenceId: string;
  orderType: string;
  createdAt: Date;
  shipment: { status: string } | null;
  itemCount: number;
};

@Injectable()
export class OrderQueryService {
  constructor(
    private readonly franchises: FranchiseRepository,
    private readonly franchiseReads: FranchiseNetworkReadFacade,
    private readonly orders: OrderRepository,
    private readonly orderLines: OrderLineRepository,
    private readonly shipmentRead: ShipmentReadRepository,
    private readonly inventoryItems: InventoryItemRepository,
    private readonly inventoryBalances: InventoryBalanceRepository,
    private readonly levelTemplates: InventoryLevelTemplateRepository,
    private readonly programKits: ProgramKitRepository,
    private readonly franchiseProgramKits: FranchiseProgramKitRepository,
    private readonly students: StudentRepository,
    private readonly dispatchItems: DispatchOrderItemRepository,
    private readonly levels: LevelRepository,
    private readonly progressions: StudentLevelProgressionRepository,
    private readonly billingReadFacade: BillingReadFacade,
    @Inject(forwardRef(() => ContractingReadFacade))
    private readonly contracting: ContractingReadFacade,
  ) {}

  private async loadEnrichedDispatchByOrderIds(
    orderIds: number[],
  ): Promise<Map<number, DispatchOrderItemAdminDto[]>> {
    const result = new Map<number, DispatchOrderItemAdminDto[]>();
    if (!orderIds.length) return result;

    const rows = await this.dispatchItems.findByOrderIds(orderIds);
    if (!rows.length) return result;

    const plainRows = rows.map((r) => (r as any).get({ plain: true }));
    const progressionIds = [
      ...new Set(
        plainRows
          .map((r) => r.progressionId)
          .filter((id): id is number => id != null && Number(id) > 0),
      ),
    ];
    const levelIds = [
      ...new Set(
        plainRows
          .map((r) => r.levelId)
          .filter((id): id is number => id != null && Number(id) > 0),
      ),
    ];

    const [progRows, levelRows] = await Promise.all([
      progressionIds.length
        ? this.progressions.findByIdsWithLevelAndInstructor(progressionIds)
        : Promise.resolve([] as any[]),
      this.levels.findByIds(levelIds),
    ]);

    const progById = new Map<number, any>();
    for (const p of progRows as any[]) {
      const plain = typeof p.get === "function" ? p.get({ plain: true }) : p;
      progById.set(plain.id, plain);
    }
    const levelById = new Map<number, any>();
    for (const l of levelRows as any[]) {
      const plain = typeof l.get === "function" ? l.get({ plain: true }) : l;
      levelById.set(plain.id, plain);
    }

    for (const row of plainRows) {
      const prog = row.progressionId
        ? progById.get(row.progressionId)
        : undefined;
      const lvlFromProg = prog?.level;
      const lvl =
        row.levelId != null && Number(row.levelId) > 0
          ? (levelById.get(row.levelId) ?? lvlFromProg)
          : (lvlFromProg ?? null);
      const inst = prog?.instructor;
      const marksNum =
        row.marksObtained != null
          ? Number(row.marksObtained)
          : prog?.marks != null
            ? Number(prog.marks)
            : null;
      // `totalMarks` lives exclusively on the Level — progression rows no
      // longer carry their own copy (see migration 003).
      const denom =
        lvl?.totalMarks != null && Number(lvl.totalMarks) > 0
          ? Number(lvl.totalMarks)
          : null;
      const marksDisplay =
        marksNum != null && denom != null
          ? `${marksNum}/${denom}`
          : marksNum != null
            ? String(marksNum)
            : null;

      const dto: DispatchOrderItemAdminDto = {
        id: row.id,
        itemType: String(row.itemType ?? ""),
        studentId: Number(row.studentId),
        studentName: String(row.studentName ?? ""),
        rollNo: String(row.rollNo ?? ""),
        levelId: row.levelId != null ? Number(row.levelId) : null,
        progressionId:
          row.progressionId != null ? Number(row.progressionId) : null,
        levelCode: lvl?.code != null ? String(lvl.code) : null,
        levelName: lvl?.name != null ? String(lvl.name) : null,
        marksDisplay,
        instructorName: inst?.name != null ? String(inst.name) : null,
        instructorCode:
          inst?.instructorCode != null ? String(inst.instructorCode) : null,
      };
      const bucket = result.get(row.orderId) ?? [];
      bucket.push(dto);
      result.set(row.orderId, bucket);
    }
    return result;
  }

  /** Used by fulfillment admin shipment list to attach certificate / ID dispatch lines */
  async getEnrichedDispatchItemsByOrderIds(orderIds: number[]) {
    return this.loadEnrichedDispatchByOrderIds(orderIds);
  }

  private async getVisibleFranchiseIdsForAdmin(
    admin?: AdminJwtPayload,
    regionAdminId?: number,
  ): Promise<string[] | null> {
    // Owner-scoped for everyone, super admin included: the super admin's region
    // is the unstaffed states that fall back to it. `null` (no scoping) only for
    // the no-admin/system context (e.g., dashboard aggregation, which passes no admin).
    if (!admin) return null;

    // A super admin may VIEW another region by passing regionAdminId (read-only;
    // handling stays owner-gated via assertAdminCanAccessOrder). Ignored for staff.
    const targetAdminId =
      admin.adminRole === "super" && regionAdminId != null
        ? regionAdminId
        : admin.sub;

    const rows = await this.franchises.findByAssignedAdmin(targetAdminId);
    return rows.map((row) => row.id);
  }

  async listForFranchise(franchiseId: string, params: OrderListParams = {}) {
    const programId =
      (await this.contracting.resolveProgramScopeForFranchise(franchiseId, {
        programId: params.programId,
        agreementId: params.agreementId,
      })) ?? undefined;
    const all = await this.listInternal({
      ...params,
      franchiseId,
      audience: "franchisee",
      programId,
    });
    return this.paginate(all, params.page, params.limit ?? 10_000);
  }

  async listForAdmin(params: OrderListParams = {}, admin?: AdminJwtPayload) {
    const visibleFranchiseIds = await this.getVisibleFranchiseIdsForAdmin(
      admin,
      params.regionAdminId,
    );
    const all = await this.listInternal({
      ...params,
      audience: "admin",
      franchiseId: params.franchiseId,
      franchiseIds: visibleFranchiseIds ?? undefined,
    });
    return this.paginate(all, params.page, params.limit ?? 20);
  }

  async findForFranchise(orderId: number, franchiseId: string) {
    const [row] = await this.listInternal({
      audience: "franchisee",
      franchiseId,
      orderId,
    });
    return row ?? null;
  }

  async findForAdmin(
    orderId: number,
    admin?: AdminJwtPayload,
    regionAdminId?: number,
  ) {
    const visibleFranchiseIds = await this.getVisibleFranchiseIdsForAdmin(
      admin,
      regionAdminId,
    );
    const [row] = await this.listInternal({
      audience: "admin",
      orderId,
      franchiseIds: visibleFranchiseIds ?? undefined,
    });
    return row ?? null;
  }

  async assertAdminCanAccessOrder(
    orderId: number,
    admin?: AdminJwtPayload,
  ): Promise<void> {
    // Owner-only: an admin (super included) may handle an order only if its
    // franchise is assigned to them. The super admin owns only fallback
    // (unstaffed-state) franchises; staffed regions' orders return 403.
    if (!admin) return;
    const order = await this.orders.findById(orderId);
    if (!order) return;

    const allowed = await this.franchises.findByIdAndAdmin(
      (order as any).franchiseId,
      admin.sub,
    );
    if (!allowed) {
      throw new ErrorException("FORBIDDEN");
    }
  }

  /** Region guard for franchise-scoped endpoints — owner-only (the super admin owns only its fallback/unstaffed-state franchises). */
  async assertAdminCanAccessFranchise(
    franchiseId: string,
    admin?: AdminJwtPayload,
  ): Promise<void> {
    if (!admin) return;
    const allowed = await this.franchises.findByIdAndAdmin(
      franchiseId,
      admin.sub,
    );
    if (!allowed) {
      throw new ErrorException("FORBIDDEN");
    }
  }

  private async listInternal(params: {
    audience: "admin" | "franchisee";
    franchiseId?: string;
    franchiseIds?: string[];
    orderId?: number;
    search?: string;
    status?: string;
    phase?: "orders" | "shipping";
    programId?: number;
  }) {
    /** Load `invoice_preview` for all rows so participant counts stay correct when `order_items` rows are clubbed (unified); response still omits full preview on list. */
    const includeInvoicePreview = params.orderId != null;

    const where: Record<string, unknown> = {};
    if (params.franchiseIds) {
      if (params.franchiseIds.length === 0) return [];
      where.franchiseId = { [Op.in]: params.franchiseIds };
    }
    if (params.franchiseId) where.franchiseId = params.franchiseId;
    if (params.orderId) where.id = params.orderId;
    if (params.programId != null) where.programId = params.programId;

    const rows = await this.orders.findFiltered(where, {
      omitInvoicePreview: false,
    });
    if (rows.length === 0) return [];

    const orderIds = rows.map((row) => row.id);
    const paymentMap =
      await this.billingReadFacade.findCompletedPaymentsByOrderIds(orderIds);
    const [lines, shipments, franchises] = await Promise.all([
      this.orderLines.findByOrderIds(orderIds),
      this.shipmentRead.findByOrderIds(orderIds),
      this.franchises.findByIds([
        ...new Set(rows.map((row) => row.franchiseId)),
      ]),
    ]);

    const inventoryItemIds = [
      ...new Set(lines.map((l: any) => l.inventoryItemId)),
    ];
    const inventoryItems =
      await this.inventoryItems.findByIds(inventoryItemIds);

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
    const franchiseById = new Map(
      franchises.map((franchise) => [franchise.id, franchise]),
    );
    const inventoryById = new Map(
      inventoryItems.map((item) => [item.id, item]),
    );
    const dispatchByOrderId =
      await this.loadEnrichedDispatchByOrderIds(orderIds);

    let mapped = rows.map((row) => {
      const orderLineRows = linesByOrderId.get(row.id) ?? [];
      const shipment = shipmentByOrderId.get(row.id) ?? null;
      const franchise = franchiseById.get(row.franchiseId) ?? null;
      const adminStatus = this.toAdminStatus(row, shipment);
      const franchiseeStatus = this.toFranchiseeStatus(row, shipment);
      const cancellation = evaluateOrderCancellationEligibility({
        lifecycleStatus: row.status,
        fulfillmentStatus: row.fulfillmentStatus,
        shipment,
      });

      const dispatchList = dispatchByOrderId.get(row.id) ?? [];
      const lineQtySum = orderLineRows.reduce(
        (sum, line) => sum + line.quantity,
        0,
      );
      const dispatchCount = dispatchList.length;
      const previewRecord =
        row.invoicePreview != null && typeof row.invoicePreview === "object"
          ? (row.invoicePreview as Record<string, unknown>)
          : null;
      const invoiceStudentIds = studentIdsFromInvoicePreview(previewRecord);
      const invoiceInstructorIds =
        instructorIdsFromInvoicePreview(previewRecord);

      const studentIdSet = new Set<number>(invoiceStudentIds);
      for (const line of orderLineRows) {
        if (line.studentId != null) studentIdSet.add(line.studentId);
      }
      for (const d of dispatchList) {
        studentIdSet.add(d.studentId);
      }
      const totalStudents = studentIdSet.size > 0 ? studentIdSet.size : null;

      const instructorIdSet = new Set<number>(invoiceInstructorIds);
      for (const line of orderLineRows) {
        if (line.instructorId != null) instructorIdSet.add(line.instructorId);
      }
      const totalInstructors = instructorIdSet.size;

      return {
        id: row.id,
        referenceId: row.referenceId,
        franchiseId: row.franchiseId,
        franchiseeId: row.franchiseeId,
        totalAmount: Number(row.totalAmount ?? 0),
        subtotalAmount:
          (row as any).subtotalAmount != null
            ? Number((row as any).subtotalAmount)
            : Number(row.totalAmount ?? 0),
        gstAmount:
          (row as any).gstAmount != null ? Number((row as any).gstAmount) : 0,
        isGstInclusive:
          (row as any).isGstInclusive != null
            ? Boolean((row as any).isGstInclusive)
            : true,
        status: params.audience === "admin" ? adminStatus : franchiseeStatus,
        adminStatus,
        franchiseeStatus,
        orderType: row.orderType,
        notes: row.notes ?? null,
        invoicePreview:
          includeInvoicePreview &&
          row.invoicePreview != null &&
          typeof row.invoicePreview === "object"
            ? (row.invoicePreview as Record<string, unknown>)
            : null,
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
        totalItems: lineQtySum + dispatchCount,
        totalStudents,
        totalInstructors,
        orderItems: orderLineRows.map((line: any) => {
          const student =
            line.studentId != null ? studentById.get(line.studentId) : null;
          return {
            id: line.id,
            inventoryItemId: line.inventoryItemId,
            quantity: line.quantity,
            unitPrice: Number(line.unitPrice ?? 0),
            totalPrice: Number(line.totalPrice ?? 0),
            unitNetPrice:
              line.unitNetPrice != null
                ? Number(line.unitNetPrice)
                : Number(line.unitPrice ?? 0),
            unitGstAmount:
              line.unitGstAmount != null ? Number(line.unitGstAmount) : 0,
            lineGstAmount:
              line.lineGstAmount != null ? Number(line.lineGstAmount) : 0,
            lineCategory: line.lineCategory ?? null,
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
              ? {
                  id: student.id,
                  name: student.name,
                  rollNo: student.rollNo ?? null,
                }
              : null,
          };
        }),
        canCancel: cancellation.canCancel,
        cancelBlockedReason: cancellation.reason,
        dispatchItems: dispatchList,
        payment: (() => {
          const paymentEntry = paymentMap.get(row.id) ?? null;
          if (!paymentEntry) return null;
          const includeFullPayment = params.orderId != null;
          if (includeFullPayment) return paymentEntry;
          return {
            id: paymentEntry.id,
            status: paymentEntry.status,
            method: paymentEntry.method,
            amount: paymentEntry.amount,
            currency: paymentEntry.currency,
            paidAt: paymentEntry.paidAt,
          };
        })(),
      };
    });

    if (params.phase === "orders") {
      mapped = mapped.filter((row) =>
        [
          "Pending allocation",
          "Backordered",
          "Allocated",
          "Ready to ship",
          "Verified",
          "Shipped",
          "Delivered",
          "Cancelled",
          "Pending payment",
        ].includes(row.adminStatus),
      );
    }

    if (params.phase === "shipping") {
      mapped = mapped.filter((row) => {
        if (row.adminStatus === "Cancelled") {
          return row.shipment !== null;
        }
        return ["Ready to ship", "Verified", "Shipped", "Delivered"].includes(
          row.adminStatus,
        );
      });
    }

    if (params.search?.trim()) {
      const needle = params.search.trim().toLowerCase();
      mapped = mapped.filter((row) => {
        const dispatchHaystack =
          (row as any).dispatchItems?.flatMap?.(
            (d: DispatchOrderItemAdminDto) => [
              d.studentName,
              d.rollNo,
              d.instructorName,
              d.levelCode,
              d.levelName,
            ],
          ) ?? [];
        return [
          row.id,
          row.referenceId,
          row.franchise?.name,
          row.adminStatus,
          row.franchiseeStatus,
          ...dispatchHaystack,
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(needle));
      });
    }

    if (params.status?.trim() && params.status !== "all") {
      const needle = params.status.trim().toLowerCase();
      mapped = mapped.filter((row) => {
        const candidates =
          params.audience === "admin"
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
    if (order.status === OrderLifecycleStatus.CANCELLED) return "Cancelled";
    if (shipment) {
      switch ((shipment as any).status) {
        case ShipmentStatus.VERIFIED:
          return "Verified";
        case ShipmentStatus.SHIPPED:
          return "Shipped";
        case ShipmentStatus.DELIVERED:
          return "Delivered";
        case ShipmentStatus.CANCELLED:
          return "Cancelled";
        default:
          return "Ready to ship";
      }
    }
    // FREE orders (franchise-kit dispatch, CI training, zero-total) carry no
    // balance and are allocated like paid orders — only a genuinely
    // outstanding payment (PENDING/FAILED) should read as "Pending payment".
    if (
      order.paymentStatus !== OrderPaymentStatus.PAID &&
      order.paymentStatus !== OrderPaymentStatus.FREE
    )
      return "Pending payment";
    if (order.allocationStatus === OrderAllocationStatus.BACKORDERED) {
      return "Backordered";
    }
    if (order.fulfillmentStatus === OrderFulfillmentStatus.READY_TO_SHIP) {
      return "Ready to ship";
    }
    if (order.allocationStatus === OrderAllocationStatus.ALLOCATED) {
      return "Allocated";
    }
    return "Pending allocation";
  }

  private toFranchiseeStatus(order: any, shipment: any | null) {
    if (order.status === OrderLifecycleStatus.CANCELLED) return "Cancelled";
    if ((shipment as any)?.status === ShipmentStatus.DELIVERED)
      return "Delivered";
    if ((shipment as any)?.status === ShipmentStatus.SHIPPED) return "Shipped";
    if (order.paymentStatus === OrderPaymentStatus.PENDING) return "Pending";
    return "Processing";
  }

  async findStudentOrderHistory(studentId: number, franchiseId: string) {
    const student = await this.students.findById(studentId);
    if (!student || (student as any).franchiseId !== franchiseId) {
      throw new ErrorException("NOT_FOUND", "Student not found");
    }

    const sid = Number(studentId);
    if (!Number.isInteger(sid) || sid <= 0) {
      throw new ErrorException("BAD_REQUEST", "Invalid student id");
    }
    const linesByFk = await this.orderLines.findByStudentId(studentId);

    const previewOrderRows = await OrderRecord.findAll({
      where: {
        franchiseId,
        orderType: OrderType.STUDENT_LEVEL_REQUEST,
        invoicePreview: { [Op.ne]: null } as any,
        [Op.and]: [
          literal(
            `EXISTS (
              SELECT 1
              FROM jsonb_array_elements(
                COALESCE("orders"."invoicePreview"::jsonb->'studentGroups', '[]'::jsonb)
              ) AS elem
              WHERE (elem->>'studentId')::int = ${sid}
            )`,
          ),
        ],
      } as any,
      attributes: [
        "id",
        "referenceId",
        "orderType",
        "paymentStatus",
        "status",
        "totalAmount",
        "createdAt",
      ],
    } as any);

    const orderIdSet = new Set<number>([
      ...linesByFk.map((l) => l.orderId),
      ...previewOrderRows.map((r: any) => r.id),
    ]);
    const orderIds = [...orderIdSet];

    if (orderIds.length === 0) {
      return {
        studentId,
        currentLevelId: (student as any).levelId,
        orders: [],
        hasActiveOrderForCurrentLevel: false,
      };
    }

    const studentOrders = await this.orders.findByIdsAndFranchise(
      orderIds,
      franchiseId,
      OrderType.STUDENT_LEVEL_REQUEST,
    );
    const allLines = await this.orderLines.findByOrderIds(orderIds);

    const orderInventoryItemIds = [
      ...new Set(allLines.map((l) => l.inventoryItemId)),
    ];
    const levelTemplates = await this.levelTemplates.findByInventoryItemIds(
      orderInventoryItemIds,
    );

    const levelIdsByInventoryItemId = new Map<number, number[]>();
    for (const template of levelTemplates) {
      const bucket =
        levelIdsByInventoryItemId.get(template.inventoryItemId) ?? [];
      bucket.push(template.levelId);
      levelIdsByInventoryItemId.set(template.inventoryItemId, bucket);
    }

    const linesByOrderId = new Map<number, any[]>();
    for (const line of allLines) {
      const bucket = linesByOrderId.get(line.orderId) ?? [];
      bucket.push(line);
      linesByOrderId.set(line.orderId, bucket);
    }

    const mapped = studentOrders.map((order) => {
      const orderLineRows = linesByOrderId.get(order.id) ?? [];
      const levelIds = [
        ...new Set(
          orderLineRows.flatMap(
            (l) => levelIdsByInventoryItemId.get(l.inventoryItemId) ?? [],
          ),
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

  async listAvailableItemsForStudents(
    studentIds: number[],
    franchiseId: string,
  ) {
    if (!studentIds?.length) {
      throw new ErrorException("BAD_REQUEST", "studentIds required");
    }

    const studentRows = await this.students.findByIds(studentIds);

    if (studentRows.length !== [...new Set(studentIds)].length) {
      throw new ErrorException("STUDENT_NOT_FOUND");
    }

    if (studentRows.some((s: any) => s.franchiseId !== franchiseId)) {
      throw new ErrorException("FORBIDDEN", "Student not in franchise");
    }

    const levelIds = [...new Set(studentRows.map((s: any) => s.levelId))];
    const programIds = [...new Set(studentRows.map((s: any) => s.programId))];

    const [levelTemplateRows, programKitRows] = await Promise.all([
      this.levelTemplates.findByLevelIds(levelIds),
      this.programKits.findByProgramIdsActive(programIds),
    ]);

    // Limit program-kit items to those configured for the franchise's
    // agreement (resolved per program); fall back to the seeded default set
    // when an agreement was never explicitly configured.
    const agreementIdByProgramId = new Map<number, number | null>(
      await Promise.all(
        programIds.map(
          async (programId): Promise<[number, number | null]> => {
            const signed =
              await this.contracting.getLatestSignedForFranchiseProgram(
                franchiseId,
                programId,
              );
            return [programId, signed?.id ?? null];
          },
        ),
      ),
    );

    const kitRowsByProgramId = new Map<number, typeof programKitRows>();
    for (const kit of programKitRows) {
      const bucket = kitRowsByProgramId.get(kit.programId) ?? [];
      bucket.push(kit);
      kitRowsByProgramId.set(kit.programId, bucket);
    }

    const effectiveProgramKitIds = new Set<number>(
      (
        await Promise.all(
          [...kitRowsByProgramId.entries()].map(([programId, kits]) =>
            this.franchiseProgramKits.findEffectiveSelections(
              franchiseId,
              kits.map((k) => k.id),
              agreementIdByProgramId.get(programId) ?? null,
            ),
          ),
        )
      )
        .flat()
        .map((row) => row.programKitId),
    );

    const effectiveProgramKitRows = programKitRows.filter((k) =>
      effectiveProgramKitIds.has(k.id),
    );

    const allInventoryItemIds = [
      ...new Set([
        ...levelTemplateRows.map((t) => t.inventoryItemId),
        ...effectiveProgramKitRows.map((k) => k.inventoryItemId),
      ]),
    ];

    // Availability reflects the warehouse that will actually fulfil this
    // franchise's orders (its region's warehouse, else central).
    const warehouseLocationId =
      await this.franchiseReads.resolveWarehouseLocationIdForFranchise(
        franchiseId,
      );
    const [inventoryItemRows, balances] = await Promise.all([
      this.inventoryItems.findByIds(allInventoryItemIds),
      this.inventoryBalances.findByItemIds(
        allInventoryItemIds,
        warehouseLocationId,
      ),
    ]);

    const activeInventoryItems = inventoryItemRows.filter((i) => i.isActive);

    const stockByItemId = new Map<number, number>();
    for (const balance of balances) {
      const current = stockByItemId.get(balance.inventoryItemId) ?? 0;
      stockByItemId.set(
        balance.inventoryItemId,
        Math.max(0, current + balance.onHandQty - balance.reservedQty),
      );
    }

    const templatesByLevelId = new Map<number, any[]>();
    for (const t of levelTemplateRows) {
      const bucket = templatesByLevelId.get(t.levelId) ?? [];
      bucket.push(t);
      templatesByLevelId.set(t.levelId, bucket);
    }

    const kitInventoryItemIds = new Set(
      effectiveProgramKitRows.map((k) => k.inventoryItemId),
    );
    const inventoryById = new Map(
      activeInventoryItems.map((item) => [item.id, item]),
    );

    return studentRows.map((student: any) => {
      const studentTemplates = templatesByLevelId.get(student.levelId) ?? [];
      const levelItemIds = new Set(
        studentTemplates.map((t: any) => t.inventoryItemId),
      );
      const studentInventoryItemIds = [
        ...new Set([...levelItemIds, ...kitInventoryItemIds]),
      ];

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

  async listDispatchEligible(
    franchiseId: string,
  ): Promise<DispatchEligibleOrderRow[]> {
    const rows = await OrderRecord.findAll({
      where: {
        franchiseId,
        status: { [Op.ne]: OrderLifecycleStatus.CANCELLED },
      } as any,
      include: [
        { association: "shipment", required: false },
        { association: "dispatchItems", required: false },
      ],
      order: [["createdAt", "DESC"]],
    } as any);

    return (rows as any[])
      .filter((row) => {
        const ship = row.shipment;
        if (!ship) return true;
        const st = ship.status as ShipmentStatus;
        return (
          st !== ShipmentStatus.SHIPPED &&
          st !== ShipmentStatus.DELIVERED &&
          st !== ShipmentStatus.CANCELLED
        );
      })
      .map((row) => ({
        id: row.id,
        referenceId: row.referenceId,
        orderType: row.orderType,
        createdAt: row.createdAt,
        shipment: row.shipment ? { status: row.shipment.status } : null,
        itemCount: row.dispatchItems?.length ?? 0,
      }));
  }
}
