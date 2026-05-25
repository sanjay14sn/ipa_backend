import { PurchaseOrderLine } from "./purchase-order-line.model";
import { PurchaseOrder } from "./purchase-order.model";
import { PurchaseReceiptLine } from "./purchase-receipt-line.model";
import { PurchaseReceipt } from "./purchase-receipt.model";
import { SupplierItemTerm } from "./supplier-item-term.model";
import { ProcurementSupplier } from "./supplier.model";

export {
  PurchaseOrderLine,
  PurchaseOrder,
  PurchaseReceiptLine,
  PurchaseReceipt,
  SupplierItemTerm,
  ProcurementSupplier,
};

export const procurementPersistenceModels = [
  ProcurementSupplier,
  SupplierItemTerm,
  PurchaseOrder,
  PurchaseOrderLine,
  PurchaseReceipt,
  PurchaseReceiptLine,
];
