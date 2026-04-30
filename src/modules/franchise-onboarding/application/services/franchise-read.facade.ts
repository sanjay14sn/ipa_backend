import { Injectable } from '@nestjs/common';
import { FranchiseNetworkService } from '@franchise-network/application/services/franchise-network.service';

@Injectable()
export class FranchiseReadFacade {
  constructor(private readonly franchise: FranchiseNetworkService) {}

  findById(id: string) {
    return this.franchise.findById(id);
  }

  isActive(id: string) {
    return this.franchise.isActive(id);
  }
}
