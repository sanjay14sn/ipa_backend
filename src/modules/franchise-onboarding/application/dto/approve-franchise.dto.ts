import { Type } from 'class-transformer';
import { IsInt, IsOptional } from 'class-validator';

export class ApproveFranchiseDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  programId?: number;
}
