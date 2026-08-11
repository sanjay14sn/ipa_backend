import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from "class-validator";
import { Type } from "class-transformer";

/** POST /admin/course-instructor/:id/franchises — attach a franchise. */
export class AttachCiFranchiseDto {
  @IsString()
  @IsNotEmpty()
  franchiseId: string;

  /** Tenure (months) of the new per-franchise CI agreement. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tenure: number;
}

/** POST /admin/course-instructor/:id/transfer — move the handler role. */
export class TransferCiOwnershipDto {
  @IsString()
  @IsNotEmpty()
  franchiseId: string;

  /**
   * Tenure for the new handler agreement when the target isn't attached yet.
   * Omitted → inherited from the old handler's live agreement.
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  tenure?: number;
}
