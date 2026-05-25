import { Type } from "class-transformer";
import { IsInt } from "class-validator";

export class InitiateAgreementPaymentDto {
  @Type(() => Number)
  @IsInt()
  agreementId: number;
}
