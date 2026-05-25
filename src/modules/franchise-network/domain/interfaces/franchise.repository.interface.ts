import { FranchiseEntity } from "../entities/franchise.entity";

export interface IFranchiseRepository {
  findById(id: string): Promise<FranchiseEntity | null>;
}
