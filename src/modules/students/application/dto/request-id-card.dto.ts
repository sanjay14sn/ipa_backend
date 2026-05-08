import { Type } from 'class-transformer';
import { IsInt } from 'class-validator';

export class RequestIdCardDto {
  @Type(() => Number)
  @IsInt()
  studentId: number;
}
