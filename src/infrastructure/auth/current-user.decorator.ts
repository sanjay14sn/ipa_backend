import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { AdminJwtPayload, FranchiseeJwtPayload } from "./auth.types";

export const CurrentUser = createParamDecorator(
  (
    _data: unknown,
    ctx: ExecutionContext,
  ): FranchiseeJwtPayload | AdminJwtPayload => {
    const req = ctx.switchToHttp().getRequest();
    return req.user;
  },
);
