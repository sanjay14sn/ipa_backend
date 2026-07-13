import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { AgreementsService } from "../application/services/agreements.service";
import { CiAgreementViewService } from "../application/services/ci-agreement-view.service";
import { RenewCiAgreementDto } from "../application/dto/renew-ci-agreement.dto";
import { ReasonDto, VoidAgreementDto } from "../application/dto/reason.dto";

/**
 * CI agreements live on the unified `agreements` table — these routes keep
 * their paths but are served by the unified stack (kind-agnostic lifecycle
 * commands + the CI view service).
 */
@Controller("admin/ci-agreement")
@UseGuards(AdminJwtGuard)
export class ContractingAdminCiAgreementController {
  constructor(
    private readonly agreements: AgreementsService,
    private readonly ciViews: CiAgreementViewService,
  ) {}

  @Get()
  list(@Query() query: ListQueryDto, @CurrentUser() admin: AdminJwtPayload) {
    return this.ciViews.listForAdmin(query, admin);
  }

  @Get(":id")
  detail(@Param("id", ParseIntPipe) id: number) {
    return this.ciViews.getForAdmin(id);
  }

  @Post(":id/suspend")
  suspend(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: ReasonDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.agreements.suspendAgreement(id, admin.sub, body.reason, admin);
  }

  @Post(":id/reactivate")
  reactivate(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.agreements.reactivateAgreement(id, admin.sub, admin);
  }

  @Post(":id/void")
  void(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: VoidAgreementDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.agreements.voidAgreement(
      id,
      admin.sub,
      {
        reason: body.reason,
        unpaidItemsPolicy: body.unpaidItemsPolicy,
        cancelReason: body.cancelReason,
      },
      admin,
    );
  }

  @Post(":id/renew")
  renew(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: RenewCiAgreementDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.agreements.renewCiAgreement(id, body, admin.sub, admin);
  }
}
