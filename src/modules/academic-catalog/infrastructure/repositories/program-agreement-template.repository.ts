import { Inject, Injectable } from "@nestjs/common";
import { Sequelize, Transaction } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { ProgramAgreementTemplate } from "../persistence/program-agreement-template.model";
import type { AgreementTemplateKind } from "@shared/types/agreement-content";

@Injectable()
export class ProgramAgreementTemplateRepository extends BaseRepository<
  ProgramAgreementTemplate,
  number
> {
  constructor(@Inject("SEQUELIZE") s: Sequelize) {
    super(ProgramAgreementTemplate, s);
  }

  /** Current version for an exact (programId, kind). `programId = null` resolves the global default. */
  findCurrent(
    programId: number | null,
    kind: AgreementTemplateKind,
    transaction?: Transaction,
  ): Promise<ProgramAgreementTemplate | null> {
    return this.findOne({ programId, kind, isCurrent: true } as any, {
      transaction,
    } as any);
  }

  findVersions(
    programId: number | null,
    kind: AgreementTemplateKind,
  ): Promise<ProgramAgreementTemplate[]> {
    return this.findAll({
      where: { programId, kind } as any,
      order: [["version", "DESC"]],
    } as any);
  }

  /** Demote the existing current row(s) for a (programId, kind) before inserting a new version. */
  markNotCurrent(
    programId: number | null,
    kind: AgreementTemplateKind,
    transaction?: Transaction,
  ): Promise<[number]> {
    return this.update(
      { programId, kind, isCurrent: true } as any,
      { isCurrent: false } as any,
      { transaction } as any,
    );
  }
}
