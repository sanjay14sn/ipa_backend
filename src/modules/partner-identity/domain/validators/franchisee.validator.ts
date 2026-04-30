export function assertPhone(phone: string): void {
  if (!phone?.trim()) throw new Error('phone required');
}
