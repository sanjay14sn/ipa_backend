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
  Unique,
  Table,
  Default,
} from "@sequelize/core/decorators-legacy";
@Table({ tableName: "admin", timestamps: true })
export class Admin extends Model<
  InferAttributes<Admin>,
  InferCreationAttributes<Admin>
> {
  @Attribute(DataTypes.INTEGER)
  @PrimaryKey
  @AutoIncrement
  declare id: number;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique
  declare name: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  @Unique
  declare emailId: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare phone: string;

  @Attribute(DataTypes.STRING)
  @NotNull
  declare password: string;

  @Attribute(DataTypes.STRING)
  declare refreshToken: string | null;

  @Attribute(DataTypes.STRING)
  @Default("staff")
  declare role: "super" | "staff";

  @Attribute(DataTypes.STRING)
  declare state: string | null;

  @Attribute(DataTypes.INTEGER)
  declare createdByAdminId: number | null;

  /**
   * The regional (staff) admin's own warehouse — an `inventory_locations` row.
   * Null for super admins, who operate the central warehouse (location id 1).
   */
  @Attribute(DataTypes.INTEGER)
  declare warehouseLocationId: number | null;

  @Attribute(DataTypes.BOOLEAN)
  @Default(true)
  declare isActive: boolean;
}
