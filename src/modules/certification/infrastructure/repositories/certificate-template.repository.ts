import { Inject, Injectable } from "@nestjs/common";
import { Sequelize } from "@sequelize/core";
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

  findActiveByProgram(programId: number): Promise<CertificateTemplate | null> {
    return this.findOne({ programId, isActive: true } as any);
  }

  list(query: ListQueryDto) {
    const staticWhere: Record<string, unknown> = {};
    if ((query as any).programId)
      staticWhere.programId = (query as any).programId;
    return this.pagination.paginateWithQuery<CertificateTemplate>(
      CertificateTemplate,
      query,
      {
        staticWhere: Object.keys(staticWhere).length ? staticWhere : undefined,
        searchFields: ["certificateTitle", "issuerName"],
        defaultSortField: "id",
      },
    );
  }
}
