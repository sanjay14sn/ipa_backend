import {
  ReceivablePlanAggregate,
  ReceivablePlanProps,
} from "../../domain/entities/receivable-plan.aggregate";
import {
  ReceivableItemMetadata,
  ReceivableItemProps,
} from "../../domain/entities/receivable-item.entity";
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
      principalAmount: Number(model.principalAmount),
      gstAmount: model.gstAmount != null ? Number(model.gstAmount) : 0,
      payableAmount: Number(model.payableAmount),
      isGstInclusive:
        model.isGstInclusive != null ? Boolean(model.isGstInclusive) : true,
      status: model.status as ReceivableItemProps["status"],
      dueAt: model.dueAt ?? null,
      paidAt: model.paidAt ?? null,
      paymentId: model.paymentId ?? null,
      isInitialPayable: Boolean(model.isInitialPayable),
      sortOrder: model.sortOrder,
      waivedAt: model.waivedAt ?? null,
      waivedBy: model.waivedBy ?? null,
      waiveReason: model.waiveReason ?? null,
      metadata: (model.metadata as ReceivableItemMetadata | null) ?? null,
    };
  }

  static itemToPersistence(item: ReceivableItemProps): Record<string, unknown> {
    return {
      planId: item.planId,
      kind: item.kind,
      sequenceNumber: item.sequenceNumber,
      label: item.label,
      principalAmount: item.principalAmount,
      gstAmount: item.gstAmount,
      payableAmount: item.payableAmount,
      isGstInclusive: item.isGstInclusive,
      status: item.status,
      dueAt: item.dueAt,
      paidAt: item.paidAt,
      paymentId: item.paymentId,
      isInitialPayable: item.isInitialPayable,
      sortOrder: item.sortOrder,
      waivedAt: item.waivedAt,
      waivedBy: item.waivedBy,
      waiveReason: item.waiveReason,
      metadata: item.metadata,
    };
  }

  static toDomain(plan: ReceivablePlan, items: ReceivableItem[]) {
    const props: ReceivablePlanProps = {
      id: plan.id,
      agreementId: plan.agreementId,
      scheduleMode: plan.scheduleMode as ReceivablePlanProps["scheduleMode"],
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
