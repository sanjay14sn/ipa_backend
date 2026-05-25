import { ErrorException } from "@shared/errors/error-exception";

export function assertRazorpayPaymentId(id: string): void {
  if (!id?.trim())
    throw new ErrorException("BAD_REQUEST", "Razorpay payment ID is required");
}
