import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import type { NonAttribute } from "@sequelize/core";
import {
  Attribute,
  AutoIncrement,
  Default,
  HasMany,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import { LearningBookChapter } from "./learning-book-chapter.model";

@Table({ tableName: "learning_books", timestamps: true })
export class LearningBook extends Model<
  InferAttributes<LearningBook>,
  InferCreationAttributes<LearningBook>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare title: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare programId: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare levelId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare subject: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare totalPages: number;

  @Attribute(DataTypes.TEXT)
  declare description: string | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  @NotNull
  declare isActive: boolean;

  @Attribute(DataTypes.INTEGER)
  declare createdBy: number | null;

  @Attribute(DataTypes.INTEGER)
  declare updatedBy: number | null;

  declare createdAt: Date;
  declare updatedAt: Date;

  @HasMany(() => LearningBookChapter, { foreignKey: "bookId" })
  declare chapters?: NonAttribute<LearningBookChapter[]>;
}
