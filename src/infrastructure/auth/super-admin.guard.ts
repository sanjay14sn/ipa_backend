import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import type { AdminJwtPayload } from "./auth.types";

@Injectable()
export class SuperAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const user = req.user as AdminJwtPayload | undefined;
    if (user?.role === "admin" && user.adminRole === "super") {
      return true;
    }
    throw new ForbiddenException("Superadmin access required");
  }
}
