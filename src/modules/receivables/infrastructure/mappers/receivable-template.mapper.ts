import { ReceivableTemplateAggregate } from '../../domain/entities/receivable-template.aggregate';
import { ReceivableTemplate } from '../persistence/receivable-template.model';

export class ReceivableTemplateMapper {
  static toDomain(model: ReceivableTemplate) {
    return ReceivableTemplateAggregate.reconstitute({
      id: model.id,
      sourceDraftType: model.sourceDraftType,
      sourceDraftId: model.sourceDraftId,
      franchiseId: model.franchiseId,
      franchiseeId: model.franchiseeId,
      franchiseFeePrincipal: Number(model.franchiseFeePrincipal),
      downPaymentAmount:
        model.downPaymentAmount == null
          ? null
          : Number(model.downPaymentAmount),
      installmentMonths: model.installmentMonths,
      cycleDay: model.cycleDay,
      shortMonthThresholdDays: model.shortMonthThresholdDays,
      createdAt: model.createdAt,
      updatedAt: model.updatedAt,
    });
  }
}

