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
import { CreateAgreementDto } from "../application/dto/create-agreement.dto";
import { RenewAgreementDto } from "../application/dto/renew-agreement.dto";
import { UpdateAgreementDetailsDto } from "../application/dto/update-agreement-details.dto";
import { ReasonDto, VoidAgreementDto } from "../application/dto/reason.dto";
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
    const pdf = await this.scheduleB.resolvePdf(agreement);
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
        franchiseId: dto.franchiseId,
        franchiseeId: dto.franchiseeId,
        programId: dto.programId,
        title: dto.title,
        notes: dto.notes ?? null,
        createdBy: admin.sub,
      },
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

  /**
   * Edit details/terms of an agreement. Staff admins: only while unsigned
   * (DRAFT, or APPROVED before any required signature). Superadmin: any
   * lifecycle point except SUPERSEDED/VOID. Class-level AdminJwtGuard;
   * staff-admin franchise scoping is enforced inside the service — mirrors
   * PATCH /admin/franchise/:id.
   */
  @Patch(":id")
  updateDetails(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: UpdateAgreementDetailsDto,
  ) {
    return this.agreements.adminUpdateUnsignedDetails(id, dto, admin);
  }

  /**
   * Renew an EXPIRED FRANCHISE or PROGRAM agreement (:id) — one endpoint for
   * both kinds. Admin supplies fresh terms + the unpaid-items policy; the
   * franchisee signs + pays the new APPROVED row through the standard flow.
   */
  @Post(":id/renew")
  renew(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() dto: RenewAgreementDto,
  ) {
    return this.agreements.renewAgreement(id, admin.sub, dto, admin);
  }

  /**
   * Suspend an ACTIVE agreement. Reversible via `/reactivate`.
   * Records the reason in `agreement.metadata.suspendReason` for audit.
   */
  @Post(":id/suspend")
  suspend(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() body: ReasonDto,
  ) {
    return this.agreements.suspendAgreement(id, admin.sub, body?.reason, admin);
  }

  /** Reactivate a Suspended agreement back to ACTIVE. */
  @Post(":id/reactivate")
  reactivate(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.agreements.reactivateAgreement(id, admin.sub, admin);
  }

  /**
   * Permanently void an agreement. Allowed from any non-terminal status.
   * Carries the receivables policy for unpaid plan items.
   */
  @Post(":id/void")
  void(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
    @Body() body: VoidAgreementDto,
  ) {
    return this.agreements.voidAgreement(
      id,
      admin.sub,
      {
        reason: body?.reason,
        unpaidItemsPolicy: body?.unpaidItemsPolicy,
        cancelReason: body?.cancelReason,
      },
      admin,
    );
  }
}
