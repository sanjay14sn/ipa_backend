import { IsIn, IsOptional, IsString, ValidateIf } from "class-validator";
import type { UnpaidItemsPolicy } from "@shared/enums/domain.enums";

/**
 * Validated suspend/reactivate reason body. The global `whitelist: true`
 * ValidationPipe strips undecorated properties, so the decorator is what
 * keeps `reason` alive on the wire (audit A8: the old inline `{ reason? }`
 * bodies were silently dropped).
 */
export class ReasonDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

/** Void body: reason + the receivables policy for unpaid plan items. */
export class VoidAgreementDto extends ReasonDto {
  @IsOptional()
  @IsIn(["carry", "cancel"])
  unpaidItemsPolicy?: UnpaidItemsPolicy;

  @ValidateIf((o) => o.unpaidItemsPolicy === "cancel")
  @IsOptional()
  @IsString()
  cancelReason?: string;
}
