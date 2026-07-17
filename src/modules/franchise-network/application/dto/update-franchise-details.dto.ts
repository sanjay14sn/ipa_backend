import { IsEnum, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { FranchiseType } from "@shared/enums/domain.enums";

/**
 * Admin edit of a franchise's descriptive details. Issued identity
 * (code/stateCode/districtCode/rolls) and lifecycle fields (status,
 * approval/rejection metadata) are deliberately not editable — the code is
 * referenced by student/CI code series and never regenerates, even when the
 * state or city is corrected.
 */
export class UpdateFranchiseDetailsDto {
  @IsOptional() @IsString() @IsNotEmpty() name?: string;
  @IsOptional() @IsEnum(FranchiseType) type?: FranchiseType;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() @IsNotEmpty() city?: string;
  @IsOptional() @IsString() @IsNotEmpty() state?: string;
  @IsOptional() @IsString() pincode?: string;
}
