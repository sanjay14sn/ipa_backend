import { IsInt, IsOptional, Min } from 'class-validator';

export class UpdateStreamTransitionDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  programId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  fromStreamId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  toStreamId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  toLevelDisplayOrder?: number;
}
