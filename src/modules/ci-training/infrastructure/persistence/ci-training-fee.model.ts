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
import { CITraining } from './ci-training.model';
import { FranchiseePayment } from '@billing/infrastructure/persistence/franchisee-payment.model';

@Table({ tableName: 'ci_training_fee', timestamps: true })
export class CITrainingFee extends Model<
  InferAttributes<CITrainingFee>,
  InferCreationAttributes<CITrainingFee>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare ciTrainingId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare franchiseePaymentId: number;

  @Attribute(DataTypes.DECIMAL(10, 2))
  @NotNull
  declare amount: number;

  @Attribute(DataTypes.DATE)
  @NotNull
  declare paidAt: Date;

  @BelongsTo(() => CITraining, { foreignKey: 'ciTrainingId' })
  declare ciTraining?: NonAttribute<CITraining | null>;

  @BelongsTo(() => FranchiseePayment, { foreignKey: 'franchiseePaymentId' })
  declare franchiseePayment?: NonAttribute<FranchiseePayment | null>;
}

