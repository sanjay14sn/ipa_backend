import { Type } from "class-transformer";
import {
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";

/**
 * The `supplier-order` aliases take the legacy field names (`inventoryId`,
 * `itemId`) and the handler maps them onto the canonical ones. These DTOs
 * describe the wire shape, not the domain shape.
 */
class SupplierOrderLineDto {
  @IsInt()
  @Min(1)
  @Type(() => Number)
  inventoryId: number;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  orderedQty: number;

  @IsNumber()
  @Min(0)
  @Type(() => Number)
  unitCost: number;
}

export class CreateSupplierOrderAliasDto {
  @IsInt()
  @Min(1)
  @Type(() => Number)
  supplierId: number;

  @IsOptional()
  @IsString()
  referenceNo?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SupplierOrderLineDto)
  lines: SupplierOrderLineDto[];
}

class ReceiveSupplierOrderLineDto {
  @IsInt()
  @Min(1)
  @Type(() => Number)
  itemId: number;

  @IsInt()
  @Min(0)
  @Type(() => Number)
  receivedQty: number;
}

export class ReceiveSupplierOrderAliasDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiveSupplierOrderLineDto)
  lines?: ReceiveSupplierOrderLineDto[];
}
