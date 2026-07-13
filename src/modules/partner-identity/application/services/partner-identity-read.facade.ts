import { Injectable } from "@nestjs/common";
import {
  FranchiseeRepository,
  FranchiseeOptionDto,
  FranchiseeProfileDto,
} from "../../infrastructure/repositories/franchisee.repository";

/** Contact subset for orchestration flows (admin wizards, notifications). */
export interface FranchiseeContactDto {
  id: number;
  name: string;
  email: string;
  phone: string;
}

/**
 * THE cross-context franchisee read port. Partner-identity owns the
 * franchisee identity; other contexts read it only through this facade.
 * Course-instructor identity does NOT live here — use
 * CourseInstructorReadFacade (course-instructor owns CIs).
 */
@Injectable()
export class PartnerIdentityReadFacade {
  constructor(private readonly franchisees: FranchiseeRepository) {}

  getFranchiseeProfile(id: number): Promise<FranchiseeProfileDto | null> {
    return this.franchisees.findByIdAsProfile(id);
  }

  getFranchiseeProfiles(ids: number[]): Promise<FranchiseeProfileDto[]> {
    return this.franchisees.findByIdsAsProfiles(ids);
  }

  async getFranchiseeSignaturePath(id: number): Promise<string | null> {
    const row = await this.franchisees.findById(id);
    return row?.franchiseeSignature ?? null;
  }

  async getFranchiseeContact(id: number): Promise<FranchiseeContactDto | null> {
    const row = await this.franchisees.findById(id);
    if (!row) return null;
    return { id: row.id, name: row.name, email: row.email, phone: row.phone };
  }

  listFranchiseeOptions(): Promise<FranchiseeOptionDto[]> {
    return this.franchisees.listAllAsOptions();
  }
}
