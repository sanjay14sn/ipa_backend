import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNumber,
  Min,
  ValidateNested,
} from 'class-validator';

class PurchaseReceiptLineDto {
  @IsInt()
  inventoryItemId: number;

  @IsInt()
  @Min(0)
  receivedQty: number;

  @IsInt()
  @Min(0)
  rejectedQty: number;

  @IsNumber()
  @Min(0)
  unitCost: number;
}

export class PostPurchaseReceiptDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PurchaseReceiptLineDto)
  lines: PurchaseReceiptLineDto[];
}
