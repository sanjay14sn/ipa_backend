import {
  ReceivablePlanAggregate,
  ReceivablePlanProps,
} from "../../domain/entities/receivable-plan.aggregate";
import { ReceivableItemProps } from "../../domain/entities/receivable-item.entity";
import { ReceivableItem } from "../persistence/receivable-item.model";
import { ReceivablePlan } from "../persistence/receivable-plan.model";

export class ReceivablePlanMapper {
  static toItemProps(model: ReceivableItem): ReceivableItemProps {
    return {
      id: model.id,
      planId: model.planId,
      kind: model.kind as ReceivableItemProps["kind"],
      sequenceNumber: model.sequenceNumber ?? null,
      label: model.label,
      amount: Number(model.amount),
      status: model.status as ReceivableItemProps["status"],
      dueAt: model.dueAt ?? null,
      paidAt: model.paidAt ?? null,
      paymentId: model.paymentId ?? null,
      isInitialPayable: Boolean(model.isInitialPayable),
      sortOrder: model.sortOrder,
    };
  }

  static toDomain(plan: ReceivablePlan, items: ReceivableItem[]) {
    const props: ReceivablePlanProps = {
      id: plan.id,
      templateId: plan.templateId ?? null,
      sourceType: plan.sourceType,
      sourceId: plan.sourceId,
      franchiseId: plan.franchiseId,
      franchiseeId: plan.franchiseeId,
      agreementId: plan.agreementId,
      standing: plan.standing as ReceivablePlanProps["standing"],
      initialPayableItemId: plan.initialPayableItemId ?? null,
      cycleDay: plan.cycleDay,
      shortMonthThresholdDays: plan.shortMonthThresholdDays,
      anchorPaidAt: plan.anchorPaidAt ?? null,
      holdReason: plan.holdReason ?? null,
      completedAt: plan.completedAt ?? null,
      items: items
        .map((item) => ReceivablePlanMapper.toItemProps(item))
        .sort((left, right) => left.sortOrder - right.sortOrder),
      createdAt: plan.createdAt,
      updatedAt: plan.updatedAt,
    };
    return ReceivablePlanAggregate.reconstitute(props);
  }
}
