import { AgreementEntity } from '../entities/agreement.entity';

export interface IAgreementRepository {
  findEntityById(id: number): Promise<AgreementEntity | null>;
  findEntityByIdForFranchisee(
    id: number,
    franchiseeId: number,
  ): Promise<AgreementEntity | null>;
  findAllForFranchisee(
    franchiseeId: number,
    franchiseId?: string,
  ): Promise<AgreementEntity[]>;
  findLatestSignedAgreementForFranchise(
    franchiseId: string,
  ): Promise<AgreementEntity | null>;
  findLatestDraftEntityForFranchise(
    franchiseId: string,
    programId?: number,
  ): Promise<AgreementEntity | null>;
  save(entity: AgreementEntity): Promise<AgreementEntity>;
  createWithProgram(entity: AgreementEntity): Promise<AgreementEntity>;
}
