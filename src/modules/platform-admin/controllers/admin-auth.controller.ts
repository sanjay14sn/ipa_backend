import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { AdminJwtGuard } from "@infra/auth/admin-jwt.guard";
import { SuperAdminGuard } from "@infra/auth/super-admin.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { AdminAuthService } from "../application/services/admin-auth.service";
import { AdminService } from "../application/services/admin.service";
import { AdminDashboardQueryService } from "../application/services/admin-dashboard-query.service";
import { CreateAdminDto } from "../application/dto/create-admin.dto";
import { UpdateAdminDto } from "../application/dto/update-admin.dto";
import { CheckAdminAvailabilityDto } from "../application/dto/check-admin-availability.dto";

@Controller("admin/auth")
@UseGuards(AdminJwtGuard)
export class PlatformAdminAdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}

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

  /** Eager-uniqueness probe for the admin management form. */
  @Get("check-availability")
  @UseGuards(SuperAdminGuard)
  checkAvailability(@Query() query: CheckAdminAvailabilityDto) {
    return this.adminService.checkAvailability(
      query.field,
      query.value,
      query.excludeId,
    );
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
