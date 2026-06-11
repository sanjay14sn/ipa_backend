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
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { OrderRecord } from "./order.model";

@Table({ tableName: "dispatch_order_items", timestamps: true })
export class DispatchOrderItemRecord extends Model<
  InferAttributes<DispatchOrderItemRecord>,
  InferCreationAttributes<DispatchOrderItemRecord>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare orderId: number;

  @BelongsTo(() => OrderRecord, { foreignKey: "orderId" })
  declare order?: NonAttribute<OrderRecord | null>;

  /** 'CERTIFICATE' | 'ID_CARD' */
  @Attribute(DataTypes.STRING)
  @NotNull
  declare itemType: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare studentId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare studentName: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare rollNo: string;

  @Attribute(DataTypes.DATEONLY)
  declare dateOfBirth: string | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @Attribute(DataTypes.INTEGER)
  declare levelId: number | null;

  @Attribute(DataTypes.INTEGER)
  declare progressionId: number | null;

  /** FK to student_stream_certifications for dispatched STREAM certificates.
   * Level certs use progressionId; stream certs use this. Both nullable. */
  @Attribute(DataTypes.INTEGER)
  declare streamCertificationId: number | null;

  @Attribute(DataTypes.DECIMAL(6, 2))
  declare marksObtained: number | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;
}
