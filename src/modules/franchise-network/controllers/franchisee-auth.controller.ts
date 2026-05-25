import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { ListQueryDto } from "@shared/pagination/pagination.dto";
import { ApplyForFranchiseDto } from "../application/dto/apply-for-franchise.dto";
import { FranchiseNetworkService } from "../application/services/franchise-network.service";
import { ErrorException } from "@shared/errors/error-exception";

@Controller("franchise")
@UseGuards(FranchiseeJwtGuard)
export class FranchiseNetworkFranchiseeAuthController {
  constructor(private readonly franchise: FranchiseNetworkService) {}

  @Post("apply")
  apply(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: ApplyForFranchiseDto,
  ) {
    return this.franchise.applyForFranchise(dto, user.sub);
  }

  @Get()
  myFranchises(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Query() query: ListQueryDto,
  ) {
    return this.franchise.listByFranchisee(user.sub, query);
  }

  @Get(":id/terms")
  terms(@Param("id") id: string, @CurrentUser() user: FranchiseeJwtPayload) {
    return this.franchise.getTermsForFranchisee(id, user.sub);
  }

  @Get(":id")
  one(@Param("id") id: string, @CurrentUser() user: FranchiseeJwtPayload) {
    if (String(user.franchiseId ?? user.sub) !== String(id)) {
      throw new ErrorException(
        "FORBIDDEN",
        "You do not have access to this franchise",
      );
    }
    return this.franchise.findById(id);
  }
}
