import { InvalidReceivablePlanStateError } from '../../receivables.errors';
import {
  ReceivableItemKind,
  ReceivableItemStatus,
} from '../value-objects/receivable-standing.value-object';

export interface ReceivableItemProps {
  id: number;
  planId: number;
  kind: ReceivableItemKind;
  sequenceNumber: number | null;
  label: string;
  amount: number;
  status: ReceivableItemStatus;
  dueAt: Date | null;
  paidAt: Date | null;
  paymentId: number | null;
  isInitialPayable: boolean;
  sortOrder: number;
}

export class ReceivableItemEntity {
  private constructor(private readonly props: ReceivableItemProps) {}

  static reconstitute(props: ReceivableItemProps) {
    return new ReceivableItemEntity(props);
  }

  get id() {
    return this.props.id;
  }

  get dueAt() {
    return this.props.dueAt;
  }

  get paidAt() {
    return this.props.paidAt;
  }

  get status() {
    return this.props.status;
  }

  get isInitialPayable() {
    return this.props.isInitialPayable;
  }

  get kind() {
    return this.props.kind;
  }

  get sequenceNumber() {
    return this.props.sequenceNumber;
  }

  markPaid(paymentId: number, paidAt: Date) {
    if (this.props.paidAt) {
      return this;
    }
    return new ReceivableItemEntity({
      ...this.props,
      status: 'paid',
      paymentId,
      paidAt,
    });
  }

  markDue() {
    if (this.props.paidAt) return this;
    if (this.props.status === 'due') return this;
    return new ReceivableItemEntity({
      ...this.props,
      status: 'due',
    });
  }

  markOverdue() {
    if (this.props.paidAt) return this;
    if (this.props.status === 'overdue') return this;
    return new ReceivableItemEntity({
      ...this.props,
      status: 'overdue',
    });
  }

  markScheduled() {
    if (this.props.paidAt) return this;
    if (this.props.status === 'scheduled') return this;
    return new ReceivableItemEntity({
      ...this.props,
      status: 'scheduled',
    });
  }

  scheduleDueAt(dueAt: Date) {
    if (this.props.paidAt) {
      throw new InvalidReceivablePlanStateError(
        'Cannot reschedule an already paid receivable item',
      );
    }
    return new ReceivableItemEntity({
      ...this.props,
      dueAt,
    });
  }

  withPlanId(planId: number) {
    return new ReceivableItemEntity({
      ...this.props,
      planId,
    });
  }

  withId(id: number) {
    return new ReceivableItemEntity({
      ...this.props,
      id,
    });
  }

  toProps(): ReceivableItemProps {
    return { ...this.props };
  }
}

