import {
  ReceivablePlanAggregate,
  ReceivablePlanProps,
} from "../../domain/entities/receivable-plan.aggregate";
import { ReceivableItemProps } from "../../domain/entities/receivable-item.entity";
import { ReceivableItem } from "../persistence/receivable-item.model";
import { ReceivablePlan } from "../persistence/receivable-plan.model";

export class ReceivablePlanMapper {
  static toItemProps(model: ReceivableItem): ReceivableItemProps {
    const amount = Number(model.amount);
    // Legacy rows pre-dating the GST split migration may still have NULL/0 in
    // the new columns when read mid-deploy. Fall back to "principal == amount,
    // no GST" so the entity stays consistent.
    const principalAmount =
      model.principalAmount != null && Number(model.principalAmount) > 0
        ? Number(model.principalAmount)
        : amount;
    const gstAmount = model.gstAmount != null ? Number(model.gstAmount) : 0;
    const payableAmount =
      model.payableAmount != null && Number(model.payableAmount) > 0
        ? Number(model.payableAmount)
        : amount;
    const isGstInclusive =
      model.isGstInclusive != null ? Boolean(model.isGstInclusive) : true;
    return {
      id: model.id,
      planId: model.planId,
      kind: model.kind as ReceivableItemProps["kind"],
      sequenceNumber: model.sequenceNumber ?? null,
      label: model.label,
      amount,
      principalAmount,
      gstAmount,
      payableAmount,
      isGstInclusive,
      status: model.status as ReceivableItemProps["status"],
      dueAt: model.dueAt ?? null,
      paidAt: model.paidAt ?? null,
      paymentId: model.paymentId ?? null,
      isInitialPayable: Boolean(model.isInitialPayable),
      sortOrder: model.sortOrder,
      waivedAt: model.waivedAt ?? null,
      waivedBy: model.waivedBy ?? null,
      waiveReason: model.waiveReason ?? null,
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
