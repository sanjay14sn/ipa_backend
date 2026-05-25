import { InvalidReceivableTemplateError } from "../../receivables.errors";

export type ReceivableTemplateValidationInput = {
  franchiseFeePrincipal: number;
  downPaymentAmount?: number | null;
  installmentMonths: number;
};

export function assertValidReceivableTemplateInput(
  input: ReceivableTemplateValidationInput,
) {
  if (
    !Number.isFinite(input.franchiseFeePrincipal) ||
    input.franchiseFeePrincipal <= 0
  ) {
    throw new InvalidReceivableTemplateError(
      "Franchise fee principal must be greater than zero",
    );
  }
  if (
    !Number.isInteger(input.installmentMonths) ||
    input.installmentMonths <= 0
  ) {
    throw new InvalidReceivableTemplateError(
      "Installment duration must be a whole number of months",
    );
  }
  const downPayment = input.downPaymentAmount ?? null;
  if (downPayment == null) return;
  if (!Number.isFinite(downPayment) || downPayment < 0) {
    throw new InvalidReceivableTemplateError(
      "Down payment must be zero or greater",
    );
  }
  if (downPayment >= input.franchiseFeePrincipal) {
    throw new InvalidReceivableTemplateError(
      "Down payment must be less than the franchise fee principal",
    );
  }
}
