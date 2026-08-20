import { Injectable } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import type { Transaction } from "@sequelize/core";
import { ErrorException } from "@shared/errors/error-exception";
import { FranchiseeRepository } from "../repositories/franchisee.repository";
import type {
  FranchiseeProvisioningPort,
  ProvisionFranchiseeInput,
  ProvisionedFranchisee,
} from "../../index-contracts";

/**
 * Implements FRANCHISEE_PROVISIONING.
 *
 * Repository-only on purpose: that is what lets PartnerIdentityReadModule stay a
 * leaf while still exposing this write, so franchise-network can provision a
 * franchisee without importing PartnerIdentityModule.
 */
@Injectable()
export class FranchiseeProvisioningAdapter implements FranchiseeProvisioningPort {
  constructor(private readonly repo: FranchiseeRepository) {}

  async createProvisionedFranchisee(
    input: ProvisionFranchiseeInput,
    opts: { transaction: unknown },
  ): Promise<ProvisionedFranchisee> {
    const t = opts.transaction as Transaction;
    const email = input.email.trim().toLowerCase();
    const phone = input.phone.trim();

    const [dupEmail, dupPhone] = await Promise.all([
      this.repo.findOne({ email } as any, { transaction: t } as any),
      this.repo.findOne({ phone } as any, { transaction: t } as any),
    ]);
    const dupFields: Record<string, string> = {};
    if (dupEmail) {
      dupFields.email = "An account with this email already exists";
    }
    if (dupPhone) {
      dupFields.phone = "An account with this phone already exists";
    }
    if (Object.keys(dupFields).length > 0) {
      throw new ErrorException("DUPLICATE_VALUE", {
        message: Object.values(dupFields).join("; "),
        details: { fields: dupFields },
      });
    }

    // Admin-set password (no auto-generation anywhere in the app).
    const plainPassword = input.password;
    const passwordHash = await bcrypt.hash(plainPassword, 10);

    const row = await this.repo.create(
      {
        name: input.name.trim(),
        dob: input.dob.slice(0, 10),
        bloodGroup: input.bloodGroup?.trim() || null,
        communicationAddress: input.communicationAddress.trim(),
        city: input.city.trim(),
        state: input.state.trim(),
        pincode: input.pincode.trim(),
        phone,
        email,
        education: input.education?.trim() || null,
        occupation: input.occupation?.trim() || null,
        reference: input.reference?.trim() || null,
        password: passwordHash,
        credentialsIssuedAt: null,
        // The issued password is final — the portal has no rotation flow.
        mustChangePassword: false,
      } as any,
      { transaction: t },
    );

    return {
      id: row.id,
      name: row.name,
      email: row.email,
      plainPassword,
    };
  }
}
