import { Type } from "class-transformer";
import { IsInt, IsOptional, IsString, Matches } from "class-validator";

/**
 * Movement-summary CSV export: mandatory date range (same rule as the
 * per-item history endpoint) plus the inventory catalog's list filters so
 * the file contains exactly the items the admin is looking at.
 */
export class ExportStockMovementsQueryDto {
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: "fromDate must be an ISO date (yyyy-MM-dd)",
  })
  fromDate: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: "toDate must be an ISO date (yyyy-MM-dd)",
  })
  toDate: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  programId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  levelId?: number;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsString()
  status?: string;

  /** "true"/"1" limits to low-stock items — same coercion as the list route. */
  @IsOptional()
  @IsString()
  lowStock?: string;

  /** Regional warehouse scope; honored for super admins only. */
  @IsOptional()
  @IsString()
  regionLocationId?: string;
}
