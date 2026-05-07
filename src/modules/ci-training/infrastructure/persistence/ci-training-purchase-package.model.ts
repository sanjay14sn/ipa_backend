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
import { CITrainingPurchase } from './ci-training-purchase.model';
import { CITrainingPackage } from '@academic-catalog/infrastructure/persistence/ci-training-package.model';
import { CITrainingPackageAssignment } from './ci-training-package-assignment.model';

@Table({
  tableName: 'ci_training_purchase_packages',
  timestamps: true,
  indexes: [
    {
      name: 'uq_ci_training_purchase_packages_purchase_assignment',
      unique: true,
      fields: ['purchaseId', 'packageAssignmentId'],
    },
  ],
})
export class CITrainingPurchasePackage extends Model<
  InferAttributes<CITrainingPurchasePackage>,
  InferCreationAttributes<CITrainingPurchasePackage>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare purchaseId: number;

  @Attribute(DataTypes.INTEGER)
  declare packageId: number | null;

  @Attribute(DataTypes.INTEGER)
  declare packageAssignmentId: number | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare packageOrder: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare packageCode: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare packageName: string;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare packageFee: number;

  @Attribute(DataTypes.JSONB)
  @NotNull
  declare trainingLevelIds: number[];

  @BelongsTo(() => CITrainingPurchase, { foreignKey: 'purchaseId' })
  declare purchase?: NonAttribute<CITrainingPurchase | null>;

  @BelongsTo(() => CITrainingPackage, { foreignKey: 'packageId' })
  declare package?: NonAttribute<CITrainingPackage | null>;

  @BelongsTo(() => CITrainingPackageAssignment, { foreignKey: 'packageAssignmentId' })
  declare packageAssignment?: NonAttribute<CITrainingPackageAssignment | null>;
}
