import { Inject, Injectable } from "@nestjs/common";
import { Op, Sequelize } from "@sequelize/core";
import { BaseRepository } from "@shared/repository/base.repository";
import { Franchisee } from "../persistence/franchisee.model";

export interface FranchiseeProfileDto {
  id: number;
  name: string;
  email: string;
  phone: string;
  dob: string;
  bloodGroup: string | null;
  communicationAddress: string | null;
  education: string | null;
  occupation: string | null;
  reference: string | null;
}

@Injectable()
export class FranchiseeRepository extends BaseRepository<Franchisee, number> {
  constructor(@Inject("SEQUELIZE") sequelize: Sequelize) {
    super(Franchisee, sequelize);
  }

  private toProfile(row: Franchisee): FranchiseeProfileDto {
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone,
      dob: row.dob,
      bloodGroup: row.bloodGroup,
      communicationAddress: row.communicationAddress,
      education: row.education,
      occupation: row.occupation,
      reference: row.reference,
    };
  }

  async findOneByEmail(email: string): Promise<Franchisee | null> {
    return this.findOne({ email } as any);
  }

  async findOneByPhone(phone: string): Promise<Franchisee | null> {
    return this.findOne({ phone } as any);
  }

  async findByIds(ids: number[]): Promise<Franchisee[]> {
    if (!ids.length) return [];
    return this.findAll({ where: { id: { [Op.in]: ids } } as any } as any);
  }

  async findByIdAsProfile(id: number): Promise<FranchiseeProfileDto | null> {
    const row = await this.findById(id);
    if (!row) return null;
    return this.toProfile(row);
  }

  async findByIdsAsProfiles(ids: number[]): Promise<FranchiseeProfileDto[]> {
    const rows = await this.findByIds(ids);
    return rows.map((r) => this.toProfile(r));
  }

  async updatePassword(id: number, passwordHash: string): Promise<void> {
    await this.update({ id } as any, { password: passwordHash } as any);
  }

  async updateSignature(id: number, signaturePath: string): Promise<void> {
    await this.update(
      { id } as any,
      { franchiseeSignature: signaturePath } as any,
    );
  }
}
