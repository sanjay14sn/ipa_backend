import { IsEnum, IsOptional, IsString, Matches } from "class-validator";
import { StockMovementReason } from "@shared/enums/domain.enums";
import { PaginationQueryDto } from "@shared/pagination/pagination.dto";

/**
 * Movement-history reads are range-mandatory by design: the UI never fetches
 * on dialog-open, and the API refuses unbounded scans for the same reason.
 */
export class GetStockMovementsQueryDto extends PaginationQueryDto {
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
  @IsEnum(StockMovementReason)
  movementType?: StockMovementReason;

  /** Regional warehouse scope; honored for super admins only. */
  @IsOptional()
  @IsString()
  regionLocationId?: string;
}
