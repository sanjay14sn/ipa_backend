import { IsBoolean, IsOptional } from "class-validator";

/** Body for POST /admin/order/:id/cancel */
export class AdminCancelOrderBodyDto {
  @IsOptional()
  @IsBoolean()
  refund?: boolean;
}
