import { IsInt, IsNotEmpty, IsString } from 'class-validator';
import { Type } from 'class-transformer';

export class RequestProgramDto {
  @IsString()
  @IsNotEmpty()
  franchiseId: string;

  @Type(() => Number)
  @IsInt()
  programId: number;
}
