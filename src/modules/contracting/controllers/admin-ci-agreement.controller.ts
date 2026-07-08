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
import { IsOptional, IsString } from "class-validator";
import { CIAgreementsService } from "../application/services/ci-agreements.service";
import { RenewCiAgreementDto } from "../application/dto/renew-ci-agreement.dto";

class ReasonDto {
  // Without decorators the global `whitelist: true` ValidationPipe strips the
  // property, silently losing the typed suspend/void reason (audit F38).
  @IsOptional()
  @IsString()
  reason?: string;
}

@Controller("admin/ci-agreement")
@UseGuards(AdminJwtGuard)
export class ContractingAdminCiAgreementController {
  constructor(private readonly ciAgreements: CIAgreementsService) {}

  @Get()
  list(@Query() query: ListQueryDto, @CurrentUser() admin: AdminJwtPayload) {
    return this.ciAgreements.listForAdmin(query, admin);
  }

  @Get(":id")
  detail(@Param("id", ParseIntPipe) id: number) {
    return this.ciAgreements.getForAdmin(id);
  }

  @Post(":id/suspend")
  suspend(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: ReasonDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciAgreements.suspendCiAgreement(id, body.reason, admin);
  }

  @Post(":id/reactivate")
  reactivate(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciAgreements.reactivateCiAgreement(id, admin);
  }

  @Post(":id/void")
  void(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: ReasonDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciAgreements.voidCiAgreement(id, body.reason, admin);
  }

  @Post(":id/renew")
  renew(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: RenewCiAgreementDto,
    @CurrentUser() admin: AdminJwtPayload,
  ) {
    return this.ciAgreements.renewCiAgreement(id, body, admin);
  }
}
