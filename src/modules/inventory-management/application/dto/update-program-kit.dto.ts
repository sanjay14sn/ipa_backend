import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';

export class UpdateProgramKitDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  defaultQuantity?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
