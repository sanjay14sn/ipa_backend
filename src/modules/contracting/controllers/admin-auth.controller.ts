import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Response } from "express";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { RenewFranchiseDto } from "../../franchise-network/application/dto/renew-franchise.dto";
import { SetFranchiseTermsDto } from "../../franchise-network/application/dto/set-franchise-terms.dto";
import { CreateAgreementDto } from "../application/dto/create-agreement.dto";
import { RenewProgramAgreementDto } from "../application/dto/renew-program-agreement.dto";
import { AgreementDetailViewService } from "../application/services/agreement-detail-view.service";
import { AgreementScheduleBPdfService } from "../application/services/agreement-schedule-b-pdf.service";
import { AgreementsService } from "../application/services/agreements.service";
import { AgreementSwitcherService } from "../application/services/agreement-switcher.service";

@Controller("admin/agreement")
@UseGuards(AdminJwtGuard)
export class ContractingAdminAuthController {
  constructor(
    private readonly agreements: AgreementsService,
    private readonly detailView: AgreementDetailViewService,
    private readonly scheduleB: AgreementScheduleBPdfService,
    private readonly switcher: AgreementSwitcherService,
  ) {}

  @Get()
  list(@Query() query: ListQueryDto, @CurrentUser() admin: AdminJwtPayload) {
    return this.detailView.listForAdmin(query, admin);
  }

  /**
   * Agreement switcher feed for an admin viewing a specific franchise.
   * Returns one item per program-scope (incl. requests with no agreement yet)
   * with a derived lifecycle status — admin parallel of `/agreement/switcher`.
   */
  @Get("franchise/:franchiseId/switcher")
  switcherFeed(
    @Param("franchiseId") franchiseId: string,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.switcher.listForAdmin(franchiseId, admin);
  }

  @Get(":id")
  one(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.detailView.getForAdmin(id, admin);
  }

  /** Resolved legal document (clause text + dynamic values) for this agreement. */
  @Get(":id/content")
  content(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.agreements.getResolvedAgreementContentForAdmin(id, admin);
  }

  @Get(":id/schedule-b-pdf")
  async scheduleBAdmin(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Res() res: Response,
  ) {
    const agreement = await this.agreements.getAgreementForAdmin(id, admin);
    const pdf = await this.scheduleB.buildBuffer(agreement);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="IPA-agreement-${id}-schedule-b.pdf"`,
    );
    res.send(Buffer.from(pdf));
  }

  @Post()
  create(
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: CreateAgreementDto,
  ) {
    return this.agreements.createDraft(
      {
        ...dto,
        createdBy: admin.sub,
      },
      admin,
    );
  }

  @Post(":id/set-terms")
  setTerms(
    @Param("id", ParseIntPipe) agreementId: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: SetFranchiseTermsDto,
  ) {
    return this.agreements.adminSetTermsOnDraftAgreement(
      agreementId,
      admin.sub,
      dto,
      admin,
    );
  }

  @Patch(":id/send")
  send(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.agreements.sendForSignature(id, admin.sub, admin);
  }

  @Post("franchise/:franchiseId/renew")
  renewFranchise(
    @Param("franchiseId") franchiseId: string,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() body: RenewFranchiseDto,
  ) {
    return this.agreements.createRenewalAgreement(
      franchiseId,
      admin.sub,
      body?.tenure,
      admin,
    );
  }

  /**
   * Issue a program-scoped renewal for an Expired agreement (:id). Admin sets
   * the renewal terms (distinct fee). Returns the new Approved RENEWAL.
   */
  @Post(":id/renew")
  renewProgram(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: RenewProgramAgreementDto,
  ) {
    return this.agreements.createProgramRenewalAgreement(id, admin.sub, dto, admin);
  }

  /**
   * Suspend a Valid agreement. Reversible via `/reactivate`.
   * Records the reason in `agreement.metadata.suspendReason` for audit.
   */
  @Post(":id/suspend")
  suspend(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() body: { reason?: string } = {},
  ) {
    return this.agreements.suspendAgreement(id, admin.sub, body?.reason, admin);
  }

  /** Reactivate a Suspended agreement back to Valid. */
  @Post(":id/reactivate")
  reactivate(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.agreements.reactivateAgreement(id, admin.sub, admin);
  }

  /**
   * Permanently void an agreement. Allowed from any non-terminal status.
   * Records the reason in `agreement.metadata.voidReason` for audit.
   */
  @Post(":id/void")
  void(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() body: { reason?: string } = {},
  ) {
    return this.agreements.voidAgreement(id, admin.sub, body?.reason, admin);
  }
}
