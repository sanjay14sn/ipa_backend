import { Injectable } from "@nestjs/common";
import { TransactionService } from "@infra/database/transaction.service";
import { ErrorException } from "@shared/errors/error-exception";
import {
  AgreementContent,
  AgreementTemplateKind,
  AGREEMENT_TEMPLATE_KINDS,
} from "@shared/types/agreement-content";
import { ProgramAgreementTemplateRepository } from "../../infrastructure/repositories/program-agreement-template.repository";
import { ProgramAgreementTemplateMapper } from "../../infrastructure/mappers/program-agreement-template.mapper";
import {
  ProgramAgreementTemplateEntity,
  ProgramAgreementTemplateProps,
} from "../../domain/entities/program-agreement-template.entity";

/** Validate a raw route/string value is one of the known template kinds. */
export function parseAgreementTemplateKind(
  value: string,
): AgreementTemplateKind {
  const upper = (value ?? "").toUpperCase();
  if ((AGREEMENT_TEMPLATE_KINDS as string[]).includes(upper)) {
    return upper as AgreementTemplateKind;
  }
  throw new ErrorException(
    "BAD_REQUEST",
    `Invalid agreement template kind: ${value}`,
  );
}

@Injectable()
export class ProgramAgreementTemplateService {
  constructor(
    private readonly repo: ProgramAgreementTemplateRepository,
    private readonly transactions: TransactionService,
  ) {}

  /** Current version for an exact (programId, kind), or null. */
  async getCurrent(
    programId: number | null,
    kind: AgreementTemplateKind,
  ): Promise<ProgramAgreementTemplateProps | null> {
    const row = await this.repo.findCurrent(programId, kind);
    return row ? ProgramAgreementTemplateMapper.toDomain(row).toProps() : null;
  }

  /**
   * Current version for the program, falling back to the global default
   * (`programId = null`) when the program has no own version yet. Used by both
   * the admin editor (seed-from-default) and the contracting snapshot resolver.
   */
  async getCurrentOrDefault(
    programId: number | null,
    kind: AgreementTemplateKind,
  ): Promise<ProgramAgreementTemplateProps | null> {
    if (programId != null) {
      const own = await this.repo.findCurrent(programId, kind);
      if (own) return ProgramAgreementTemplateMapper.toDomain(own).toProps();
    }
    const def = await this.repo.findCurrent(null, kind);
    return def ? ProgramAgreementTemplateMapper.toDomain(def).toProps() : null;
  }

  async getVersion(
    id: number,
  ): Promise<ProgramAgreementTemplateProps | null> {
    const row = await this.repo.findById(id);
    return row ? ProgramAgreementTemplateMapper.toDomain(row).toProps() : null;
  }

  async listVersions(
    programId: number | null,
    kind: AgreementTemplateKind,
  ): Promise<ProgramAgreementTemplateProps[]> {
    const rows = await this.repo.findVersions(programId, kind);
    return rows.map((r) => ProgramAgreementTemplateMapper.toDomain(r).toProps());
  }

  /**
   * Save a new version: insert a fresh row (version + 1, current) and demote
   * the prior current row — in one transaction, so history is retained.
   */
  async saveNewVersion(
    programId: number | null,
    kind: AgreementTemplateKind,
    content: AgreementContent,
    adminId: number,
  ): Promise<ProgramAgreementTemplateProps> {
    return this.transactions.run(async (t) => {
      const current = await this.repo.findCurrent(programId, kind, t);
      const entity = current
        ? ProgramAgreementTemplateMapper.toDomain(current).nextVersion(
            content,
            adminId,
          )
        : ProgramAgreementTemplateEntity.create({
            programId,
            kind,
            content,
            createdBy: adminId,
          });
      await this.repo.markNotCurrent(programId, kind, t);
      const row = await this.repo.create(
        ProgramAgreementTemplateMapper.toCreateValues(entity) as any,
        { transaction: t } as any,
      );
      return ProgramAgreementTemplateMapper.toDomain(row).toProps();
    });
  }

  /** Seed the global default template (programId = null) for a kind if none exists yet. Idempotent. */
  async seedGlobalDefaultIfMissing(
    kind: AgreementTemplateKind,
    content: AgreementContent,
    adminId: number,
  ): Promise<{ created: boolean }> {
    const existing = await this.repo.findCurrent(null, kind);
    if (existing) return { created: false };
    await this.saveNewVersion(null, kind, content, adminId);
    return { created: true };
  }
}
