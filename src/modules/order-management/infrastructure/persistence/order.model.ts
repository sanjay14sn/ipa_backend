import {
  DataTypes,
  InferAttributes,
  InferCreationAttributes,
  Model,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  AutoIncrement,
  BelongsTo,
  Default,
  HasMany,
  HasOne,
  NotNull,
  PrimaryKey,
  Table,
  Unique,
} from "@sequelize/core/decorators-legacy";
import {
  OrderAllocationStatus,
  OrderFulfillmentStatus,
  OrderLifecycleStatus,
  OrderPaymentStatus,
  OrderType,
} from "@shared/enums/domain.enums";
import type { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import type { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";
import type { Program } from "@academic-catalog/infrastructure/persistence/program.model";
import { OrderLineRecord } from "./order-line.model";
import { DispatchOrderItemRecord } from "./dispatch-order-item.model";
import type { InventoryReservation } from "@inventory-management/infrastructure/persistence/inventory-reservation.model";
import type { FranchiseePayment } from "@billing/infrastructure/persistence/franchisee-payment.model";
import type { ShipmentRecord } from "@fulfillment/infrastructure/persistence/shipment.model";

@Table({ tableName: "orders", timestamps: true })
export class OrderRecord extends Model<
  InferAttributes<OrderRecord>,
  InferCreationAttributes<OrderRecord>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @Unique
  @NotNull
  declare referenceId: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @BelongsTo((s) => s.models.getOrThrow<Franchise>("Franchise"), { foreignKey: "franchiseId" })
  declare franchise?: NonAttribute<Franchise | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare franchiseeId: number;

  @BelongsTo((s) => s.models.getOrThrow<Franchisee>("Franchisee"), { foreignKey: "franchiseeId" })
  declare franchisee?: NonAttribute<Franchisee | null>;

  /** Program this order belongs to. Nullable for legacy rows that pre-date program scoping. */
  @Attribute(DataTypes.INTEGER)
  declare programId: number | null;

  @BelongsTo((s) => s.models.getOrThrow<Program>("Program"), { foreignKey: "programId" })
  declare program?: NonAttribute<Program | null>;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare orderType: OrderType;

  @Attribute(DataTypes.STRING)
  @Default(OrderPaymentStatus.PENDING)
  declare paymentStatus: OrderPaymentStatus;

  @Attribute(DataTypes.STRING)
  @Default(OrderLifecycleStatus.ACTIVE)
  declare status: OrderLifecycleStatus;

  @Attribute(DataTypes.STRING)
  @Default(OrderAllocationStatus.PENDING_ALLOCATION)
  declare allocationStatus: OrderAllocationStatus;

  @Attribute(DataTypes.STRING)
  @Default(OrderFulfillmentStatus.PENDING_ALLOCATION)
  declare fulfillmentStatus: OrderFulfillmentStatus;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare totalAmount: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare subtotalAmount: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare gstAmount: number;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isGstInclusive: boolean;

  @Attribute(DataTypes.TEXT)
  declare notes: string | null;

  /** Frozen `previewUnified` JSON at order placement (materials invoice UI). */
  @Attribute(DataTypes.JSONB)
  declare invoicePreview: Record<string, unknown> | null;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number;

  /**
   * Warehouse (inventory_locations id) the order's stock was allocated at,
   * stamped when the allocation location is resolved (mark-paid / immediate
   * FREE-PAID publish). Delivery decrements at this location; NULL (legacy
   * rows) falls back to location 1.
   */
  @Attribute(DataTypes.INTEGER)
  declare allocationLocationId: number | null;

  @Attribute(DataTypes.DATE)
  declare paidAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare readyToShipAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare backorderedAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare cancelledAt: Date | null;

  @HasMany(() => OrderLineRecord, { foreignKey: "orderId" })
  declare items?: NonAttribute<OrderLineRecord[]>;

  @HasMany(() => DispatchOrderItemRecord, { foreignKey: "orderId" })
  declare dispatchItems?: NonAttribute<DispatchOrderItemRecord[]>;

  @HasMany((s) => s.models.getOrThrow<InventoryReservation>("InventoryReservation"), { foreignKey: "orderId" })
  declare reservations?: NonAttribute<InventoryReservation[]>;

  @HasMany((s) => s.models.getOrThrow<FranchiseePayment>("FranchiseePayment"), { foreignKey: "orderId" })
  declare payments?: NonAttribute<FranchiseePayment[]>;

  @HasOne((s) => s.models.getOrThrow<ShipmentRecord>("ShipmentRecord"), { foreignKey: "orderId" })
  declare shipment?: NonAttribute<ShipmentRecord | null>;
}
