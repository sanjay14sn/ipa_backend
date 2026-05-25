import { ErrorException } from "@shared/errors/error-exception";

export class NotificationNotFoundError extends ErrorException {
  constructor() {
    super("NOT_FOUND", "Notification not found");
  }
}
