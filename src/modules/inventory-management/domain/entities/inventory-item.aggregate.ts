import {
  InventoryLifecycleStatus,
  InventoryType,
} from '@shared/enums/domain.enums';
import { InventoryItemValidator } from '../validators/inventory-item.validator';

export type InventoryItemProps = {
  id?: number;
  sku: string;
  itemCode?: string | null;
  isoCode?: string | null;
  name: string;
  description?: string | null;
  categoryId?: number | null;
  lifecycleStatus: InventoryLifecycleStatus;
  inventoryType: InventoryType;
  unitOfMeasurement?: string | null;
  reorderPoint: number;
  safetyStock: number;
  reorderCycleDays: number;
  isActive: boolean;
};

export class InventoryItemAggregate {
  constructor(private readonly props: InventoryItemProps) {}

  static create(props: Omit<InventoryItemProps, 'id'>) {
    InventoryItemValidator.assertName(props.name);
    InventoryItemValidator.assertSku(props.sku);
    return new InventoryItemAggregate(props);
  }

  withId(id: number) {
    return new InventoryItemAggregate({ ...this.props, id });
  }

  update(patch: Partial<Omit<InventoryItemProps, 'id' | 'sku'>>) {
    const next: InventoryItemProps = { ...this.props, ...patch };
    InventoryItemValidator.assertName(next.name);
    return new InventoryItemAggregate(next);
  }

  toProps(): InventoryItemProps {
    return { ...this.props };
  }
}
