import { Type } from "class-transformer";
import { IsEnum, IsNumber, IsOptional } from "class-validator";
import { PaymentType } from "@shared/enums/domain.enums";

/**
 * C1a: `franchiseId` and `orderId` were removed. Both were client-supplied and
 * neither was ever sent by the frontend, but the server trusted them — a
 * payer could stamp a payment with someone else's franchise, or point it at
 * someone else's order and have `MarkOrderPaidService` flip that order to PAID
 * for whatever `amount` they chose. The franchise now comes from the session
 * and the order id is always null (the material-order flow creates its order
 * after verify, so it has none at initiate time).
 */
export class InitiatePaymentDto {
  @IsEnum(PaymentType)
  type: PaymentType;

  @Type(() => Number)
  @IsNumber()
  amount: number;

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
