import {
  DataTypes,
  InferAttributes,
  InferCreationAttributes,
  Model,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  AllowNull,
  Attribute,
  AutoIncrement,
  BelongsTo,
  Default,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import type { Agreement } from "@contracting/infrastructure/persistence/agreement.model";
import type { Franchise } from "@franchise-network/infrastructure/persistence/franchise.model";
import { ProgramKit } from "./program-kit.model";

@Table({
  tableName: "franchise_program_kit",
  timestamps: true,
  indexes: [
    {
      unique: true,
      fields: ["agreementId", "programKitId"],
      name: "franchise_program_kit_agreement_id_program_kit_id_unique",
    },
    {
      fields: ["franchiseId"],
      name: "franchise_program_kit_franchise_id",
    },
    {
      fields: ["agreementId"],
      name: "franchise_program_kit_agreement_id",
    },
    {
      fields: ["programKitId"],
      name: "franchise_program_kit_program_kit_id",
    },
  ],
})
export class FranchiseProgramKit extends Model<
  InferAttributes<FranchiseProgramKit>,
  InferCreationAttributes<FranchiseProgramKit>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @BelongsTo((s) => s.models.getOrThrow<Franchise>("Franchise"), { foreignKey: "franchiseId" })
  declare franchise?: NonAttribute<Franchise | null>;

  @Attribute(DataTypes.INTEGER)
  @AllowNull(true)
  declare agreementId: number | null;

  @BelongsTo((s) => s.models.getOrThrow<Agreement>("Agreement"), { foreignKey: "agreementId" })
  declare agreement?: NonAttribute<Agreement | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programKitId: number;

  @BelongsTo(() => ProgramKit, {
    foreignKey: {
      name: "programKitId",
      onDelete: "CASCADE",
      onUpdate: "CASCADE",
    },
  })
  declare programKit?: NonAttribute<ProgramKit | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  @Default(1)
  declare quantity: number;

  @Attribute(DataTypes.DATE)
  @AllowNull(true)
  declare assignedAt: Date | null;

  @Attribute(DataTypes.DATE)
  @AllowNull(true)
  declare dispatchedAt: Date | null;

  @Attribute(DataTypes.STRING)
  @Default("Assigned")
  declare status: "Assigned" | "Dispatched";
}
