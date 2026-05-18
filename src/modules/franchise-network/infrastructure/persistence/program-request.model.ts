import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
  NonAttribute,
} from '@sequelize/core';
import {
  Attribute,
  AutoIncrement,
  BelongsTo,
  NotNull,
  PrimaryKey,
  Table,
} from '@sequelize/core/decorators-legacy';
import { ProgramRequestStatus } from '@shared/enums/domain.enums';
import { Franchise } from './franchise.model';
import { Program } from '@academic-catalog/infrastructure/persistence/program.model';
import { Franchisee } from '@partner-identity/infrastructure/persistence/franchisee.model';
import { Agreement } from '@contracting/infrastructure/persistence/agreement.model';

@Table({ tableName: 'program_requests', timestamps: true })
export class ProgramRequest extends Model<
  InferAttributes<ProgramRequest>,
  InferCreationAttributes<ProgramRequest>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @BelongsTo(() => Franchise, { foreignKey: 'franchiseId', as: 'franchise' })
  declare franchise?: NonAttribute<Franchise | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @BelongsTo(() => Program, { foreignKey: 'programId', as: 'program' })
  declare program?: NonAttribute<Program | null>;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare franchiseeId: number;

  @BelongsTo(() => Franchisee, { foreignKey: 'franchiseeId', as: 'franchisee' })
  declare franchisee?: NonAttribute<Franchisee | null>;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare status: ProgramRequestStatus;

  @Attribute(DataTypes.INTEGER)
  declare agreementId: number | null;

  @BelongsTo(() => Agreement, { foreignKey: 'agreementId', as: 'agreement' })
  declare agreement?: NonAttribute<Agreement | null>;

  @Attribute(DataTypes.DATE)
  @NotNull
  declare requestedAt: Date;

  @Attribute(DataTypes.DATE)
  declare approvedAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare activatedAt: Date | null;

  @Attribute(DataTypes.DATE)
  declare rejectedAt: Date | null;

  @Attribute(DataTypes.TEXT)
  declare rejectionReason: string | null;

  @Attribute(DataTypes.DATE)
  declare cancelledAt: Date | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare createdBy: number;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;
}
