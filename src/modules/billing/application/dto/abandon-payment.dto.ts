import { Type } from "class-transformer";
import { IsNumber, IsOptional, IsString } from "class-validator";

export class AbandonPaymentDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  paymentId?: number;

  @IsOptional()
  @IsString()
  razorpayOrderId?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
