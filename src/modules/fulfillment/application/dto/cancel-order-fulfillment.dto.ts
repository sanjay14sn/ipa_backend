import { IsBoolean, IsOptional } from "class-validator";

/**
 * Body for POST /admin/fulfillment/order/:orderId/cancel.
 * `refund` omitted → CancelOrderService's money-safe default (refund when the
 * order is PAID) applies.
 */
export class CancelOrderFulfillmentDto {
  @IsOptional()
  @IsBoolean()
  refund?: boolean;
}
