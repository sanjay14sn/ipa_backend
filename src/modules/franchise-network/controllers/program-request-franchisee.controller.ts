import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from "@nestjs/common";
import { FranchiseeJwtGuard } from "@infra/auth/franchisee-jwt.guard";
import { CurrentUser } from "@infra/auth/current-user.decorator";
import type { FranchiseeJwtPayload } from "@infra/auth/auth.types";
import { ProgramRequestService } from "../application/services/program-request.service";
import { RequestProgramDto } from "../application/dto/request-program.dto";

@Controller("franchisee/program-requests")
@UseGuards(FranchiseeJwtGuard)
export class ProgramRequestFranchiseeController {
  constructor(private readonly programRequests: ProgramRequestService) {}

  @Post()
  create(
    @CurrentUser() user: FranchiseeJwtPayload,
    @Body() dto: RequestProgramDto,
  ) {
    return this.programRequests.requestProgram(dto, user.sub);
  }

  @Get()
  list(@CurrentUser() user: FranchiseeJwtPayload) {
    return this.programRequests.listForFranchisee(user.sub);
  }

  @Post(":id/cancel")
  cancel(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: FranchiseeJwtPayload,
  ) {
    return this.programRequests.cancelProgramRequest(id, user.sub);
  }
}
