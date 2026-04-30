export { PurchaseOrderLine } from './purchase-order-line.model';
export { PurchaseOrder } from './purchase-order.model';
export { PurchaseReceiptLine } from './purchase-receipt-line.model';
export { PurchaseReceipt } from './purchase-receipt.model';
export { SupplierItemTerm } from './supplier-item-term.model';
export { ProcurementSupplier } from './supplier.model';

import { PurchaseOrderLine } from './purchase-order-line.model';
import { PurchaseOrder } from './purchase-order.model';
import { PurchaseReceiptLine } from './purchase-receipt-line.model';
import { PurchaseReceipt } from './purchase-receipt.model';
import { SupplierItemTerm } from './supplier-item-term.model';
import { ProcurementSupplier } from './supplier.model';

export const procurementPersistenceModels = [
  ProcurementSupplier,
  SupplierItemTerm,
  PurchaseOrder,
  PurchaseOrderLine,
  PurchaseReceipt,
  PurchaseReceiptLine,
];
