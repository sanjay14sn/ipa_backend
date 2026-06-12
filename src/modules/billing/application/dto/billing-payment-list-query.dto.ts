import { IsDateString, IsOptional } from "class-validator";
import { ListQueryDto } from "@shared/pagination/pagination.dto";

export class BillingPaymentListQueryDto extends ListQueryDto {
  @IsOptional()
  @IsDateString()
  dateFrom?: string;

  @IsOptional()
  @IsDateString()
  dateTo?: string;
}
