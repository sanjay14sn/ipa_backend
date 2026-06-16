import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import { CertificateTemplate } from "../persistence/certificate-template.model";
import { PaginationService } from "../../../../shared-kernel/pagination/pagination.service";
import { ListQueryDto } from "../../../../shared-kernel/pagination/pagination.dto";

@Injectable()
export class CertificateTemplateRepository extends BaseRepository<
  CertificateTemplate,
  number
> {
  constructor(
    @Inject("SEQUELIZE") s: Sequelize,
    private readonly pagination: PaginationService,
  ) {
    super(CertificateTemplate, s);
  }

  /** Every template in a program's pool (named templates, many per program). */
  findByProgram(programId: number): Promise<CertificateTemplate[]> {
    return this.findAll({
      where: { programId } as any,
      order: [["id", "ASC"]],
    } as any);
  }

  findByIds(ids: number[]): Promise<CertificateTemplate[]> {
    const uniq = [...new Set(ids.filter((id) => Number(id) > 0))];
    if (!uniq.length) return Promise.resolve([]);
    return this.findAll({ where: { id: { [Op.in]: uniq } } as any } as any);
  }

  /** Active templates among the given ids — resolved at issuance time. */
  findActiveByIds(ids: number[]): Promise<CertificateTemplate[]> {
    const uniq = [...new Set(ids.filter((id) => Number(id) > 0))];
    if (!uniq.length) return Promise.resolve([]);
    return this.findAll({
      where: { id: { [Op.in]: uniq }, isActive: true } as any,
      order: [["id", "ASC"]],
    } as any);
  }

  list(query: ListQueryDto) {
    const staticWhere: Record<string, unknown> = {};
    if ((query as any).programId)
      staticWhere.programId = (query as any).programId;
    return this.pagination.paginateWithQuery<CertificateTemplate>(
      CertificateTemplate,
      query,
      {
        staticWhere,
        searchFields: ["name", "certificateTitle", "issuerName"],
        defaultSortField: "id",
      },
    );
  }
}
