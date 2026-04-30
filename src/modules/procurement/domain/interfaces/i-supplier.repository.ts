import { SupplierAggregate } from '../entities/supplier.aggregate';
import { RepositoryCommandOptions } from './repository-options';

export const SUPPLIER_REPOSITORY = Symbol('ISupplierRepository');

export interface ISupplierRepository {
  findById(
    id: number,
    options?: RepositoryCommandOptions,
  ): Promise<SupplierAggregate | null>;
  findByCode(
    code: string,
    options?: RepositoryCommandOptions,
  ): Promise<SupplierAggregate | null>;
  create(
    supplier: SupplierAggregate,
    options?: RepositoryCommandOptions,
  ): Promise<SupplierAggregate>;
  update(
    supplier: SupplierAggregate,
    options?: RepositoryCommandOptions,
  ): Promise<SupplierAggregate>;
}
