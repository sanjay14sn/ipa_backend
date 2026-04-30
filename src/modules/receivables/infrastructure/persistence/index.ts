export { ReceivableAction } from './receivable-action.model';
export { ReceivableItem } from './receivable-item.model';
export { ReceivablePlan } from './receivable-plan.model';
export { ReceivableTemplate } from './receivable-template.model';

import { ReceivableAction } from './receivable-action.model';
import { ReceivableItem } from './receivable-item.model';
import { ReceivablePlan } from './receivable-plan.model';
import { ReceivableTemplate } from './receivable-template.model';

export const receivablesModels = [
  ReceivableTemplate,
  ReceivablePlan,
  ReceivableItem,
  ReceivableAction,
];
