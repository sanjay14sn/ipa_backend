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
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import type { OrderRecord } from "@order-management/infrastructure/persistence/order.model";
import type { OrderLineRecord } from "@order-management/infrastructure/persistence/order-line.model";
import { InventoryItem } from "./inventory-item.model";
import { InventoryLocation } from "./inventory-location.model";

@Table({ tableName: "inventory_reservations", timestamps: true })
export class InventoryReservation extends Model<
  InferAttributes<InventoryReservation>,
  InferCreationAttributes<InventoryReservation>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare orderId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare orderItemId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare inventoryItemId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare locationId: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare reservedQty: number;

  @Attribute(DataTypes.DATE)
  declare releasedAt: Date | null;

  @BelongsTo((s) => s.models.getOrThrow<OrderRecord>("OrderRecord"), { foreignKey: "orderId" })
  declare order?: NonAttribute<OrderRecord | null>;

  @BelongsTo((s) => s.models.getOrThrow<OrderLineRecord>("OrderLineRecord"), { foreignKey: "orderItemId" })
  declare orderItem?: NonAttribute<OrderLineRecord | null>;

  @BelongsTo(() => InventoryItem, { foreignKey: "inventoryItemId" })
  declare inventoryItem?: NonAttribute<InventoryItem | null>;

  @BelongsTo(() => InventoryLocation, { foreignKey: "locationId" })
  declare location?: NonAttribute<InventoryLocation | null>;
}
