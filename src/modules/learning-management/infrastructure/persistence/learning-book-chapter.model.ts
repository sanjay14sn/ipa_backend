import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import {
  Attribute,
  AutoIncrement,
  BelongsTo,
  Default,
  NotNull,
  PrimaryKey,
  Table,
} from "@sequelize/core/decorators-legacy";
import type { NonAttribute } from "@sequelize/core";
import { LearningBook } from "./learning-book.model";

@Table({ tableName: "learning_book_chapters", timestamps: true })
export class LearningBookChapter extends Model<
  InferAttributes<LearningBookChapter>,
  InferCreationAttributes<LearningBookChapter>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare bookId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare title: string;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare pageFrom: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare pageTo: number;

  @Attribute(DataTypes.INTEGER)
  @Default(0)
  @NotNull
  declare sortOrder: number;

  declare createdAt: Date;
  declare updatedAt: Date;

  @BelongsTo(() => LearningBook, { foreignKey: "bookId" })
  declare book?: NonAttribute<LearningBook | null>;
}
