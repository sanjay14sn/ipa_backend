export function assertRazorpayPaymentId(id: string): void {
  if (!id?.trim()) throw new Error('razorpayPaymentId required');
}
