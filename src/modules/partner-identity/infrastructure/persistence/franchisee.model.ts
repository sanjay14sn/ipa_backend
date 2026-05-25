import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  ColumnName,
  Default,
  HasMany,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Unique,
  Table,
} from "@sequelize/core/decorators-legacy";
import type { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import type { Agreement } from "@contracting/infrastructure/persistence/agreement.model";
import { OrderRecord } from "@order-management/infrastructure/persistence/order.model";
import { ShipmentRecord } from "@fulfillment/infrastructure/persistence/shipment.model";
import { FranchiseePayment } from "@billing/infrastructure/persistence/franchisee-payment.model";
import { ReceivableTemplate } from "@receivables/infrastructure/persistence/receivable-template.model";
import { ReceivablePlan } from "@receivables/infrastructure/persistence/receivable-plan.model";
@Table({ tableName: "franchisee", timestamps: true })
export class Franchisee extends Model<
  InferAttributes<Franchisee>,
  InferCreationAttributes<Franchisee>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.DATEONLY)
  @NotNull
  declare dob: string;

  @Attribute(DataTypes.STRING)
  declare bloodGroup: string | null;

  @Attribute(DataTypes.STRING)
  declare communicationAddress: string | null;

  @Attribute(DataTypes.STRING)
  declare city: string | null;

  @Attribute(DataTypes.STRING)
  declare state: string | null;

  @Attribute(DataTypes.STRING)
  declare pincode: string | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique
  declare phone: string;

  /** Existing PostgreSQL column name is `mail`, not `email`. */
  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique
  @ColumnName("mail")
  declare email: string;

  @Attribute(DataTypes.STRING)
  declare education: string | null;

  @Attribute(DataTypes.STRING)
  declare occupation: string | null;

  @Attribute(DataTypes.STRING)
  declare reference: string | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare password: string;

  @Attribute(DataTypes.STRING)
  declare refreshToken: string | null;

  @Attribute(DataTypes.DATE)
  declare credentialsIssuedAt: Date | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  @NotNull
  declare mustChangePassword: boolean;

  @Attribute(DataTypes.STRING)
  declare franchiseeSignature: string | null;

  @HasMany(
    () =>
      require("../../../franchise-network/infrastructure/persistence/franchise.model")
        .Franchise,
    { foreignKey: "franchiseeId" },
  )
  declare franchises?: NonAttribute<Franchise[]>;

  @HasMany(
    () =>
      require("../../../contracting/infrastructure/persistence/agreement.model")
        .Agreement,
    { foreignKey: "franchiseeId" },
  )
  declare agreements?: NonAttribute<Agreement[]>;

  @HasMany(() => OrderRecord, { foreignKey: "franchiseeId" })
  declare orders?: NonAttribute<OrderRecord[]>;

  @HasMany(() => ShipmentRecord, { foreignKey: "franchiseeId" })
  declare shipments?: NonAttribute<ShipmentRecord[]>;

  @HasMany(() => FranchiseePayment, { foreignKey: "franchiseeId" })
  declare payments?: NonAttribute<FranchiseePayment[]>;

  @HasMany(() => ReceivableTemplate, { foreignKey: "franchiseeId" })
  declare receivableTemplates?: NonAttribute<ReceivableTemplate[]>;

  @HasMany(() => ReceivablePlan, { foreignKey: "franchiseeId" })
  declare receivablePlans?: NonAttribute<ReceivablePlan[]>;
}
