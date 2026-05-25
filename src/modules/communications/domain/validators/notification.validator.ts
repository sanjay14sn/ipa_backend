export function assertPositiveNotificationId(id: number): void {
  if (!Number.isFinite(id) || id <= 0) {
    throw new Error("notification id must be a positive number");
  }
}
