import { SupplierAggregate } from "../../domain/entities/supplier.aggregate";
import { SupplierItemTermProps } from "../../domain/entities/supplier-item-term.entity";
import { ProcurementSupplier } from "../persistence/supplier.model";

export class SupplierMapper {
  static toDomain(
    model: ProcurementSupplier,
    sourcingTerms: SupplierItemTermProps[] = [],
  ) {
    return new SupplierAggregate({
      id: model.id,
      code: model.code,
      name: model.name,
      contactPerson: model.contactPerson,
      email: model.email,
      phone: model.phone,
      address: model.address,
      city: model.city,
      state: model.state,
      gstin: model.gstin,
      isActive: model.isActive,
      sourcingTerms,
    });
  }

  static toPersistence(supplier: SupplierAggregate) {
    const { sourcingTerms: _sourcingTerms, ...props } = supplier.toProps();
    return props;
  }
}
