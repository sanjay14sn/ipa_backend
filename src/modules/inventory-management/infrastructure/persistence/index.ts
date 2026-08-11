import { FranchiseKitItem } from "./franchise-kit-item.model";
import { FranchiseKitSelection } from "./franchise-kit-selection.model";
import { FranchiseProgramKit } from "./franchise-program-kit.model";
import { InventoryBalance } from "./inventory-balance.model";
import { InventoryCITrainingLevelTemplate } from "./inventory-ci-training-level-template.model";
import { InventoryItem } from "./inventory-item.model";
import { InventoryLevelTemplate } from "./inventory-level-template.model";
import { InventoryLocation } from "./inventory-location.model";
import { InventoryReservation } from "./inventory-reservation.model";
import { ProgramKit } from "./program-kit.model";
import { StockAdjustment } from "./stock-adjustment.model";
import { StockMovement } from "./stock-movement.model";

export {
  FranchiseKitItem,
  FranchiseKitSelection,
  FranchiseProgramKit,
  InventoryBalance,
  InventoryCITrainingLevelTemplate,
  InventoryItem,
  InventoryLevelTemplate,
  InventoryLocation,
  InventoryReservation,
  ProgramKit,
  StockAdjustment,
  StockMovement,
};

export const inventoryManagementPersistenceModels = [
  InventoryItem,
  InventoryLocation,
  InventoryBalance,
  InventoryCITrainingLevelTemplate,
  InventoryReservation,
  InventoryLevelTemplate,
  ProgramKit,
  FranchiseProgramKit,
  FranchiseKitItem,
  FranchiseKitSelection,
  StockAdjustment,
  StockMovement,
];
