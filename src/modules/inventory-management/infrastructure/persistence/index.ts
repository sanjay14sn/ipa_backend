export { FranchiseProgramKit } from './franchise-program-kit.model';
export { InventoryBalance } from './inventory-balance.model';
export { InventoryCITrainingLevelTemplate } from './inventory-ci-training-level-template.model';
export { InventoryCategoryRecord } from './inventory-category.model';
export { InventoryItem } from './inventory-item.model';
export { InventoryLevelTemplate } from './inventory-level-template.model';
export { InventoryLocation } from './inventory-location.model';
export { InventoryReservation } from './inventory-reservation.model';
export { ProgramKit } from './program-kit.model';
export { StockAdjustment } from './stock-adjustment.model';

import { FranchiseProgramKit } from './franchise-program-kit.model';
import { InventoryBalance } from './inventory-balance.model';
import { InventoryCITrainingLevelTemplate } from './inventory-ci-training-level-template.model';
import { InventoryCategoryRecord } from './inventory-category.model';
import { InventoryItem } from './inventory-item.model';
import { InventoryLevelTemplate } from './inventory-level-template.model';
import { InventoryLocation } from './inventory-location.model';
import { InventoryReservation } from './inventory-reservation.model';
import { ProgramKit } from './program-kit.model';
import { StockAdjustment } from './stock-adjustment.model';

export const inventoryManagementPersistenceModels = [
  InventoryCategoryRecord,
  InventoryItem,
  InventoryLocation,
  InventoryBalance,
  InventoryCITrainingLevelTemplate,
  InventoryReservation,
  InventoryLevelTemplate,
  ProgramKit,
  FranchiseProgramKit,
  StockAdjustment,
];
