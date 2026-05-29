import {
  InventoryLifecycleStatus,
  InventoryType,
} from "@shared/enums/domain.enums";

export class InventoryItemResponseDto {
  id: number;
  sku: string;
  itemCode: string | null;
  isoCode: string | null;
  name: string;
  description: string | null;
  category: string | null;
  lifecycleStatus: InventoryLifecycleStatus;
  inventoryType: InventoryType;
  unitOfMeasurement: string | null;
  reorderPoint: number;
  safetyStock: number;
  reorderCycleDays: number;
  isActive: boolean;
  unitPrice: number;
}
