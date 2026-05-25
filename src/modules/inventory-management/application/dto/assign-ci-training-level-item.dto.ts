import { IsInt, IsOptional, Min } from "class-validator";

export class AssignCiTrainingLevelItemDto {
  @IsInt()
  @Min(1)
  inventoryId: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  defaultQuantity?: number;
}
