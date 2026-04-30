import { Injectable } from '@nestjs/common';
import { FranchiseeRepository } from '@partner-identity/infrastructure/repositories/franchisee.repository';

@Injectable()
export class FranchiseeReadFacade {
  constructor(private readonly franchisees: FranchiseeRepository) {}

  findById(id: number) {
    return this.franchisees.findById(id);
  }

  findByIds(ids: number[]) {
    return this.franchisees.findByIds(ids);
  }
}
