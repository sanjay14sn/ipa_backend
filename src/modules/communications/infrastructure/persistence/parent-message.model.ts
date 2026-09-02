import {
  Model,
  InferAttributes,
  InferCreationAttributes,
  DataTypes,
} from "@sequelize/core";
import {
  Attribute,
  PrimaryKey,
  AutoIncrement,
  NotNull,
  Table,
  Default,
} from "@sequelize/core/decorators-legacy";

@Table({ tableName: "parent_messages", timestamps: true })
export class ParentMessage extends Model<
  InferAttributes<ParentMessage>,
  InferCreationAttributes<ParentMessage>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.INTEGER)
  @NotNull
  declare studentId: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare parentName: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare studentName: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare parentRollNo: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare franchiseId: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Default("franchise")
  declare recipientType: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare senderRole: string;

  @Attribute(DataTypes.TEXT)
  @NotNull
  declare content: string;

  @Attribute(DataTypes.BOOLEAN)
  @Default(false)
  declare isRead: boolean;

  @Attribute(DataTypes.DATE)
  declare createdAt: Date;

  @Attribute(DataTypes.DATE)
  declare updatedAt: Date;
}
