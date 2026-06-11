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
    // streamId null = the program's LEVEL certificate template.
    return this.findOne({ programId, streamId: null, isActive: true } as any);
  }

  findActiveByStream(streamId: number): Promise<CertificateTemplate | null> {
    return this.findOne({ streamId, isActive: true } as any);
  }

  list(query: ListQueryDto) {
    const staticWhere: Record<string, unknown> = {};
    if ((query as any).programId)
      staticWhere.programId = (query as any).programId;
    // Default to level templates (streamId null); pass streamId query param for stream templates.
    staticWhere.streamId = (query as any).streamId
      ? Number((query as any).streamId)
      : null;
    return this.pagination.paginateWithQuery<CertificateTemplate>(
      CertificateTemplate,
      query,
      {
        staticWhere,
        searchFields: ["certificateTitle", "issuerName"],
        defaultSortField: "id",
      },
    );
  }
}
