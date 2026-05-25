import { IsInt } from "class-validator";

export class CancelOrderDto {
  @IsInt()
  cancelledBy: number;
}
