import { Type } from "class-transformer";
import { IsInt } from "class-validator";

export class InitiateReceivableItemPaymentDto {
  @Type(() => Number)
  @IsInt()
  agreementId: number;
}
