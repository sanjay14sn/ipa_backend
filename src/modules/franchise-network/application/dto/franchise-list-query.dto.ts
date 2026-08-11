import { IsIn, IsOptional } from "class-validator";
import { ListQueryDto } from "@shared/pagination/pagination.dto";

export class FranchiseListQueryDto extends ListQueryDto {
  /**
   * Active-agreement scope: "yes" = ≥1 ACTIVE non-CI agreement, "no" = none.
   * Combined with `programId` (inherited), both conditions apply to the same
   * agreement row — "yes" + program means "ACTIVE agreement FOR that program".
   */
  @IsOptional()
  @IsIn(["yes", "no"])
  hasActiveAgreement?: "yes" | "no";
}
