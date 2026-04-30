import { FranchiseeEntity } from '../entities/franchisee.entity';

export interface IFranchiseeRepository {
  findById(id: number): Promise<FranchiseeEntity | null>;
}
