import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import type { ToursCompleted } from "@shared/types/tour-state";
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
import type { OrderRecord } from "@order-management/infrastructure/persistence/order.model";
import type { ShipmentRecord } from "@fulfillment/infrastructure/persistence/shipment.model";
import type { FranchiseePayment } from "@billing/infrastructure/persistence/franchisee-payment.model";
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

  @Attribute(DataTypes.DATE)
  declare credentialsIssuedAt: Date | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  @NotNull
  declare mustChangePassword: boolean;

  @Attribute(DataTypes.STRING)
  declare franchiseeSignature: string | null;

  /** uploads/-relative path of the profile photo; NULL = initials monogram. */
  @Attribute(DataTypes.STRING)
  declare photoPath: string | null;

  /** Guided-tour completion state: tourKey → { version, completedAt }. */
  @Attribute(DataTypes.JSONB)
  @NotNull
  @Default({})
  declare toursCompleted: ToursCompleted;

  @HasMany(
    (s) => s.models.getOrThrow<Franchise>("Franchise"),
    { foreignKey: "franchiseeId" },
  )
  declare franchises?: NonAttribute<Franchise[]>;

  @HasMany(
    (s) => s.models.getOrThrow<Agreement>("Agreement"),
    { foreignKey: "franchiseeId" },
  )
  declare agreements?: NonAttribute<Agreement[]>;

  @HasMany((s) => s.models.getOrThrow<OrderRecord>("OrderRecord"), { foreignKey: "franchiseeId" })
  declare orders?: NonAttribute<OrderRecord[]>;

  @HasMany((s) => s.models.getOrThrow<ShipmentRecord>("ShipmentRecord"), { foreignKey: "franchiseeId" })
  declare shipments?: NonAttribute<ShipmentRecord[]>;

  @HasMany((s) => s.models.getOrThrow<FranchiseePayment>("FranchiseePayment"), { foreignKey: "franchiseeId" })
  declare payments?: NonAttribute<FranchiseePayment[]>;
}
