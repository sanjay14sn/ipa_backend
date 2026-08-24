import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import {
  Attribute,
  AutoIncrement,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";

@Table({ tableName: "student_practice_paper_unlocks", timestamps: true })
export class StudentPracticePaperUnlock extends Model<
  InferAttributes<StudentPracticePaperUnlock>,
  InferCreationAttributes<StudentPracticePaperUnlock>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare studentId: number;

  @Attribute(DataTypes.INTEGER)
  declare purchaseId: number | null;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare mappingId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare questionPaperId: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare questionPaperName: string;

  @Attribute(DataTypes.DATE)
  @NotNull
  declare unlockedAt: Date;

  declare createdAt: Date;
  declare updatedAt: Date;
}
