import { Type } from 'class-transformer';
import { IsInt, IsPositive } from 'class-validator';

export class StartingKitItemDto {
  @Type(() => Number)
  @IsInt()
  streamId: number;

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  quantity: number;
}
