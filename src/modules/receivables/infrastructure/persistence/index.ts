import { ReceivableAction } from "./receivable-action.model";
import { ReceivableItem } from "./receivable-item.model";
import { ReceivablePlan } from "./receivable-plan.model";
import { ReceivableTemplate } from "./receivable-template.model";

export { ReceivableAction, ReceivableItem, ReceivablePlan, ReceivableTemplate };

export const receivablesModels = [
  ReceivableTemplate,
  ReceivablePlan,
  ReceivableItem,
  ReceivableAction,
];
