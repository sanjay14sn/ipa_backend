import { Transform, Type } from "class-transformer";
import { IsBoolean, IsInt, IsOptional, IsString, Min } from "class-validator";
import { ListQueryDto } from "@shared/pagination/pagination.dto";

export class ProcurementListQueryDto extends ListQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  supplierId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  inventoryItemId?: number;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === "") {
      return undefined;
    }
    return value === "true" || value === true || value === "1";
  })
  @IsBoolean()
  preferred?: boolean;

  /** Regional warehouse scope; parsed by the handlers' individual @Query binding. */
  @IsOptional()
  @IsString()
  regionLocationId?: string;

  @IsOptional()
  @IsString()
  fromDate?: string;

  @IsOptional()
  @IsString()
  toDate?: string;
}
