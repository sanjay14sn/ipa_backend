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
  Unique,
} from "@sequelize/core/decorators-legacy";
import { ShipmentStatus } from "@shared/enums/domain.enums";
import type { OrderRecord } from "@order-management/infrastructure/persistence/order.model";
import type { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import type { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";

@Table({ tableName: "shipments", timestamps: true })
export class ShipmentRecord extends Model<
  InferAttributes<ShipmentRecord>,
  InferCreationAttributes<ShipmentRecord>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @Unique
  @NotNull
  declare orderId: number;

  @BelongsTo((s) => s.models.getOrThrow<OrderRecord>("OrderRecord"), { foreignKey: "orderId" })
  declare order?: NonAttribute<OrderRecord | null>;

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

  @Attribute(DataTypes.STRING)
  @Default(ShipmentStatus.VERIFIED)
  declare status: ShipmentStatus;

  @Attribute(DataTypes.STRING)
  declare dcPdfPath: string | null;

  @Attribute(DataTypes.STRING)
  declare trackingNumber: string | null;

  @Attribute(DataTypes.STRING)
  declare carrier: string | null;

  @Attribute(DataTypes.TEXT)
  declare notes: string | null;

  @Attribute(DataTypes.STRING)
  declare verifiedBy: string | null;

  @Attribute(DataTypes.DATE)
  declare verifiedAt: Date | null;

  @Attribute(DataTypes.STRING)
  declare shippedBy: string | null;

  @Attribute(DataTypes.DATE)
  declare shippedAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare deliveredAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare cancelledAt: Date | null;
}
