import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  BelongsTo,
  HasMany,
  PrimaryKey,
  NotNull,
  Unique,
  Table,
} from "@sequelize/core/decorators-legacy";
import { FranchiseStatus, FranchiseType } from "@shared/enums/domain.enums";
import type { Franchisee } from "@partner-identity/infrastructure/persistence/franchisee.model";
import type { Agreement } from "@contracting/infrastructure/persistence/agreement.model";
import { OrderRecord } from "@order-management/infrastructure/persistence/order.model";
import { ShipmentRecord } from "@fulfillment/infrastructure/persistence/shipment.model";
import { ReceivableTemplate } from "@receivables/infrastructure/persistence/receivable-template.model";
import { ReceivablePlan } from "@receivables/infrastructure/persistence/receivable-plan.model";
import { CourseInstructor } from "@course-instructor/infrastructure/persistence/course-instructor.model";
import { Student } from "../../../students/infrastructure/persistence/student.model";

@Table({ tableName: "franchise", timestamps: true })
export class Franchise extends Model<
  InferAttributes<Franchise>,
  InferCreationAttributes<Franchise>
> {
  @Attribute(DataTypes.STRING)
  @PrimaryKey
  declare id: string;

  // Uniqueness is a PARTIAL index (franchise_name_active_unique, WHERE
  // status != 'Rejected') so rejected applications don't burn the name — see
  // migration 20260708120500. Model-level @Unique would recreate the global
  // constraint on sync().
  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare type: FranchiseType;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare status: FranchiseStatus;

  @Attribute(DataTypes.STRING)
  declare address: string | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare city: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare state: string;

  @Attribute(DataTypes.STRING)
  @Unique
  declare code: string | null;

  @Attribute(DataTypes.STRING)
  declare stateCode: string | null;

  @Attribute(DataTypes.STRING)
  declare districtCode: string | null;

  @Attribute(DataTypes.INTEGER)
  declare districtRoll: number | null;

  @Attribute(DataTypes.INTEGER)
  declare franchiseRoll: number | null;

  @Attribute(DataTypes.STRING)
  declare pincode: string | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare franchiseeId: number;

  @BelongsTo(
    () =>
      require("../../../partner-identity/infrastructure/persistence/franchisee.model")
        .Franchisee,
    { foreignKey: "franchiseeId" },
  )
  declare franchisee?: NonAttribute<Franchisee | null>;

  @Attribute(DataTypes.INTEGER)
  declare approvedBy: number | null;

  @Attribute(DataTypes.DATE)
  declare approvedAt: Date | null;

  @Attribute(DataTypes.INTEGER)
  declare rejectedBy: number | null;

  @Attribute(DataTypes.DATE)
  declare rejectedAt: Date | null;

  @Attribute(DataTypes.STRING)
  declare rejectionReason: string | null;

  @Attribute(DataTypes.INTEGER)
  declare assignedAdminId: number | null;

  @Attribute(DataTypes.DATE)
  declare assignedAt: Date | null;

  @Attribute(DataTypes.INTEGER)
  declare assignedByAdminId: number | null;

  @HasMany(
    () =>
      require("../../../contracting/infrastructure/persistence/agreement.model")
        .Agreement,
    { foreignKey: "franchiseId" },
  )
  declare agreements?: NonAttribute<Agreement[]>;

  @HasMany(() => OrderRecord, { foreignKey: "franchiseId" })
  declare orders?: NonAttribute<OrderRecord[]>;

  @HasMany(() => ShipmentRecord, { foreignKey: "franchiseId" })
  declare shipments?: NonAttribute<ShipmentRecord[]>;

  @HasMany(() => ReceivableTemplate, { foreignKey: "franchiseId" })
  declare receivableTemplates?: NonAttribute<ReceivableTemplate[]>;

  @HasMany(() => ReceivablePlan, { foreignKey: "franchiseId" })
  declare receivablePlans?: NonAttribute<ReceivablePlan[]>;

  @HasMany(() => CourseInstructor, { foreignKey: "franchiseId" })
  declare instructors?: NonAttribute<CourseInstructor[]>;

  @HasMany(() => Student, { foreignKey: "franchiseId" })
  declare students?: NonAttribute<Student[]>;
}
