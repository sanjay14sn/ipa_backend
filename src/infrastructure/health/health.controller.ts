import { Controller, Get, Inject } from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import { Sequelize } from "@sequelize/core";
import { SESSION_STORE } from "../auth/session-store";
import type { SessionStore } from "../auth/session-store";

/**
 * Unauthenticated liveness/readiness probes.
 *
 * Deliberately public and deliberately thin: nginx, pm2 and the deploy job all
 * need to ask "did the process come back up?" without credentials, and the
 * deploy previously ended at `pm2 reload` with nothing verifying that at all.
 *
 * `/health` is liveness — the process answers. `/health/ready` is readiness —
 * its dependencies answer too. Neither leaks version, config or topology; a
 * failing dependency is reported by name only, since an unauthenticated
 * endpoint should not describe why infrastructure is broken.
 */
@Controller("health")
@SkipThrottle()
export class HealthController {
  constructor(
    @Inject("SEQUELIZE") private readonly sequelize: Sequelize,
    @Inject(SESSION_STORE) private readonly sessions: SessionStore,
  ) {}

  @Get()
  live() {
    return { status: "ok" };
  }

  @Get("ready")
  async ready() {
    const checks: Record<string, "ok" | "down"> = {};

    try {
      await this.sequelize.authenticate();
      checks.database = "ok";
    } catch {
      checks.database = "down";
    }

    try {
      // Probing a sid that does not exist: `false` is a healthy answer (the
      // store replied), only a throw is not. The store is configured with
      // disableOfflineQueue, so an outage rejects rather than hanging.
      await this.sessions.touch("health-probe", 1);
      checks.sessionStore = "ok";
    } catch {
      checks.sessionStore = "down";
    }

    const ready = Object.values(checks).every((v) => v === "ok");
    return { status: ready ? "ok" : "degraded", checks };
  }
}
