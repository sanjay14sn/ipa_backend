import { OrderLineRecord } from "./order-line.model";
import { OrderRecord } from "./order.model";
import { DispatchOrderItemRecord } from "./dispatch-order-item.model";

export { OrderLineRecord, OrderRecord, DispatchOrderItemRecord };

export const orderManagementModels = [
  OrderRecord,
  OrderLineRecord,
  DispatchOrderItemRecord,
];
