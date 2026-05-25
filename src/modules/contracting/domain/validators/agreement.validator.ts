import { ErrorException } from "@shared/errors/error-exception";

export function assertSignaturePath(path: string): void {
  if (!path?.trim()) {
    throw new ErrorException("BAD_REQUEST", "signature path required");
  }
}
