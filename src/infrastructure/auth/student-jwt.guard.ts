import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { Request } from "express";

@Injectable()
export class StudentJwtGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedException("Missing Bearer token");
    }

    const token = authHeader.split(" ")[1];
    try {
      const secret = this.config.get<string>("session.secret");
      const payload = this.jwt.verify(token, { secret });
      
      if (payload.role !== "student" && payload.role !== "parent") {
        throw new UnauthorizedException("Invalid role");
      }

      (request as any).user = payload;
      return true;
    } catch (e) {
      throw new UnauthorizedException("Invalid token");
    }
  }
}
