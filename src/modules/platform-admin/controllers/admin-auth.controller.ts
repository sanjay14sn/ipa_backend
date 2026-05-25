import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Request, Response } from "express";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { SuperAdminGuard } from "@infra/auth/super-admin.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import { COOKIE_ADMIN_REFRESH } from "@infra/auth/auth.types";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { AdminAuthService } from "../application/services/admin-auth.service";
import { AdminService } from "../application/services/admin.service";
import { AdminDashboardQueryService } from "../application/services/admin-dashboard-query.service";
import { CreateAdminDto } from "../application/dto/create-admin.dto";
import { UpdateAdminDto } from "../application/dto/update-admin.dto";

@Controller("admin/auth")
@UseGuards(AdminJwtGuard)
export class PlatformAdminAdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}

  @Post("logout")
  async logout(
    @CurrentUser() user: AdminJwtPayload,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = req.cookies?.[COOKIE_ADMIN_REFRESH] as
      | string
      | undefined;
    return this.auth.logout(user, res, refreshToken);
  }

  @Get("me")
  me(@CurrentUser() user: AdminJwtPayload) {
    return this.auth.me(user);
  }
}

@Controller("admin")
@UseGuards(AdminJwtGuard)
export class PlatformAdminManagementAdminAuthController {
  constructor(
    private readonly adminService: AdminService,
    private readonly dashboardQuery: AdminDashboardQueryService,
  ) {}

  @Get()
  @UseGuards(SuperAdminGuard)
  list(@Query() query: ListQueryDto) {
    return this.adminService.list(query);
  }

  @Post()
  @UseGuards(SuperAdminGuard)
  create(@CurrentUser() admin: AdminJwtPayload, @Body() dto: CreateAdminDto) {
    return this.adminService.create(dto, admin.sub);
  }

  @Patch(":id")
  @UseGuards(SuperAdminGuard)
  update(@Param("id") id: string, @Body() dto: UpdateAdminDto) {
    return this.adminService.update(Number(id), dto);
  }

  @Get("dashboard")
  dashboard(@CurrentUser() admin: AdminJwtPayload) {
    return this.dashboardQuery.getOverview(admin);
  }
}
