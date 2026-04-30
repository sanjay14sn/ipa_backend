import { Injectable } from '@nestjs/common';
import { AdminRepository } from '../../infrastructure/repositories/admin.repository';

/** Narrow read API exported to other modules. */
@Injectable()
export class AdminReadFacade {
  constructor(private readonly adminRepo: AdminRepository) {}

  findById(id: number) {
    return this.adminRepo.findById(id);
  }
}
