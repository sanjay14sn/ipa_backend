import { Injectable } from '@nestjs/common';
import { AdminJwtPayload } from '@infra/auth/auth.types';
import { FranchiseRepository } from '../../infrastructure/repositories/franchise.repository';

@Injectable()
export class FranchiseNetworkReadFacade {
  constructor(private readonly franchises: FranchiseRepository) {}

  findById(franchiseId: string) {
    return this.franchises.findById(franchiseId);
  }

  async listVisibleFranchiseIdsForAdmin(
    admin?: AdminJwtPayload,
  ): Promise<string[] | null> {
    if (!admin || admin.adminRole === 'super') return null;
    const page = await this.franchises.findAllPaginated(
      { page: 1, limit: 10_000 },
      { assignedAdminId: admin.sub },
    );
    return page.rows.map((row) => row.id);
  }
}

