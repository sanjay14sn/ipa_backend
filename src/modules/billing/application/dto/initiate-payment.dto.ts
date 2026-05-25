import { Type } from "class-transformer";
import { IsEnum, IsNumber, IsOptional, IsString } from "class-validator";
import { PaymentType } from "@shared/enums/domain.enums";

export class InitiatePaymentDto {
  @IsEnum(PaymentType)
  type: PaymentType;

  @Type(() => Number)
  @IsNumber()
  amount: number;

  @IsOptional()
  @IsString()
  franchiseId?: string;

  @IsOptional()
  @Type(() => Number)
  orderId?: number;

  /**
   * Goods/services GST (18%) portion of `amount`. Stamped onto the payment row
   * so receipt UIs can show "principal + GST = payable" without re-deriving.
   * For ORDER_PAYMENT, the order doesn't exist yet at initiate-time (it's
   * created after Razorpay verify), so the client must send this from the
   * `previewUnified` response.
   */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  goodsGstAmount?: number;

  @IsOptional()
  acquirerData?: Record<string, unknown>;
}
