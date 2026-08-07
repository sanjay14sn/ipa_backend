import { Transform } from "class-transformer";
import { IsBoolean, IsIn, IsOptional, IsString } from "class-validator";

/**
 * Body of `POST franchisee/agreements/:id/sign`.
 *
 * Sent as multipart/form-data alongside the signature file, so every field
 * arrives as a string. `useExisting` is normalised here rather than in the
 * handler — the handler previously accepted `true` or the literal `'true'`,
 * and that behaviour is preserved exactly: anything else is false.
 */
export class SignAgreementDto {
  @IsOptional()
  @Transform(({ value }) => value === true || value === "true")
  @IsBoolean()
  useExisting?: boolean;

  @IsOptional()
  @IsIn(["drawn", "typed"])
  signatureMethod?: "drawn" | "typed";

  @IsOptional()
  @IsString()
  consentVersion?: string;
}
