import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
  NonAttribute,
} from '@sequelize/core';
import {
  Attribute,
  PrimaryKey,
  AutoIncrement,
  BelongsTo,
  HasMany,
  NotNull,
  Unique,
  Table,
} from '@sequelize/core/decorators-legacy';
import { CiStatus } from '../../../../shared-kernel/enums/domain.enums';
import { Franchise } from '@franchise-network/infrastructure/persistence/franchise.model';
import { Program } from '@academic-catalog/infrastructure/persistence/program.model';
import { CITraining } from './ci-training.model';
import { CILevelGraduation } from './ci-level-graduation.model';
import { OrderLineRecord } from '@order-management/infrastructure/persistence/order-line.model';
import { Certificate } from '../../../certification/infrastructure/persistence/certificate.model';

@Table({ tableName: 'course_instructor', timestamps: true })
export class CourseInstructor extends Model<
  InferAttributes<CourseInstructor>,
  InferCreationAttributes<CourseInstructor>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique
  declare instructorCode: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare name: string;

  @Attribute(DataTypes.DATEONLY)
  @NotNull
  declare dob: string;

  @Attribute(DataTypes.STRING)
  declare bloodGroup: string | null;

  @Attribute(DataTypes.STRING)
  declare address: string | null;

  @Attribute(DataTypes.STRING)
  declare city: string | null;

  @Attribute(DataTypes.STRING)
  declare phone: string | null;

  @Attribute(DataTypes.STRING)
  declare email: string | null;

  @Attribute(DataTypes.STRING)
  declare education: string | null;

  @Attribute(DataTypes.STRING)
  declare occupation: string | null;

  @Attribute(DataTypes.STRING)
  declare reference: string | null;

  @Attribute(DataTypes.DATEONLY)
  declare validFrom: string | null;

  @Attribute(DataTypes.DATEONLY)
  declare expiryDate: string | null;

  @Attribute(DataTypes.STRING)
  declare trainingProof: string | null;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare status: CiStatus;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  @BelongsTo(() => Franchise, { foreignKey: 'franchiseId' })
  declare franchise?: NonAttribute<Franchise | null>;

  @BelongsTo(() => Program, { foreignKey: 'programId' })
  declare program?: NonAttribute<Program | null>;

  @HasMany(() => CITraining, { foreignKey: 'instructorId' })
  declare trainings?: NonAttribute<CITraining[]>;

  @HasMany(() => CILevelGraduation, { foreignKey: 'instructorId' })
  declare graduations?: NonAttribute<CILevelGraduation[]>;

  @HasMany(() => OrderLineRecord, { foreignKey: 'instructorId' })
  declare orderLines?: NonAttribute<OrderLineRecord[]>;

  @HasMany(() => Certificate, { foreignKey: 'instructorId' })
  declare certificates?: NonAttribute<Certificate[]>;
}
