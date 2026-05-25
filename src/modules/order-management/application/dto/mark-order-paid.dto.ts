import { IsInt } from "class-validator";

export class MarkOrderPaidDto {
  @IsInt()
  paidBy: number;
}
