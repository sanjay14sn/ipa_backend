import { Inject, Injectable } from '@nestjs/common';
import { Sequelize } from '@sequelize/core';
import { BaseRepository } from '@shared/repository/base.repository';
import { ReceivableTemplateAggregate } from '../../domain/entities/receivable-template.aggregate';
import { ReceivableTemplateMapper } from '../mappers/receivable-template.mapper';
import { ReceivableTemplate } from '../persistence/receivable-template.model';

@Injectable()
export class ReceivableTemplateRepository extends BaseRepository<
  ReceivableTemplate,
  number
> {
  constructor(@Inject('SEQUELIZE') sequelize: Sequelize) {
    super(ReceivableTemplate, sequelize);
  }

  async findBySourceDraft(sourceDraftId: string) {
    const row = await this.findOne({ sourceDraftId } as any);
    return row ? ReceivableTemplateMapper.toDomain(row) : null;
  }

  async upsert(template: ReceivableTemplateAggregate) {
    const existing = await this.findOne({
      sourceDraftId: template.toProps().sourceDraftId,
    } as any);
    if (!existing) {
      const created = await this.create(template.toProps() as any);
      return ReceivableTemplateMapper.toDomain(created);
    }
    await this.update(
      { id: existing.id } as any,
      {
        franchiseId: template.toProps().franchiseId,
        franchiseeId: template.toProps().franchiseeId,
        franchiseFeePrincipal: template.toProps().franchiseFeePrincipal,
        downPaymentAmount: template.toProps().downPaymentAmount,
        installmentMonths: template.toProps().installmentMonths,
        cycleDay: template.toProps().cycleDay,
        shortMonthThresholdDays: template.toProps().shortMonthThresholdDays,
      } as any,
    );
    const fresh = await this.findById(existing.id);
    return ReceivableTemplateMapper.toDomain(fresh!);
  }

  async deleteBySourceDraft(sourceDraftId: string) {
    await this.destroy({ sourceDraftId } as any);
  }
}

