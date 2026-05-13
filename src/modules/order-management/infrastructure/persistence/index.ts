export { OrderLineRecord } from './order-line.model';
export { OrderRecord } from './order.model';
export { DispatchOrderItemRecord } from './dispatch-order-item.model';

import { OrderLineRecord } from './order-line.model';
import { OrderRecord } from './order.model';
import { DispatchOrderItemRecord } from './dispatch-order-item.model';

export const orderManagementModels = [OrderRecord, OrderLineRecord, DispatchOrderItemRecord];
