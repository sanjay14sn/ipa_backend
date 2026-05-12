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
    const { id: _id, ...data } = template.toProps();
    const [instance] = await (this.model as any).upsert(data, {
      conflictFields: ['sourceDraftId'],
      returning: true,
    });
    return ReceivableTemplateMapper.toDomain(instance);
  }

  async deleteBySourceDraft(sourceDraftId: string) {
    await this.destroy({ sourceDraftId } as any);
  }
}

