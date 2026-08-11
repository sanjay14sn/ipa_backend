import { OmitType } from "@nestjs/mapped-types";
import { Type } from "class-transformer";
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
} from "class-validator";
import { CreateOrderDto } from "./create-order.dto";

/** Admin create-on-behalf: same cart as CreateOrderDto with the target franchise
 * explicit. `paymentRecordId` is omitted so the payment-claim path is unreachable
 * from the admin route by construction — the order is created without payment. */
export class AdminCreateOrderDto extends OmitType(CreateOrderDto, [
  "paymentRecordId",
] as const) {
  @IsString()
  @IsNotEmpty()
  franchiseId: string;
}

export class AdminAvailableItemsDto {
  @IsArray()
  @ArrayNotEmpty()
  @Type(() => Number)
  @IsInt({ each: true })
  studentIds: number[];

  @IsString()
  @IsNotEmpty()
  franchiseId: string;
}
