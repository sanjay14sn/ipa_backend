import { Inject, Injectable, Logger } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { randomBytes } from "crypto";
import type { Transaction } from "@sequelize/core";
import { FranchiseeRepository } from "../../infrastructure/repositories/franchisee.repository";
import { FRANCHISE_READER, type FranchiseReader } from "@franchise-network/index-contracts";
import { ErrorException } from "@shared/errors/error-exception";
import { FranchiseStatus } from "@shared/enums/domain.enums";
import { EventPublisher } from "@shared/events/event-publisher";
import { DomainEvent } from "@shared/events/domain-events.enum";
import { FranchiseeCredentialsIssuedEvent } from "@shared/events/domain-events.classes";
import type { AdminJwtPayload } from "@infra/auth/auth.types";
import { SESSION_STORE, SessionStore } from "@infra/auth/session-store";
import { sessionPrincipal } from "@infra/auth/session";
import {
  ProfilePhotoStorageService,
  type UploadedPhoto,
} from "@infra/uploads/profile-photo-storage.service";
import type { ToursCompleted } from "@shared/types/tour-state";
import { UpdateFranchiseeDetailsDto } from "../dto/update-franchisee-details.dto";
import { CompleteTourDto } from "../dto/complete-tour.dto";

@Injectable()
export class FranchiseeService {
  private readonly logger = new Logger(FranchiseeService.name);

  constructor(
    private readonly repo: FranchiseeRepository,
    @Inject(FRANCHISE_READER)
    private readonly franchiseRepo: FranchiseReader,
    private readonly events: EventPublisher,
    @Inject(SESSION_STORE) private readonly sessions: SessionStore,
    private readonly photoStorage: ProfilePhotoStorageService,
  ) {}

  findById(id: number) {
    return this.repo.findById(id);
  }

  findByEmail(email: string) {
    return this.repo.findOne({ email } as any);
  }

  /**
   * Eager-uniqueness probe for creation/edit forms. Normalization mirrors
   * the write path (email lowercased, phone trimmed). Advisory only — the
   * write path re-checks inside its transaction.
   */
  async checkAvailability(
    field: "email" | "phone",
    value: string,
    excludeId?: number,
  ): Promise<{ available: boolean }> {
    const existing =
      field === "email"
        ? await this.repo.findOneByEmail(value.trim().toLowerCase())
        : await this.repo.findOneByPhone(value.trim());
    return {
      available: !existing || (excludeId != null && existing.id === excludeId),
    };
  }

  /**
   * Admin back-fill provisioning port: partner-identity owns the franchisee
   * insert. Creates the identity with a temp password inside the caller's
   * transaction and returns the plaintext so the ORCHESTRATOR can emit the
   * credentials email post-commit (the plaintext must never persist in an
   * outbox row). The issued password is final — there is no self-service
   * rotation; `credentialsIssuedAt: null` arms the issue-credentials listener
   * guard.
   */
  /** Load-or-throw shared by every single-franchisee path. */
  private async requireFranchisee(franchiseeId: number) {
    const franchisee = await this.repo.findById(franchiseeId);
    if (!franchisee) throw new ErrorException("FRANCHISEE_NOT_FOUND");
    return franchisee;
  }

  /** Profile without franchise-network aggregate; compose in controller. */
  async meProfile(franchiseeId: number) {
    const f = await this.requireFranchisee(franchiseeId);
    const { password, ...rest } = f.get({ plain: true }) as any;
    const mail = rest.mail ?? rest.email ?? "";
    return {
      ...rest,
      mail,
      email: rest.email ?? mail,
    };
  }

  /**
   * Admin edit of a franchisee's identity/contact details. Super admins can
   * edit any franchisee; staff admins only one who owns a franchise assigned
   * to them. Email/phone stay unique (they are login identifiers) — changing
   * the email changes what the franchisee logs in with. Credentials and the
   * signature are out of scope (resend-credentials handles recovery).
   */
  async adminUpdateDetails(
    franchiseeId: number,
    dto: UpdateFranchiseeDetailsDto,
    admin: AdminJwtPayload,
  ) {
    const franchisee = await this.getForAdminManage(franchiseeId, admin);

    const patch: Record<string, unknown> = {};
    const dupFields: Record<string, string> = {};
    if (dto.email !== undefined) {
      const email = dto.email.trim().toLowerCase();
      if (email !== franchisee.email) {
        const dup = await this.repo.findOneByEmail(email);
        if (dup && dup.id !== franchisee.id) {
          dupFields.email = "An account with this email already exists";
        }
      }
      patch.email = email;
    }
    if (dto.phone !== undefined) {
      const phone = dto.phone.trim();
      if (phone !== franchisee.phone) {
        const dup = await this.repo.findOneByPhone(phone);
        if (dup && dup.id !== franchisee.id) {
          dupFields.phone = "An account with this phone already exists";
        }
      }
      patch.phone = phone;
    }
    if (Object.keys(dupFields).length > 0) {
      throw new ErrorException("DUPLICATE_VALUE", {
        message: Object.values(dupFields).join("; "),
        details: { fields: dupFields },
      });
    }
    if (dto.name !== undefined) patch.name = dto.name.trim();
    if (dto.dob !== undefined) patch.dob = dto.dob.slice(0, 10);
    if (dto.bloodGroup !== undefined) {
      patch.bloodGroup = dto.bloodGroup.trim() || null;
    }
    if (dto.communicationAddress !== undefined) {
      patch.communicationAddress = dto.communicationAddress.trim() || null;
    }
    if (dto.city !== undefined) patch.city = dto.city.trim() || null;
    if (dto.state !== undefined) patch.state = dto.state.trim() || null;
    if (dto.pincode !== undefined) patch.pincode = dto.pincode.trim() || null;
    if (dto.education !== undefined) {
      patch.education = dto.education.trim() || null;
    }
    if (dto.occupation !== undefined) {
      patch.occupation = dto.occupation.trim() || null;
    }
    if (dto.reference !== undefined) {
      patch.reference = dto.reference.trim() || null;
    }

    if (Object.keys(patch).length > 0) {
      await this.repo.update({ id: franchiseeId } as any, patch as any);
    }

    const updated = await this.repo.findByIdAsProfile(franchiseeId);
    return updated!;
  }

  async replacePhotoSelf(
    franchiseeId: number,
    file: UploadedPhoto,
  ): Promise<{ photoPath: string | null }> {
    const franchisee = await this.requireFranchisee(franchiseeId);
    return this.replacePhoto(franchiseeId, franchisee.photoPath ?? null, file);
  }

  async removePhotoSelf(
    franchiseeId: number,
  ): Promise<{ photoPath: string | null }> {
    const franchisee = await this.requireFranchisee(franchiseeId);
    return this.removePhoto(franchiseeId, franchisee.photoPath ?? null);
  }

  /** Self-scoped: record that the franchisee finished a guided tour (idempotent — re-completing overwrites the key). */
  async markTourCompleteSelf(
    franchiseeId: number,
    dto: CompleteTourDto,
  ): Promise<{ toursCompleted: ToursCompleted }> {
    const franchisee = await this.requireFranchisee(franchiseeId);
    const toursCompleted: ToursCompleted = {
      ...(franchisee.toursCompleted ?? {}),
      [dto.tourKey]: {
        version: dto.version,
        completedAt: new Date().toISOString(),
      },
    };
    await this.repo.updateToursCompleted(franchiseeId, toursCompleted);
    return { toursCompleted };
  }

  async replacePhotoForAdmin(
    franchiseeId: number,
    file: UploadedPhoto,
    admin: AdminJwtPayload,
  ): Promise<{ photoPath: string | null }> {
    const franchisee = await this.getForAdminManage(franchiseeId, admin);
    return this.replacePhoto(franchiseeId, franchisee.photoPath ?? null, file);
  }

  async removePhotoForAdmin(
    franchiseeId: number,
    admin: AdminJwtPayload,
  ): Promise<{ photoPath: string | null }> {
    const franchisee = await this.getForAdminManage(franchiseeId, admin);
    return this.removePhoto(franchiseeId, franchisee.photoPath ?? null);
  }

  /** Staff-admin scope rule: super edits anyone, staff only a franchisee
   *  owning a franchise assigned to them. */
  private async getForAdminManage(franchiseeId: number, admin: AdminJwtPayload) {
    const franchisee = await this.requireFranchisee(franchiseeId);
    if (admin.adminRole !== "super") {
      const franchises =
        await this.franchiseRepo.findAllForFranchisee(franchiseeId);
      const assigned = franchises.some(
        (f) => f.assignedAdminId === admin.sub,
      );
      if (!assigned) throw new ErrorException("FORBIDDEN");
    }
    return franchisee;
  }

  private async replacePhoto(
    id: number,
    oldPath: string | null,
    file: UploadedPhoto,
  ): Promise<{ photoPath: string | null }> {
    const saved = this.photoStorage.savePhoto(file, "franchisees", id);
    try {
      await this.repo.updatePhotoPath(id, saved.relativePath);
    } catch (err) {
      // A failed DB write must not leave an unreferenced blob behind.
      this.photoStorage.deletePhoto(saved.relativePath);
      throw err;
    }
    // Old bytes go only after the row points at the new file.
    this.photoStorage.deletePhoto(oldPath);
    return { photoPath: saved.relativePath };
  }

  private async removePhoto(
    id: number,
    oldPath: string | null,
  ): Promise<{ photoPath: string | null }> {
    await this.repo.updatePhotoPath(id, null);
    this.photoStorage.deletePhoto(oldPath);
    return { photoPath: null };
  }

  /**
   * Manual recovery valve for a lost/failed credential email (audit F5):
   * regenerates a temporary password for the franchise's owner and re-sends
   * the credential email via the bare event pipeline (the plaintext password
   * must never persist in an outbox row). Deliberately NO idempotency
   * tombstone and NO `credentialsIssuedAt` guard — this must work no matter
   * which original issuing path ran (or half-ran).
   */
  async adminResendCredentials(franchiseId: string, admin?: AdminJwtPayload) {
    const franchise = await this.franchiseRepo.findById(franchiseId);
    if (!franchise) throw new ErrorException("FRANCHISE_NOT_FOUND");
    if (admin && admin.adminRole !== "super") {
      if (franchise.assignedAdminId !== admin.sub) {
        throw new ErrorException("FORBIDDEN");
      }
    }
    if (franchise.status !== FranchiseStatus.Approved) {
      throw new ErrorException(
        "INVALID_STATE",
        "Credentials can only be resent for an approved franchise",
      );
    }

    const franchisee = await this.repo.findById(franchise.franchiseeId);
    if (!franchisee) throw new ErrorException("FRANCHISEE_NOT_FOUND");

    const plainPassword = randomBytes(8).toString("hex");
    const password = await bcrypt.hash(plainPassword, 10);

    await this.repo.update(
      { id: franchisee.id } as any,
      {
        password,
        credentialsIssuedAt: new Date(),
        // The resent password is final — the portal has no rotation flow.
        mustChangePassword: false,
      } as any,
    );

    // S2: this route is the documented recovery valve for a lost or
    // compromised franchisee login, so an admin reaching for it is often
    // trying to lock someone out. Rotating the hash alone did not do that —
    // an established session survives until the absolute JWT cap. Revoking
    // here is the only way the old password stops working immediately.
    try {
      await this.sessions.revokeAllFor(
        sessionPrincipal("franchisee", franchisee.id),
      );
    } catch (error) {
      // Best-effort: the new credentials are already committed and mailed.
      this.logger.error(
        `Failed to revoke sessions for franchisee ${franchisee.id} after admin credential reset: ${(error as Error).message}`,
      );
    }

    await this.events.publish(
      DomainEvent.FRANCHISEE_CREDENTIALS_ISSUED,
      new FranchiseeCredentialsIssuedEvent(
        franchiseId,
        franchisee.id,
        franchisee.name,
        franchisee.email,
        plainPassword,
      ),
    );

    return { ok: true };
  }
}
