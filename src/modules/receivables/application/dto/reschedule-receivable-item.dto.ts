import { IsDateString } from "class-validator";

export class RescheduleReceivableItemDto {
  @IsDateString()
  dueAt: string;
}
