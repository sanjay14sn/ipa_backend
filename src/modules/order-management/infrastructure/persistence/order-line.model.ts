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
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { OrderRecord } from "./order.model";
import type { InventoryItem } from "@inventory-management/infrastructure/persistence/inventory-item.model";
import type { Student } from "@students/infrastructure/persistence/student.model";
import type { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";
import type { InventoryReservation } from "@inventory-management/infrastructure/persistence/inventory-reservation.model";

@Table({ tableName: "order_items", timestamps: true })
export class OrderLineRecord extends Model<
  InferAttributes<OrderLineRecord>,
  InferCreationAttributes<OrderLineRecord>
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
  declare inventoryItemId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare quantity: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare unitPrice: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare totalPrice: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  declare unitNetPrice: number | null;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare unitGstAmount: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @Default(0)
  declare lineGstAmount: number;

  @Attribute(DataTypes.STRING)
  declare lineCategory: string | null;

  @Attribute(DataTypes.INTEGER)
  declare studentId: number | null;

  @Attribute(DataTypes.INTEGER)
  declare instructorId: number | null;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare reservedQty: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare backorderedQty: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  declare fulfilledQty: number;

  @BelongsTo(() => OrderRecord, { foreignKey: "orderId" })
  declare order?: NonAttribute<OrderRecord | null>;

  @BelongsTo((s) => s.models.getOrThrow<InventoryItem>("InventoryItem"), { foreignKey: "inventoryItemId" })
  declare inventoryItem?: NonAttribute<InventoryItem | null>;

  @BelongsTo((s) => s.models.getOrThrow<Student>("Student"), { foreignKey: "studentId" })
  declare student?: NonAttribute<Student | null>;

  @BelongsTo((s) => s.models.getOrThrow<CourseInstructor>("CourseInstructor"), { foreignKey: "instructorId" })
  declare instructor?: NonAttribute<CourseInstructor | null>;

  @HasMany((s) => s.models.getOrThrow<InventoryReservation>("InventoryReservation"), { foreignKey: "orderItemId" })
  declare reservations?: NonAttribute<InventoryReservation[]>;
}
