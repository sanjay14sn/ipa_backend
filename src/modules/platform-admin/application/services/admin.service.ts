import { Inject, Injectable, Logger } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { AdminRepository } from "../../infrastructure/repositories/admin.repository";
import { TransactionService } from "@infra/database/transaction.service";
import { InventoryWarehouseFacade } from "@inventory-management/application/services/inventory-warehouse.facade";
import { ErrorException } from "@shared/errors/error-exception";
import { SESSION_STORE, SessionStore } from "@infra/auth/session-store";
import { sessionPrincipal } from "@infra/auth/session";
import { CreateAdminDto } from "../dto/create-admin.dto";
import { UpdateAdminDto } from "../dto/update-admin.dto";
import { ListQueryDto } from "@shared/pagination/pagination.dto";

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private readonly adminRepo: AdminRepository,
    private readonly transactions: TransactionService,
    private readonly warehouses: InventoryWarehouseFacade,
    @Inject(SESSION_STORE) private readonly sessions: SessionStore,
  ) {}

  private toAdminSummary(admin: any) {
    return {
      id: admin.id,
      name: admin.name,
      emailId: admin.emailId,
      phone: admin.phone,
      role: admin.role,
      state: admin.state ?? null,
      warehouseLocationId: admin.warehouseLocationId ?? null,
      isActive: admin.isActive,
      createdByAdminId: admin.createdByAdminId ?? null,
      createdAt: (admin as any).createdAt,
      updatedAt: (admin as any).updatedAt,
    };
  }

  async findById(id: number) {
    return this.adminRepo.findById(id);
  }

  async list(query: ListQueryDto = {}) {
    const page = await this.adminRepo.listPaginated(query);
    return {
      ...page,
      rows: page.rows.map((row) => this.toAdminSummary(row)),
    };
  }

  /**
   * Eager-uniqueness probe for the admin management form (emailId and name
   * are both unique). Advisory only — create/update re-check before writing.
   */
  async checkAvailability(
    field: "emailId" | "name",
    value: string,
    excludeId?: number,
  ): Promise<{ available: boolean }> {
    const existing = await this.adminRepo.findOne({
      [field]: value.trim(),
    } as any);
    return {
      available: !existing || (excludeId != null && existing.id === excludeId),
    };
  }

  async create(dto: CreateAdminDto, createdByAdminId: number) {
    const [emailExists, nameExists] = await Promise.all([
      this.adminRepo.findOne({ emailId: dto.emailId } as any),
      this.adminRepo.findOne({ name: dto.name } as any),
    ]);
    const dupFields: Record<string, string> = {};
    if (emailExists) {
      dupFields.emailId = "An admin with this email already exists";
    }
    if (nameExists) {
      dupFields.name = "An admin with this name already exists";
    }
    if (Object.keys(dupFields).length > 0) {
      throw new ErrorException("DUPLICATE_VALUE", {
        message: Object.values(dupFields).join("; "),
        details: { fields: dupFields },
      });
    }
    const state = dto.state.trim();
    if (!state) throw new ErrorException("BAD_REQUEST", "State is required");
    const warehouseName = dto.warehouseName?.trim();
    if (!warehouseName) {
      throw new ErrorException("BAD_REQUEST", "Warehouse name is required");
    }
    const hash = await bcrypt.hash(dto.password, 10);

    // Provision the regional admin's warehouse and create the admin atomically,
    // so a failed admin insert rolls back the orphaned warehouse.
    const created = await this.transactions.run(async (t) => {
      const warehouse = await this.warehouses.provisionWarehouse(
        {
          name: warehouseName,
          address: dto.warehouseAddress?.trim() || null,
          city: dto.warehouseCity?.trim() || null,
          state,
        },
        { transaction: t },
      );
      return this.adminRepo.create(
        {
          name: dto.name,
          emailId: dto.emailId,
          phone: dto.phone,
          password: hash,
          role: "staff",
          state,
          createdByAdminId,
          warehouseLocationId: warehouse.id,
        } as any,
        { transaction: t } as any,
      );
    });
    return this.toAdminSummary(created);
  }

  async update(id: number, dto: UpdateAdminDto) {
    const admin = await this.adminRepo.findById(id);
    if (!admin) throw new ErrorException("ADMIN_NOT_FOUND");

    if (admin.role === "super") {
      if (dto.state !== undefined || dto.isActive !== undefined) {
        throw new ErrorException(
          "BAD_REQUEST",
          "Superadmin region and status cannot be changed",
        );
      }
    }

    const dupFields: Record<string, string> = {};
    if (dto.emailId && dto.emailId !== admin.emailId) {
      const exists = await this.adminRepo.findOne({
        emailId: dto.emailId,
      } as any);
      if (exists && exists.id !== id) {
        dupFields.emailId = "An admin with this email already exists";
      }
    }
    if (dto.name && dto.name.trim() !== admin.name) {
      const exists = await this.adminRepo.findOne({
        name: dto.name.trim(),
      } as any);
      if (exists && exists.id !== id) {
        dupFields.name = "An admin with this name already exists";
      }
    }
    if (Object.keys(dupFields).length > 0) {
      throw new ErrorException("DUPLICATE_VALUE", {
        message: Object.values(dupFields).join("; "),
        details: { fields: dupFields },
      });
    }

    const patch: Record<string, unknown> = {};
    if (dto.name !== undefined) patch.name = dto.name.trim();
    if (dto.emailId !== undefined) patch.emailId = dto.emailId.trim();
    if (dto.phone !== undefined) patch.phone = dto.phone.trim();
    if (dto.isActive !== undefined) patch.isActive = dto.isActive;
    if (dto.state !== undefined) {
      const state = dto.state.trim();
      if (!state && admin.role !== "super") {
        throw new ErrorException("BAD_REQUEST", "State is required");
      }
      patch.state = state || null;
    }
    if (dto.password !== undefined && dto.password.trim()) {
      patch.password = await bcrypt.hash(dto.password.trim(), 10);
    }

    await this.adminRepo.update({ id } as any, patch as any);

    // S1/S2: login refuses an inactive admin, but SessionGuardBase never
    // re-reads the admin row — it checks the JWT and re-arms the idle window.
    // So without this, deactivating an admin or rotating their password left
    // every live session working, and because each request slides the window,
    // indefinitely. Both are exactly the moments someone is being locked out.
    const deactivated = dto.isActive === false;
    const passwordRotated = patch.password !== undefined;
    if (deactivated || passwordRotated) {
      try {
        await this.sessions.revokeAllFor(sessionPrincipal("admin", id));
      } catch (error) {
        // Best-effort, matching the self-service change-password flows: the
        // update itself has committed and must not be rolled back by a store
        // blip. Loud, because the sessions are still live.
        this.logger.error(
          `Failed to revoke sessions for admin ${id} after ${
            deactivated ? "deactivation" : "password reset"
          }: ${(error as Error).message}`,
        );
      }
    }

    const updated = await this.adminRepo.findById(id);
    if (!updated) throw new ErrorException("ADMIN_NOT_FOUND");
    return this.toAdminSummary(updated);
  }
}
