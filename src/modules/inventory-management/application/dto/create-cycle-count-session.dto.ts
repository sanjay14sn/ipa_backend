import { IsDateString, IsOptional, IsString } from 'class-validator';

export class CreateCycleCountSessionDto {
  @IsString()
  reference: string;

  @IsOptional()
  @IsDateString()
  scheduledAt?: string;
}
