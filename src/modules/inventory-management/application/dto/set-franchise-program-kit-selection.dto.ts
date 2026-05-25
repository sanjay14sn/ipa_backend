import { Type } from "class-transformer";
import { IsArray, IsInt, Min, ValidateNested } from "class-validator";

export class FranchiseProgramKitSelectionItemDto {
  @IsInt()
  @Min(1)
  @Type(() => Number)
  programKitId: number;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  quantity: number;
}

export class SetFranchiseProgramKitSelectionDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FranchiseProgramKitSelectionItemDto)
  items: FranchiseProgramKitSelectionItemDto[];
}
